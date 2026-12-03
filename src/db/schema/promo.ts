import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { createdAt, tstz } from "./_helpers";
import { user } from "./auth";
import { products } from "./catalog";
import { customers } from "./customers";
import { promoType, redemptionState } from "./enums";
import { orderItems, orders } from "./orders";

export const promoCodes = pgTable(
  "promo_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    code: text("code").notNull().unique(),
    type: promoType("type").notNull(),
    /** FCFA si `fixed`, 1–100 si `percent`. */
    value: integer("value").notNull(),
    startsAt: tstz("starts_at"),
    endsAt: tstz("ends_at"),
    /** Null = illimité. */
    maxUses: integer("max_uses"),
    /** Activé par défaut (decisions.md §7). */
    oneUsePerPhone: boolean("one_use_per_phone").notNull().default(true),
    /** Autorisation exceptionnelle sur une campagne de précommande. */
    allowOnPreorder: boolean("allow_on_preorder").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    check("promo_codes_code_upper", sql`${t.code} = upper(${t.code})`),
    check(
      "promo_codes_value_valid",
      sql`${t.value} > 0 AND (${t.type} <> 'percent' OR ${t.value} <= 100)`,
    ),
    check("promo_codes_max_uses_pos", sql`${t.maxUses} IS NULL OR ${t.maxUses} > 0`),
    check(
      "promo_codes_dates",
      sql`${t.startsAt} IS NULL OR ${t.endsAt} IS NULL OR ${t.endsAt} > ${t.startsAt}`,
    ),
  ],
);

/** Aucune ligne pour un code = valable sur tous les produits. */
export const promoCodeProducts = pgTable(
  "promo_code_products",
  {
    codeId: uuid("code_id")
      .notNull()
      .references(() => promoCodes.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
  },
  (t) => [primaryKey({ columns: [t.codeId, t.productId] })],
);

/** Une utilisation, réservée avec la commande et rendue si elle est interrompue. */
export const promoRedemptions = pgTable(
  "promo_redemptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    codeId: uuid("code_id")
      .notNull()
      .references(() => promoCodes.id),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    orderItemId: uuid("order_item_id")
      .notNull()
      .references(() => orderItems.id),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    discountFcfa: integer("discount_fcfa").notNull(),
    /** Copie de `promo_codes.one_use_per_phone` au moment de la commande. */
    limitPerPhone: boolean("limit_per_phone").notNull(),
    state: redemptionState("state").notNull().default("reserved"),
    createdAt: createdAt(),
    consumedAt: tstz("consumed_at"),
    releasedAt: tstz("released_at"),
  },
  (t) => [
    uniqueIndex("promo_redemptions_order_uq").on(t.orderId),
    check("promo_redemptions_discount_pos", sql`${t.discountFcfa} > 0`),
    // 1 utilisation par numéro et par code (tant qu'elle n'est pas rendue).
    uniqueIndex("promo_redemptions_one_per_phone_uq")
      .on(t.codeId, t.customerId)
      .where(sql`${t.limitPerPhone} AND ${t.state} <> 'released'`),
    index("promo_redemptions_code_state_idx").on(t.codeId, t.state),
  ],
);
