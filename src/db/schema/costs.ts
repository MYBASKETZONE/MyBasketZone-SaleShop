import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";

import { createdAt } from "./_helpers";
import { products } from "./catalog";
import { preorderCampaignProducts } from "./preorders";

/**
 * Frais annexes (transport fournisseur, acheminement au Bénin, frais de boutique…).
 * Rattachés soit à un produit, soit à un produit de campagne.
 */
export const costLines = pgTable(
  "cost_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id").references(() => products.id, {
      onDelete: "cascade",
    }),
    campaignProductId: uuid("campaign_product_id").references(
      () => preorderCampaignProducts.id,
      { onDelete: "cascade" },
    ),
    label: text("label").notNull(),
    amountFcfa: integer("amount_fcfa").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      "cost_lines_one_owner",
      sql`(${t.productId} IS NOT NULL)::int + (${t.campaignProductId} IS NOT NULL)::int = 1`,
    ),
    check("cost_lines_amount_nonneg", sql`${t.amountFcfa} >= 0`),
    index("cost_lines_product_idx").on(t.productId),
    index("cost_lines_campaign_product_idx").on(t.campaignProductId),
  ],
);
