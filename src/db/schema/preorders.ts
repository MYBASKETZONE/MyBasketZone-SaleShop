import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { createdAt, tstz, updatedAt } from "./_helpers";
import { user } from "./auth";
import { products } from "./catalog";
import { campaignStatus } from "./enums";

export const preorderCampaigns = pgTable(
  "preorder_campaigns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    startsAt: tstz("starts_at").notNull(),
    /** Fin de campagne : plus de nouvelle réservation. Grâce de 12 h pour les réservations en cours. */
    endsAt: tstz("ends_at").notNull(),
    status: campaignStatus("status").notNull().default("draft"),
    /** Conditions de précommande à accepter avant de valider. */
    terms: text("terms"),
    /** Exception : par défaut, un code promo ne se cumule pas avec un prix de précommande (CdC §6.3). */
    allowPromo: boolean("allow_promo").notNull().default(false),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("preorder_campaigns_dates", sql`${t.endsAt} > ${t.startsAt}`),
    index("preorder_campaigns_status_idx").on(t.status, t.endsAt),
  ],
);

/**
 * Produit dans une campagne. Le prix de base barré côté client se lit sur
 * `products.sale_price_fcfa` ; `price_fcfa` est le prix de précommande.
 */
export const preorderCampaignProducts = pgTable(
  "preorder_campaign_products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => preorderCampaigns.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    priceFcfa: integer("price_fcfa").notNull(),
    /** Prix d'achat fournisseur pour cette campagne (les frais sont dans `cost_lines`). */
    purchasePriceFcfa: integer("purchase_price_fcfa").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("preorder_campaign_products_uq").on(t.campaignId, t.productId),
    check("preorder_campaign_products_price_pos", sql`${t.priceFcfa} > 0`),
    check(
      "preorder_campaign_products_purchase_nonneg",
      sql`${t.purchasePriceFcfa} >= 0`,
    ),
    index("preorder_campaign_products_product_idx").on(t.productId),
  ],
);

/** Quota par pointure (pointures cochées 36 → 50, par demi-pointure). */
export const preorderQuotas = pgTable(
  "preorder_quotas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignProductId: uuid("campaign_product_id")
      .notNull()
      .references(() => preorderCampaignProducts.id, { onDelete: "cascade" }),
    sizeX10: smallint("size_x10").notNull(),
    quota: integer("quota").notNull(),
    /** Paires reçues à l'arrivage (pointage). */
    received: integer("received").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("preorder_quotas_uq").on(t.campaignProductId, t.sizeX10),
    check(
      "preorder_quotas_size_valid",
      sql`${t.sizeX10} > 0 AND ${t.sizeX10} % 5 = 0`,
    ),
    check("preorder_quotas_quota_pos", sql`${t.quota} > 0`),
    check("preorder_quotas_received_nonneg", sql`${t.received} >= 0`),
  ],
);


/**
 * Frais prévus par paire pour UNE campagne (transport, douane…), ajoutés au prix d'achat de la campagne
 * pour le prix de revient. Table à part : les `cost_lines` d'un produit servent à sa vente normale et ne doivent
 * pas bouger parce qu'une campagne existe.
 */
export const preorderCampaignFees = pgTable(
  "preorder_campaign_fees",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => preorderCampaigns.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    amountFcfa: integer("amount_fcfa").notNull(),
  },
  (t) => [
    check("preorder_campaign_fees_amount_nonneg", sql`${t.amountFcfa} >= 0`),
    index("preorder_campaign_fees_campaign_idx").on(t.campaignId),
  ],
);
