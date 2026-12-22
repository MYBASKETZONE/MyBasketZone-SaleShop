import { desc, eq, sql } from "drizzle-orm";

import type { Db, TxClient } from "@/db/client";
import { reportSends, settings } from "@/db/schema";
import { buildReport, type Report } from "@/lib/rules/report";
import type { Period } from "@/lib/rules/stats";

import { countOrdersByBucket, countPairs, listLedgerRows, listPairDays } from "./stats";

type Client = Db | TxClient;
const q = (c: Client) => c as Db;

export type WeeklyData = {
  report: Report;
  prevRevenueFcfa: number | null;
  prevProfitFcfa: number | null;
  prevPairs: number;
  orders: { interrupted: number; cancelled: number };
};

/** Tout ce qu'il faut pour afficher ou envoyer le rapport d'une semaine (Rapports et e-mail du dimanche : mêmes chiffres). */
export async function loadWeeklyData(client: Client, period: Period): Promise<WeeklyData> {
  const [rows, pairDays, prevPairs, orders] = await Promise.all([
    listLedgerRows(client, period.prevFrom, period.to),
    listPairDays(client, period.from, period.to),
    countPairs(client, period.prevFrom, period.prevTo),
    countOrdersByBucket(client, period.from, period.to),
  ]);
  const report = buildReport(rows, pairDays, period);
  const prev = rows.filter((r) => r.at >= period.prevFrom && r.at < period.prevTo);
  return {
    report,
    prevRevenueFcfa: prev.length > 0 ? prev.reduce((n, r) => n + r.revenueFcfa, 0) : null,
    prevProfitFcfa: prev.length > 0 ? prev.reduce((n, r) => n + r.profitFcfa, 0) : null,
    prevPairs: prevPairs.pairs,
    orders: { interrupted: orders.interrupted, cancelled: orders.cancelled },
  };
}

export async function getReportEmails(client: Client): Promise<string[]> {
  const [row] = await q(client).select({ emails: settings.reportEmails }).from(settings).where(eq(settings.id, 1));
  return row?.emails ?? [];
}

export async function weeklyAlreadySent(client: Client, weekStart: string): Promise<boolean> {
  const r = await q(client).execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM report_sends WHERE week_start = ${weekStart}::date AND kind = 'weekly' AND status = 'sent'`);
  return (r.rows[0]?.n ?? 0) > 0;
}

export type ReportSendInput = {
  weekStart: string;
  kind: "weekly" | "test";
  status: "sent" | "failed";
  recipients: number;
  error?: string | null;
  snapshot?: Record<string, number> | null;
  triggeredBy?: string | null;
};

export async function recordReportSend(client: Client, input: ReportSendInput): Promise<void> {
  await q(client).insert(reportSends).values({
    weekStart: input.weekStart,
    kind: input.kind,
    status: input.status,
    recipients: input.recipients,
    error: input.error ?? null,
    snapshot: input.snapshot ?? null,
    triggeredBy: input.triggeredBy ?? null,
  });
}

export type ReportSendRow = { id: string; weekStart: string; kind: "weekly" | "test"; status: "sent" | "failed"; recipients: number; error: string | null; snapshot: Record<string, number> | null; at: Date };

export async function listReportSends(client: Client, limit = 8): Promise<ReportSendRow[]> {
  const rows = await q(client).select().from(reportSends).orderBy(desc(reportSends.createdAt)).limit(limit);
  return rows.map((r) => ({ id: r.id, weekStart: r.weekStart, kind: r.kind as "weekly" | "test", status: r.status as "sent" | "failed", recipients: r.recipients, error: r.error, snapshot: r.snapshot, at: r.createdAt }));
}
