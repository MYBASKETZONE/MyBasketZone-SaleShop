"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import type { CatalogModel } from "@/db/queries/preorders";
import type { PromoSummary, PromoUse } from "@/db/queries/promo";
import { formatFcfa } from "@/lib/rules/money";
import { FIXED_MIN_FCFA, generatePromoCode, normalizeCode, PERCENT_MAX, promoDiscount, PROMO_STATUS_LABEL, type PromoForm, type PromoStatus } from "@/lib/rules/promo";
import { formatSize } from "@/lib/rules/sizes";
import { formatDay } from "@/lib/rules/time";

import { Icon } from "../../_components/icons";

import { createPromoAction, stopPromoAction } from "./actions";
import "./promo.css";

const BADGE: Record<PromoStatus, string> = {
  active: "badge st-payee",
  scheduled: "badge st-livreur",
  expired: "badge st-interrompue",
  exhausted: "badge st-attente",
  stopped: "badge st-interrompue",
};

const valueLabel = (c: { type: "fixed" | "percent"; value: number }) => (c.type === "percent" ? `− ${c.value} %` : `− ${formatFcfa(c.value)}`);
/** Dernier jour INCLUS : la fin enregistrée est le début du jour suivant. */
const period = (c: PromoSummary) => (c.startsAt && c.endsAt ? `${formatDay(c.startsAt)} → ${formatDay(new Date(c.endsAt.getTime() - 1))}` : "Sans limite de date");
const scope = (c: PromoSummary) => (c.productNames.length === 0 ? "Tous les produits" : c.productNames.length <= 2 ? c.productNames.join(", ") : `${c.productNames.length} produits`);

type Props = { codes: PromoSummary[]; selected: PromoSummary | null; uses: PromoUse[]; creating: boolean; models: CatalogModel[] };

export function PromoCodesView({ codes, selected, uses, creating, models }: Props) {
  if (creating) return <div className="prm"><Create models={models} /></div>;
  if (selected) return <div className="prm"><Detail code={selected} uses={uses} /></div>;
  return <div className="prm"><List codes={codes} /></div>;
}

const TABS: { id: "all" | PromoStatus; label: string }[] = [
  { id: "all", label: "Tous" },
  { id: "active", label: "Actifs" },
  { id: "scheduled", label: "Programmés" },
  { id: "expired", label: "Expirés" },
  { id: "exhausted", label: "Épuisés" },
];

function List({ codes }: { codes: PromoSummary[] }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("all");
  const match = (c: PromoSummary, t: typeof tab) => t === "all" || c.status === t || (t === "expired" && c.status === "stopped");
  const shown = codes.filter((c) => match(c, tab));
  return (
    <>
      <div className="head-row">
        <p className="ov" style={{ margin: 0 }}>Générés par l’administrateur · communiqués sur WhatsApp et les réseaux</p>
        <Link className="btn btn-primary btn-sm" href="/admin/promo-codes?nouveau=1"><Icon name="plus" small />Nouveau code</Link>
      </div>
      <div className="seg" role="group" aria-label="Filtre par statut">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={tab === t.id ? "on" : ""} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label} · {codes.filter((c) => match(c, t.id)).length}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <div className="card muted" style={{ padding: 48, textAlign: "center" }}>{codes.length === 0 ? "Aucun code promo pour le moment." : "Aucun code dans cet onglet."}</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Code</th><th>Remise</th><th>Validité</th><th>Utilisations</th><th>Produits</th><th>Statut</th><th className="r">Remises accordées</th></tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id}>
                  <td><Link className="code link" href={`/admin/promo-codes?c=${c.id}`}>{c.code}</Link></td>
                  <td style={{ fontWeight: 600 }}>{valueLabel(c)}</td>
                  <td className="muted">{period(c)}</td>
                  <td>
                    {c.uses} / {c.maxUses ?? "∞"}
                    {c.maxUses && <span className="bar" aria-hidden="true"><span style={{ width: `${Math.min(100, (c.uses / c.maxUses) * 100)}%` }} /></span>}
                  </td>
                  <td className="muted">{scope(c)}{c.allowOnPreorder ? " · précommande" : ""}</td>
                  <td><span className={BADGE[c.status]}><span className="dot" />{PROMO_STATUS_LABEL[c.status]}</span></td>
                  <td className="r" style={{ fontWeight: 600 }}>{formatFcfa(c.grantedFcfa)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Detail({ code, uses }: { code: PromoSummary; uses: PromoUse[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const canStop = code.status === "active" || code.status === "scheduled";
  const STATE = { reserved: ["Réservée", "badge st-attente"], consumed: ["Consommée", "badge st-payee"], released: ["Rendue", "badge st-interrompue"] } as const;
  return (
    <>
      <Link href="/admin/promo-codes" className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start", marginLeft: -12 }}><Icon name="back" small />Tous les codes</Link>
      <section className="panel">
        <span className={BADGE[code.status]} style={{ alignSelf: "flex-start" }}><span className="dot" />{PROMO_STATUS_LABEL[code.status]}</span>
        <h2 className="code" style={{ margin: 0, fontSize: 30 }}>{code.code}</h2>
        <p className="muted" style={{ margin: 0 }}>
          {valueLabel(code)} sur une paire · {period(code)} · {code.uses} / {code.maxUses ?? "∞"} utilisations · {code.oneUsePerPhone ? "1 utilisation par numéro" : "multi-usage"}
          {code.allowOnPreorder ? " · autorisé en précommande (si la campagne l’autorise aussi)" : ""}
        </p>
        <p className="muted" style={{ margin: 0 }}>{code.productNames.length === 0 ? "Tous les produits" : code.productNames.join(", ")}</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={async () => { try { await navigator.clipboard.writeText(code.code); setMessage("Code copié."); } catch { setMessage("Copie impossible."); } }}>Copier le code</button>
          {canStop && !confirm && <button type="button" className="btn btn-danger-ghost btn-sm" onClick={() => setConfirm(true)}>Désactiver…</button>}
          {confirm && (
            <>
              <span style={{ fontSize: 13 }}>Désactiver ce code ? Les commandes déjà réservées le gardent.</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirm(false)}>Retour</button>
              <button type="button" className="btn btn-danger btn-sm" disabled={pending} onClick={() => start(async () => { const r = await stopPromoAction(code.id); setConfirm(false); setMessage(r.ok ? "Code désactivé." : r.message); router.refresh(); })}>Désactiver</button>
            </>
          )}
          <span role="status" aria-live="polite" style={{ fontSize: 13, color: "var(--olive)", fontWeight: 500 }}>{message}</span>
        </div>
      </section>
      <section className="panel">
        <h3 className="disp" style={{ margin: 0, fontSize: 17 }}>Commandes concernées</h3>
        {uses.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>Aucune commande n’a utilisé ce code.</p>
        ) : (
          <ul className="uses">
            {uses.map((u) => (
              <li key={u.orderId}>
                <span style={{ display: "flex", flexDirection: "column" }}>
                  <Link className="link" href={`/admin/orders?c=${u.orderId}`} style={{ fontWeight: 600 }}>{u.reference} · {u.customer}</Link>
                  <span className="muted" style={{ fontSize: 13 }}>{u.pair} · EU {formatSize(u.sizeX10)}</span>
                </span>
                <span style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <strong style={{ fontWeight: 600 }}>− {formatFcfa(u.discountFcfa)}</strong>
                  <span className={STATE[u.state][1]}>{STATE[u.state][0]}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>Remises accordées (commandes payées) : <strong>{formatFcfa(code.grantedFcfa)}</strong></p>
      </section>
    </>
  );
}

const EMPTY: PromoForm = { code: "", type: "percent", valueText: "", startDay: "", endDay: "", maxText: "20", productIds: [], allowOnPreorder: false, oneUsePerPhone: true };

function Create({ models }: { models: CatalogModel[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [f, setF] = useState<PromoForm>(EMPTY);
  const [some, setSome] = useState(false);
  const [q, setQ] = useState("");
  const [errors, setErrors] = useState<Partial<Record<keyof PromoForm, string>>>({});
  const [message, setMessage] = useState<string | null>(null);
  const set = (patch: Partial<PromoForm>) => { setF((p) => ({ ...p, ...patch })); setErrors({}); setMessage(null); };
  const value = Number(f.valueText.replace(/\D/g, "")) || 0;
  const example = value ? promoDiscount({ type: f.type, value }, 65_000) : 0;
  const shown = models.filter((m) => `${m.brand} ${m.name}`.toLowerCase().includes(q.trim().toLowerCase()));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await createPromoAction({ ...f, productIds: some ? f.productIds : [] });
      if (r.ok) router.push(`/admin/promo-codes?c=${r.id}`);
      else { setErrors(r.errors ?? {}); setMessage(r.message); }
    });
  }
  const err = (k: keyof PromoForm) => errors[k] && <span className="err-t">{errors[k]}</span>;

  return (
    <form className="panel" onSubmit={submit} noValidate aria-label="Nouveau code promo">
      <div><span className="ov">Création</span><h2 style={{ margin: 0, fontWeight: 600, fontSize: 20 }}>Nouveau code promo</h2></div>
      <div className="field">
        <label className="lbl" htmlFor="pc-code">Code</label>
        <div style={{ display: "flex", gap: 8 }}>
          <input id="pc-code" className={`input${errors.code ? " err" : ""}`} value={f.code} onChange={(e) => set({ code: normalizeCode(e.target.value) })} style={{ fontFamily: "ui-monospace, Menlo, monospace", fontWeight: 600, letterSpacing: ".06em" }} />
          <button type="button" className="btn btn-secondary" onClick={() => set({ code: generatePromoCode() })}>Générer</button>
        </div>
        {err("code") || <span className="hint">{f.code ? `Le client tapera : ${f.code}` : "Lettres et chiffres, sans espace."}</span>}
      </div>
      <div className="field">
        <span className="lbl">Type de remise</span>
        <div className="seg" role="group" aria-label="Type de remise">
          <button type="button" className={f.type === "fixed" ? "on" : ""} aria-pressed={f.type === "fixed"} onClick={() => set({ type: "fixed" })}>Montant fixe</button>
          <button type="button" className={f.type === "percent" ? "on" : ""} aria-pressed={f.type === "percent"} onClick={() => set({ type: "percent" })}>Pourcentage</button>
        </div>
      </div>
      <div className="field" style={{ maxWidth: 260 }}>
        <label className="lbl" htmlFor="pc-val">{f.type === "percent" ? "Pourcentage (%)" : "Montant de la remise (FCFA)"}</label>
        <input id="pc-val" className={`input${errors.valueText ? " err" : ""}`} inputMode="numeric" value={f.valueText} onChange={(e) => set({ valueText: e.target.value })} />
        {err("valueText") || <span className="hint">{f.type === "percent" ? `Entre 1 et ${PERCENT_MAX} %, sur une seule paire.` : `Au moins ${FIXED_MIN_FCFA} FCFA, sur une seule paire.`}{example ? ` Sur 65 000 FCFA : − ${formatFcfa(example)}.` : ""}</span>}
      </div>
      <div className="two">
        <div className="field"><label className="lbl" htmlFor="pc-s">Valable du</label><input id="pc-s" className="input" type="date" value={f.startDay} onChange={(e) => set({ startDay: e.target.value })} />{err("startDay")}</div>
        <div className="field"><label className="lbl" htmlFor="pc-e">au (inclus)</label><input id="pc-e" className="input" type="date" value={f.endDay} onChange={(e) => set({ endDay: e.target.value })} />{err("endDay")}</div>
      </div>
      <div className="field" style={{ maxWidth: 200 }}>
        <label className="lbl" htmlFor="pc-max">Utilisations maximum</label>
        <input id="pc-max" className={`input${errors.maxText ? " err" : ""}`} inputMode="numeric" value={f.maxText} onChange={(e) => set({ maxText: e.target.value })} />
        {err("maxText")}
      </div>
      <div className="field">
        <span className="lbl">Produits concernés</span>
        <div className="seg" role="group" aria-label="Produits concernés">
          <button type="button" className={some ? "" : "on"} aria-pressed={!some} onClick={() => setSome(false)}>Tous les produits</button>
          <button type="button" className={some ? "on" : ""} aria-pressed={some} onClick={() => setSome(true)}>Sélection</button>
        </div>
        {some && (
          <>
            <input className="input" aria-label="Chercher un produit" placeholder="Chercher un produit…" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="products">
              {shown.map((m) => (
                <label key={m.id} className="check" style={{ padding: "8px 10px" }}>
                  <input type="checkbox" checked={f.productIds.includes(m.id)} onChange={(e) => set({ productIds: e.target.checked ? [...f.productIds, m.id] : f.productIds.filter((i) => i !== m.id) })} />
                  <span>{m.brand} {m.name}</span>
                </label>
              ))}
            </div>
            <span className="hint">{f.productIds.length === 0 ? "Aucun produit coché : le code vaudra pour tous." : `${f.productIds.length} produit(s) sélectionné(s).`}</span>
          </>
        )}
      </div>
      <label className="check">
        <input type="checkbox" checked={f.oneUsePerPhone} onChange={(e) => set({ oneUsePerPhone: e.target.checked })} />
        <span style={{ display: "flex", flexDirection: "column" }}><strong style={{ fontWeight: 600 }}>1 utilisation par numéro WhatsApp</strong><span className="muted" style={{ fontSize: 13 }}>Activé par défaut. Décochez pour un code multi-usage.</span></span>
      </label>
      <label className="check">
        <input type="checkbox" checked={f.allowOnPreorder} onChange={(e) => set({ allowOnPreorder: e.target.checked })} />
        <span style={{ display: "flex", flexDirection: "column" }}><strong style={{ fontWeight: 600 }}>Autoriser exceptionnellement en précommande</strong><span className="muted" style={{ fontSize: 13 }}>Il faut aussi que la campagne autorise les codes promo.</span></span>
      </label>
      <span role="alert" className="err-t">{message}</span>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <Link href="/admin/promo-codes" className="btn btn-ghost">Annuler</Link>
        <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? "…" : "Créer le code"}</button>
      </div>
    </form>
  );
}
