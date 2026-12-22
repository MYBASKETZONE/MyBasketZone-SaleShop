import { sql } from "drizzle-orm";

import { type TxClient, withTransaction } from "@/db/client";
import { customers, orderEvents, promoRedemptions, settings } from "@/db/schema";
import { interruptExpiredOrders } from "@/db/queries/orders-expiry";
import { insertOrderRow } from "@/db/queries/order-row";
import { checkPromoInTx } from "@/db/queries/promo";
import { watchStock } from "@/db/queries/stock-alerts";
import type { StockDrop } from "@/lib/rules/stock-alerts";
import { reserveQuotaPairsInTx } from "@/db/queries/reservations-quota";
import {
  checkReservationLimits,
  type ReservationLimitResult,
} from "@/lib/rules/reservation-limits";

export type ReserveOrderInput = {
  /** Numéro WhatsApp au format E.164, ex. « +2290112345678 ». */
  phoneE164: string;
  firstName: string;
  lastName: string;
  /** Identifiant anonyme du cookie (limite par appareil). */
  deviceId: string;
  ipHash?: string | null;
  /** Une entrée par PAIRE (la même pointure peut figurer plusieurs fois). */
  productSizeIds: string[];
  /**
   * Précommande : une entrée par PAIRE, identifiant du quota (campagne × modèle × pointure).
   * Exclusif avec `productSizeIds` : une précommande et des paires en stock ne se mélangent pas (decisions.md).
   */
  quotaIds?: string[];
  /** Code promo saisi au panier ; `targetSourceId` = pointure ou quota de la paire choisie. Revérifié ici. */
  promo?: { code: string; targetSourceId: string | null } | null;
};

type LimitFailure = Extract<ReservationLimitResult, { ok: false }>;

export type ReserveOrderResult =
  | {
      ok: true;
      orderId: string;
      reference: string;
      trackingToken: string;
      expiresAt: Date;
      totalFcfa: number;
      /** Pointures passées en stock bas avec cette commande (alerte du personnel). */
      stockAlerts?: StockDrop[];
    }
  | LimitFailure
  | { ok: false; reason: "invalid_phone" | "invalid_name" | "unknown_size" | "mixed_order" | "mixed_campaigns" }
  | { ok: false; reason: "promo_refused"; message: string }
  | { ok: false; reason: "unavailable"; unavailableSizeIds: string[] };

const E164 = /^\+[1-9][0-9]{7,14}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Réserve les paires et crée la commande, en une transaction (`neon-serverless` Pool). */
export function reserveOrder(input: ReserveOrderInput): Promise<ReserveOrderResult> {
  return withTransaction((tx) => reserveOrderInTx(tx, input));
}

type SizeRow = {
  id: string;
  product_id: string;
  name: string;
  size_x10: number;
  stock: number;
  sold: number;
  reserved: number;
  hidden: boolean;
  price: number;
  cost: number;
};

/**
 * Corps transactionnel (exporté pour être testé dans une transaction annulée).
 *
 * Ordre des verrous : client, puis pointures triées par id. Deux commandes concurrentes
 * prennent donc leurs verrous dans le même ordre (pas d'interblocage), et deux commandes
 * du même numéro ne peuvent pas dépasser ensemble la limite de paires.
 */
export async function reserveOrderInTx(
  tx: TxClient,
  input: ReserveOrderInput,
): Promise<ReserveOrderResult> {
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  if (!E164.test(input.phoneE164)) return { ok: false, reason: "invalid_phone" };
  if (!firstName || !lastName) return { ok: false, reason: "invalid_name" };
  const quotaIds = input.quotaIds ?? [];
  if (input.productSizeIds.some((id) => !UUID.test(id)) || quotaIds.some((id) => !UUID.test(id))) {
    return { ok: false, reason: "unknown_size" };
  }
  if (quotaIds.length > 0 && input.productSizeIds.length > 0) return { ok: false, reason: "mixed_order" };

  // 1. Client (créé au besoin), puis verrou de sa ligne.
  const [customer] = await tx
    .insert(customers)
    .values({ phoneE164: input.phoneE164 })
    .onConflictDoUpdate({
      target: customers.phoneE164,
      set: { phoneE164: sql`excluded.phone_e164` },
    })
    .returning({ id: customers.id });

  const locked = await tx.execute<{ blocked_at: Date | null }>(
    sql`SELECT blocked_at FROM customers WHERE id = ${customer.id} FOR UPDATE`,
  );
  const phoneBlocked = locked.rows[0].blocked_at !== null;

  // 2. Libère les réservations expirées de ce numéro (aucun effet sur le calcul du stock).
  await interruptExpiredOrders(tx, { customerId: customer.id });

  // 3. Limites anti-abus (valeurs lues dans les paramètres).
  const [config] = await tx.select().from(settings).limit(1);
  const [{ reserved_pairs }] = (
    await tx.execute<{ reserved_pairs: number }>(sql`
      SELECT count(*)::int AS reserved_pairs
      FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.customer_id = ${customer.id}
        AND o.status = 'pending_payment'
        AND o.expires_at > clock_timestamp()
        AND oi.state = 'reserved'`)
  ).rows;
  const [{ device_orders }] = (
    await tx.execute<{ device_orders: number }>(sql`
      SELECT count(*)::int AS device_orders FROM orders
      WHERE device_id = ${input.deviceId}
        AND created_at > clock_timestamp() - interval '24 hours'`)
  ).rows;

  const limits = checkReservationLimits({
    requestedPairs: input.productSizeIds.length + quotaIds.length,
    activeReservedPairsForPhone: reserved_pairs,
    ordersFromDeviceLast24h: device_orders,
    maxReservedPairsPerPhone: config.maxReservedPairsPerPhone,
    maxOrdersPerDevice24h: config.maxOrdersPerDevice24h,
    phoneBlocked,
  });
  if (!limits.ok) return limits;

  // Précommande : réservation contre les quotas (verrou des quotas, jamais de dépassement).
  if (quotaIds.length > 0) {
    return reserveQuotaPairsInTx(tx, { customerId: customer.id, firstName, lastName, input, quotaIds, reservationHours: config.reservationHours });
  }

  // 4. Verrou des pointures (ordre des ids), dans une instruction À PART : le calcul de
  //    disponibilité qui suit prend ainsi un instantané postérieur à l'attente du verrou.
  const distinctIds = [...new Set(input.productSizeIds)].sort();
  const idList = sql.join(distinctIds.map((id) => sql`${id}`), sql`, `);
  await tx.execute(sql`SELECT id FROM product_sizes WHERE id IN (${idList}) ORDER BY id FOR UPDATE`);
  const stockDrops = await watchStock(tx, distinctIds);

  // 5. Disponibilité en direct : stock − vendues − réservations encore valides.
  const found = await tx.execute<SizeRow>(sql`
    SELECT ps.id, ps.product_id, p.name, ps.size_x10, ps.stock, ps.sold,
           (p.is_hidden OR p.archived_at IS NOT NULL OR NOT ps.offered) AS hidden,
           p.sale_price_fcfa AS price,
           (p.purchase_price_fcfa + COALESCE(
              (SELECT sum(cl.amount_fcfa) FROM cost_lines cl WHERE cl.product_id = p.id), 0))::int AS cost,
           (SELECT count(*)::int FROM order_items oi JOIN orders o ON o.id = oi.order_id
             WHERE oi.product_size_id = ps.id AND oi.state = 'reserved'
               AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp()) AS reserved
    FROM product_sizes ps JOIN products p ON p.id = ps.product_id
    WHERE ps.id IN (${idList})`);
  const byId = new Map(found.rows.map((row) => [row.id, row]));
  if (distinctIds.some((id) => !byId.has(id))) return { ok: false, reason: "unknown_size" };

  const wanted = new Map<string, number>();
  for (const id of input.productSizeIds) wanted.set(id, (wanted.get(id) ?? 0) + 1);
  const unavailableSizeIds = [...wanted]
    .filter(([id, n]) => {
      const row = byId.get(id)!;
      return row.hidden || n > row.stock - row.sold - row.reserved;
    })
    .map(([id]) => id);
  if (unavailableSizeIds.length > 0) return { ok: false, reason: "unavailable", unavailableSizeIds };

  // 6. La commande (référence et lien aléatoires ; nouvel essai en cas de doublon).
  const pairs = input.productSizeIds.map((id) => byId.get(id)!);
  const subtotal = pairs.reduce((sum, p) => sum + p.price, 0);
  // Code promo : vérifié AVANT de créer la commande (un refus n'écrit rien).
  let discount: { index: number; amount: number; codeId: string; code: string; limitPerPhone: boolean } | null = null;
  if (input.promo) {
    const promo = await checkPromoInTx(tx, {
      code: input.promo.code,
      customerId: customer.id,
      lines: pairs.map((p, i) => ({ key: String(i), productId: p.product_id, priceFcfa: p.price, preorder: null })),
      wantedKey: wantedIndex(input.productSizeIds, input.promo.targetSourceId),
      now: new Date(),
    });
    if (!promo.ok) return { ok: false, reason: "promo_refused", message: promo.message };
    discount = { index: Number(promo.targetKey), amount: promo.discountFcfa, codeId: promo.codeId, code: promo.code, limitPerPhone: promo.limitPerPhone };
  }
  const created = await insertOrderRow(tx, {
    customerId: customer.id,
    firstName,
    lastName,
    deviceId: input.deviceId,
    ipHash: input.ipHash ?? null,
    subtotal,
    discount: discount?.amount ?? 0,
    expiresAt: sql`clock_timestamp() + make_interval(hours => ${config.reservationHours})`,
  });

  // 7. Une ligne par paire, par insertion CONDITIONNELLE (défense en profondeur : même sans
  //    le verrou ci-dessus, aucune ligne n'est insérée s'il n'y a plus de paire disponible).
  for (const [index, pair] of pairs.entries()) {
    const pairDiscount = discount?.index === index ? discount.amount : 0;
    const inserted = await tx.execute(sql`
      INSERT INTO order_items
        (order_id, product_id, product_size_id, product_name, size_x10, unit_price_fcfa, unit_cost_fcfa, discount_fcfa, created_at)
      SELECT ${created.id}, ps.product_id, ps.id, ${pair.name}, ps.size_x10, ${pair.price}, ${pair.cost}, ${pairDiscount}, clock_timestamp()
      FROM product_sizes ps
      WHERE ps.id = ${pair.id}
        AND ps.offered
        AND ps.stock - ps.sold - (
          SELECT count(*) FROM order_items oi JOIN orders o ON o.id = oi.order_id
          WHERE oi.product_size_id = ps.id AND oi.state = 'reserved'
            AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp()
        ) > 0
      RETURNING id`);
    if (inserted.rows.length !== 1) {
      // Ne doit jamais arriver sous verrou : on annule toute la transaction.
      throw new Error(`Réservation incohérente pour la pointure ${pair.id}.`);
    }
    if (discount && discount.index === index) {
      await tx.insert(promoRedemptions).values({ codeId: discount.codeId, orderId: created.id, orderItemId: (inserted.rows[0] as { id: string }).id, customerId: customer.id, discountFcfa: discount.amount, limitPerPhone: discount.limitPerPhone });
    }
  }

  await tx.insert(orderEvents).values({
    orderId: created.id,
    type: "created",
    actorId: null,
    data: { pairs: pairs.length, totalFcfa: subtotal - (discount?.amount ?? 0), ...(discount ? { promo: discount.code, discountFcfa: discount.amount } : {}) },
  });

  return {
    ok: true,
    orderId: created.id,
    reference: created.reference,
    trackingToken: created.trackingToken,
    expiresAt: created.expiresAt,
    totalFcfa: subtotal - (discount?.amount ?? 0),
    stockAlerts: await stockDrops(),
  };
}

/** Position de la paire choisie pour la remise (première paire de cette pointure ou de ce quota). */
export function wantedIndex(sourceIds: readonly string[], target: string | null): string | null {
  const i = target ? sourceIds.indexOf(target) : -1;
  return i < 0 ? null : String(i);
}
