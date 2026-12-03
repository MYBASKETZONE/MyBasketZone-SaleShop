import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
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
import { stockMovementReason } from "./enums";

export const brands = pgTable("brands", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  createdAt: createdAt(),
});

export const categories = pgTable("categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  createdAt: createdAt(),
});

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    brandId: uuid("brand_id")
      .notNull()
      .references(() => brands.id),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id),
    description: text("description"),
    /** Prix de vente classique, en FCFA. */
    salePriceFcfa: integer("sale_price_fcfa").notNull(),
    /** Prix d'achat, en FCFA. Prix de revient = achat + somme des `cost_lines`. */
    purchasePriceFcfa: integer("purchase_price_fcfa").notNull(),
    /** Masqué = invisible côté client, toujours compté au back-office. */
    isHidden: boolean("is_hidden").notNull().default(true),
    /** « Supprimer » = archiver (des commandes référencent le produit). */
    archivedAt: tstz("archived_at"),
    duplicatedFromId: uuid("duplicated_from_id").references(
      (): AnyPgColumn => products.id,
    ),
    /** Paires vendues (tri par popularité), incrémenté au paiement. */
    soldCount: integer("sold_count").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("products_sale_price_pos", sql`${t.salePriceFcfa} > 0`),
    check("products_purchase_price_nonneg", sql`${t.purchasePriceFcfa} >= 0`),
    check("products_sold_count_nonneg", sql`${t.soldCount} >= 0`),
    index("products_visibility_idx").on(t.isHidden, t.archivedAt),
    index("products_brand_idx").on(t.brandId),
    index("products_category_idx").on(t.categoryId),
    index("products_price_idx").on(t.salePriceFcfa),
    // Recherche par nom : nécessite l'extension pg_trgm (migration personnalisée).
    index("products_name_trgm_idx").using("gin", sql`${t.name} gin_trgm_ops`),
  ],
);

export const productImages = pgTable(
  "product_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    publicId: text("public_id").notNull(),
    /** Angle de la photo (Profil, Face, Dessus…). Libre, vide possible. */
    label: text("label"),
    position: smallint("position").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("product_images_position_uq").on(t.productId, t.position),
  ],
);

/**
 * Une ligne = une pointure PROPOSÉE (cochée). Pas de ligne = pointure non proposée.
 * `size_x10` : 405 = pointure 40,5. La borne max (50 ou 51) est validée dans lib/rules.
 * Stock disponible = stock − sold − réservations encore valides (calculé en direct).
 */
export const productSizes = pgTable(
  "product_sizes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    sizeX10: smallint("size_x10").notNull(),
    /** Total de paires entrées en stock pour cette pointure. */
    stock: integer("stock").notNull().default(0),
    /** Paires vendues (payées) et non rendues. */
    sold: integer("sold").notNull().default(0),
    /** Décochée = retirée de la vente, sans effacer l'historique (paires déjà vendues). */
    offered: boolean("offered").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("product_sizes_product_size_uq").on(t.productId, t.sizeX10),
    check(
      "product_sizes_size_valid",
      sql`${t.sizeX10} > 0 AND ${t.sizeX10} % 5 = 0`,
    ),
    check("product_sizes_stock_nonneg", sql`${t.stock} >= 0`),
    check(
      "product_sizes_sold_valid",
      sql`${t.sold} >= 0 AND ${t.sold} <= ${t.stock}`,
    ),
  ],
);

/** Journal des entrées/sorties manuelles de stock (append-only, trigger en migration). */
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productSizeId: uuid("product_size_id")
      .notNull()
      .references(() => productSizes.id),
    delta: integer("delta").notNull(),
    reason: stockMovementReason("reason").notNull(),
    note: text("note"),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    check("stock_movements_delta_nonzero", sql`${t.delta} <> 0`),
    index("stock_movements_size_idx").on(t.productSizeId, t.createdAt),
  ],
);

/**
 * Import initial, utilisable une seule fois : la ligne unique (id = 1) fait office de verrou.
 * Un second import échoue sur la clé primaire / le CHECK, même en cas de requêtes simultanées.
 */
export const importRuns = pgTable(
  "import_runs",
  {
    id: smallint("id").primaryKey().default(1),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    fileName: text("file_name").notNull(),
    productsCount: integer("products_count").notNull(),
    pairsCount: integer("pairs_count").notNull(),
    createdAt: createdAt(),
  },
  (t) => [check("import_runs_singleton", sql`${t.id} = 1`)],
);
