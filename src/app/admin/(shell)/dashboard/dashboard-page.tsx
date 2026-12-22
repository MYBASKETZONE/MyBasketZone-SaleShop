import Link from "next/link";
import { connection } from "next/server";

import { getDb } from "@/db/client";
import { listJournal } from "@/db/queries/offplatform";
import { countOrdersByBucket, countPairs, getActivityFeed, getOperations, listLedgerRows } from "@/db/queries/stats";
import { formatAmount, formatFcfa } from "@/lib/rules/money";
import { can } from "@/lib/rules/permissions";
import { formatSize } from "@/lib/rules/sizes";
import { deltaPercent, marginPercent, type PeriodId, resolvePeriod, sparkPoints, summarize } from "@/lib/rules/stats";
import { formatJournalWhen } from "@/lib/rules/time";
import { lateHandoverMessage, whatsappLink } from "@/lib/rules/whatsapp";
import { shortName } from "@/lib/rules/offplatform";
import { requireNavAccess } from "@/lib/staff-session";

import { Icon } from "../../_components/icons";

import { Countdown } from "./countdown";
import { PeriodPicker } from "./period-picker";
import "./dashboard.css";

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
const IDS: PeriodId[] = ["today", "7d", "30d", "custom"];

const dateLine = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Porto-Novo", weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function Spark({ values, color, dot }: { values: number[]; color: string; dot?: boolean }) {
  const s = sparkPoints(values);
  return (
    <svg viewBox="0 0 300 44" width="100%" height="44" role="img" aria-label="Tendance sur la période" style={{ color }}>
      <polyline points={s.points} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {dot && <circle cx={s.end.x} cy={s.end.y} r="3.5" fill="#D4FF3A" stroke="currentColor" strokeWidth="1.5" />}
    </svg>
  );
}

/** Tableau de bord (maquette Dashboard) : chiffres de la période, file « à traiter », répartition des commandes, activité. */
export async function DashboardPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await requireNavAccess("dashboard");
  await connection();
  const now = new Date();
  const params = await searchParams;
  const id = IDS.find((x) => x === one(params.p)) ?? "7d";
  const asked = resolvePeriod({ id, from: one(params.from), to: one(params.to) }, now);
  const periodResult = asked.ok ? asked : resolvePeriod({ id: "7d" }, now);
  if (!periodResult.ok) throw new Error(periodResult.message);
  const period = periodResult.period;

  const finance = can(session.role, "reports.view");
  const queue = can(session.role, "orders.process");
  const canSell = can(session.role, "sales.offplatform.create");
  const isAdmin = can(session.role, "settings.manage");
  const db = getDb();
  const [ledger, pairs, orders, ops, feed, journal] = await Promise.all([
    finance ? listLedgerRows(db, new Date(Math.min(period.prevFrom.getTime(), period.from.getTime())), period.to) : Promise.resolve([]),
    countPairs(db, period.from, period.to),
    countOrdersByBucket(db, period.from, period.to),
    queue || session.role === "flow" ? getOperations(db) : Promise.resolve(null),
    queue ? getActivityFeed(db, 6) : Promise.resolve([]),
    !queue && canSell ? listJournal(db, 4) : Promise.resolve(null),
  ]);
  const sum = finance ? summarize(ledger, period) : null;
  const delta = sum ? deltaPercent(sum.revenueFcfa, sum.prevRevenueFcfa) : null;
  const margin = sum ? marginPercent(sum.revenueFcfa, sum.profitFcfa) : null;
  const empty = pairs.pairs === 0 && orders.total === 0 && (sum ? sum.revenueFcfa === 0 && sum.refundCount === 0 : true);
  const bestLabel = period.granularity === "hour" ? "Meilleur créneau" : period.granularity === "week" ? "Meilleure semaine" : "Meilleur jour";
  const serverNow = now.getTime();
  const total = Math.max(orders.total, 1);

  return (
    <div className="dash">
      <div className="dash-head">
        <p className="ov" style={{ margin: 0 }}>{dateLine.format(now).replace(/^./, (c) => c.toUpperCase()).replace(" à ", " · ")}</p>
        <div className="dash-tools">
          <div className="dash-picker"><PeriodPicker current={period.id} fromKey={period.fromKey} toKey={period.toKey} customLabel={period.label} /></div>
          {isAdmin && (
            <>
              <Link className="btn btn-secondary btn-sm only-d" href="/admin/reports"><Icon name="reports" />Rapports</Link>
              <Link className="btn btn-secondary btn-sm only-d" href="/admin/settings"><Icon name="settings" />Paramètres</Link>
            </>
          )}
        </div>
      </div>
      {!asked.ok && <p role="alert" className="dash-alert">{asked.message} La période des 7 derniers jours est affichée.</p>}

      {empty ? (
        <div className="card dash-empty">
          <h2 style={{ margin: 0, fontWeight: 600, fontSize: 20 }}>Aucune vente sur cette période</h2>
          <p className="muted" style={{ margin: 0, maxWidth: 440 }}>Les chiffres apparaîtront dès la première commande payée ou la première vente saisie hors plateforme.</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
            {canSell && <Link className="btn btn-primary" href="/admin/sales"><Icon name="plus" />Saisir une vente hors plateforme</Link>}
            {period.id !== "30d" && <Link className="btn btn-secondary" href="/admin?p=30d">Voir les 30 derniers jours</Link>}
          </div>
        </div>
      ) : null}

      <div className={`dash-bento${empty ? " dash-nodata" : ""}`}>
        {sum && !empty && (
          <>
            <section className="card dash-kpi dash-c3 dash-wide" aria-label="Chiffre d’affaires">
              <div className="dash-row"><span className="ov">Chiffre d’affaires</span>{delta && <span className="badge" style={{ background: delta.up ? "var(--acid)" : "var(--sunken)", color: delta.up ? "#111111" : undefined, height: 22 }}>{delta.text}</span>}</div>
              <div className="dash-num"><span className="disp dash-big">{formatAmount(sum.revenueFcfa)}</span><span className="faint">FCFA</span></div>
              <Spark values={sum.series.map((s) => s.revenueFcfa)} color="var(--ink)" dot />
              <span className="faint" style={{ fontSize: 12 }}>{sum.prevRevenueFcfa !== null ? `vs ${formatFcfa(sum.prevRevenueFcfa)} ${period.prevLabel}` : "Pas de période précédente comparable"}</span>
              {sum.best && (
                <span className="dash-best"><span className="muted">{bestLabel} · {sum.best.label}</span><strong style={{ fontWeight: 600 }}>{formatFcfa(sum.best.revenueFcfa)}</strong></span>
              )}
            </section>
            <section className="card dash-kpi dash-c3 dash-half" aria-label="Bénéfice net">
              <div className="dash-row"><span className="ov">Bénéfice net</span>{margin !== null && <span className="badge st-payee only-d" style={{ height: 22 }}>Marge {margin} %</span>}</div>
              <div className="dash-num"><span className="disp dash-big">{formatAmount(sum.profitFcfa)}</span><span className="faint only-d">FCFA</span></div>
              <span className="only-d"><Spark values={sum.series.map((s) => s.profitFcfa)} color="var(--olive)" /></span>
              <span className="faint only-d" style={{ fontSize: 12 }}>Prix de vente − remise − prix de revient, corrigé des remboursements</span>
              <span className="faint only-m" style={{ fontSize: 12 }}>{margin !== null ? `Marge ${margin} %` : "—"}</span>
            </section>
          </>
        )}
        {ops && !sum && !empty && (
          <section className="card dash-kpi dash-c4" aria-label="Commandes en cours">
            <span className="ov">Commandes en cours</span>
            <span className="disp dash-mid">{orders.inProgress}</span>
            <span className="faint" style={{ fontSize: 12 }}>{ops.pendingCount} en attente de paiement · {ops.paidToShip} payée{ops.paidToShip > 1 ? "s" : ""} à traiter</span>
          </section>
        )}
        {!empty && <section className={`card dash-kpi ${sum ? "dash-c3 dash-half" : "dash-c4"}`} aria-label="Paires vendues">
          <span className="ov">Paires vendues</span>
          <span className="disp dash-mid">{pairs.pairs}</span>
          <span className="faint" style={{ fontSize: 12, marginTop: "auto" }}>dont {pairs.offplatform} hors plateforme</span>
          {sum && sum.refundCount > 0 && <span className="faint only-m" style={{ fontSize: 12 }}>{formatAmount(sum.refundsFcfa)} remboursés</span>}
        </section>}
        {sum && !empty && (
          <section className="card dash-kpi dash-c3 only-d" aria-label="Remboursements">
            <span className="ov">Remboursements</span>
            <span className="disp dash-mid" style={{ color: sum.refundsFcfa < 0 ? "var(--danger)" : undefined }}>{sum.refundsFcfa < 0 ? formatAmount(sum.refundsFcfa) : "0"}</span>
            <span className="faint" style={{ fontSize: 12, marginTop: "auto" }}>{sum.refundCount === 0 ? "Aucune annulation payée" : `${sum.refundCount} annulation${sum.refundCount > 1 ? "s" : ""} après paiement`}</span>
          </section>
        )}
        {ops && !sum && !empty && (
          <section className="card dash-kpi dash-c4" aria-label="Pointures en stock bas">
            <span className="ov">Pointures en stock bas</span>
            <span className="disp dash-mid" style={{ color: "var(--signal-ink)" }}>{ops.lowStock.length}</span>
            <span className="faint" style={{ fontSize: 12 }}>{ops.lowStock.filter((s) => s.available === 0).length} en rupture</span>
          </section>
        )}

        {ops && queue && (
          <section className="card dash-queue dash-c5" aria-label="À traiter maintenant">
            <div className="dash-row" style={{ padding: "10px 10px 4px" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span className="ov">À traiter maintenant</span>
                <strong style={{ fontWeight: 600, fontSize: 18, lineHeight: "24px" }}>{ops.pendingCount + ops.lateHandovers.length + ops.lowStock.length} élément{ops.pendingCount + ops.lateHandovers.length + ops.lowStock.length > 1 ? "s" : ""}</strong>
              </div>
              <Link className="btn btn-ghost btn-sm" href="/admin/orders">
                <span className="only-d">Toutes les commandes</span>
                <span className="only-m">Tout voir</span>
                <Icon name="arrow" />
              </Link>
            </div>

            <div className="dash-qhead"><span>En attente de paiement</span><span>· {ops.pendingCount}</span></div>
            {ops.pending.length === 0 && <p className="faint" style={{ margin: 0, padding: "4px 10px 8px", fontSize: 13 }}>Aucune commande en attente de paiement.</p>}
            {ops.pending.map((o) => (
              <Link key={o.id} className="dash-qrow" href={`/admin/orders?c=${o.id}`}>
                <Countdown expiresAt={o.expiresAt} serverNow={serverNow} />
                <span style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
                  <span style={{ display: "flex", gap: 8, alignItems: "center", minWidth: 0 }}>
                    <strong style={{ fontWeight: 600, whiteSpace: "nowrap", flex: "none" }}>{o.reference}</strong>
                    <span className="muted dash-ellipsis">{o.customerName}</span>
                  </span>
                  <span className="faint dash-ellipsis" style={{ fontSize: 12 }}>{o.meta}</span>
                </span>
                {o.verified ? (
                  <span className="badge badge-verif" style={{ height: 22 }}><Icon name="check" />Vérifié</span>
                ) : (
                  <span className="badge st-livreur only-d" style={{ height: 22 }}>Contact à vérifier</span>
                )}
              </Link>
            ))}
            {ops.pendingCount > ops.pending.length && <Link className="dash-more" href="/admin/orders">+ {ops.pendingCount - ops.pending.length} autre{ops.pendingCount - ops.pending.length > 1 ? "s" : ""}</Link>}

            {ops.lateHandovers.length > 0 && (
              <>
                <div className="dash-qhead dash-sep"><span>Remises au livreur depuis plus de 3 jours</span><span>· {ops.lateHandovers.length}</span></div>
                {ops.lateHandovers.map((o) => {
                  const wa = whatsappLink(o.phoneE164, lateHandoverMessage(o.firstName, o.reference));
                  return (
                    <div key={o.id} className="dash-qrow dash-qrow-split">
                      <Link className="dash-qmain" href={`/admin/orders?c=${o.id}`}>
                        <span className="badge st-attente" style={{ background: "transparent", borderColor: "var(--signal)", minWidth: 72, justifyContent: "center" }}>{o.days} jours</span>
                        <span style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
                          <span style={{ display: "flex", gap: 8 }}><strong style={{ fontWeight: 600 }}>{o.reference}</strong><span className="muted dash-ellipsis">{o.customerName}</span></span>
                          <span className="faint dash-ellipsis" style={{ fontSize: 12 }}>{o.meta}</span>
                        </span>
                      </Link>
                      {wa ? (
                        <a className="btn btn-secondary btn-sm" href={wa} target="_blank" rel="noopener noreferrer" aria-label={`Relancer ${o.customerName} sur WhatsApp, commande ${o.reference}`}>Relancer</a>
                      ) : (
                        <Link className="btn btn-secondary btn-sm" href={`/admin/orders?c=${o.id}`}>Ouvrir</Link>
                      )}
                    </div>
                  );
                })}
              </>
            )}

            <div className="dash-qhead dash-sep"><span>Stock bas</span><span>· {ops.lowStock.length}</span></div>
            {ops.lowStock.length === 0 ? (
              <p className="faint" style={{ margin: 0, padding: "4px 10px 8px", fontSize: 13 }}>Aucune pointure sous le seuil.</p>
            ) : (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, padding: "4px 10px 8px" }}>
                {ops.lowStock.slice(0, 12).map((s) => (
                  <Link key={s.sizeId} href="/admin/stock" className="pill" style={s.available === 0 ? { background: "var(--signal-tint)", borderColor: "transparent", color: "var(--signal-ink)", textDecoration: "none" } : { borderColor: "var(--signal)", color: "var(--signal-ink)", textDecoration: "none" }}>
                    {s.productName} · EU {formatSize(s.sizeX10)} <strong>{s.available}</strong>
                  </Link>
                ))}
                {ops.lowStock.length > 12 && <Link href="/admin/stock" className="pill" style={{ textDecoration: "none" }}>+ {ops.lowStock.length - 12}</Link>}
              </div>
            )}

            {ops.blockedNumbers > 0 && (
              <div className="dash-sep" style={{ padding: "6px 4px 0" }}>
                {isAdmin ? (
                  <Link className="dash-qrow" href="/admin/settings" style={{ flexDirection: "column", alignItems: "flex-start", gap: 2, padding: "12px 10px" }}>
                    <span className="faint" style={{ fontSize: 12, fontWeight: 600 }}>Numéros bloqués · {ops.blockedNumbers}</span>
                    <span style={{ fontSize: 13 }}>Voir la liste dans Paramètres</span>
                  </Link>
                ) : (
                  <p className="faint" style={{ margin: 0, padding: "12px 10px", fontSize: 12, fontWeight: 600 }}>Numéros bloqués · {ops.blockedNumbers}</p>
                )}
              </div>
            )}
          </section>
        )}

        {journal && (
          <section className="card dash-journal dash-c5" aria-label="Saisies récentes">
            <div className="dash-row">
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}><span className="ov">Saisies hors plateforme</span><strong style={{ fontWeight: 600, fontSize: 18 }}>Dernières saisies</strong></div>
              <Link className="btn btn-primary btn-sm" href="/admin/sales"><Icon name="plus" />Nouvelle saisie</Link>
            </div>
            {journal.rows.length === 0 && <p className="faint" style={{ margin: 0 }}>Aucune saisie pour l’instant.</p>}
            {journal.rows.map((j) => (
              <div key={j.id} className="dash-jrow">
                <span className={j.kind === "sale" && !j.voided ? "badge st-payee" : "badge st-livreur"}>{j.kind === "sale" ? "Vente" : j.kind === "void" ? "Annulation" : "Correction"}</span>
                <span style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
                  <span className="dash-ellipsis">{j.detail}</span>
                  <span className="faint" style={{ fontSize: 12 }}>{shortName(j.who)} · {formatJournalWhen(new Date(j.at), now)}</span>
                </span>
                <strong style={{ fontWeight: 600, color: j.amountFcfa < 0 ? "var(--danger)" : undefined }}>{formatAmount(j.amountFcfa)}</strong>
              </div>
            ))}
          </section>
        )}

        {!empty && <section className="card dash-status dash-c7" aria-label="Commandes par statut">
          <div className="dash-row"><span className="ov">Commandes · {period.label.toLowerCase()}</span><strong style={{ fontWeight: 600 }}>{orders.total} au total</strong></div>
          <div className="dash-bar" role="img" aria-label={`${orders.finalized} finalisées, ${orders.inProgress} en cours, ${orders.interrupted} interrompues, ${orders.cancelled} annulées`}>
            <span style={{ flex: orders.finalized || 0.0001, background: "var(--acid)", border: "1px solid var(--olive)", borderRadius: "999px 0 0 999px", width: `${(orders.finalized / total) * 100}%` }} />
            <span style={{ flex: orders.inProgress || 0.0001, background: "var(--ink)" }} />
            <span style={{ flex: orders.interrupted || 0.0001, background: "var(--line-2)" }} />
            <span style={{ flex: orders.cancelled || 0.0001, background: "var(--danger)", borderRadius: "0 999px 999px 0" }} />
          </div>
          <div className="dash-legend">
            {([
              ["Finalisées", orders.finalized, "var(--acid)", "1px solid var(--olive)"],
              ["En cours", orders.inProgress, "var(--ink)", "none"],
              ["Interrompues", orders.interrupted, "var(--line-2)", "none"],
              ["Annulées", orders.cancelled, "var(--danger)", "none"],
            ] as const).map(([name, n, color, border]) => (
              <div key={name} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span className="muted" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: color, border }} />{name}</span>
                <strong className="disp" style={{ fontSize: 22, lineHeight: "30px" }}>{n}</strong>
              </div>
            ))}
          </div>
        </section>}

        {isAdmin && !empty && (
          <div className="dash-c7 dash-tiles only-d">
            <Link className="dash-tile" href="/admin/reports"><Icon name="reports" /><strong style={{ fontWeight: 600, marginTop: 8 }}>Rapports</strong><span className="faint" style={{ fontSize: 13 }}>CA et bénéfice jour par jour · rapport du dimanche</span></Link>
            <Link className="dash-tile" href="/admin/settings"><Icon name="settings" /><strong style={{ fontWeight: 600, marginTop: 8 }}>Paramètres</strong><span className="faint" style={{ fontSize: 13 }}>Équipe, règles de réservation, numéros bloqués</span></Link>
          </div>
        )}

        {queue && feed.length > 0 && (
          <section className="card dash-feed dash-c7" aria-label="Activité de l’équipe">
            <div className="dash-row"><span className="ov">Activité de l’équipe</span><span className="faint" style={{ fontSize: 12 }}>Dernières actions</span></div>
            {feed.map((f) => (
              <div key={f.id} style={{ display: "flex", gap: 12 }}>
                <span className={`feed-dot${f.tone === "acid" ? " acid" : f.tone === "sig" ? " sig" : ""}`} />
                <span style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
                  <span>{f.text}</span>
                  <span className="faint" style={{ fontSize: 12 }}>{formatJournalWhen(new Date(f.at), now)} · {f.meta}</span>
                </span>
              </div>
            ))}
          </section>
        )}

        {finance && !isAdmin && (
          <Link className="dash-tile dash-c7" href="/admin/reports">
            <Icon name="reports" />
            <strong style={{ fontWeight: 600, marginTop: 8 }}>Rapports</strong>
            <span className="faint" style={{ fontSize: 13 }}>CA et bénéfice jour par jour · rapport du dimanche</span>
          </Link>
        )}
      </div>
    </div>
  );
}
