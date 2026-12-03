import { sql } from "drizzle-orm";

import type { Db, TxClient } from "@/db/client";
import { addSurplusStock } from "@/db/queries/surplus";
import { auditLog, orderEvents } from "@/db/schema";
import { arrivalGap, type ArrivalGap } from "@/lib/rules/preorder";

type Client = Db | TxClient;

export type ArrivalLine = {
  quotaId: string;
  productId: string;
  productName: string;
  sizeX10: number;
  /** Paires payées, commandées chez le fournisseur et pas encore pointées. */
  expected: number;
  /** Références des commandes concernées, de la plus ancienne à la plus récente. */
  orderRefs: string[];
};

/** Ce qu'on attend à l'arrivage : paires payées et commandées au fournisseur, pas encore pointées. */
export async function getArrivalLines(client: Client, campaignId: string): Promise<ArrivalLine[]> {
  const r = await (client as Db).execute<{ quota_id: string; product_id: string; name: string; size_x10: number; refs: string[] | null; n: number }>(sql`
    SELECT q.id AS quota_id, cp.product_id, p.name, q.size_x10,
           count(oi.id)::int AS n,
           array_agg(o.reference ORDER BY o.paid_at, oi.created_at, oi.id) FILTER (WHERE oi.id IS NOT NULL) AS refs
    FROM preorder_quotas q
    JOIN preorder_campaign_products cp ON cp.id = q.campaign_product_id
    JOIN products p ON p.id = cp.product_id
    LEFT JOIN order_items oi ON oi.quota_id = q.id AND oi.state = 'sold' AND oi.received_at IS NULL
    LEFT JOIN orders o ON o.id = oi.order_id AND o.status = 'ordered_from_supplier'
    WHERE cp.campaign_id = ${campaignId}
    GROUP BY q.id, cp.product_id, p.name, q.size_x10
    ORDER BY p.name, q.size_x10`);
  return r.rows.map((x) => ({
    quotaId: x.quota_id,
    productId: x.product_id,
    productName: x.name,
    sizeX10: x.size_x10,
    expected: x.refs ? x.refs.filter(Boolean).length : 0,
    orderRefs: (x.refs ?? []).filter(Boolean),
  }));
}

export type ArrivalReport = {
  lines: (ArrivalGap & { quotaId: string; expected: number; received: number; surplus: number; missing: number })[];
  /** Commandes dont TOUTES les paires sont arrivées : elles passent « Arrivée en boutique ». */
  arrivedOrders: number;
  /** Références des commandes qui attendent encore au moins une paire (client à contacter). */
  waitingRefs: string[];
};

export type ArrivalResult = { ok: true; report: ArrivalReport } | { ok: false; message: string };

/**
 * Pointage de l'arrivage d'une campagne (decisions.md, 2 déc.). Pour chaque pointure :
 *  - les paires reçues servent d'abord les commandes payées depuis le plus longtemps ;
 *  - une commande passe « Arrivée en boutique » quand TOUTES ses paires sont arrivées ;
 *  - les paires en trop deviennent du stock normal, au prix du catalogue ;
 *  - les commandes servies en partie ou pas du tout restent « Commandée chez le fournisseur » (client à contacter).
 * Plusieurs pointages successifs sont possibles : une paire déjà pointée n'est jamais comptée deux fois.
 */
export async function recordArrivalInTx(
  tx: TxClient,
  input: { campaignId: string; actorId: string; received: { quotaId: string; count: number }[] },
): Promise<ArrivalResult> {
  if (input.received.some((r) => !Number.isSafeInteger(r.count) || r.count < 0 || r.count > 10_000)) {
    return { ok: false, message: "Les quantités reçues doivent être des entiers, 0 ou plus." };
  }
  const camp = (await tx.execute<{ status: string }>(sql`SELECT status FROM preorder_campaigns WHERE id = ${input.campaignId} FOR UPDATE`)).rows[0];
  if (!camp) return { ok: false, message: "Cette campagne est introuvable." };
  if (camp.status === "draft") return { ok: false, message: "Cette campagne n’a pas été publiée." };

  const quotas = (
    await tx.execute<{ id: string; product_id: string; size_x10: number }>(sql`
      SELECT q.id, cp.product_id, q.size_x10
      FROM preorder_quotas q JOIN preorder_campaign_products cp ON cp.id = q.campaign_product_id
      WHERE cp.campaign_id = ${input.campaignId} ORDER BY q.id FOR UPDATE OF q`)
  ).rows;
  const byId = new Map(quotas.map((q) => [q.id, q]));
  if (input.received.some((r) => !byId.has(r.quotaId))) return { ok: false, message: "Une pointure ne fait pas partie de cette campagne." };

  const lines: ArrivalReport["lines"] = [];
  const touchedOrders = new Set<string>();
  for (const { quotaId, count } of input.received) {
    const q = byId.get(quotaId)!;
    const waiting = (
      await tx.execute<{ id: string; order_id: string }>(sql`
        SELECT oi.id, oi.order_id
        FROM order_items oi JOIN orders o ON o.id = oi.order_id
        WHERE oi.quota_id = ${quotaId} AND oi.state = 'sold' AND oi.received_at IS NULL AND o.status = 'ordered_from_supplier'
        ORDER BY o.paid_at, oi.created_at, oi.id
        FOR UPDATE OF oi`)
    ).rows;
    const covered = waiting.slice(0, count);
    if (covered.length > 0) {
      await tx.execute(sql`UPDATE order_items SET received_at = clock_timestamp() WHERE id IN (${sql.join(covered.map((c) => sql`${c.id}`), sql`, `)})`);
      for (const c of covered) touchedOrders.add(c.order_id);
    }
    const surplus = Math.max(0, count - waiting.length);
    if (surplus > 0) {
      await addSurplusStock(tx, { productId: q.product_id, sizeX10: q.size_x10, count: surplus, actorId: input.actorId, note: "Surplus de précommande (arrivage)" });
    }
    await tx.execute(sql`UPDATE preorder_quotas SET received = received + ${count}, updated_at = now() WHERE id = ${quotaId}`);
    lines.push({ ...arrivalGap(waiting.length, count), quotaId, expected: waiting.length, received: count, surplus, missing: Math.max(0, waiting.length - count) });
  }

  // Une commande est « arrivée » quand plus aucune de ses paires de précommande n'attend.
  let arrivedOrders = 0;
  for (const orderId of touchedOrders) {
    const left = await tx.execute<{ n: number }>(sql`
      SELECT count(*)::int AS n FROM order_items WHERE order_id = ${orderId} AND quota_id IS NOT NULL AND state = 'sold' AND received_at IS NULL`);
    if (left.rows[0].n === 0) {
      await tx.execute(sql`UPDATE orders SET status = 'arrived', arrived_at = clock_timestamp() WHERE id = ${orderId} AND status = 'ordered_from_supplier'`);
      await tx.insert(orderEvents).values({ orderId, type: "arrived", actorId: input.actorId, data: { byArrival: true } });
      arrivedOrders++;
    }
  }

  const waitingRefs = (
    await tx.execute<{ reference: string }>(sql`
      SELECT DISTINCT o.reference
      FROM order_items oi JOIN orders o ON o.id = oi.order_id
      JOIN preorder_quotas q ON q.id = oi.quota_id
      JOIN preorder_campaign_products cp ON cp.id = q.campaign_product_id
      WHERE cp.campaign_id = ${input.campaignId} AND oi.state = 'sold' AND oi.received_at IS NULL AND o.status = 'ordered_from_supplier'
      ORDER BY o.reference`)
  ).rows.map((r) => r.reference);

  await tx.insert(auditLog).values({
    actorId: input.actorId,
    action: "campaign.arrival",
    entityType: "campaign",
    entityId: input.campaignId,
    diff: { received: input.received.reduce((n, r) => n + r.count, 0), arrivedOrders, surplus: lines.reduce((n, l) => n + l.surplus, 0), missing: lines.reduce((n, l) => n + l.missing, 0) },
  });
  return { ok: true, report: { lines, arrivedOrders, waitingRefs } };
}

/**
 * « Commande fournisseur passée » pour toute la campagne : les commandes PAYÉES passent « Commandée chez le fournisseur ».
 * Réservé à une campagne dont les réservations sont closes (grâce comprise) : la liste d'achat est alors définitive.
 */
export async function markCampaignOrderedInTx(
  tx: TxClient,
  input: { campaignId: string; actorId: string },
): Promise<{ ok: true; orders: number } | { ok: false; message: string }> {
  const camp = (
    await tx.execute<{ status: string; open_or_grace: boolean }>(sql`
      SELECT status, (status = 'active' AND clock_timestamp() < ends_at + interval '12 hours') AS open_or_grace
      FROM preorder_campaigns WHERE id = ${input.campaignId} FOR UPDATE`)
  ).rows[0];
  if (!camp) return { ok: false, message: "Cette campagne est introuvable." };
  if (camp.status === "draft") return { ok: false, message: "Cette campagne n’a pas été publiée." };
  if (camp.open_or_grace) {
    return { ok: false, message: "La campagne n’est pas terminée : attendez la fin et le délai de grâce de 12 h, ou clôturez-la, pour que la liste d’achat soit définitive." };
  }
  const paid = (
    await tx.execute<{ id: string }>(sql`
      SELECT o.id FROM orders o
      WHERE o.status = 'paid' AND o.id IN (
        SELECT oi.order_id
        FROM order_items oi
        JOIN preorder_quotas q ON q.id = oi.quota_id
        JOIN preorder_campaign_products cp ON cp.id = q.campaign_product_id
        WHERE cp.campaign_id = ${input.campaignId} AND oi.state = 'sold'
      )
      ORDER BY o.id
      FOR UPDATE`)
  ).rows;
  for (const { id } of paid) {
    await tx.execute(sql`UPDATE orders SET status = 'ordered_from_supplier', supplier_ordered_at = clock_timestamp() WHERE id = ${id} AND status = 'paid'`);
    await tx.insert(orderEvents).values({ orderId: id, type: "ordered_from_supplier", actorId: input.actorId, data: { byCampaign: true } });
  }
  await tx.insert(auditLog).values({ actorId: input.actorId, action: "campaign.supplier_order", entityType: "campaign", entityId: input.campaignId, diff: { orders: paid.length } });
  return { ok: true, orders: paid.length };
}
