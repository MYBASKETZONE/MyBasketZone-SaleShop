import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  index,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";

import { createdAt, tstz } from "./_helpers";
import { productSizes } from "./catalog";
import { promoCodes } from "./promo";
import { preorderQuotas } from "./preorders";

/**
 * Panier côté serveur, lié à un identifiant anonyme (cookie httpOnly).
 * On ne stocke que le hash du jeton. Le panier ne réserve rien : la réservation
 * a lieu à la validation de la commande. Limite de 3 paires : lib/rules + settings.
 */
export const carts = pgTable(
  "carts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    promoCodeId: uuid("promo_code_id").references(() => promoCodes.id),
    /** Paire du panier sur laquelle le code s'applique. */
    promoCartItemId: uuid("promo_cart_item_id").references(
      (): AnyPgColumn => cartItems.id,
      { onDelete: "set null" },
    ),
    lastSeenAt: tstz("last_seen_at").notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [index("carts_last_seen_idx").on(t.lastSeenAt)],
);

/** Une ligne = une paire. */
export const cartItems = pgTable(
  "cart_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    productSizeId: uuid("product_size_id").references(() => productSizes.id, {
      onDelete: "cascade",
    }),
    quotaId: uuid("quota_id").references(() => preorderQuotas.id, {
      onDelete: "cascade",
    }),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      "cart_items_one_source",
      sql`(${t.productSizeId} IS NOT NULL)::int + (${t.quotaId} IS NOT NULL)::int = 1`,
    ),
    index("cart_items_cart_idx").on(t.cartId),
  ],
);
