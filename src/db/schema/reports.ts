import { sql } from "drizzle-orm";
import { check, date, integer, jsonb, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { user } from "./auth";
import { createdAt } from "./_helpers";

/**
 * Historique des rapports envoyés par e-mail (« Rapports envoyés », maquette Rapports). Ajout seul : un rapport est
 * figé à son envoi, les corrections apparaissent dans la semaine où elles ont lieu (decisions.md §9). Un échec est
 * aussi une ligne ; seul un envoi réussi d'un rapport hebdomadaire verrouille la semaine (pas de doublon si le cron repasse).
 */
export const reportSends = pgTable(
  "report_sends",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Lundi de la semaine couverte, « AAAA-MM-JJ ». */
    weekStart: date("week_start", { mode: "string" }).notNull(),
    /** `weekly` : envoi du dimanche (cron) ; `test` : « Envoyer un test » depuis les Rapports. */
    kind: text("kind").notNull(),
    status: text("status").notNull(),
    recipients: integer("recipients").notNull().default(0),
    error: text("error"),
    /** Chiffres tels qu'envoyés : ventes, bénéfice, paires, interrompues, annulées, remboursé. */
    snapshot: jsonb("snapshot").$type<Record<string, number>>(),
    /** Null pour le cron. */
    triggeredBy: text("triggered_by").references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("report_sends_weekly_sent_uq").on(t.weekStart).where(sql`${t.kind} = 'weekly' AND ${t.status} = 'sent'`),
    check("report_sends_kind_valid", sql`${t.kind} IN ('weekly','test')`),
    check("report_sends_status_valid", sql`${t.status} IN ('sent','failed')`),
  ],
);
