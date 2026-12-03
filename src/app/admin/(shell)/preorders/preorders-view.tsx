"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";

import type { CampaignDetail, CampaignSummary, CatalogModel } from "@/db/queries/preorders";
import { formatFcfa } from "@/lib/rules/money";
import { campaignUnitCost, type CampaignPhase, PHASE_LABEL } from "@/lib/rules/preorder";
import { announcementText } from "@/lib/rules/preorder-form";
import { formatSize } from "@/lib/rules/sizes";
import { formatDateTime } from "@/lib/rules/time";
import type { buyList as buyListFn } from "@/lib/rules/preorder";

import { Icon } from "../../_components/icons";

import type { ArrivalLine } from "@/db/queries/preorder-arrival";

import { markCampaignOrderedAction, setCampaignStatusAction } from "./actions";
import { ArrivalTab } from "./arrival-tab";
import "./preorders.css";
import { Wizard } from "./wizard";

type BuyList = ReturnType<typeof buyListFn>;
type Ref = { id: string; name: string };

const PHASE_BADGE: Record<CampaignPhase, string> = {
  draft: "badge st-fournisseur",
  upcoming: "badge st-attente",
  open: "badge st-payee",
  grace: "badge st-livreur",
  ended: "badge st-livree",
  closed: "badge st-livree",
};

const noopSubscribe = () => () => {};

type Props = {
  campaigns: CampaignSummary[];
  detail: CampaignDetail | null;
  buyList: BuyList | null;
  arrival: ArrivalLine[];
  canReceive: boolean;
  selectedId: string | null;
  wizard: boolean;
  canManage: boolean;
  models: CatalogModel[];
  brands: Ref[];
  categories: Ref[];
};

export function PreordersView(p: Props) {
  if (p.wizard) return <div className="pre"><Wizard models={p.models} brands={p.brands} categories={p.categories} /></div>;
  if (p.selectedId) {
    return (
      <div className="pre">
        {p.detail ? <Detail d={p.detail} buyList={p.buyList!} arrival={p.arrival} canReceive={p.canReceive} canManage={p.canManage} /> : <NotFound />}
      </div>
    );
  }
  return <div className="pre"><List campaigns={p.campaigns} canManage={p.canManage} /></div>;
}

function NotFound() {
  return (
    <div className="card" style={{ padding: 32, display: "flex", flexDirection: "column", gap: 12, alignItems: "flex-start" }}>
      <strong style={{ fontWeight: 600 }}>Cette campagne est introuvable.</strong>
      <Link className="btn btn-secondary btn-sm" href="/admin/preorders">Toutes les campagnes</Link>
    </div>
  );
}

type ListTab = "running" | "draft" | "done";
const LIST_TABS: { id: ListTab; label: string; phases: CampaignPhase[] }[] = [
  { id: "running", label: "En cours", phases: ["upcoming", "open", "grace"] },
  { id: "draft", label: "Brouillons", phases: ["draft"] },
  { id: "done", label: "Terminées", phases: ["ended", "closed"] },
];

function List({ campaigns, canManage }: { campaigns: CampaignSummary[]; canManage: boolean }) {
  const [tab, setTab] = useState<ListTab>("running");
  const current = LIST_TABS.find((t) => t.id === tab)!;
  const shown = campaigns.filter((c) => current.phases.includes(c.phase));
  return (
    <>
      <div className="head-row">
        <p className="ov" style={{ margin: 0 }}>Quotas par pointure · achat au nombre exact de paires payées</p>
        {canManage && (
          <Link className="btn btn-primary btn-sm" href="/admin/preorders?nouvelle=1"><Icon name="plus" small />Nouvelle campagne</Link>
        )}
      </div>
      <div className="tabs" role="tablist">
        {LIST_TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
            <span className="n">{campaigns.filter((c) => t.phases.includes(c.phase)).length}</span>
          </button>
        ))}
      </div>
      <div className="grid">
        {shown.map((c) => (
          <Link key={c.id} href={`/admin/preorders?c=${c.id}`} className="camp">
            <span style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, width: "100%" }}>
              <span style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
                <strong style={{ fontWeight: 600, fontSize: 17 }}>{c.name}</strong>
                <span className="muted" style={{ fontSize: 13 }}>{formatDateTime(new Date(c.startsAt))} → {formatDateTime(new Date(c.endsAt))}</span>
              </span>
              <span className={PHASE_BADGE[c.phase]}><span className="dot" />{PHASE_LABEL[c.phase]}</span>
            </span>
            <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {c.modelNames.map((m) => <span key={m} className="badge st-livreur" style={{ height: 24 }}>{m}</span>)}
            </span>
            <span style={{ display: "flex", flexDirection: "column", gap: 6, width: "100%" }}>
              <span className="fill" role="img" aria-label={`${c.paid} payées, ${c.reserved} réservées sur ${c.quota}`}>
                <span style={{ width: `${c.quota ? (c.paid / c.quota) * 100 : 0}%`, background: "var(--acid)", borderRight: "1px solid var(--olive)" }} />
                <span style={{ width: `${c.quota ? (c.reserved / c.quota) * 100 : 0}%`, background: "var(--signal)" }} />
              </span>
              <span className="muted" style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                <span>{c.paid} payées · {c.reserved} réservées</span>
                <span>{c.quota} au total</span>
              </span>
            </span>
          </Link>
        ))}
      </div>
      {shown.length === 0 && (
        <div className="card muted" style={{ padding: 48, textAlign: "center" }}>
          {campaigns.length === 0 ? "Aucune campagne pour le moment." : "Aucune campagne dans cet onglet."}
        </div>
      )}
    </>
  );
}

type DetailTab = "follow" | "buy" | "arrival" | "announce";

function Detail({ d, buyList, arrival, canReceive, canManage }: { d: CampaignDetail; buyList: BuyList; arrival: ArrivalLine[]; canReceive: boolean; canManage: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState<DetailTab>("follow");
  const [confirm, setConfirm] = useState<"active" | "closed" | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const origin = useSyncExternalStore(noopSubscribe, () => window.location.origin, () => "");

  const products = [...new Map(d.quotas.map((q) => [q.productId, q])).values()];
  const totals = d.quotas.reduce((t, q) => ({ quota: t.quota + q.quota, paid: t.paid + q.paid, reserved: t.reserved + q.reserved, remaining: t.remaining + q.remaining, revenue: t.revenue + q.paid * q.priceFcfa }), { quota: 0, paid: 0, reserved: 0, remaining: 0, revenue: 0 });
  const link = `${origin}/precommande/${d.slug}`;
  const [announce, setAnnounce] = useState(() =>
    announcementText({
      name: d.name,
      models: products.map((q) => ({ name: q.productName, priceFcfa: q.priceFcfa })),
      startsAt: new Date(d.startsAt),
      endsAt: new Date(d.endsAt),
      link: "[lien de la campagne]",
    }),
  );
  const announceText = announce.replace("[lien de la campagne]", link);

  function markOrdered() {
    setMessage(null);
    start(async () => {
      const r = await markCampaignOrderedAction(d.id);
      if (r.ok) {
        setMessage({ kind: "ok", text: r.orders ? `${r.orders} commande${r.orders > 1 ? "s" : ""} passée${r.orders > 1 ? "s" : ""} « Commandée chez le fournisseur ».` : "Aucune commande payée à passer." });
        router.refresh();
      } else setMessage({ kind: "error", text: r.message });
    });
  }
  function change(next: "active" | "closed") {
    setMessage(null);
    start(async () => {
      const r = await setCampaignStatusAction(d.id, next);
      setConfirm(null);
      if (r.ok) {
        setMessage({ kind: "ok", text: next === "active" ? "Campagne publiée." : "Campagne clôturée." });
        router.refresh();
      } else setMessage({ kind: "error", text: r.message });
    });
  }
  async function copy(text: string, ok: string) {
    try {
      await navigator.clipboard.writeText(text);
      setMessage({ kind: "ok", text: ok });
    } catch {
      setMessage({ kind: "error", text: "Copie impossible : sélectionnez le texte à la main." });
    }
  }
  function exportCsv() {
    const header = ["Modèle", ...buyList.sizes.map((s) => `EU ${formatSize(s)}`), "Total"];
    const rows = buyList.lines.map((l) => [l.productName, ...buyList.sizes.map((s) => String(l.cells[s] ?? 0)), String(l.total)]);
    const total = ["Total à commander", ...buyList.sizes.map((s) => String(buyList.totals[s])), String(buyList.grand)];
    const csv = [header, ...rows, total].map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(";")).join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `liste-achat-${d.slug}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const running = d.phase === "open" || d.phase === "grace";
  return (
    <>
      <div className="head-row" style={{ alignItems: "flex-start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <Link href="/admin/preorders" className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start", marginLeft: -12 }}><Icon name="back" small />Toutes les campagnes</Link>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h2 className="disp" style={{ margin: 0, fontSize: 26, lineHeight: "32px" }}>{d.name}</h2>
            <span className={PHASE_BADGE[d.phase]}><span className="dot" />{PHASE_LABEL[d.phase]}</span>
          </div>
          <span className="muted" style={{ fontSize: 13 }}>
            {formatDateTime(new Date(d.startsAt))} → {formatDateTime(new Date(d.endsAt))} · {d.allowPromo ? "codes promo autorisés" : "codes promo non autorisés"}
          </span>
        </div>
        {canManage && (
          <div style={{ display: "flex", gap: 8 }}>
            {d.status === "draft" && <button type="button" className="btn btn-primary" disabled={pending} onClick={() => setConfirm("active")}>Publier la campagne</button>}
            {d.status === "active" && <button type="button" className="btn btn-danger-ghost" disabled={pending} onClick={() => setConfirm("closed")}>Clôturer la campagne</button>}
          </div>
        )}
      </div>

      <div role="status" aria-live="polite">
        {message && <div className="banner" style={{ background: message.kind === "error" ? "var(--signal-tint)" : "var(--sunken)", color: message.kind === "error" ? "var(--signal-ink)" : "var(--ink)" }}>{message.text}</div>}
      </div>
      {confirm && (
        <div className="confirm" role="alertdialog" aria-label={confirm === "active" ? "Publier la campagne ?" : "Clôturer la campagne ?"}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
            <strong style={{ fontWeight: 600 }}>{confirm === "active" ? "Publier la campagne ?" : "Clôturer la campagne ?"}</strong>
            <span className="muted" style={{ fontSize: 13 }}>
              {confirm === "active"
                ? "Elle quitte l’état de brouillon : les dates et les quotas ne se changent plus ici, et elle s’ouvre aux réservations à sa date de début."
                : "Plus aucune nouvelle réservation, tout de suite. Les paires déjà réservées ou payées restent valables. Cette action est définitive."}
            </span>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirm(null)}>Retour</button>
            <button type="button" className="btn btn-primary" disabled={pending} onClick={() => change(confirm)}>{pending ? "…" : confirm === "active" ? "Publier" : "Clôturer"}</button>
          </div>
        </div>
      )}

      <div className="tabs" role="tablist">
        {([["follow", "Suivi"], ["buy", "Liste d’achat"], ...(canReceive && d.status !== "draft" ? [["arrival", "Arrivage"]] : []), ["announce", "Annonce"]] as [DetailTab, string][]).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      {tab === "follow" && (
        <>
          <div className="kpis">
            <Kpi label="Payées" value={String(totals.paid)} sub="seront commandées" />
            <Kpi label="Réservées" value={String(totals.reserved)} sub="en attente de paiement" tone="var(--signal-ink)" />
            <Kpi label="Restantes" value={String(totals.remaining)} sub={`sur ${totals.quota} de quota`} />
            <Kpi label="CA prévu" value={formatFcfa(totals.revenue)} sub="paires payées × prix spécial" small />
          </div>
          {products.map((pr) => {
            const lines = d.quotas.filter((q) => q.productId === pr.productId);
            const cost = campaignUnitCost(pr.purchasePriceFcfa, d.fees);
            return (
              <section key={pr.productId} className="card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
                <div className="sec-title">
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    <strong style={{ fontWeight: 600, fontSize: 16 }}>{pr.productName}</strong>
                    <span className="muted" style={{ fontSize: 13 }}>Prix spécial {formatFcfa(pr.priceFcfa)}{canManage ? ` · revient prévu ${formatFcfa(cost)}` : ""}</span>
                  </div>
                  <span className="muted" style={{ fontSize: 13 }}>{lines.reduce((n, q) => n + q.paid, 0)} payées · {lines.reduce((n, q) => n + q.reserved, 0)} réservées · {lines.reduce((n, q) => n + q.quota, 0)} quota</span>
                </div>
                <div className="sizes">
                  {lines.map((q) => (
                    <div key={q.quotaId} className={`sz${q.remaining === 0 ? " out" : ""}`}>
                      <span style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                        <strong style={{ fontWeight: 600 }}>EU {formatSize(q.sizeX10)}</strong>
                        <span className="faint">{q.remaining === 0 ? "complet" : `${q.remaining} restante${q.remaining > 1 ? "s" : ""}`}</span>
                      </span>
                      <span className="fill" style={{ height: 6 }}>
                        <span style={{ width: `${(q.paid / q.quota) * 100}%`, background: "var(--acid)", borderRight: "1px solid var(--olive)" }} />
                        <span style={{ width: `${(q.reserved / q.quota) * 100}%`, background: "var(--signal)" }} />
                      </span>
                      <span className="muted" style={{ fontSize: 12, whiteSpace: "nowrap" }}>{q.paid} payée(s) · {q.reserved} rés. sur {q.quota}</span>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
          <div className="muted" style={{ display: "flex", gap: 16, fontSize: 12, flexWrap: "wrap" }}>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}><span style={{ width: 12, height: 8, borderRadius: 2, background: "var(--acid)", border: "1px solid var(--olive)" }} />Payées</span>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}><span style={{ width: 12, height: 8, borderRadius: 2, background: "var(--signal)" }} />Réservées, non payées</span>
            <span>À la fin de la campagne : plus de nouvelle réservation, celles en cours expirent au plus tard 12 h après.</span>
          </div>
        </>
      )}

      {tab === "buy" && (
        <section className="card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="sec-title">
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <h3 className="h3">Liste d’achat fournisseur</h3>
              <span className="muted" style={{ fontSize: 13 }}>Uniquement les paires payées. Les réservations non payées ne sont jamais commandées.</span>
            </div>
            <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="btn btn-secondary btn-sm" disabled={buyList.grand === 0} onClick={exportCsv}>Exporter la liste</button>
              {canReceive && d.status !== "draft" && (
                <button type="button" className="btn btn-primary btn-sm" disabled={pending || buyList.grand === 0 || running} onClick={markOrdered} title={running ? "Disponible après la fin de la campagne et le délai de grâce" : undefined}>Commande fournisseur passée</button>
              )}
            </span>
          </div>
          {buyList.grand === 0 ? (
            <p className="muted" style={{ margin: 0 }}>Aucune paire payée pour le moment.</p>
          ) : (
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Modèle</th>
                    {buyList.sizes.map((s) => <th key={s} className="r">EU {formatSize(s)}</th>)}
                    <th className="r">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {buyList.lines.map((l) => (
                    <tr key={l.productId}>
                      <td style={{ fontWeight: 600 }}>{l.productName}</td>
                      {buyList.sizes.map((s) => <td key={s} className="r">{l.cells[s] ?? "—"}</td>)}
                      <td className="r" style={{ fontWeight: 700 }}>{l.total}</td>
                    </tr>
                  ))}
                  <tr>
                    <td style={{ fontWeight: 600, background: "var(--surface-2)" }}>Total à commander</td>
                    {buyList.sizes.map((s) => <td key={s} className="r" style={{ fontWeight: 600, background: "var(--surface-2)" }}>{buyList.totals[s]}</td>)}
                    <td className="r disp" style={{ background: "var(--surface-2)", fontSize: 18 }}>{buyList.grand}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          {running && (
            <div className="banner" style={{ background: "var(--signal-tint)", color: "var(--signal-ink)" }}>
              Campagne en cours : la liste change encore. Exportez-la après la fin de la campagne et le délai de grâce de 12 h.
            </div>
          )}
        </section>
      )}

      {tab === "arrival" && <ArrivalTab campaignId={d.id} lines={arrival} />}

      {tab === "announce" && (
        <section className="card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12, maxWidth: 760 }}>
          <div className="sec-title">
            <h3 className="h3">Annonce de lancement</h3>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => copy(announceText, "Texte copié.")}>Copier le texte</button>
          </div>
          <label className="lbl" htmlFor="announce-text">Texte de l’annonce</label>
          <textarea id="announce-text" className="input" value={announce} onChange={(e) => setAnnounce(e.target.value)} style={{ minHeight: 220, lineHeight: "22px" }} />
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", borderRadius: 12, background: "var(--sunken)", flexWrap: "wrap" }}>
            <span style={{ flex: 1, fontFamily: "ui-monospace, Menlo, monospace", fontSize: 13, overflowWrap: "anywhere" }}>{link}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => copy(link, "Lien copié.")}>Copier le lien</button>
          </div>
          <span className="faint" style={{ fontSize: 12 }}>Pour les statuts WhatsApp, Instagram et TikTok. Le lien ne fonctionnera qu’une fois la page de la campagne construite côté client.</span>
        </section>
      )}
    </>
  );
}

function Kpi({ label, value, sub, tone, small }: { label: string; value: string; sub: string; tone?: string; small?: boolean }) {
  return (
    <div className="card" style={{ padding: 16 }}>
      <span className="ov" style={{ fontSize: 10 }}>{label}</span>
      <div className="disp" style={{ fontSize: small ? 22 : 28, lineHeight: small ? "36px" : undefined, color: tone }}>{value}</div>
      <span className="faint" style={{ fontSize: 12 }}>{sub}</span>
    </div>
  );
}
