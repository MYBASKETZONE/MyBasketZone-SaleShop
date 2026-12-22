"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState, useTransition } from "react";

import type { CatalogModel } from "@/db/queries/preorders";
import type { PromoMonthStats, PromoSummary, PromoUse } from "@/db/queries/promo";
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

type Props = { codes: PromoSummary[]; month: PromoMonthStats; selected: PromoSummary | null; uses: PromoUse[]; creating: boolean; models: CatalogModel[] };

const LIST = "/admin/promo-codes";

/** La liste reste affichée ; création et détail s'ouvrent dans un panneau (plein écran sur mobile). */
export function PromoCodesView({ codes, month, selected, uses, creating, models }: Props) {
  return (
    <div className="prm">
      <List codes={codes} month={month} currentId={selected?.id ?? null} />
      {creating ? <Create models={models} /> : selected && <Detail key={selected.id} code={selected} uses={uses} />}
    </div>
  );
}

function Panel({ label, head, foot, children, onSubmit }: { label: string; head: ReactNode; foot: ReactNode; children: ReactNode; onSubmit?: (e: React.FormEvent) => void }) {
  const router = useRouter();
  const ref = useRef<HTMLElement>(null);
  const close = () => router.push(LIST, { scroll: false });
  useEffect(() => ref.current?.focus(), []);
  const content = (
    <>
      <div className="panel-head">
        <Link href={LIST} scroll={false} className="btn btn-ghost btn-icon only-m" aria-label="Retour"><Icon name="back" /></Link>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1, minWidth: 0 }}>{head}</div>
        <Link href={LIST} scroll={false} className="btn btn-ghost btn-icon only-d" aria-label="Fermer"><Icon name="close" /></Link>
      </div>
      <div className="panel-body">{children}</div>
      <div className="panel-foot">{foot}</div>
    </>
  );
  return (
    <aside ref={ref} tabIndex={-1} className="panel" role="dialog" aria-label={label} onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
      {onSubmit ? <form className="panel-form" onSubmit={onSubmit} noValidate>{content}</form> : content}
    </aside>
  );
}

const TABS: { id: "all" | PromoStatus; label: string }[] = [
  { id: "all", label: "Tous" },
  { id: "active", label: "Actifs" },
  { id: "scheduled", label: "Programmés" },
  { id: "expired", label: "Expirés" },
  { id: "exhausted", label: "Épuisés" },
];

function UsesBar({ code }: { code: PromoSummary }) {
  const ratio = code.maxUses ? Math.min(1, code.uses / code.maxUses) : 0;
  return (
    <span className="fill" aria-hidden="true">
      <span style={{ width: `${ratio * 100}%`, background: ratio >= 1 ? "var(--signal)" : "var(--ink)" }} />
    </span>
  );
}

const Badge = ({ status, small = false }: { status: PromoStatus; small?: boolean }) => (
  <span className={BADGE[status]} style={small ? { height: 22, fontSize: 11 } : undefined}><span className="dot" />{PROMO_STATUS_LABEL[status]}</span>
);

const plural = (n: number, one: string) => `${n} ${one}${n > 1 ? "s" : ""}`;

function List({ codes, month, currentId }: { codes: PromoSummary[]; month: PromoMonthStats; currentId: string | null }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("all");
  const match = (c: PromoSummary, t: typeof tab) => t === "all" || c.status === t || (t === "expired" && c.status === "stopped");
  const shown = codes.filter((c) => match(c, tab));
  const active = codes.filter((c) => c.status === "active").length;
  const href = (c: PromoSummary) => `${LIST}?c=${c.id}`;
  const empty = codes.length === 0 ? "Aucun code promo pour le moment." : "Aucun code dans cet onglet.";

  return (
    <>
      <header className="page-head">
        <span className="ov only-d">Générés par l’administrateur · communiqués sur WhatsApp et les réseaux</span>
        <span className="ov only-m" style={{ fontSize: 10 }}>{plural(active, "actif")} · {plural(month.uses, "utilisation")} ce mois</span>
        <Link className="btn btn-primary btn-sm only-d" href={`${LIST}?nouveau=1`} scroll={false}><Icon name="plus" small />Nouveau code</Link>
      </header>

      <div className="kpis only-d">
        <div className="card"><span className="ov">Codes actifs</span><div className="disp">{active}</div></div>
        <div className="card">
          <span className="ov">Utilisations ce mois</span><div className="disp">{month.uses}</div>
          <span className="faint">{month.uses === 0 ? "aucune pour le moment" : month.reserved === 0 ? "toutes payées" : `dont ${plural(month.reserved, "réservée")}, non ${month.reserved > 1 ? "payées" : "payée"}`}</span>
        </div>
        <div className="card">
          <span className="ov">Remises accordées ce mois</span><div className="disp">{formatFcfa(month.grantedFcfa)}</div>
          <span className="faint">déduites du CA et du bénéfice</span>
        </div>
      </div>

      <div className="tabs only-d" role="group" aria-label="Filtre par statut">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={tab === t.id ? "on" : ""} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}<span className="n">{codes.filter((c) => match(c, t.id)).length}</span>
          </button>
        ))}
      </div>
      <div className="chips only-m" role="group" aria-label="Filtre par statut">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={tab === t.id ? "pill on" : "pill"} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}<span className="n">{codes.filter((c) => match(c, t.id)).length}</span>
          </button>
        ))}
      </div>

      <div className="table-wrap only-d">
        <table className="tbl">
          <thead>
            <tr><th>Code</th><th>Remise</th><th>Validité</th><th>Utilisations</th><th>Produits</th><th>Statut</th><th className="r">Remises accordées</th></tr>
          </thead>
          <tbody>
            {shown.map((c) => (
              <tr key={c.id} className={c.id === currentId ? "sel" : undefined}>
                <td><Link href={href(c)} scroll={false} aria-label={`Voir le code ${c.code}`}><span className="code">{c.code}</span></Link></td>
                <td style={{ fontWeight: 600 }}>{valueLabel(c)}</td>
                <td className="muted">{period(c)}</td>
                <td>
                  <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <UsesBar code={c} />
                    <span>{c.uses} / {c.maxUses ?? "∞"}</span>
                  </span>
                </td>
                <td className="muted">{scope(c)}{c.allowOnPreorder ? " · précommande" : ""}</td>
                <td><Badge status={c.status} /></td>
                <td className="r" style={{ fontWeight: 600 }}>{c.grantedFcfa ? formatFcfa(c.grantedFcfa) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <div className="muted" style={{ padding: 40, textAlign: "center" }}>{empty}</div>}
      </div>

      <div className="cards only-m">
        {shown.map((c) => (
          <Link key={c.id} href={href(c)} scroll={false} className="mcardb">
            <span className="line"><span className="code-m">{c.code}</span><Badge status={c.status} small /></span>
            <span className="line" style={{ fontSize: 13 }}><strong style={{ fontWeight: 600 }}>{valueLabel(c)}</strong><span className="muted">{period(c)}</span></span>
            <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <UsesBar code={c} />
              <span className="faint" style={{ fontSize: 12 }}>{c.uses} / {c.maxUses ?? "∞"}</span>
            </span>
            <span className="faint" style={{ fontSize: 12 }}>{scope(c)}{c.allowOnPreorder ? " · précommande" : ""}</span>
          </Link>
        ))}
        {shown.length === 0 && <div className="card muted" style={{ padding: 32, textAlign: "center" }}>{empty}</div>}
      </div>

      <span className="faint only-d" style={{ fontSize: 12 }}>Un seul code et une seule paire remisée par commande. L’utilisation est réservée avec la commande, rendue si la commande est interrompue, consommée au paiement.</span>
      <span className="faint only-m" style={{ fontSize: 12 }}>Un code et une paire remisée par commande. Utilisation réservée avec la commande, rendue si interrompue, consommée au paiement.</span>
      <Link className="fab only-m" href={`${LIST}?nouveau=1`} scroll={false} aria-label="Nouveau code"><Icon name="plus" size={24} /></Link>
    </>
  );
}

function redemptionLabel(u: PromoUse): [string, string] {
  if (u.state === "reserved") return ["Réservée", "badge st-attente"];
  if (u.state === "released") return ["Rendue", "badge st-interrompue"];
  return u.cancelled ? ["Consommée · annulée", "badge st-interrompue"] : ["Consommée", "badge st-payee"];
}

function Detail({ code, uses }: { code: PromoSummary; uses: PromoUse[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const canStop = code.status === "active" || code.status === "scheduled";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code.code);
      setMessage("Code copié.");
    } catch {
      setMessage("Copie impossible.");
    }
  };

  return (
    <Panel
      label={`Détail du code ${code.code}`}
      head={
        <>
          <span style={{ alignSelf: "flex-start" }}><Badge status={code.status} /></span>
          <h2 className="code-m" style={{ margin: 0, fontSize: 22 }}>{code.code}</h2>
          <span className="muted" style={{ fontSize: 13 }}>
            {valueLabel(code)} · {period(code)} · {scope(code)} · {code.oneUsePerPhone ? "1 utilisation par numéro" : "multi-usage"}
            {code.allowOnPreorder ? " · précommande autorisée si la campagne l’autorise" : ""}
          </span>
        </>
      }
      foot={
        confirm ? (
          <>
            <span style={{ fontSize: 13, flex: "1 1 100%" }}>Désactiver ce code ? Les commandes déjà réservées le gardent.</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirm(false)}>Retour</button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={pending}
              onClick={() => start(async () => {
                const r = await stopPromoAction(code.id);
                setConfirm(false);
                setMessage(r.ok ? "Code désactivé." : r.message);
                router.refresh();
              })}
            >
              Désactiver
            </button>
          </>
        ) : (
          <>
            {canStop && <button type="button" className="btn btn-danger-ghost btn-sm" onClick={() => setConfirm(true)}>Désactiver le code</button>}
            <span role="status" aria-live="polite" style={{ fontSize: 13, color: "var(--olive)", fontWeight: 500, marginLeft: "auto" }}>{message}</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={copy}>Copier le code</button>
          </>
        )
      }
    >
      <div className="two-up">
        <div className="card"><span className="faint">Utilisations</span><div>{code.uses} / {code.maxUses ?? "∞"}</div></div>
        <div className="card"><span className="faint">Total des remises</span><div>{formatFcfa(code.grantedFcfa)}</div></div>
      </div>
      {code.productNames.length > 2 && <span className="muted" style={{ fontSize: 13 }}>Produits : {code.productNames.join(", ")}</span>}
      <span className="lbl" style={{ margin: 0 }}>Commandes concernées</span>
      {uses.length === 0 ? (
        <div className="muted" style={{ padding: 16, textAlign: "center", fontSize: 13 }}>Pas encore utilisé.</div>
      ) : (
        <ul className="uses">
          {uses.map((u) => {
            const [label, badge] = redemptionLabel(u);
            return (
              <li key={u.orderId}>
                <Link href={`/admin/orders?c=${u.orderId}`}>
                  <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                    <strong style={{ fontWeight: 600, fontSize: 13 }}>{u.reference} · {u.customer}</strong>
                    <span className="faint" style={{ fontSize: 12 }}>{u.pair} · EU {formatSize(u.sizeX10)}</span>
                  </span>
                  <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                    <strong style={{ fontWeight: 600, fontSize: 13, textDecoration: u.cancelled || u.state === "released" ? "line-through" : undefined }}>− {formatFcfa(u.discountFcfa)}</strong>
                    <span className={badge} style={{ height: 20, fontSize: 10 }}>{label}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {uses.some((u) => u.cancelled && u.state === "consumed") && (
        <span className="faint" style={{ fontSize: 12 }}>Commande annulée : l’utilisation reste consommée, la remise ne compte plus dans le total.</span>
      )}
    </Panel>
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
  const off = value ? promoDiscount({ type: f.type, value }, 65_000) : 0;
  const example = off
    ? `Sur une paire à ${formatFcfa(65_000)} : − ${formatFcfa(off)}, payée ${formatFcfa(65_000 - off)}.${f.type === "fixed" ? " La remise ne dépasse jamais le prix de la paire." : ""}`
    : f.type === "percent" ? "Saisissez un pourcentage." : "Saisissez un montant.";
  const shown = models.filter((m) => `${m.brand} ${m.name}`.toLowerCase().includes(q.trim().toLowerCase()));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await createPromoAction({ ...f, productIds: some ? f.productIds : [] });
      if (r.ok) router.push(`${LIST}?c=${r.id}`, { scroll: false });
      else { setErrors(r.errors ?? {}); setMessage(r.message); }
    });
  }
  const err = (k: keyof PromoForm) => errors[k] && <span className="err-t">{errors[k]}</span>;

  return (
    <Panel
      label="Nouveau code promo"
      onSubmit={submit}
      head={<><span className="ov">Création</span><h2 style={{ margin: 0, fontWeight: 600, fontSize: 20 }}>Nouveau code promo</h2></>}
      foot={
        <>
          <Link href={LIST} scroll={false} className="btn btn-ghost only-d" style={{ marginLeft: "auto" }}>Annuler</Link>
          <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? "Création…" : "Créer le code"}</button>
        </>
      }
    >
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
        {err("valueText") || <span className="hint">{f.type === "percent" ? `Entre 1 et ${PERCENT_MAX} %, appliqué à une seule paire.` : `Au moins ${FIXED_MIN_FCFA} FCFA, sur une seule paire choisie par le client.`}</span>}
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
      <div className="card example"><span className="ov">Exemple</span><span>{example}</span></div>
      <span role="alert" className="err-t">{message}</span>
    </Panel>
  );
}
