import { sql } from "drizzle-orm";

import type { TxClient } from "@/db/client";
import { orderEvents, promoRedemptions } from "@/db/schema";
import { insertOrderRow } from "@/db/queries/order-row";
import { checkPromoInTx } from "@/db/queries/promo";
import type { ReserveOrderInput, ReserveOrderResult } from "@/db/queries/reservations";

type QuotaRow = {
  id: string;
  campaign_id: string;
  product_id: string;
  name: string;
  size_x10: number;
  price: number;
  cost: number;
  open: boolean;
  allow_promo: boolean;
  ends_at: Date;
  quota: number;
  reserved: number;
  paid: number;
};

/**
 * Réserve des paires de PRÉCOMMANDE contre leurs quotas (CdC §4.3, §6.4).
 * Mêmes garanties que la vente en stock : verrou des quotas dans l'ordre des ids, calcul des paires
 * restantes APRÈS le verrou, puis insertion CONDITIONNELLE de chaque paire (jamais plus que le quota).
 * Une commande ne porte que sur UNE campagne (plusieurs modèles de la même campagne possibles).
 * L'expiration est la durée habituelle, plafonnée à la fin de campagne + 12 h de grâce.
 * Appelée par `reserveOrderInTx`, après le client et les limites anti-abus.
 */
export async function reserveQuotaPairsInTx(
  tx: TxClient,
  ctx: { customerId: string; firstName: string; lastName: string; input: ReserveOrderInput; quotaIds: string[]; reservationHours: number },
): Promise<ReserveOrderResult> {
  const distinct = [...new Set(ctx.quotaIds)].sort();
  const idList = sql.join(distinct.map((id) => sql`${id}`), sql`, `);
  await tx.execute(sql`SELECT id FROM preorder_quotas WHERE id IN (${idList}) ORDER BY id FOR UPDATE`);

  const found = await tx.execute<QuotaRow>(sql`
    SELECT q.id, c.id AS campaign_id, cp.product_id, p.name, q.size_x10, cp.price_fcfa AS price,
           (cp.purchase_price_fcfa + COALESCE((SELECT sum(f.amount_fcfa) FROM preorder_campaign_fees f WHERE f.campaign_id = c.id), 0))::int AS cost,
           (c.status = 'active' AND c.starts_at <= clock_timestamp() AND c.ends_at > clock_timestamp()
              AND p.archived_at IS NULL) AS open,
           c.ends_at, c.allow_promo, q.quota,
           (SELECT count(*)::int FROM order_items oi JOIN orders o ON o.id = oi.order_id
              WHERE oi.quota_id = q.id AND oi.state = 'reserved' AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp()) AS reserved,
           (SELECT count(*)::int FROM order_items oi WHERE oi.quota_id = q.id AND oi.state = 'sold') AS paid
    FROM preorder_quotas q
    JOIN preorder_campaign_products cp ON cp.id = q.campaign_product_id
    JOIN preorder_campaigns c ON c.id = cp.campaign_id
    JOIN products p ON p.id = cp.product_id
    WHERE q.id IN (${idList})`);
  const byId = new Map(found.rows.map((r) => [r.id, r]));
  if (distinct.some((id) => !byId.has(id))) return { ok: false, reason: "unknown_size" };
  if (new Set(found.rows.map((r) => r.campaign_id)).size > 1) return { ok: false, reason: "mixed_campaigns" };

  const wanted = new Map<string, number>();
  for (const id of ctx.quotaIds) wanted.set(id, (wanted.get(id) ?? 0) + 1);
  const unavailable = [...wanted].filter(([id, n]) => {
    const r = byId.get(id)!;
    return !r.open || n > r.quota - r.reserved - r.paid;
  });
  if (unavailable.length > 0) return { ok: false, reason: "unavailable", unavailableSizeIds: unavailable.map(([id]) => id) };

  const pairs = ctx.quotaIds.map((id) => byId.get(id)!);
  const subtotal = pairs.reduce((n, p) => n + p.price, 0);
  const endsAt = pairs[0].ends_at;
  let discount: { index: number; amount: number; codeId: string; code: string; limitPerPhone: boolean } | null = null;
  if (ctx.input.promo) {
    const target = ctx.input.promo.targetSourceId ? ctx.quotaIds.indexOf(ctx.input.promo.targetSourceId) : -1;
    const promo = await checkPromoInTx(tx, {
      code: ctx.input.promo.code,
      customerId: ctx.customerId,
      lines: pairs.map((p, i) => ({ key: String(i), productId: p.product_id, priceFcfa: p.price, preorder: { campaignAllowsPromo: p.allow_promo } })),
      wantedKey: target < 0 ? null : String(target),
      now: new Date(),
    });
    if (!promo.ok) return { ok: false, reason: "promo_refused", message: promo.message };
    discount = { index: Number(promo.targetKey), amount: promo.discountFcfa, codeId: promo.codeId, code: promo.code, limitPerPhone: promo.limitPerPhone };
  }
  const created = await insertOrderRow(tx, {
    customerId: ctx.customerId,
    firstName: ctx.firstName,
    lastName: ctx.lastName,
    deviceId: ctx.input.deviceId,
    ipHash: ctx.input.ipHash ?? null,
    subtotal,
    discount: discount?.amount ?? 0,
    expiresAt: sql`LEAST(clock_timestamp() + make_interval(hours => ${ctx.reservationHours}), ${new Date(endsAt).toISOString()}::timestamptz + interval '12 hours')`,
  });

  for (const [index, pair] of pairs.entries()) {
    const pairDiscount = discount?.index === index ? discount.amount : 0;
    const inserted = await tx.execute(sql`
      INSERT INTO order_items
        (order_id, product_id, quota_id, product_name, size_x10, unit_price_fcfa, unit_cost_fcfa, discount_fcfa, created_at)
      SELECT ${created.id}, cp.product_id, q.id, ${pair.name}, q.size_x10, ${pair.price}, ${pair.cost}, ${pairDiscount}, clock_timestamp()
      FROM preorder_quotas q JOIN preorder_campaign_products cp ON cp.id = q.campaign_product_id
      WHERE q.id = ${pair.id}
        AND q.quota - (
          SELECT count(*) FROM order_items oi JOIN orders o ON o.id = oi.order_id
          WHERE oi.quota_id = q.id AND oi.state = 'reserved' AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp()
        ) - (SELECT count(*) FROM order_items oi WHERE oi.quota_id = q.id AND oi.state = 'sold') > 0
      RETURNING id`);
    if (inserted.rows.length !== 1) throw new Error(`Réservation incohérente pour le quota ${pair.id}.`);
    if (discount && discount.index === index) {
      await tx.insert(promoRedemptions).values({ codeId: discount.codeId, orderId: created.id, orderItemId: (inserted.rows[0] as { id: string }).id, customerId: ctx.customerId, discountFcfa: discount.amount, limitPerPhone: discount.limitPerPhone });
    }
  }

  await tx.insert(orderEvents).values({
    orderId: created.id,
    type: "created",
    actorId: null,
    data: { pairs: pairs.length, totalFcfa: subtotal - (discount?.amount ?? 0), preorder: true, ...(discount ? { promo: discount.code, discountFcfa: discount.amount } : {}) },
  });
  return { ok: true, orderId: created.id, reference: created.reference, trackingToken: created.trackingToken, expiresAt: created.expiresAt, totalFcfa: subtotal - (discount?.amount ?? 0) };
}
