import Link from "next/link";
import { connection } from "next/server";

import { getDb } from "@/db/client";
import { firstLedgerAt } from "@/db/queries/stats";
import { getReportEmails, listReportSends, loadWeeklyData } from "@/db/queries/weekly-report";
import { isMailConfigured } from "@/lib/mail";
import { formatAmount, formatFcfa } from "@/lib/rules/money";
import { can } from "@/lib/rules/permissions";
import { type ReportReturn, reportCsv, shortAmount } from "@/lib/rules/report";
import { addDays, dayKey, deltaPercent, resolveWeek, weekLabel, weekStart } from "@/lib/rules/stats";
import { requireNavAccess } from "@/lib/staff-session";

import { Icon } from "../../_components/icons";

import { ExportButton } from "./export-button";
import { SendTestButton } from "./send-test-button";
import "./reports.css";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const fullDay = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Porto-Novo", weekday: "short", day: "numeric", month: "short" });
const monthYear = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Porto-Novo", month: "long", year: "numeric" });
const sentAt = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Porto-Novo", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const sundayLabel = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Porto-Novo", weekday: "long", day: "numeric", month: "long" });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const longDay = (d: Date) => cap(fullDay.format(d));

function trend(current: number, previous: number | null, suffix: string): string {
  const d = deltaPercent(current, previous);
  return d ? `${d.text} ${suffix}` : "Pas de semaine précédente comparable";
}

/** Rapports (maquette Rapports) : une semaine à la fois, jour par jour, avec export. L'envoi par e-mail du dimanche viendra à part. */
export async function ReportsPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await requireNavAccess("reports");
  if (!can(session.role, "reports.view")) throw new Error("Accès refusé");
  await connection();
  const now = new Date();
  const params = await searchParams;
  const asked = typeof params.w === "string" ? params.w : undefined;
  const result = resolveWeek(asked, now);
  const week = result.ok ? result : resolveWeek(undefined, now);
  if (!week.ok) throw new Error(week.message);
  const { period } = week;

  const db = getDb();
  const [data, first, emails, sends] = await Promise.all([loadWeeklyData(db, period), firstLedgerAt(db), getReportEmails(db), listReportSends(db, 8)]);
  const { report, prevRevenueFcfa: prevRevenue, prevProfitFcfa: prevProfit, prevPairs, orders } = data;
  const refunded = -report.returns.reduce((n, r) => n + r.revenueFcfa, 0);
  const t = report.totals;

  // Prochain envoi : le dimanche de la semaine en cours à 20 h, ou celui d'après si l'heure est passée.
  const todayKey = dayKey(now);
  let sundayKey = addDays(weekStart(todayKey), 6);
  if (todayKey === sundayKey && Number(new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Porto-Novo", hour: "2-digit", hourCycle: "h23" }).format(now)) >= 20) sundayKey = addDays(sundayKey, 7);
  const nextSend = cap(sundayLabel.format(new Date(`${sundayKey}T12:00:00+01:00`)));
  const mailReady = isMailConfigured();

  const hasPrev = first !== null && weekStart(dayKey(first)) < week.startKey;
  const returnLabel = (r: ReportReturn) =>
    r.kind === "refund" ? `Remboursements · ${longDay(r.at)}${r.ref ? ` (${r.ref})` : ""}` : `Annulation hors plateforme · ${longDay(r.at)}`;
  const csv = reportCsv(`${period.label} — Mybasketzone`, report, returnLabel);
  const eyebrow = `Finance · ${Number(period.fromKey.slice(8))} – ${new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Porto-Novo", day: "numeric" }).format(new Date(period.to.getTime() - 12 * 3_600_000))} ${monthYear.format(new Date(period.from.getTime() + 12 * 3_600_000))}`;
  const shortWeek = period.label.replace("Semaine du ", "").replace(" au ", " – ");
  const href = (key: string) => `/admin/reports?w=${key}`;
  const empty = t.revenueFcfa === 0 && report.returns.length === 0 && t.pairs === 0;

  return (
    <div className="rep">
      <div className="rep-head">
        <p className="ov only-d" style={{ margin: 0 }}>{eyebrow}</p>
        <div className="rep-tools">
          <nav className="rep-weeks" aria-label="Choisir la semaine">
            {hasPrev ? <Link className="btn btn-ghost btn-sm btn-icon" href={href(week.prevKey)} aria-label="Semaine précédente"><span style={{ display: "inline-flex", transform: "rotate(180deg)" }}><Icon name="chevron" /></span></Link> : <span className="btn btn-ghost btn-sm btn-icon" aria-disabled="true" style={{ opacity: 0.35 }}><span style={{ display: "inline-flex", transform: "rotate(180deg)" }}><Icon name="chevron" /></span></span>}
            <strong aria-live="polite"><span className="only-d">{period.label}</span><span className="only-m">{shortWeek}</span></strong>
            {week.nextKey ? <Link className="btn btn-ghost btn-sm btn-icon" href={href(week.nextKey)} aria-label="Semaine suivante"><Icon name="chevron" /></Link> : <span className="btn btn-ghost btn-sm btn-icon" aria-disabled="true" style={{ opacity: 0.35 }}><Icon name="chevron" /></span>}
          </nav>
          <ExportButton csv={csv} filename={`rapport-${week.startKey}.csv`} />
        </div>
      </div>

      <div className="rep-cards">
        <section className="card rep-card" aria-label="Chiffre d’affaires net">
          <span className="ov">CA net</span>
          <span className="disp rep-num">{formatAmount(t.revenueFcfa)}</span>
          <span className="faint rep-sub">{trend(t.revenueFcfa, prevRevenue, "vs sem. préc.")}</span>
        </section>
        <section className="card rep-card" aria-label="Bénéfice net">
          <span className="ov">Bénéfice net</span>
          <span className="disp rep-num">{formatAmount(t.profitFcfa)}</span>
          <span className="faint rep-sub">{trend(t.profitFcfa, prevProfit, "vs sem. préc.")}</span>
        </section>
        <section className="card rep-card" aria-label="Paires vendues">
          <span className="ov">Paires vendues</span>
          <span className="disp rep-num">{t.pairs}</span>
          <span className="faint rep-sub">{t.pairs - prevPairs >= 0 ? "+" : "−"}{Math.abs(t.pairs - prevPairs)} vs sem. préc.</span>
        </section>
        <section className="card rep-card" aria-label="Commandes interrompues et annulées">
          <span className="ov"><span className="only-d">Interrompues · annulées</span><span className="only-m">Interr. · annul.</span></span>
          <span className="disp rep-num">{orders.interrupted} · {orders.cancelled}</span>
          <span className="faint rep-sub">{refunded > 0 ? `Remboursé : ${formatFcfa(refunded)}` : "Aucun remboursement"}</span>
        </section>
      </div>

      <section className="card rep-main" aria-labelledby="rep-day">
        <div className="rep-title">
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <h2 id="rep-day" className="h3" style={{ fontSize: 18, lineHeight: "24px", margin: 0 }}>Jour par jour</h2>
            <span className="muted only-d" style={{ fontSize: 13 }}>Chaque barre est ce qui a été encaissé ce jour-là. La partie verte, c’est ce qu’il reste une fois le prix de revient payé.</span>
            <span className="muted only-m" style={{ fontSize: 13 }}>Barre = encaissé · partie verte = bénéfice</span>
          </div>
          <div className="rep-legend only-d">
            <span><i style={{ background: "var(--acid)" }} />Bénéfice</span>
            <span><i style={{ background: "var(--sunken)" }} />Prix de revient</span>
          </div>
        </div>

        {empty ? (
          <p className="muted" style={{ margin: 0, padding: "32px 0", textAlign: "center" }}>Aucune vente cette semaine-là.</p>
        ) : (
          <>
            <div className="rep-bars" role="img" aria-label={`Ventes par jour, ${period.label} : ${report.days.map((d) => `${d.label} ${formatFcfa(d.revenueFcfa)}`).join(", ")}`}>
              {report.days.map((d) => {
                const h = report.maxRevenueFcfa > 0 ? Math.max(d.revenueFcfa > 0 ? 6 : 0, Math.round((d.revenueFcfa / report.maxRevenueFcfa) * 200)) : 0;
                return (
                  <div key={d.key} className={`rep-col${d.isBest ? " best" : ""}`}>
                    <span className="rep-top">{d.revenueFcfa > 0 ? shortAmount(d.revenueFcfa) : ""}</span>
                    <div className="rep-bar" style={{ height: h }}>
                      <span style={{ flex: Math.max(d.costFcfa, 0), background: "var(--sunken)" }} />
                      <span style={{ flex: Math.max(d.profitFcfa, 0), background: "var(--acid)" }} />
                    </div>
                    <span className="faint rep-day"><span className="only-d">{d.label}</span><span className="only-m">{d.label.charAt(0)} {d.label.split(" ")[1]}</span></span>
                  </div>
                );
              })}
            </div>

            <div className="rep-table only-d">
              <table className="tbl compact">
                <thead><tr><th>Jour</th><th className="r">Paires</th><th className="r">Ventes</th><th className="r">Prix de revient</th><th className="r">Bénéfice</th><th className="r">Marge</th></tr></thead>
                <tbody>
                  {report.days.map((d) => (
                    <tr key={d.key}>
                      <td style={{ fontWeight: 500 }}>{d.label}{d.isBest && <span className="badge" style={{ background: "var(--acid)", color: "#111111", height: 20, fontSize: 11, marginLeft: 6 }}>Meilleur jour</span>}</td>
                      <td className="r">{d.pairs}</td>
                      <td className="r">{formatFcfa(d.revenueFcfa)}</td>
                      <td className="r muted">{formatFcfa(d.costFcfa)}</td>
                      <td className="r" style={{ fontWeight: 600 }}>{formatFcfa(d.profitFcfa)}</td>
                      <td className="r muted">{d.margin === null ? "—" : `${d.margin} %`}</td>
                    </tr>
                  ))}
                  {report.returns.map((r, i) => (
                    <tr key={i}>
                      <td style={{ color: "var(--danger)", fontWeight: 500 }}>{returnLabel(r)}</td>
                      <td className="r">—</td>
                      <td className="r" style={{ color: "var(--danger)" }}>{formatFcfa(r.revenueFcfa)}</td>
                      <td className="r muted">—</td>
                      <td className="r" style={{ color: "var(--danger)", fontWeight: 600 }}>{formatFcfa(r.profitFcfa)}</td>
                      <td className="r">—</td>
                    </tr>
                  ))}
                  <tr className="rep-total">
                    <td>Total net</td><td className="r">{t.pairs}</td><td className="r">{formatFcfa(t.revenueFcfa)}</td><td className="r muted">{formatFcfa(t.costFcfa)}</td><td className="r">{formatFcfa(t.profitFcfa)}</td><td className="r muted">{t.margin === null ? "—" : `${t.margin} %`}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <ul className="rep-list only-m">
              {report.days.map((d) => (
                <li key={d.key}><span>{d.label} · {d.pairs} p.</span><span>{formatAmount(d.revenueFcfa)} · <strong style={{ fontWeight: 600 }}>{formatAmount(d.profitFcfa)}</strong></span></li>
              ))}
              {report.returns.map((r, i) => (
                <li key={`r${i}`} style={{ color: "var(--danger)" }}><span>{r.kind === "refund" ? "Remboursement" : "Annulation"}{r.ref ? ` · ${r.ref}` : ""}</span><span>{formatAmount(r.revenueFcfa)} · <strong style={{ fontWeight: 600 }}>{formatAmount(r.profitFcfa)}</strong></span></li>
              ))}
              <li style={{ fontWeight: 600 }}><span>Total net · {t.pairs} p.</span><span>{formatAmount(t.revenueFcfa)} · {formatAmount(t.profitFcfa)}</span></li>
            </ul>
          </>
        )}
        <span className="faint" style={{ fontSize: 12 }}>Les remboursements sont comptés à la date de l’annulation. Un rapport déjà consulté n’est jamais réécrit : la correction apparaît dans la semaine où l’annulation a lieu.</span>
      </section>

      <div className="rep-mail">
        <section className="card rep-box" aria-labelledby="rep-sunday">
          <h2 id="rep-sunday" className="h3" style={{ fontSize: 18, lineHeight: "24px", margin: 0 }}>Rapport du dimanche</h2>
          <dl className="rep-meta">
            <div><dt>De</dt><dd>Mybasketzone · rapports</dd></div>
            <div><dt>À</dt><dd>{emails.length > 0 ? emails.join(", ") : <Link href="/admin/settings" style={{ textDecoration: "underline" }}>Aucune adresse : à définir dans Paramètres › E-mail du rapport</Link>}</dd></div>
            <div><dt>Objet</dt><dd>Rapport de la semaine · {period.label.replace(/^Semaine du /, "du ")}</dd></div>
            <div><dt>Envoi</dt><dd>{nextSend}, vers 20 h</dd></div>
          </dl>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>Contenu : paires vendues, CA, bénéfice, commandes interrompues, annulations et remboursements, tendance sur la semaine précédente.</p>
          {!mailReady && <p className="rep-warn" role="note">L’envoi d’e-mails n’est pas encore branché sur ce serveur (variables SMTP_* manquantes).</p>}
          <SendTestButton disabled={!mailReady || emails.length === 0} />
        </section>

        <section className="card rep-box" aria-labelledby="rep-sent">
          <h2 id="rep-sent" className="h3" style={{ fontSize: 18, lineHeight: "24px", margin: 0 }}>Rapports envoyés</h2>
          {sends.length === 0 ? (
            <p className="muted" style={{ margin: 0, fontSize: 14 }}>Aucun rapport envoyé pour l’instant.</p>
          ) : (
            <ul className="rep-sends">
              {sends.map((r) => (
                <li key={r.id}>
                  <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                    <strong style={{ fontWeight: 600, fontSize: 14 }}>
                      {weekLabel(r.weekStart)}
                      {r.kind === "test" && <span className="badge" style={{ marginLeft: 8, height: 20, fontSize: 11 }}>Test</span>}
                    </strong>
                    <span className="faint" style={{ fontSize: 12 }}>
                      {r.status === "sent" ? `Envoyé le ${sentAt.format(r.at)} · ${r.recipients} destinataire${r.recipients > 1 ? "s" : ""}` : `Échec le ${sentAt.format(r.at)}${r.error ? ` · ${r.error}` : ""}`}
                    </span>
                  </span>
                  {r.status === "sent" && r.snapshot ? (
                    <span style={{ fontSize: 13, textAlign: "right", whiteSpace: "nowrap" }}>{formatFcfa(r.snapshot.revenueFcfa ?? 0)}<br /><span className="faint">bén. {formatFcfa(r.snapshot.profitFcfa ?? 0)}</span></span>
                  ) : (
                    <span className="badge" style={{ background: "var(--danger-tint)", color: "var(--danger)" }}>Échec</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <span className="faint" style={{ fontSize: 12 }}>Chaque rapport est figé à son envoi.</span>
        </section>
      </div>
    </div>
  );
}
