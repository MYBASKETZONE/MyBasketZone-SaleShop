/**
 * Rapport du dimanche envoyé par e-mail (maquette Rapports › « Rapport du dimanche ») : paires vendues, CA, bénéfice,
 * commandes interrompues, annulations et remboursements, tendance par rapport à la semaine précédente (CdC §6.7).
 * Fonctions pures : le texte et le HTML sont construits ici, l'envoi est ailleurs.
 */
import { formatAmount, formatFcfa } from "./money";
import type { Report } from "./report";
import { shortAmount } from "./report";
import { deltaPercent } from "./stats";

export type WeeklyFigures = {
  revenueFcfa: number;
  profitFcfa: number;
  pairs: number;
  interrupted: number;
  cancelled: number;
  refundedFcfa: number;
};

export type WeeklyEmailInput = {
  /** « Semaine du 15 au 21 nov. » */
  label: string;
  report: Report;
  figures: WeeklyFigures;
  prevRevenueFcfa: number | null;
  prevProfitFcfa: number | null;
  prevPairs: number;
  /** Adresse du back-office, pour le lien « Voir le détail ». Vide : pas de lien. */
  reportsUrl: string;
  test: boolean;
};

export type WeeklyEmail = { subject: string; text: string; html: string };

export function weeklyFigures(report: Report, orders: { interrupted: number; cancelled: number }): WeeklyFigures {
  const refunded = -report.returns.reduce((n, r) => n + r.revenueFcfa, 0);
  return {
    revenueFcfa: report.totals.revenueFcfa,
    profitFcfa: report.totals.profitFcfa,
    pairs: report.totals.pairs,
    interrupted: orders.interrupted,
    cancelled: orders.cancelled,
    refundedFcfa: Math.max(0, refunded),
  };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function pairsTrend(pairs: number, prev: number): string {
  const d = pairs - prev;
  return `${d >= 0 ? "+" : "−"} ${Math.abs(d)} vs semaine précédente`;
}

export function buildWeeklyEmail(input: WeeklyEmailInput): WeeklyEmail {
  const { label, report, figures: f } = input;
  const revTrend = deltaPercent(f.revenueFcfa, input.prevRevenueFcfa);
  const profitTrend = deltaPercent(f.profitFcfa, input.prevProfitFcfa);
  const tag = input.test ? "[Test] " : "";
  const subject = `${tag}Rapport de la semaine · ${label.replace(/^Semaine du /, "du ")}`;
  const trendText = (t: ReturnType<typeof deltaPercent>) => (t ? `${t.text} vs semaine précédente` : "pas de semaine précédente comparable");

  const tiles: { title: string; value: string; sub: string }[] = [
    { title: "Paires vendues", value: String(f.pairs), sub: pairsTrend(f.pairs, input.prevPairs) },
    { title: "CA net", value: formatFcfa(f.revenueFcfa), sub: trendText(revTrend) },
    { title: "Bénéfice net", value: formatFcfa(f.profitFcfa), sub: trendText(profitTrend) },
    {
      title: "Interrompues · annulées",
      value: `${f.interrupted} · ${f.cancelled}`,
      sub: f.refundedFcfa > 0 ? `Remboursé : ${formatFcfa(f.refundedFcfa)}` : "Aucun remboursement",
    },
  ];
  const best = report.days.find((d) => d.isBest);

  const text = [
    `${tag}Mybasketzone · ${label}`,
    "",
    ...tiles.map((t) => `${t.title} : ${t.value} (${t.sub})`),
    ...(best ? ["", `Meilleur jour : ${best.label}, ${formatFcfa(best.revenueFcfa)}`] : []),
    "",
    "Jour par jour",
    ...report.days.map((d) => `  ${d.label} : ${d.pairs} paire(s), ${formatFcfa(d.revenueFcfa)}, bénéfice ${formatFcfa(d.profitFcfa)}`),
    ...report.returns.map((r) => `  ${r.kind === "refund" ? "Remboursement" : "Annulation hors plateforme"}${r.ref ? ` (${r.ref})` : ""} : ${formatAmount(r.revenueFcfa)} FCFA`),
    "",
    "Les remboursements sont comptés à la date de l’annulation : ce rapport ne sera pas modifié après envoi.",
    input.reportsUrl ? `Détail complet : ${input.reportsUrl}` : "Détail complet dans le back-office, onglet Rapports.",
  ].join("\n");

  const maxRevenue = Math.max(report.maxRevenueFcfa, 1);
  const rows = report.days
    .map((d) => {
      const width = Math.round((d.revenueFcfa / maxRevenue) * 100);
      return `<tr>
<td style="padding:6px 0;font-size:13px;color:#4A4741;width:64px">${esc(d.label)}</td>
<td style="padding:6px 8px"><div style="background:#ECE8DF;border-radius:4px;height:14px"><div style="background:#D4FF3A;border-radius:4px;height:14px;width:${width}%"></div></div></td>
<td style="padding:6px 0;font-size:13px;text-align:right;white-space:nowrap">${d.revenueFcfa > 0 ? esc(shortAmount(d.revenueFcfa)) : "—"}</td></tr>`;
    })
    .join("");
  const returns = report.returns
    .map(
      (r) =>
        `<tr><td colspan="3" style="padding:6px 0;font-size:13px;color:#B42318">${r.kind === "refund" ? "Remboursement" : "Annulation hors plateforme"}${r.ref ? ` (${esc(r.ref)})` : ""} : − ${esc(formatAmount(Math.abs(r.revenueFcfa)))} FCFA</td></tr>`,
    )
    .join("");
  const tileCells = tiles
    .map(
      (t) => `<td style="width:50%;padding:6px;vertical-align:top"><div style="background:#FFFFFF;border:1px solid #E2DDD2;border-radius:12px;padding:14px">
<div style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#6B675F">${esc(t.title)}</div>
<div style="font-size:22px;font-weight:700;margin:6px 0 2px;color:#111111">${esc(t.value)}</div>
<div style="font-size:12px;color:#6B675F">${esc(t.sub)}</div></div></td>`,
    );
  const tileRows = `<tr>${tileCells.slice(0, 2).join("")}</tr><tr>${tileCells.slice(2).join("")}</tr>`;
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#F2EFE8;font-family:Inter,Arial,sans-serif;color:#111111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%">
<tr><td style="padding:0 6px 14px"><div style="font-size:12px;letter-spacing:.2em;text-transform:uppercase;color:#6B675F">My · Basket · Zone${input.test ? " · test" : ""}</div>
<h1 style="font-size:24px;margin:6px 0 0">${esc(label)}</h1></td></tr>
<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${tileRows}</table></td></tr>
<tr><td style="padding:14px 6px 0"><div style="background:#FFFFFF;border:1px solid #E2DDD2;border-radius:12px;padding:14px">
<div style="font-size:14px;font-weight:700;margin-bottom:6px">Jour par jour${best ? ` · meilleur jour : ${esc(best.label)}` : ""}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}${returns}</table></div></td></tr>
<tr><td style="padding:14px 6px;font-size:12px;color:#6B675F;line-height:1.5">Les remboursements sont comptés à la date de l’annulation : ce rapport ne sera pas modifié après envoi.${
    input.reportsUrl ? ` <a href="${esc(input.reportsUrl)}" style="color:#111111">Voir le détail dans le back-office</a>.` : " Détail complet dans le back-office, onglet Rapports."
  }</td></tr>
</table></td></tr></table></body></html>`;

  return { subject, text, html };
}
