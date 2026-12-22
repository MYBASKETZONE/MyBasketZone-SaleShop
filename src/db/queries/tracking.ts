import { sql } from "drizzle-orm";

import { type Db, getDb, type TxClient } from "@/db/client";
import type { StoredStatus } from "@/lib/rules/order-status";

/** Jeton de suivi valide : 43 caractères base64url (32 octets aléatoires). */
export const TRACKING_TOKEN = /^[A-Za-z0-9_-]{43}$/;

export type TrackedItem = {
  id: string;
  productSizeId: string | null;
  /** Précommande : le quota réservé. */
  quotaId: string | null;
  productName: string;
  brand: string | null;
  slug: string | null;
  sizeX10: number;
  unitPriceFcfa: number;
  discountFcfa: number;
  imageUrl: string | null;
  state: string;
};

export type TrackedOrder = {
  id: string;
  reference: string;
  status: StoredStatus;
  firstName: string;
  lastName: string;
  phoneE164: string;
  reservedAt: Date;
  expiresAt: Date;
  paidAt: Date | null;
  supplierOrderedAt: Date | null;
  arrivedAt: Date | null;
  /** Une paire au moins vient d'un quota de précommande : la frise ajoute fournisseur et arrivée. */
  isPreorder: boolean;
  campaign: { name: string; endsAt: Date } | null;
  handedAt: Date | null;
  deliveredAt: Date | null;
  cancelledAt: Date | null;
  subtotalFcfa: number;
  discountFcfa: number;
  totalFcfa: number;
  refundFcfa: number | null;
  items: TrackedItem[];
};

/**
 * Commande retrouvée par son lien de suivi. Le numéro n'est renvoyé que pour être MASQUÉ à l'affichage,
 * l'adresse de livraison n'existe pas dans l'application (CdC §4.4). Jamais en cache : le statut change.
 */
export async function getTrackedOrder(token: string, client: Db | TxClient = getDb()): Promise<TrackedOrder | null> {
  if (!TRACKING_TOKEN.test(token)) return null;
  // Même interface `execute` sur les deux clients (HTTP ou transaction) : permet de tester dans une transaction annulée.
  const db = client as Db;
  const orderRows = await db.execute<{
    id: string;
    reference: string;
    status: StoredStatus;
    first_name: string;
    last_name: string;
    phone: string;
    reserved_at: string;
    expires_at: string;
    paid_at: string | null;
    supplier_ordered_at: string | null;
    arrived_at: string | null;
    pre: boolean;
    campaign_name: string | null;
    campaign_ends_at: string | null;
    handed_at: string | null;
    delivered_at: string | null;
    cancelled_at: string | null;
    subtotal: number;
    discount: number;
    total: number;
    refund: number | null;
  }>(sql`
    SELECT o.id, o.reference, o.status, o.first_name, o.last_name, c.phone_e164 AS phone,
           o.reserved_at, o.expires_at, o.paid_at, o.supplier_ordered_at, o.arrived_at, o.handed_at, o.delivered_at, o.cancelled_at,
           EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND oi.quota_id IS NOT NULL) AS pre,
           (SELECT pc.name FROM order_items oi2 JOIN preorder_quotas q ON q.id = oi2.quota_id
              JOIN preorder_campaign_products cp ON cp.id = q.campaign_product_id JOIN preorder_campaigns pc ON pc.id = cp.campaign_id
              WHERE oi2.order_id = o.id LIMIT 1) AS campaign_name,
           (SELECT pc.ends_at FROM order_items oi2 JOIN preorder_quotas q ON q.id = oi2.quota_id
              JOIN preorder_campaign_products cp ON cp.id = q.campaign_product_id JOIN preorder_campaigns pc ON pc.id = cp.campaign_id
              WHERE oi2.order_id = o.id LIMIT 1) AS campaign_ends_at,
           o.subtotal_fcfa AS subtotal, o.discount_fcfa AS discount, o.total_fcfa AS total,
           oc.refund_fcfa AS refund
    FROM orders o
    JOIN customers c ON c.id = o.customer_id
    LEFT JOIN order_cancellations oc ON oc.order_id = o.id
    WHERE o.tracking_token = ${token}`);
  const o = orderRows.rows[0];
  if (!o) return null;

  const itemRows = await db.execute<{
    id: string;
    product_size_id: string | null;
    quota_id: string | null;
    product_name: string;
    brand: string | null;
    slug: string | null;
    size_x10: number;
    unit_price: number;
    discount: number;
    image_url: string | null;
    state: string;
  }>(sql`
    SELECT oi.id, oi.product_size_id, oi.quota_id, oi.product_name, b.name AS brand, p.slug, oi.size_x10,
           oi.unit_price_fcfa AS unit_price, oi.discount_fcfa AS discount, oi.state,
           (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.position LIMIT 1) AS image_url
    FROM order_items oi
    JOIN products p ON p.id = oi.product_id
    JOIN brands b ON b.id = p.brand_id
    WHERE oi.order_id = ${o.id} AND oi.state <> 'exchanged'
    ORDER BY oi.created_at, oi.id`);

  return {
    id: o.id,
    reference: o.reference,
    status: o.status,
    firstName: o.first_name,
    lastName: o.last_name,
    phoneE164: o.phone,
    reservedAt: new Date(o.reserved_at),
    expiresAt: new Date(o.expires_at),
    paidAt: o.paid_at ? new Date(o.paid_at) : null,
    supplierOrderedAt: o.supplier_ordered_at ? new Date(o.supplier_ordered_at) : null,
    arrivedAt: o.arrived_at ? new Date(o.arrived_at) : null,
    isPreorder: o.pre,
    campaign: o.campaign_name ? { name: o.campaign_name, endsAt: new Date(o.campaign_ends_at!) } : null,
    handedAt: o.handed_at ? new Date(o.handed_at) : null,
    deliveredAt: o.delivered_at ? new Date(o.delivered_at) : null,
    cancelledAt: o.cancelled_at ? new Date(o.cancelled_at) : null,
    subtotalFcfa: o.subtotal,
    discountFcfa: o.discount,
    totalFcfa: o.total,
    refundFcfa: o.refund,
    items: itemRows.rows.map((r) => ({
      id: r.id,
      productSizeId: r.product_size_id,
      quotaId: r.quota_id,
      productName: r.product_name,
      brand: r.brand,
      slug: r.slug,
      sizeX10: r.size_x10,
      unitPriceFcfa: r.unit_price,
      discountFcfa: r.discount,
      imageUrl: r.image_url,
      state: r.state,
    })),
  };
}
