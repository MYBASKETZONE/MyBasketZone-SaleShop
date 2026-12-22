import { and, eq, sql } from "drizzle-orm";

import type { TxClient } from "@/db/client";
import {
  customers,
  ledgerEntries,
  orderCancellations,
  orderEvents,
  orderExchanges,
  orders,
  promoRedemptions,
} from "@/db/schema";
import { addSurplusStock } from "@/db/queries/surplus";
import { carriedDiscount, exchangePricing, promoFollows, validateExchange } from "@/lib/rules/exchange";
import { refundLedger, saleLedger, validateCancellation, type CancelReason } from "@/lib/rules/order-flow";
import { isE164 } from "@/lib/rules/whatsapp";
import { watchStock } from "@/db/queries/stock-alerts";
import type { StockDrop } from "@/lib/rules/stock-alerts";

/**
 * Actions du personnel sur une commande. Chacune s'exécute dans UNE transaction (`withTransaction`),
 * verrouille la commande (`FOR UNIQUE`/`FOR UPDATE`), vérifie le statut de départ et écrit l'historique
 * (`order_events`, avec l'auteur) — règle 8. Les droits sont vérifiés par l'appelant (server action).
 */

type OrderRow = {
  id: string;
  status: string;
  interrupted_reason: string | null;
  expired: boolean;
  total_fcfa: number;
};

async function lockOrder(tx: TxClient, orderId: string): Promise<OrderRow | null> {
  const r = await tx.execute<OrderRow>(sql`
    SELECT id, status, interrupted_reason, total_fcfa, (expires_at <= clock_timestamp()) AS expired
    FROM orders WHERE id = ${orderId} FOR UPDATE`);
  return r.rows[0] ?? null;
}

export type ActionResult = { ok: true } | { ok: false; message: string };
const notFound: ActionResult = { ok: false, message: "Cette commande est introuvable." };

type ItemRow = {
  id: string;
  product_id: string;
  product_size_id: string | null;
  quota_id: string | null;
  size_x10: number;
  received_at: Date | null;
  unit_price_fcfa: number;
  discount_fcfa: number;
  unit_cost_fcfa: number;
  state: string;
};

/** Paiement validé : paires vendues définitivement, chiffre d'affaires et bénéfice inscrits au journal. */
export async function validatePaymentInTx(
  tx: TxClient,
  input: { orderId: string; actorId: string },
): Promise<ActionResult & { lateRevival?: boolean; stockAlerts?: StockDrop[] }> {
  const order = await lockOrder(tx, input.orderId);
  if (!order) return notFound;

  const revival = order.status === "interrupted";
  if (order.status !== "pending_payment" && !(revival && order.interrupted_reason === "expired")) {
    return {
      ok: false,
      message:
        order.status === "interrupted"
          ? "Les paires de cette commande ont été libérées à la main : demandez au client de recommander."
          : "Cette commande n’est pas en attente de paiement.",
    };
  }

  // Paires à vendre : celles encore réservées ; pour une réservation expirée, toutes celles libérées par l'expiration.
  const items = (
    await tx.execute<ItemRow>(sql`
      SELECT id, product_id, product_size_id, quota_id, size_x10, received_at, unit_price_fcfa, discount_fcfa, unit_cost_fcfa, state
      FROM order_items
      WHERE order_id = ${input.orderId} AND state IN ('reserved', 'released')
      ORDER BY created_at, id`)
  ).rows.filter((i) => (revival ? i.state === "released" : i.state === "reserved"));
  if (items.length === 0) return { ok: false, message: "Cette commande n’a plus aucune paire à vendre." };

  const sizeIds = [...new Set(items.map((i) => i.product_size_id).filter((id): id is string => id !== null))].sort();
  const need = new Map<string, number>();
  for (const i of items) if (i.product_size_id) need.set(i.product_size_id, (need.get(i.product_size_id) ?? 0) + 1);

  // Verrou des pointures (ordre des ids, comme `reserveOrder`), puis disponibilité hors cette commande.
  const idList = sql.join(sizeIds.map((id) => sql`${id}`), sql`, `);
  // Un paiement après expiration reprend des paires redevenues libres : le disponible baisse à ce moment-là.
  let stockDrops: () => Promise<StockDrop[]> = async () => [];
  if (sizeIds.length > 0) {
    await tx.execute(sql`SELECT id FROM product_sizes WHERE id IN (${idList}) ORDER BY id FOR UPDATE`);
    stockDrops = await watchStock(tx, sizeIds);
    const avail = await tx.execute<{ id: string; available: number }>(sql`
      SELECT ps.id, (ps.stock - ps.sold - (
        SELECT count(*)::int FROM order_items oi JOIN orders o ON o.id = oi.order_id
        WHERE oi.product_size_id = ps.id AND oi.state = 'reserved' AND oi.order_id <> ${input.orderId}
          AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp()
      ))::int AS available
      FROM product_sizes ps WHERE ps.id IN (${idList})`);
    const short = avail.rows.filter((r) => r.available < (need.get(r.id) ?? 0));
    if (short.length > 0) {
      return { ok: false, message: "Le délai de réservation est dépassé et une pointure a été prise entre-temps : paiement impossible, remboursez ou proposez un échange." };
    }
    for (const [id, n] of need) {
      await tx.execute(sql`UPDATE product_sizes SET sold = sold + ${n}, updated_at = now() WHERE id = ${id}`);
    }
  }

  // Précommande : verrou des quotas, puis paires restantes hors cette commande (même règle que le stock).
  const quotaIds = [...new Set(items.map((i) => i.quota_id).filter((id): id is string => id !== null))].sort();
  if (quotaIds.length > 0) {
    const needQ = new Map<string, number>();
    for (const i of items) if (i.quota_id) needQ.set(i.quota_id, (needQ.get(i.quota_id) ?? 0) + 1);
    const qList = sql.join(quotaIds.map((id) => sql`${id}`), sql`, `);
    await tx.execute(sql`SELECT id FROM preorder_quotas WHERE id IN (${qList}) ORDER BY id FOR UPDATE`);
    const left = await tx.execute<{ id: string; available: number }>(sql`
      SELECT q.id, (q.quota
        - (SELECT count(*)::int FROM order_items oi WHERE oi.quota_id = q.id AND oi.state = 'sold')
        - (SELECT count(*)::int FROM order_items oi JOIN orders o ON o.id = oi.order_id
             WHERE oi.quota_id = q.id AND oi.state = 'reserved' AND oi.order_id <> ${input.orderId}
               AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp()))::int AS available
      FROM preorder_quotas q WHERE q.id IN (${qList})`);
    if (left.rows.some((r) => r.available < (needQ.get(r.id) ?? 0))) {
      return { ok: false, message: "Le délai de réservation est dépassé et le quota de cette pointure est atteint : paiement impossible, remboursez ou proposez un autre modèle." };
    }
  }

  const byProduct = new Map<string, number>();
  for (const i of items) byProduct.set(i.product_id, (byProduct.get(i.product_id) ?? 0) + 1);
  for (const [productId, n] of byProduct) {
    await tx.execute(sql`UPDATE products SET sold_count = sold_count + ${n} WHERE id = ${productId}`);
  }

  const itemIds = sql.join(items.map((i) => sql`${i.id}`), sql`, `);
  await tx.execute(sql`UPDATE order_items SET state = 'sold', released_at = NULL, released_by = NULL WHERE id IN (${itemIds})`);
  await tx.execute(sql`
    UPDATE orders SET status = 'paid', paid_at = clock_timestamp(), paid_by = ${input.actorId},
                      interrupted_reason = NULL, interrupted_at = NULL
    WHERE id = ${input.orderId}`);
  await tx
    .update(promoRedemptions)
    .set({ state: "consumed", consumedAt: sql`clock_timestamp()` })
    .where(and(eq(promoRedemptions.orderId, input.orderId), eq(promoRedemptions.state, "reserved")));
  if (revival) {
    // Commande ranimée : son utilisation avait été rendue au code. Elle est reprise, sauf si ce numéro a
    // réutilisé le code entre-temps (le prix convenu reste dû ; on ne compte pas deux fois « une par numéro »).
    await tx.execute(sql`
      UPDATE promo_redemptions r SET state = 'consumed', consumed_at = clock_timestamp(), released_at = NULL
      WHERE r.order_id = ${input.orderId} AND r.state = 'released'
        AND NOT (r.limit_per_phone AND EXISTS (SELECT 1 FROM promo_redemptions x
          WHERE x.code_id = r.code_id AND x.customer_id = r.customer_id AND x.id <> r.id AND x.state <> 'released'))`);
  }

  const ledger = saleLedger(
    items.map((i) => ({ unitPriceFcfa: i.unit_price_fcfa, discountFcfa: i.discount_fcfa, unitCostFcfa: i.unit_cost_fcfa })),
  );
  await tx.insert(ledgerEntries).values({
    kind: "sale",
    occurredAt: sql`clock_timestamp()`,
    ...ledger,
    orderId: input.orderId,
    actorId: input.actorId,
  });
  await tx.insert(orderEvents).values({
    orderId: input.orderId,
    type: "paid",
    actorId: input.actorId,
    data: { pairs: items.length, ...(revival || order.expired ? { late: true } : {}) },
  });
  return { ok: true, lateRevival: revival || order.expired, stockAlerts: await stockDrops() };
}

/** « Contact vérifié » : le numéro qui écrit sur WhatsApp est bien celui du formulaire. Badge, pas statut. */
export async function setContactVerifiedInTx(
  tx: TxClient,
  input: { orderId: string; actorId: string; verified: boolean },
): Promise<ActionResult> {
  const order = await lockOrder(tx, input.orderId);
  if (!order) return notFound;
  if (order.status !== "pending_payment") return { ok: false, message: "Le contact ne se vérifie que sur une commande en attente." };
  await tx
    .update(orders)
    .set(
      input.verified
        ? { contactVerifiedAt: sql`clock_timestamp()`, contactVerifiedBy: input.actorId }
        : { contactVerifiedAt: null, contactVerifiedBy: null },
    )
    .where(eq(orders.id, input.orderId));
  await tx.insert(orderEvents).values({
    orderId: input.orderId,
    type: input.verified ? "contact_verified" : "contact_unverified",
    actorId: input.actorId,
  });
  return { ok: true };
}

/** Corrige le numéro WhatsApp (le client a écrit depuis un autre numéro, ou faute de frappe). */
export async function correctPhoneInTx(
  tx: TxClient,
  input: { orderId: string; actorId: string; phoneE164: string },
): Promise<ActionResult> {
  if (!isE164(input.phoneE164)) return { ok: false, message: "Ce numéro n’est pas valide." };
  const order = await lockOrder(tx, input.orderId);
  if (!order) return notFound;
  if (order.status === "cancelled") return { ok: false, message: "Cette commande est annulée." };
  const before = await tx.execute<{ phone: string }>(sql`SELECT c.phone_e164 AS phone FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = ${input.orderId}`);
  if (before.rows[0]?.phone === input.phoneE164) return { ok: true };
  const [customer] = await tx
    .insert(customers)
    .values({ phoneE164: input.phoneE164 })
    .onConflictDoUpdate({ target: customers.phoneE164, set: { phoneE164: sql`excluded.phone_e164` } })
    .returning({ id: customers.id, blockedAt: customers.blockedAt });
  if (customer.blockedAt) return { ok: false, message: "Ce numéro est bloqué." };
  await tx.update(orders).set({ customerId: customer.id }).where(eq(orders.id, input.orderId));
  await tx.insert(orderEvents).values({
    orderId: input.orderId,
    type: "phone_corrected",
    actorId: input.actorId,
    data: { from: before.rows[0]?.phone ?? null, to: input.phoneE164 },
  });
  return { ok: true };
}

/**
 * Libère UNE paire d'une commande en attente (le client n'a pas écrit, ou ne veut plus cette paire).
 * Si c'était la dernière, la commande devient « Interrompue » (libération manuelle).
 */
export async function releaseItemInTx(
  tx: TxClient,
  input: { orderId: string; itemId: string; actorId: string },
): Promise<ActionResult> {
  const order = await lockOrder(tx, input.orderId);
  if (!order) return notFound;
  if (order.status !== "pending_payment") return { ok: false, message: "Seule une paire d’une commande en attente peut être libérée." };

  const released = await tx.execute<{ id: string }>(sql`
    UPDATE order_items SET state = 'released', released_at = clock_timestamp(), released_by = ${input.actorId}
    WHERE id = ${input.itemId} AND order_id = ${input.orderId} AND state = 'reserved' RETURNING id`);
  if (released.rows.length === 0) return { ok: false, message: "Cette paire est déjà libérée." };

  // La paire remisée est libérée : l'utilisation retourne au code.
  await tx
    .update(promoRedemptions)
    .set({ state: "released", releasedAt: sql`clock_timestamp()` })
    .where(and(eq(promoRedemptions.orderItemId, input.itemId), eq(promoRedemptions.state, "reserved")));

  const rest = await tx.execute<{ price: number; discount: number }>(sql`
    SELECT unit_price_fcfa AS price, discount_fcfa AS discount FROM order_items WHERE order_id = ${input.orderId} AND state = 'reserved'`);
  if (rest.rows.length === 0) {
    await tx.execute(sql`
      UPDATE orders SET status = 'interrupted', interrupted_reason = 'manual', interrupted_at = clock_timestamp()
      WHERE id = ${input.orderId}`);
    await tx
      .update(promoRedemptions)
      .set({ state: "released", releasedAt: sql`clock_timestamp()` })
      .where(and(eq(promoRedemptions.orderId, input.orderId), eq(promoRedemptions.state, "reserved")));
  } else {
    const subtotal = rest.rows.reduce((s, r) => s + r.price, 0);
    const discount = rest.rows.reduce((s, r) => s + r.discount, 0);
    await tx
      .update(orders)
      .set({ subtotalFcfa: subtotal, discountFcfa: discount, totalFcfa: subtotal - discount })
      .where(eq(orders.id, input.orderId));
  }
  await tx.insert(orderEvents).values({
    orderId: input.orderId,
    type: "item_released",
    actorId: input.actorId,
    data: { itemId: input.itemId, orderInterrupted: rest.rows.length === 0 },
  });
  return { ok: true };
}

async function isPreorderOrder(tx: TxClient, orderId: string): Promise<boolean> {
  const r = await tx.execute<{ pre: boolean }>(sql`SELECT EXISTS (SELECT 1 FROM order_items WHERE order_id = ${orderId} AND quota_id IS NOT NULL) AS pre`);
  return r.rows[0]?.pre === true;
}

/**
 * Précommande payée → « Commandée chez le fournisseur » (CdC §6.4 : on n'achète que des paires payées).
 * Une vente en stock n'a pas cette étape.
 */
export async function orderFromSupplierInTx(tx: TxClient, input: { orderId: string; actorId: string }): Promise<ActionResult> {
  const order = await lockOrder(tx, input.orderId);
  if (!order) return notFound;
  if (!(await isPreorderOrder(tx, input.orderId))) return { ok: false, message: "Seule une précommande passe par le fournisseur." };
  if (order.status !== "paid") return { ok: false, message: "La précommande doit être payée avant d’être commandée chez le fournisseur." };
  await tx.update(orders).set({ status: "ordered_from_supplier", supplierOrderedAt: sql`clock_timestamp()` }).where(eq(orders.id, input.orderId));
  await tx.insert(orderEvents).values({ orderId: input.orderId, type: "ordered_from_supplier", actorId: input.actorId });
  return { ok: true };
}

/** « Arrivée en boutique » : la paire est là (le pointage de l'arrivage de la campagne fait de même pour toutes les commandes). */
export async function markArrivedInTx(tx: TxClient, input: { orderId: string; actorId: string }): Promise<ActionResult> {
  const order = await lockOrder(tx, input.orderId);
  if (!order) return notFound;
  if (order.status !== "ordered_from_supplier") return { ok: false, message: "La commande doit d’abord être commandée chez le fournisseur." };
  await tx.update(orders).set({ status: "arrived", arrivedAt: sql`clock_timestamp()` }).where(eq(orders.id, input.orderId));
  await tx.insert(orderEvents).values({ orderId: input.orderId, type: "arrived", actorId: input.actorId });
  return { ok: true };
}

/** Colis remis à l'agence : une vente en stock payée, ou une précommande arrivée en boutique. */
export async function handOverInTx(tx: TxClient, input: { orderId: string; actorId: string }): Promise<ActionResult> {
  const order = await lockOrder(tx, input.orderId);
  if (!order) return notFound;
  const preorder = await isPreorderOrder(tx, input.orderId);
  if (preorder ? order.status !== "arrived" : order.status !== "paid") {
    return {
      ok: false,
      message: preorder ? "Une précommande ne part qu’une fois arrivée en boutique." : "Seule une commande payée peut être remise au livreur.",
    };
  }
  await tx.update(orders).set({ status: "handed_to_courier", handedAt: sql`clock_timestamp()` }).where(eq(orders.id, input.orderId));
  await tx.insert(orderEvents).values({ orderId: input.orderId, type: "handed_to_courier", actorId: input.actorId });
  return { ok: true };
}

/** Livraison confirmée par le personnel (le client peut aussi la confirmer lui-même). */
export async function markDeliveredInTx(tx: TxClient, input: { orderId: string; actorId: string }): Promise<ActionResult> {
  const order = await lockOrder(tx, input.orderId);
  if (!order) return notFound;
  if (order.status !== "handed_to_courier") return { ok: false, message: "La commande doit d’abord être remise au livreur." };
  await tx.update(orders).set({ status: "delivered", deliveredAt: sql`clock_timestamp()`, deliveredBy: input.actorId }).where(eq(orders.id, input.orderId));
  await tx.insert(orderEvents).values({ orderId: input.orderId, type: "delivered", actorId: input.actorId, data: { by: "staff" } });
  return { ok: true };
}

export type CancelInput = {
  orderId: string;
  actorId: string;
  reason: CancelReason;
  note: string;
  refundFcfa: number;
  /** Paires récupérées (elles retournent en stock) ; les autres restent vendues. */
  recoveredItemIds: string[];
};

/** Annulation après paiement (CdC §6.6) : remboursement daté d'aujourd'hui, stock remis pour les paires récupérées. */
export async function cancelAfterPaymentInTx(tx: TxClient, input: CancelInput): Promise<ActionResult> {
  const order = await lockOrder(tx, input.orderId);
  if (!order) return notFound;
  const check = validateCancellation({
    status: order.status as never,
    totalPaidFcfa: order.total_fcfa,
    refundFcfa: input.refundFcfa,
    reason: input.reason,
    note: input.note,
  });
  if (!check.ok) return check;

  const items = (
    await tx.execute<ItemRow>(sql`
      SELECT id, product_id, product_size_id, quota_id, size_x10, received_at, unit_price_fcfa, discount_fcfa, unit_cost_fcfa, state
      FROM order_items WHERE order_id = ${input.orderId} AND state = 'sold' ORDER BY created_at, id`)
  ).rows;
  if (items.length === 0) return { ok: false, message: "Cette commande n’a aucune paire vendue à annuler." };
  const requested = new Set(input.recoveredItemIds);
  if ([...requested].some((id) => !items.some((i) => i.id === id))) return { ok: false, message: "Une paire indiquée comme récupérée n’appartient pas à cette commande." };
  // Précommande payée mais pas encore commandée au fournisseur : rien n'a été acheté, le prix de revient revient
  // toujours (et le quota se libère). Sinon, c'est le choix du personnel.
  const recovered = new Set(items.filter((i) => requested.has(i.id) || (i.quota_id !== null && order.status === "paid")).map((i) => i.id));

  const sizeIds = [...new Set(items.filter((i) => recovered.has(i.id)).map((i) => i.product_size_id).filter((id): id is string => id !== null))].sort();
  if (sizeIds.length > 0) {
    await tx.execute(sql`SELECT id FROM product_sizes WHERE id IN (${sql.join(sizeIds.map((id) => sql`${id}`), sql`, `)}) ORDER BY id FOR UPDATE`);
  }
  for (const item of items) {
    const back = recovered.has(item.id);
    await tx.execute(sql`UPDATE order_items SET state = ${back ? "cancelled_returned" : "cancelled_kept"} WHERE id = ${item.id}`);
    if (back && item.product_size_id) {
      await tx.execute(sql`UPDATE product_sizes SET sold = GREATEST(0, sold - 1), updated_at = now() WHERE id = ${item.product_size_id}`);
    }
    // Précommande : la paire récupérée qui est DÉJÀ en boutique devient du stock normal (surplus, decisions.md, 2 déc.).
    // Avant l'arrivage rien n'est là : le quota se libère, et la paire reviendra comme surplus au pointage.
    const physical = item.received_at !== null || order.status === "arrived" || order.status === "handed_to_courier" || order.status === "delivered";
    if (back && item.quota_id && physical) {
      await addSurplusStock(tx, { productId: item.product_id, sizeX10: item.size_x10, count: 1, actorId: input.actorId, note: "Surplus de précommande (annulation)" });
    }
    await tx.execute(sql`UPDATE products SET sold_count = GREATEST(0, sold_count - 1) WHERE id = ${item.product_id}`);
  }

  await tx.execute(sql`UPDATE orders SET status = 'cancelled', cancelled_at = clock_timestamp() WHERE id = ${input.orderId}`);
  await tx.insert(orderCancellations).values({
    orderId: input.orderId,
    reason: input.reason,
    note: input.note.trim() || null,
    refundFcfa: input.refundFcfa,
    createdBy: input.actorId,
  });
  const ledger = refundLedger(input.refundFcfa, items.filter((i) => recovered.has(i.id)).map((i) => i.unit_cost_fcfa));
  await tx.insert(ledgerEntries).values({
    kind: "refund",
    occurredAt: sql`clock_timestamp()`,
    ...ledger,
    orderId: input.orderId,
    note: input.note.trim() || null,
    actorId: input.actorId,
  });
  await tx.insert(orderEvents).values({
    orderId: input.orderId,
    type: "cancelled",
    actorId: input.actorId,
    data: { reason: input.reason, refundFcfa: input.refundFcfa, recovered: recovered.size, pairs: items.length },
  });
  return { ok: true };
}

export type ExchangeInput = {
  orderId: string;
  actorId: string;
  /** Paire rendue (ligne vendue de la commande). */
  itemId: string;
  /** Nouvelle paire : une pointure d'un produit visible. */
  newProductSizeId: string;
  note?: string;
};

type NewSizeRow = {
  id: string;
  product_id: string;
  name: string;
  size_x10: number;
  offered: boolean;
  visible: boolean;
  price: number;
  cost: number;
  available: number;
};

/**
 * Échange après accord sur WhatsApp (CdC §6.2) : la paire rendue retourne en stock, la nouvelle en sort,
 * et l'écart de prix corrige le chiffre d'affaires (écriture « ajustement d'échange », jamais une
 * modification d'écriture passée). Le total de la commande suit l'échange : il reste égal à ce que
 * le client a réellement payé, donc la borne d'un remboursement ultérieur reste juste.
 * Les deux pointures sont verrouillées dans l'ordre des ids, comme partout ailleurs (pas d'interblocage).
 */
export async function exchangeItemInTx(tx: TxClient, input: ExchangeInput): Promise<ActionResult & { diffFcfa?: number; stockAlerts?: StockDrop[] }> {
  const order = await lockOrder(tx, input.orderId);
  if (!order) return notFound;

  const old = (
    await tx.execute<ItemRow & { product_name: string; size_x10: number; quota_id: string | null }>(sql`
      SELECT id, product_id, product_size_id, quota_id, product_name, size_x10,
             unit_price_fcfa, discount_fcfa, unit_cost_fcfa, state
      FROM order_items WHERE id = ${input.itemId} AND order_id = ${input.orderId} FOR UPDATE`)
  ).rows[0];
  if (!old) return { ok: false, message: "Cette paire n’appartient pas à cette commande." };

  // Verrou des deux pointures concernées (la rendue, si elle existe, et la nouvelle).
  const lockIds = [...new Set([old.product_size_id, input.newProductSizeId].filter((id): id is string => id !== null))].sort();
  await tx.execute(sql`SELECT id FROM product_sizes WHERE id IN (${sql.join(lockIds.map((id) => sql`${id}`), sql`, `)}) ORDER BY id FOR UPDATE`);

  const next = (
    await tx.execute<NewSizeRow>(sql`
      SELECT ps.id, ps.product_id, p.name, ps.size_x10, ps.offered,
             (NOT p.is_hidden AND p.archived_at IS NULL) AS visible,
             p.sale_price_fcfa AS price,
             (p.purchase_price_fcfa + COALESCE((SELECT sum(cl.amount_fcfa) FROM cost_lines cl WHERE cl.product_id = p.id), 0))::int AS cost,
             (ps.stock - ps.sold - (
               SELECT count(*)::int FROM order_items oi JOIN orders o ON o.id = oi.order_id
               WHERE oi.product_size_id = ps.id AND oi.state = 'reserved'
                 AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp()
             ))::int AS available
      FROM product_sizes ps JOIN products p ON p.id = ps.product_id
      WHERE ps.id = ${input.newProductSizeId}`)
  ).rows[0];
  if (!next) return { ok: false, message: "Cette pointure n’existe pas." };

  const check = validateExchange({
    status: order.status as never,
    oldItemState: old.state,
    oldItemIsPreorder: old.quota_id !== null,
    oldSizeId: old.product_size_id,
    newSizeId: next.id,
    newSizeOffered: next.offered,
    newProductVisible: next.visible,
    newAvailable: next.available,
  });
  if (!check.ok) return check;

  // Code promo accordé sur la paire rendue : il suit la nouvelle paire s'il vise ce modèle, sinon il est rendu.
  const row = (
    await tx.execute<{ id: string; type: "fixed" | "percent"; value: number; code: string; product_ids: string[] | null }>(sql`
      SELECT r.id, p.type, p.value, p.code,
             (SELECT array_agg(cp.product_id::text) FROM promo_code_products cp WHERE cp.code_id = p.id) AS product_ids
      FROM promo_redemptions r JOIN promo_codes p ON p.id = r.code_id
      WHERE r.order_item_id = ${old.id} AND r.state <> 'released' FOR UPDATE OF r`)
  ).rows[0];
  const use = row ? { ...row, productIds: row.product_ids ?? [] } : null;
  const returned = use !== null && !promoFollows(use, next.product_id);
  const newDiscount = carriedDiscount(use, old.discount_fcfa, next.price, next.product_id);

  const pricing = exchangePricing({
    oldPriceFcfa: old.unit_price_fcfa,
    oldDiscountFcfa: old.discount_fcfa,
    oldCostFcfa: old.unit_cost_fcfa,
    newPriceFcfa: next.price,
    newDiscountFcfa: newDiscount,
    newCostFcfa: next.cost,
  });

  const stockDrops = await watchStock(tx, [next.id]);

  // Ancienne paire : de retour en stock. Nouvelle paire : vendue.
  await tx.execute(sql`UPDATE order_items SET state = 'exchanged' WHERE id = ${old.id}`);
  await tx.execute(sql`UPDATE product_sizes SET sold = GREATEST(0, sold - 1), updated_at = now() WHERE id = ${old.product_size_id}`);
  await tx.execute(sql`UPDATE products SET sold_count = GREATEST(0, sold_count - 1) WHERE id = ${old.product_id}`);
  await tx.execute(sql`UPDATE product_sizes SET sold = sold + 1, updated_at = now() WHERE id = ${next.id}`);
  await tx.execute(sql`UPDATE products SET sold_count = sold_count + 1 WHERE id = ${next.product_id}`);

  const created = await tx.execute<{ id: string }>(sql`
    INSERT INTO order_items
      (order_id, product_id, product_size_id, product_name, size_x10, unit_price_fcfa, unit_cost_fcfa,
       discount_fcfa, state, replaces_item_id, created_at)
    VALUES (${input.orderId}, ${next.product_id}, ${next.id}, ${next.name}, ${next.size_x10}, ${next.price}, ${next.cost},
            ${newDiscount}, 'sold', ${old.id}, clock_timestamp())
    RETURNING id`);
  const newItemId = created.rows[0].id;

  // Le total de la commande reste la somme des paires actives : sous-total, remise et total bougent ensemble.
  await tx.execute(sql`
    UPDATE orders SET subtotal_fcfa = subtotal_fcfa + ${next.price - old.unit_price_fcfa},
                      discount_fcfa = discount_fcfa + ${newDiscount - old.discount_fcfa},
                      total_fcfa = total_fcfa + ${pricing.diffFcfa}
    WHERE id = ${input.orderId}`);

  if (use && returned) {
    // L'utilisation retourne au code : le client (même numéro) pourra s'en servir pour un prochain achat.
    await tx.execute(sql`UPDATE promo_redemptions SET state = 'released', released_at = clock_timestamp() WHERE id = ${use.id}`);
  } else if (use && newDiscount > 0) {
    await tx.execute(sql`UPDATE promo_redemptions SET order_item_id = ${newItemId}, discount_fcfa = ${newDiscount} WHERE id = ${use.id}`);
  }

  const note = input.note?.trim() || null;
  await tx.insert(orderExchanges).values({
    orderId: input.orderId,
    oldItemId: old.id,
    newItemId,
    priceDiffFcfa: pricing.diffFcfa,
    note,
    createdBy: input.actorId,
  });
  if (pricing.revenueDeltaFcfa !== 0 || pricing.profitDeltaFcfa !== 0) {
    await tx.insert(ledgerEntries).values({
      kind: "exchange_adjustment",
      occurredAt: sql`clock_timestamp()`,
      revenueDeltaFcfa: pricing.revenueDeltaFcfa,
      profitDeltaFcfa: pricing.profitDeltaFcfa,
      orderId: input.orderId,
      note: `${old.product_name} → ${next.name}`,
      actorId: input.actorId,
    });
  }
  await tx.insert(orderEvents).values({
    orderId: input.orderId,
    type: "exchanged",
    actorId: input.actorId,
    data: {
      fromName: old.product_name,
      fromSizeX10: old.size_x10,
      toName: next.name,
      toSizeX10: next.size_x10,
      diffFcfa: pricing.diffFcfa,
      ...(newDiscount > 0 ? { promo: use?.code, discountFcfa: newDiscount } : {}),
      ...(returned ? { promoReturned: use?.code } : {}),
      ...(note ? { note } : {}),
    },
  });
  return { ok: true, diffFcfa: pricing.diffFcfa, stockAlerts: await stockDrops() };
}
