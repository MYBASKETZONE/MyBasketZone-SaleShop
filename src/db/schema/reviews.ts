import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { createdAt, tstz } from "./_helpers";
import { user } from "./auth";
import { fitIndication, hiddenReason, reviewStatus } from "./enums";
import { orderItems, orders } from "./orders";

/**
 * Avis sur une commande livrée (un seul par commande), modifiable pendant 60 jours.
 * rejeté = jamais publié ; masqué = publié puis retiré avec un motif obligatoire.
 */
export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    orderRating: integer("order_rating").notNull(),
    orderComment: text("order_comment"),
    status: reviewStatus("status").notNull(),
    hiddenReason: hiddenReason("hidden_reason"),
    /** Filtres déclenchés (lien, téléphone, mot interdit…). */
    filterFlags: text("filter_flags").array().notNull().default(sql`'{}'::text[]`),
    moderatedBy: text("moderated_by").references(() => user.id),
    moderatedAt: tstz("moderated_at"),
    publishedAt: tstz("published_at"),
    editableUntil: tstz("editable_until").notNull(),
    createdAt: createdAt(),
    updatedAt: tstz("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("reviews_order_uq").on(t.orderId),
    check("reviews_rating_range", sql`${t.orderRating} BETWEEN 1 AND 5`),
    check(
      "reviews_hidden_has_reason",
      sql`(${t.status} = 'hidden') = (${t.hiddenReason} IS NOT NULL)`,
    ),
    check(
      "reviews_published_has_date",
      sql`${t.status} NOT IN ('published','hidden') OR ${t.publishedAt} IS NOT NULL`,
    ),
    index("reviews_status_idx").on(t.status, t.createdAt),
  ],
);

export const reviewItems = pgTable(
  "review_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reviewId: uuid("review_id")
      .notNull()
      .references(() => reviews.id, { onDelete: "cascade" }),
    orderItemId: uuid("order_item_id")
      .notNull()
      .references(() => orderItems.id),
    rating: integer("rating").notNull(),
    comment: text("comment"),
    fit: fitIndication("fit").notNull(),
  },
  (t) => [
    uniqueIndex("review_items_order_item_uq").on(t.orderItemId),
    check("review_items_rating_range", sql`${t.rating} BETWEEN 1 AND 5`),
    index("review_items_review_idx").on(t.reviewId),
  ],
);
