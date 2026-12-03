import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { createdAt, tstz } from "./_helpers";
import { user } from "./auth";
import { productSizes, products } from "./catalog";
import { customers } from "./customers";
import {
  cancellationReason,
  interruptedReason,
  orderItemState,
  orderStatus,
} from "./enums";
import { preorderQuotas } from "./preorders";

/**
 * Commande. Montants en FCFA (entiers). `reference` et `tracking_token` sont aléatoires.
 * « Interrompue » est calculée à l'affichage (status = pending_payment ET expires_at passé) ;
 * le cron ne fait que l'enregistrer.
 */
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reference: text("reference").notNull().unique(),
    trackingToken: text("tracking_token").notNull().unique(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    // Instantané saisi au formulaire (le numéro vit sur `customers`).
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    /** Identifiant anonyme du cookie (limite : 3 commandes / appareil / 24 h). */
    deviceId: uuid("device_id").notNull(),
    ipHash: text("ip_hash"),
    status: orderStatus("status").notNull().default("pending_payment"),
    interruptedReason: interruptedReason("interrupted_reason"),
    reservedAt: tstz("reserved_at").notNull().defaultNow(),
    expiresAt: tstz("expires_at").notNull(),
    subtotalFcfa: integer("subtotal_fcfa").notNull(),
    discountFcfa: integer("discount_fcfa").notNull().default(0),
    totalFcfa: integer("total_fcfa").notNull(),
    contactVerifiedAt: tstz("contact_verified_at"),
    contactVerifiedBy: text("contact_verified_by").references(() => user.id),
    paidAt: tstz("paid_at"),
    /** Précommande : commande passée au fournisseur / paire arrivée en boutique. */
    supplierOrderedAt: tstz("supplier_ordered_at"),
    arrivedAt: tstz("arrived_at"),
    paidBy: text("paid_by").references(() => user.id),
    handedAt: tstz("handed_at"),
    deliveredAt: tstz("delivered_at"),
    /** Null si la réception a été confirmée par le client lui-même. */
    deliveredBy: text("delivered_by").references(() => user.id),
    interruptedAt: tstz("interrupted_at"),
    cancelledAt: tstz("cancelled_at"),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      "orders_amounts_valid",
      sql`${t.subtotalFcfa} > 0 AND ${t.discountFcfa} >= 0 AND ${t.discountFcfa} <= ${t.subtotalFcfa} AND ${t.totalFcfa} = ${t.subtotalFcfa} - ${t.discountFcfa}`,
    ),
    check("orders_expiry_after_reservation", sql`${t.expiresAt} > ${t.reservedAt}`),
    check(
      "orders_paid_has_date",
      sql`${t.status}::text NOT IN ('paid','ordered_from_supplier','arrived','handed_to_courier','delivered') OR ${t.paidAt} IS NOT NULL`,
    ),
    check(
      "orders_interrupted_has_reason",
      sql`(${t.status} = 'interrupted') = (${t.interruptedReason} IS NOT NULL)`,
    ),
    index("orders_status_expires_idx").on(t.status, t.expiresAt),
    index("orders_customer_idx").on(t.customerId),
    index("orders_device_idx").on(t.deviceId, t.createdAt),
    index("orders_created_idx").on(t.createdAt),
    index("orders_handed_idx")
      .on(t.handedAt)
      .where(sql`${t.status} = 'handed_to_courier'`),
  ],
);

/** Une ligne = une paire. Instantanés du nom, de la pointure, du prix et du prix de revient. */
export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    /** Vente classique : la pointure réservée. Exclusif avec `quotaId`. */
    productSizeId: uuid("product_size_id").references(() => productSizes.id),
    /** Précommande : le quota réservé. */
    quotaId: uuid("quota_id").references(() => preorderQuotas.id),
    productName: text("product_name").notNull(),
    sizeX10: smallint("size_x10").notNull(),
    unitPriceFcfa: integer("unit_price_fcfa").notNull(),
    /** Prix de revient figé à la commande (achat + frais annexes). */
    unitCostFcfa: integer("unit_cost_fcfa").notNull(),
    discountFcfa: integer("discount_fcfa").notNull().default(0),
    state: orderItemState("state").notNull().default("reserved"),
    /** Précommande : date à laquelle cette paire a été pointée à l'arrivage (null tant qu'elle n'est pas arrivée). */
    receivedAt: tstz("received_at"),
    releasedAt: tstz("released_at"),
    releasedBy: text("released_by").references(() => user.id),
    /** Ligne remplacée par un échange. */
    replacesItemId: uuid("replaces_item_id").references(
      (): AnyPgColumn => orderItems.id,
    ),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      "order_items_one_source",
      sql`(${t.productSizeId} IS NOT NULL)::int + (${t.quotaId} IS NOT NULL)::int = 1`,
    ),
    check(
      "order_items_amounts_valid",
      sql`${t.unitPriceFcfa} > 0 AND ${t.unitCostFcfa} >= 0 AND ${t.discountFcfa} >= 0 AND ${t.discountFcfa} <= ${t.unitPriceFcfa}`,
    ),
    index("order_items_order_idx").on(t.orderId),
    index("order_items_product_idx").on(t.productId),
    // Calcul de disponibilité en direct.
    index("order_items_size_active_idx")
      .on(t.productSizeId)
      .where(sql`${t.state} IN ('reserved','sold')`),
    index("order_items_quota_active_idx")
      .on(t.quotaId)
      .where(sql`${t.state} IN ('reserved','sold')`),
  ],
);

/** Historique chronologique d'une commande (append-only, trigger en migration). */
export const orderEvents = pgTable(
  "order_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    type: text("type").notNull(),
    /** Null pour une action du client ou du système (cron). */
    actorId: text("actor_id").references(() => user.id),
    data: jsonb("data").$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index("order_events_order_idx").on(t.orderId, t.createdAt)],
);

export const orderCancellations = pgTable(
  "order_cancellations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    reason: cancellationReason("reason").notNull(),
    note: text("note"),
    /** De 0 au total payé (vérifié dans la transaction : dépend de `orders.total_fcfa`). */
    refundFcfa: integer("refund_fcfa").notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("order_cancellations_order_uq").on(t.orderId),
    check("order_cancellations_refund_nonneg", sql`${t.refundFcfa} >= 0`),
  ],
);

export const orderExchanges = pgTable(
  "order_exchanges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    oldItemId: uuid("old_item_id")
      .notNull()
      .references(() => orderItems.id),
    newItemId: uuid("new_item_id")
      .notNull()
      .references(() => orderItems.id),
    /** Écart de prix signé (positif = le client paie plus). */
    priceDiffFcfa: integer("price_diff_fcfa").notNull(),
    note: text("note"),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [index("order_exchanges_order_idx").on(t.orderId)],
);
