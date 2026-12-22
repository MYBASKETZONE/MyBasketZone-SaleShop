import type { Transporter } from "nodemailer";

import { getDb } from "@/db/client";
import { getReportEmails, loadWeeklyData, recordReportSend, weeklyAlreadySent } from "@/db/queries/weekly-report";
import { sendMail } from "@/lib/mail";
import { buildWeeklyEmail, weeklyFigures } from "@/lib/rules/report-email";
import { dayKey, resolveWeek, weekStart } from "@/lib/rules/stats";

export type WeeklyOutcome =
  | { status: "sent"; recipients: number; weekStart: string }
  | { status: "already_sent"; weekStart: string }
  | { status: "no_recipients"; weekStart: string }
  | { status: "failed"; weekStart: string; message: string };

type Options = { now?: Date; kind: "weekly" | "test"; triggeredBy?: string | null; transport?: Transporter; baseUrl?: string };

/**
 * Envoie le rapport de la semaine (lundi → dimanche) aux adresses de Paramètres › E-mail du rapport.
 * - `weekly` (cron du dimanche, vers 20 h) : la semaine en cours ; un retard de quelques heures après minuit retombe sur la
 *   semaine qui vient de finir. Une semaine déjà envoyée n'est jamais renvoyée (le cron peut repasser sans doublon).
 * - `test` (bouton « Envoyer un test ») : la semaine en cours, marquée « [Test] », sans verrouiller la semaine.
 */
export async function sendWeeklyReport(options: Options): Promise<WeeklyOutcome> {
  const now = options.now ?? new Date();
  const db = getDb();
  const reference = options.kind === "weekly" ? new Date(now.getTime() - 6 * 3_600_000) : now;
  const week = resolveWeek(weekStart(dayKey(reference)), now);
  if (!week.ok) throw new Error(week.message);
  const start = week.startKey;

  if (options.kind === "weekly" && (await weeklyAlreadySent(db, start))) return { status: "already_sent", weekStart: start };
  const recipients = await getReportEmails(db);
  if (recipients.length === 0) return { status: "no_recipients", weekStart: start };

  const data = await loadWeeklyData(db, week.period);
  const figures = weeklyFigures(data.report, data.orders);
  const email = buildWeeklyEmail({
    label: week.period.label,
    report: data.report,
    figures,
    prevRevenueFcfa: data.prevRevenueFcfa,
    prevProfitFcfa: data.prevProfitFcfa,
    prevPairs: data.prevPairs,
    reportsUrl: options.baseUrl ? `${options.baseUrl.replace(/\/$/, "")}/admin/reports?w=${start}` : "",
    test: options.kind === "test",
  });
  const result = await sendMail({ to: recipients, ...email }, options.transport);
  const base = { weekStart: start, kind: options.kind, recipients: recipients.length, triggeredBy: options.triggeredBy ?? null } as const;
  if (result.ok) {
    await recordReportSend(db, { ...base, status: "sent", snapshot: { ...figures } });
    return { status: "sent", recipients: recipients.length, weekStart: start };
  }
  await recordReportSend(db, { ...base, status: "failed", error: result.message });
  return { status: "failed", weekStart: start, message: result.message };
}
