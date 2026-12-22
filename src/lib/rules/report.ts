/**
 * Rapport hebdomadaire : une ligne par jour, les remboursements et annulations à part (comptés à la date de l'annulation,
 * decisions.md §9), un total net. Fonctions pures ; montants en FCFA entiers.
 */
import { dayKey, type LedgerRow, type Period } from "./stats";

export type ReportDay = {
  /** Clé « AAAA-MM-JJ ». */
  key: string;
  /** « Lun 21 » */
  label: string;
  pairs: number;
  revenueFcfa: number;
  /** Prix de revient + frais : ce qui n'est pas du bénéfice. */
  costFcfa: number;
  profitFcfa: number;
  /** Marge en %, null sans vente. */
  margin: number | null;
  isBest: boolean;
};

export type ReportReturn = { at: Date; kind: "refund" | "offplatform_void"; ref: string | null; revenueFcfa: number; profitFcfa: number };

export type Report = {
  days: ReportDay[];
  returns: ReportReturn[];
  totals: { pairs: number; revenueFcfa: number; costFcfa: number; profitFcfa: number; margin: number | null };
  /** Plus grand encaissement d'une journée, pour l'échelle du graphique. */
  maxRevenueFcfa: number;
};

const RETURN_KINDS = new Set(["refund", "offplatform_void"]);

const margin = (revenue: number, profit: number) => (revenue > 0 ? Math.round((profit / revenue) * 100) : null);

export function buildReport(rows: readonly LedgerRow[], pairDays: readonly { day: string; pairs: number }[], period: Pick<Period, "from" | "to" | "buckets">): Report {
  const inWeek = rows.filter((r) => r.at >= period.from && r.at < period.to);
  const returns = inWeek
    .filter((r) => RETURN_KINDS.has(r.kind))
    .map((r) => ({ at: r.at, kind: r.kind as ReportReturn["kind"], ref: r.ref ?? null, revenueFcfa: r.revenueFcfa, profitFcfa: r.profitFcfa }));
  const sales = inWeek.filter((r) => !RETURN_KINDS.has(r.kind));
  const pairsOf = new Map(pairDays.map((p) => [p.day, p.pairs]));

  const days: ReportDay[] = period.buckets.map((b) => {
    const mine = sales.filter((r) => r.at >= b.from && r.at < b.to);
    const revenue = mine.reduce((n, r) => n + r.revenueFcfa, 0);
    const profit = mine.reduce((n, r) => n + r.profitFcfa, 0);
    return {
      key: dayKey(new Date(b.from.getTime() + 12 * 3_600_000)),
      label: b.label,
      pairs: pairsOf.get(dayKey(new Date(b.from.getTime() + 12 * 3_600_000))) ?? 0,
      revenueFcfa: revenue,
      costFcfa: revenue - profit,
      profitFcfa: profit,
      margin: margin(revenue, profit),
      isBest: false,
    };
  });
  let best: ReportDay | null = null;
  for (const d of days) if (d.revenueFcfa > 0 && (!best || d.revenueFcfa > best.revenueFcfa)) best = d;
  if (best) best.isBest = true;

  const returnsRevenue = returns.reduce((n, r) => n + r.revenueFcfa, 0);
  const returnsProfit = returns.reduce((n, r) => n + r.profitFcfa, 0);
  const revenue = days.reduce((n, d) => n + d.revenueFcfa, 0) + returnsRevenue;
  const profit = days.reduce((n, d) => n + d.profitFcfa, 0) + returnsProfit;
  return {
    days,
    returns,
    totals: { pairs: days.reduce((n, d) => n + d.pairs, 0), revenueFcfa: revenue, costFcfa: revenue - profit, profitFcfa: profit, margin: margin(revenue, profit) },
    maxRevenueFcfa: Math.max(0, ...days.map((d) => d.revenueFcfa)),
  };
}

/** 128000 → « 128 k », 1250000 → « 1,25 M » : étiquette au-dessus d'une barre. */
export function shortAmount(n: number): string {
  if (n >= 1_000_000) return `${(Math.round(n / 10_000) / 100).toString().replace(".", ",")} M`;
  if (n >= 1000) return `${Math.round(n / 1000)} k`;
  return String(n);
}

const cell = (v: string | number) => {
  const text = String(v);
  return /[;"\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/**
 * CSV du rapport pour Excel : séparateur « ; » (Excel en français), BOM UTF-8 (accents), montants entiers sans espace
 * pour rester des nombres dans le tableur.
 */
export function reportCsv(title: string, report: Report, returnLabel: (r: ReportReturn) => string): string {
  const lines: (string | number)[][] = [
    [title],
    [],
    ["Jour", "Paires", "Ventes (FCFA)", "Prix de revient (FCFA)", "Bénéfice (FCFA)", "Marge (%)"],
    ...report.days.map((d) => [d.label, d.pairs, d.revenueFcfa, d.costFcfa, d.profitFcfa, d.margin ?? ""]),
    ...report.returns.map((r) => [returnLabel(r), "", r.revenueFcfa, "", r.profitFcfa, ""]),
    ["Total net", report.totals.pairs, report.totals.revenueFcfa, report.totals.costFcfa, report.totals.profitFcfa, report.totals.margin ?? ""],
  ];
  return `\uFEFF${lines.map((l) => l.map(cell).join(";")).join("\r\n")}\r\n`;
}
