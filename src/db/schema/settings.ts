import { sql } from "drizzle-orm";
import { check, integer, pgTable, smallint, text } from "drizzle-orm/pg-core";

import { updatedAt } from "./_helpers";
import { user } from "./auth";

/**
 * Une seule ligne (id = 1). Valeurs modifiables dans Paramètres (decisions.md §4).
 * La ligne est insérée par la migration SQL personnalisée.
 */
export const settings = pgTable(
  "settings",
  {
    id: smallint("id").primaryKey().default(1),
    reservationHours: integer("reservation_hours").notNull().default(12),
    /** Paires réservées (non payées, non expirées) au total par numéro WhatsApp. */
    maxReservedPairsPerPhone: integer("max_reserved_pairs_per_phone")
      .notNull()
      .default(3),
    maxOrdersPerDevice24h: integer("max_orders_per_device_24h")
      .notNull()
      .default(3),
    suspectAfterExpirations: integer("suspect_after_expirations")
      .notNull()
      .default(2),
    lowStockThreshold: integer("low_stock_threshold").notNull().default(2),
    /** Numéro WhatsApp de la boutique (E.164, ex. « +22901…»). Null tant que non renseigné dans Paramètres. */
    shopWhatsappE164: text("shop_whatsapp_e164"),
    /** Moyens de paiement, repris tel quel dans le message de réponse WhatsApp (le montant vient de la commande). */
    paymentInstructions: text("payment_instructions"),
    forbiddenWords: text("forbidden_words")
      .array()
      .notNull()
      .default(sql`ARRAY['arnaque','escroc','faux','contrefaçon']::text[]`),
    /** Destinataires du rapport hebdomadaire du dimanche (Paramètres › E-mail du rapport). */
    reportEmails: text("report_emails").array().notNull().default(sql`'{}'::text[]`),
    updatedAt: updatedAt(),
    updatedBy: text("updated_by").references(() => user.id),
  },
  (t) => [
    check("settings_singleton", sql`${t.id} = 1`),
    check("settings_reservation_hours_pos", sql`${t.reservationHours} > 0`),
    check(
      "settings_limits_pos",
      sql`${t.maxReservedPairsPerPhone} > 0 AND ${t.maxOrdersPerDevice24h} > 0 AND ${t.suspectAfterExpirations} > 0 AND ${t.lowStockThreshold} >= 0`,
    ),
  ],
);
