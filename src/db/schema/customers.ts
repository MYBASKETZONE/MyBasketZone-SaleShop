import { sql } from "drizzle-orm";
import { check, pgTable, text, uuid } from "drizzle-orm/pg-core";

import { createdAt, tstz } from "./_helpers";
import { user } from "./auth";

/**
 * Pas de compte client : identifié par son numéro WhatsApp (E.164, ex. +22901XXXXXXXX).
 * « Numéro suspect » n'est pas stocké : il se calcule (commandes interrompues pour expiration).
 */
export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    phoneE164: text("phone_e164").notNull().unique(),
    blockedAt: tstz("blocked_at"),
    blockedBy: text("blocked_by").references(() => user.id),
    blockedReason: text("blocked_reason"),
    createdAt: createdAt(),
  },
  (t) => [
    check("customers_phone_e164", sql`${t.phoneE164} ~ '^\\+[1-9][0-9]{7,14}$'`),
    check(
      "customers_block_consistent",
      sql`(${t.blockedAt} IS NULL) = (${t.blockedBy} IS NULL)`,
    ),
  ],
);
