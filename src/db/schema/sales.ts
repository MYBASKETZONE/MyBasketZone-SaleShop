import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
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
import { ledgerKind, saleChannel } from "./enums";
import { orders } from "./orders";

/** Vente conclue hors plateforme. Une saisie = une paire. Jamais supprimée. */
export const offplatformSales = pgTable(
  "offplatform_sales",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    channel: saleChannel("channel").notNull(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    productSizeId: uuid("product_size_id")
      .notNull()
      .references(() => productSizes.id),
    productName: text("product_name").notNull(),
    sizeX10: smallint("size_x10").notNull(),
    pricePaidFcfa: integer("price_paid_fcfa").notNull(),
    unitCostFcfa: integer("unit_cost_fcfa").notNull(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      "offplatform_sales_amounts",
      sql`${t.pricePaidFcfa} >= 0 AND ${t.unitCostFcfa} >= 0`,
    ),
    // Détection de doublon probable (même numéro, même produit, même jour).
    index("offplatform_sales_duplicate_idx").on(
      t.customerId,
      t.productSizeId,
      t.createdAt,
    ),
    index("offplatform_sales_created_idx").on(t.createdAt),
  ],
);

/**
 * Annulation d'une vente hors plateforme. La vente n'est jamais modifiée ni supprimée (ajout seul) :
 * l'annulation est une ligne à part, la paire retourne en stock et une écriture inverse est ajoutée au journal.
 * L'unicité sur `sale_id` empêche d'annuler deux fois la même vente.
 */
export const offplatformSaleVoids = pgTable(
  "offplatform_sale_voids",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    saleId: uuid("sale_id")
      .notNull()
      .references(() => offplatformSales.id),
    note: text("note").notNull(),
    voidedBy: text("voided_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("offplatform_sale_voids_sale_uq").on(t.saleId),
    check("offplatform_sale_voids_has_note", sql`length(trim(${t.note})) > 0`),
  ],
);

/** Frais payés par la boutique : ils réduisent uniquement le bénéfice. */
export const offplatformSaleFees = pgTable(
  "offplatform_sale_fees",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    saleId: uuid("sale_id")
      .notNull()
      .references(() => offplatformSales.id),
    label: text("label").notNull(),
    amountFcfa: integer("amount_fcfa").notNull(),
  },
  (t) => [
    check("offplatform_sale_fees_amount_nonneg", sql`${t.amountFcfa} >= 0`),
    index("offplatform_sale_fees_sale_idx").on(t.saleId),
  ],
);

/**
 * Journal financier append-only (trigger en migration) : source des rapports.
 * On ne corrige jamais une écriture, on en ajoute une inverse.
 * Les deltas sont signés ; un remboursement est daté du jour de l'annulation.
 */
export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: ledgerKind("kind").notNull(),
    occurredAt: tstz("occurred_at").notNull().defaultNow(),
    revenueDeltaFcfa: integer("revenue_delta_fcfa").notNull(),
    profitDeltaFcfa: integer("profit_delta_fcfa").notNull(),
    orderId: uuid("order_id").references(() => orders.id),
    offplatformSaleId: uuid("offplatform_sale_id").references(
      () => offplatformSales.id,
    ),
    /** Motif : obligatoire pour une correction financière. */
    note: text("note"),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      "ledger_entries_single_source",
      sql`NOT (${t.orderId} IS NOT NULL AND ${t.offplatformSaleId} IS NOT NULL)`,
    ),
    check(
      "ledger_entries_correction_has_note",
      sql`${t.kind} <> 'correction' OR length(trim(coalesce(${t.note}, ''))) > 0`,
    ),
    index("ledger_entries_occurred_idx").on(t.occurredAt),
    index("ledger_entries_order_idx").on(t.orderId),
  ],
);
