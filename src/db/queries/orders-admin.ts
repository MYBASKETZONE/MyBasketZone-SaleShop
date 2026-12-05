import { sql } from "drizzle-orm";

import { getCatalog, getReservedBySize } from "@/db/queries/catalog";
import type { Db, TxClient } from "@/db/client";
import { sizeViews } from "@/lib/rules/catalog";
import type { StoredStatus } from "@/lib/rules/order-status";

export type OrderListRow = {
  id: string;
  reference: string;
  customerName: string;
  status: StoredStatus;
  interruptedReason: string | null;
  totalFcfa: number;
  /** ISO 8601 (les données passent au client). */
  createdAt: string;
  expiresAt: string;
  handedAt: string | null;
  phoneE164: string;
  contactVerified: boolean;
  pairs: number;
  /** Lien de la précommande : les précommandes viendront avec leur propre écran. */
  isPreorder: boolean;
};

const LIST_LIMIT = 300;

/** Les commandes les plus récentes d'abord (300 au plus : la liste se filtre dans l'écran). */
export async function listOrders(client: Db | TxClient): Promise<OrderListRow[]> {
  const r = await (client as Db).execute<{
    id: string;
    reference: string;
    first_name: string;
    last_name: string;
    status: StoredStatus;
    interrupted_reason: string | null;
    total: number;
    created_at: string;
    expires_at: string;
    handed_at: string | null;
    phone: string;
    verified: boolean;
    pairs: number;
    pre: boolean;
  }>(sql`
    SELECT o.id, o.reference, o.first_name, o.last_name, o.status, o.interrupted_reason,
           o.total_fcfa AS total, o.created_at, o.expires_at, o.handed_at,
           c.phone_e164 AS phone, (o.contact_verified_at IS NOT NULL) AS verified,
           (SELECT count(*)::int FROM order_items oi WHERE oi.order_id = o.id AND oi.state <> 'exchanged') AS pairs,
           EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND oi.quota_id IS NOT NULL) AS pre
    FROM orders o JOIN customers c ON c.id = o.customer_id
    ORDER BY o.created_at DESC
    LIMIT ${LIST_LIMIT}`);
  return r.rows.map((o) => ({
    id: o.id,
    reference: o.reference,
    customerName: `${o.first_name} ${o.last_name}`,
    status: o.status,
    interruptedReason: o.interrupted_reason,
    totalFcfa: o.total,
    createdAt: new Date(o.created_at).toISOString(),
    expiresAt: new Date(o.expires_at).toISOString(),
    handedAt: o.handed_at ? new Date(o.handed_at).toISOString() : null,
    phoneE164: o.phone,
    contactVerified: o.verified,
    pairs: o.pairs,
    isPreorder: o.pre,
  }));
}

export type OrderDetailItem = {
  id: string;
  productId: string;
  /** Null pour une paire de précommande. */
  productSizeId: string | null;
  /** Précommande : le quota réservé. */
  quotaId: string | null;
  /** La paire que celle-ci remplace (échange). */
  replacesItemId: string | null;
  productName: string;
  brand: string | null;
  sizeX10: number;
  unitPriceFcfa: number;
  discountFcfa: number;
  unitCostFcfa: number;
  state: string;
  imageUrl: string | null;
};

export type OrderEventRow = {
  id: string;
  type: string;
  actorName: string | null;
  createdAt: string;
  data: Record<string, unknown> | null;
};

export type OrderDetail = {
  id: string;
  reference: string;
  trackingToken: string;
  status: StoredStatus;
  interruptedReason: string | null;
  firstName: string;
  lastName: string;
  phoneE164: string;
  reservedAt: string;
  expiresAt: string;
  paidAt: string | null;
  supplierOrderedAt: string | null;
  arrivedAt: string | null;
  handedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  contactVerifiedAt: string | null;
  contactVerifiedByName: string | null;
  subtotalFcfa: number;
  discountFcfa: number;
  totalFcfa: number;
  items: OrderDetailItem[];
  events: OrderEventRow[];
  cancellation: { reason: string; note: string | null; refundFcfa: number } | null;
  /** Somme des écarts de prix des échanges (positif = le client a payé plus) ; 0 sans échange. */
  exchangeDiffFcfa: number;
  exchangeCount: number;
  /** Une paire au moins vient d'un quota de précommande. */
  isPreorder: boolean;
  campaign: { name: string; endsAt: string } | null;
  /** Code promo de la commande et paire sur laquelle il porte. */
  promo: { itemId: string; code: string; type: "fixed" | "percent"; value: number; productIds: string[] } | null;
};

const iso = (d: string | null) => (d ? new Date(d).toISOString() : null);

export async function getOrderDetail(client: Db | TxClient, id: string): Promise<OrderDetail | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const db = client as Db;
  const head = (
    await db.execute<{
      id: string; reference: string; tracking_token: string; status: StoredStatus; interrupted_reason: string | null;
      first_name: string; last_name: string; phone: string;
      reserved_at: string; expires_at: string; paid_at: string | null; supplier_ordered_at: string | null; arrived_at: string | null; handed_at: string | null; delivered_at: string | null;
      cancelled_at: string | null; contact_verified_at: string | null; verified_by: string | null;
      subtotal: number; discount: number; total: number;
      c_reason: string | null; c_note: string | null; c_refund: number | null; pre: boolean; campaign_name: string | null; campaign_ends_at: string | null;
    }>(sql`
      SELECT o.id, o.reference, o.tracking_token, o.status, o.interrupted_reason, o.first_name, o.last_name,
             c.phone_e164 AS phone, o.reserved_at, o.expires_at, o.paid_at, o.supplier_ordered_at, o.arrived_at, o.handed_at, o.delivered_at,
             o.cancelled_at, o.contact_verified_at, u.name AS verified_by,
             o.subtotal_fcfa AS subtotal, o.discount_fcfa AS discount, o.total_fcfa AS total,
             oc.reason AS c_reason, oc.note AS c_note, oc.refund_fcfa AS c_refund,
             (SELECT pc.name FROM order_items oi2 JOIN preorder_quotas q ON q.id = oi2.quota_id
              JOIN preorder_campaign_products cp ON cp.id = q.campaign_product_id JOIN preorder_campaigns pc ON pc.id = cp.campaign_id
              WHERE oi2.order_id = o.id LIMIT 1) AS campaign_name,
           (SELECT pc.ends_at FROM order_items oi2 JOIN preorder_quotas q ON q.id = oi2.quota_id
              JOIN preorder_campaign_products cp ON cp.id = q.campaign_product_id JOIN preorder_campaigns pc ON pc.id = cp.campaign_id
              WHERE oi2.order_id = o.id LIMIT 1) AS campaign_ends_at,
             EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND oi.quota_id IS NOT NULL) AS pre
      FROM orders o
      JOIN customers c ON c.id = o.customer_id
      LEFT JOIN "user" u ON u.id = o.contact_verified_by
      LEFT JOIN order_cancellations oc ON oc.order_id = o.id
      WHERE o.id = ${id}`)
  ).rows[0];
  if (!head) return null;

  const [items, events, exchanges, promos] = await Promise.all([
    db.execute<{
      id: string; product_id: string; product_size_id: string | null; quota_id: string | null; replaces_item_id: string | null;
      product_name: string; brand: string | null; size_x10: number; unit_price: number;
      discount: number; unit_cost: number; state: string; image_url: string | null;
    }>(sql`
      SELECT oi.id, oi.product_id, oi.product_size_id, oi.quota_id, oi.replaces_item_id, oi.product_name, b.name AS brand, oi.size_x10, oi.unit_price_fcfa AS unit_price,
             oi.discount_fcfa AS discount, oi.unit_cost_fcfa AS unit_cost, oi.state,
             (SELECT pi.url FROM product_images pi WHERE pi.product_id = oi.product_id ORDER BY pi.position LIMIT 1) AS image_url
      FROM order_items oi
      JOIN products p ON p.id = oi.product_id
      JOIN brands b ON b.id = p.brand_id
      WHERE oi.order_id = ${id}
      ORDER BY oi.created_at, oi.id`),
    db.execute<{ id: string; type: string; actor: string | null; created_at: string; data: Record<string, unknown> | null }>(sql`
      SELECT e.id, e.type, u.name AS actor, e.created_at, e.data
      FROM order_events e LEFT JOIN "user" u ON u.id = e.actor_id
      WHERE e.order_id = ${id}
      ORDER BY e.created_at, e.id`),
    db.execute<{ n: number; diff: number }>(sql`
      SELECT count(*)::int AS n, COALESCE(sum(price_diff_fcfa), 0)::int AS diff FROM order_exchanges WHERE order_id = ${id}`),
    db.execute<{ item_id: string; code: string; type: "fixed" | "percent"; value: number; product_ids: string[] | null }>(sql`
      SELECT r.order_item_id AS item_id, p.code, p.type, p.value,
             (SELECT array_agg(cp.product_id::text) FROM promo_code_products cp WHERE cp.code_id = p.id) AS product_ids
      FROM promo_redemptions r JOIN promo_codes p ON p.id = r.code_id
      WHERE r.order_id = ${id} AND r.state <> 'released' LIMIT 1`),
  ]);

  return {
    id: head.id,
    reference: head.reference,
    trackingToken: head.tracking_token,
    status: head.status,
    interruptedReason: head.interrupted_reason,
    firstName: head.first_name,
    lastName: head.last_name,
    phoneE164: head.phone,
    reservedAt: new Date(head.reserved_at).toISOString(),
    expiresAt: new Date(head.expires_at).toISOString(),
    paidAt: iso(head.paid_at),
    supplierOrderedAt: iso(head.supplier_ordered_at),
    arrivedAt: iso(head.arrived_at),
    handedAt: iso(head.handed_at),
    deliveredAt: iso(head.delivered_at),
    cancelledAt: iso(head.cancelled_at),
    contactVerifiedAt: iso(head.contact_verified_at),
    contactVerifiedByName: head.verified_by,
    subtotalFcfa: head.subtotal,
    discountFcfa: head.discount,
    totalFcfa: head.total,
    items: items.rows.map((i) => ({
      id: i.id,
      productId: i.product_id,
      productSizeId: i.product_size_id,
      quotaId: i.quota_id,
      replacesItemId: i.replaces_item_id,
      productName: i.product_name,
      brand: i.brand,
      sizeX10: i.size_x10,
      unitPriceFcfa: i.unit_price,
      discountFcfa: i.discount,
      unitCostFcfa: i.unit_cost,
      state: i.state,
      imageUrl: i.image_url,
    })),
    events: events.rows.map((e) => ({ id: e.id, type: e.type, actorName: e.actor, createdAt: new Date(e.created_at).toISOString(), data: e.data })),
    isPreorder: head.pre,
    campaign: head.campaign_name ? { name: head.campaign_name, endsAt: new Date(head.campaign_ends_at!).toISOString() } : null,
    promo: promos.rows[0] ? { itemId: promos.rows[0].item_id, code: promos.rows[0].code, type: promos.rows[0].type, value: promos.rows[0].value, productIds: promos.rows[0].product_ids ?? [] } : null,
    exchangeCount: exchanges.rows[0]?.n ?? 0,
    exchangeDiffFcfa: exchanges.rows[0]?.diff ?? 0,
    cancellation: head.c_reason ? { reason: head.c_reason, note: head.c_note, refundFcfa: head.c_refund ?? 0 } : null,
  };
}

export type ExchangeProduct = {
  id: string;
  name: string;
  brand: string;
  priceFcfa: number;
  sizes: { id: string; label: string; sizeX10: number; available: number }[];
};

/**
 * Modèles et pointures proposables dans un échange : produits visibles, stock disponible en direct
 * (catalogue en cache + réservations lues à l'instant). La transaction d'échange revérifie tout sous verrou.
 */
export async function getExchangeOptions(): Promise<ExchangeProduct[]> {
  const [catalog, reserved] = await Promise.all([getCatalog(), getReservedBySize()]);
  return catalog.products
    .map((p) => ({
      id: p.id,
      name: p.name,
      brand: p.brand,
      priceFcfa: p.priceFcfa,
      sizes: sizeViews(p, reserved, catalog.lowStockThreshold).map((v) => ({ id: v.id, label: v.label, sizeX10: v.sizeX10, available: v.available })),
    }))
    .sort((a, b) => `${a.brand} ${a.name}`.localeCompare(`${b.brand} ${b.name}`, "fr"));
}
