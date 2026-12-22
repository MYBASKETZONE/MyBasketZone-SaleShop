"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import type { Journal, JournalRow, SellableProduct } from "@/db/queries/offplatform";
import { formatFcfa } from "@/lib/rules/money";
import {
  CHANNEL_LABELS,
  CHANNELS,
  type CorrectionScope,
  type CorrectionSign,
  MAX_FEE_LINES,
  MAX_NOTE_LENGTH,
  offplatformLedger,
  parseFcfa,
  priceHint,
  type SaleChannel,
  shortName,
  validateCorrection,
  validateSale,
  validateVoidNote,
} from "@/lib/rules/offplatform";
import { formatNational, parseBeninPhone } from "@/lib/rules/phone";
import { formatSize } from "@/lib/rules/sizes";
import { formatJournalWhen, formatTime } from "@/lib/rules/time";

import { Icon } from "../../_components/icons";

import { recordCorrectionAction, recordSaleAction, type SaleActionResult, type VoidActionResult, voidSaleAction } from "./actions";
import "./sales.css";

type Product = Omit<SellableProduct, "unitCostFcfa"> & { unitCostFcfa: number | null };
type Fee = { label: string; amountText: string };
type Props = { products: Product[]; journal: Journal; canCorrect: boolean; canVoid: boolean; canSeeProfit: boolean; now: string };

/** Le nom du produit contient déjà souvent la marque (« Adidas Samba »). */
const fullName = (p: { brand: string; name: string }) => (p.name.toLowerCase().startsWith(p.brand.toLowerCase()) ? p.name : `${p.brand} ${p.name}`);
const signed = (n: number) => `${n < 0 ? "− " : "+ "}${formatFcfa(Math.abs(n))}`;

export function SalesView({ products, journal, canCorrect, canVoid, canSeeProfit, now }: Props) {
  const [type, setType] = useState<"sale" | "corr">("sale");
  const [toast, setToast] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [filter, setFilter] = useState<"all" | "sale" | "correction">("all");
  const [voiding, setVoiding] = useState<JournalRow | null>(null);

  function notify(text: string) {
    clearTimeout(timer.current);
    setToast(text);
    timer.current = setTimeout(() => setToast(""), 6000);
  }

  const shown = type === "corr" && canCorrect ? "corr" : "sale";
  const rows = journal.rows.filter((r) => filter === "all" || (filter === "sale" ? r.kind === "sale" : r.kind !== "sale"));
  const nowDate = new Date(now);

  return (
    <div className="sal">
      <p className="ov only-d" style={{ margin: 0 }}>Ventes conclues sur WhatsApp, Instagram ou en boutique{canCorrect ? " · corrections" : ""}</p>
      <div className="sal-grid">
        <section className="card sal-form" aria-label="Nouvelle saisie">
          {canCorrect && (
            <div className="seg" role="group" aria-label="Type de saisie" style={{ display: "grid", gridTemplateColumns: "1fr 1fr" }}>
              <button type="button" className={shown === "sale" ? "on" : ""} aria-pressed={shown === "sale"} onClick={() => setType("sale")}>
                <span className="only-d">Vente hors plateforme</span>
                <span className="only-m">Vente</span>
              </button>
              <button type="button" className={shown === "corr" ? "on" : ""} aria-pressed={shown === "corr"} onClick={() => setType("corr")}>
                <span className="only-d">Correction financière</span>
                <span className="only-m">Correction</span>
              </button>
            </div>
          )}
          {shown === "sale" ? (
            <SaleForm products={products} canSeeProfit={canSeeProfit} onDone={notify} />
          ) : (
            <CorrectionForm onDone={notify} />
          )}
        </section>

        <section className="sal-journal only-d" aria-label="Journal des saisies">
          <div className="sec-title">
            <h2 className="h3" style={{ fontSize: 18, margin: 0 }}>Journal des saisies</h2>
            <div className="sal-filters" role="group" aria-label="Filtrer le journal">
              {(
                [
                  ["all", "Toutes", journal.sales + journal.corrections],
                  ["sale", "Ventes", journal.sales],
                  ["correction", "Corrections", journal.corrections],
                ] as const
              ).map(([key, label, n]) => (
                <button key={key} type="button" className={`pill${filter === key ? " on" : ""}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                  {label}
                  <span className="n">{n}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="card" style={{ overflow: "hidden" }}>
            <div style={{ overflowX: "auto" }}>
              <table className="tbl">
                <thead>
                  <tr><th>Date</th><th>Type</th><th>Détail</th><th>Auteur</th><th className="r">Montant</th>{canVoid && <th aria-label="Actions" />}</tr>
                </thead>
                <tbody>
                  {rows.length === 0 && (
                    <tr><td colSpan={canVoid ? 6 : 5} className="muted" style={{ textAlign: "center", height: 72 }}>Aucune saisie pour l’instant.</td></tr>
                  )}
                  {rows.map((j) => (
                    <tr key={j.id}>
                      <td className="muted">{formatJournalWhen(new Date(j.at), nowDate)}</td>
                      <td><span className={j.kind === "sale" && !j.voided ? "badge st-payee" : "badge sal-corr"}>{BADGE[j.kind]}{j.voided ? " · annulée" : ""}</span></td>
                      <td style={{ whiteSpace: "normal" }}>
                        <span style={{ display: "flex", flexDirection: "column" }}>
                          <span>{j.detail}</span>
                          <span className="faint" style={{ fontSize: 12 }}>{subline(j)}</span>
                        </span>
                      </td>
                      <td className="muted">{shortName(j.who)}</td>
                      <td className="r" style={{ fontWeight: 600, color: j.amountFcfa < 0 ? "var(--danger)" : undefined, textDecoration: j.voided ? "line-through" : undefined, opacity: j.voided ? 0.55 : 1 }}>{signed(j.amountFcfa)}</td>
                      {canVoid && (
                        <td className="r">
                          {j.kind === "sale" && !j.voided && (
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setVoiding(j)} aria-label={`Annuler la vente ${j.detail}`}>Annuler</button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <span className="faint" style={{ fontSize: 12 }}>Chaque saisie garde son auteur et sa date. Une correction ne se supprime pas : on la compense par une correction inverse.</span>
        </section>

        <section className="sal-recent only-m" aria-label="Dernières saisies">
          <span className="ov" style={{ fontSize: 10 }}>Dernières saisies</span>
          {journal.rows.slice(0, 4).map((j) => (
            <div key={j.id} className="card sal-recent-row">
              <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                <strong style={{ fontWeight: 600, fontSize: 13 }}>{j.detail}</strong>
                <span className="faint" style={{ fontSize: 12 }}>
                  {j.kind === "sale" && j.channel ? CHANNEL_LABELS[j.channel] : BADGE[j.kind]}{j.voided ? " · annulée" : ""} · {shortName(j.who)} · {formatJournalWhen(new Date(j.at), nowDate)}
                </span>
              </span>
              <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                <strong style={{ fontWeight: 600, fontSize: 13, whiteSpace: "nowrap", color: j.amountFcfa < 0 ? "var(--danger)" : undefined, textDecoration: j.voided ? "line-through" : undefined, opacity: j.voided ? 0.55 : 1 }}>{signed(j.amountFcfa)}</strong>
                {canVoid && j.kind === "sale" && !j.voided && (
                  <button type="button" className="btn btn-ghost btn-sm sal-void-m" onClick={() => setVoiding(j)} aria-label={`Annuler la vente ${j.detail}`}>Annuler</button>
                )}
              </span>
            </div>
          ))}
        </section>
      </div>

      {voiding && (
        <VoidDialog
          row={voiding}
          onClose={() => setVoiding(null)}
          onDone={(text) => {
            setVoiding(null);
            notify(text);
          }}
        />
      )}
      {toast && (
        <div className="toast-wrap" role="status" aria-live="polite">
          <div className="toast">
            <Icon name="check" />
            <span style={{ minWidth: 220 }}>{toast}</span>
          </div>
        </div>
      )}
    </div>
  );
}

const BADGE = { sale: "Vente", correction: "Correction", void: "Annulation" } as const;

function subline(j: JournalRow): string {
  if (j.kind === "void") return j.note ?? "";
  if (j.kind === "correction") return j.scope === "profit" ? "Bénéfice seulement" : "CA et bénéfice";
  const phone = j.phoneE164 ? `+229 ${formatNational(j.phoneE164.slice(4))}` : "";
  return [j.channel ? CHANNEL_LABELS[j.channel] : "", phone, j.feesFcfa > 0 ? `frais ${formatFcfa(j.feesFcfa)}` : ""].filter(Boolean).join(" · ");
}

function VoidDialog({ row, onClose, onDone }: { row: JournalRow; onClose: () => void; onDone: (text: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const checked = validateVoidNote(note);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  function confirm() {
    if (!checked.ok || !row.saleId) return;
    setError("");
    startTransition(async () => {
      const r = await voidSaleAction({ saleId: row.saleId, note }).catch((): VoidActionResult => ({ ok: false, message: "Connexion impossible : vérifiez le journal avant de réessayer." }));
      if (r.ok) onDone(`Vente annulée · ${row.detail} · stock + 1 · CA − ${formatFcfa(Math.abs(row.amountFcfa))}`);
      else setError(r.message);
    });
  }

  return (
    <dialog ref={ref} className="sal-dialog" aria-labelledby="vd-title" onClose={onClose} onCancel={(e) => { if (pending) e.preventDefault(); }}>
      <form method="dialog" onSubmit={(e) => { e.preventDefault(); confirm(); }} className="sal-dialog-body">
        <h2 id="vd-title" className="h3" style={{ fontSize: 18, margin: 0 }}>Annuler cette vente ?</h2>
        <p style={{ margin: 0, fontSize: 14, lineHeight: "21px" }}>
          <strong style={{ fontWeight: 600 }}>{row.detail}</strong> · {signed(row.amountFcfa)}. La paire retourne en stock et une écriture inverse est ajoutée au journal. La vente reste visible, marquée « annulée ».
        </p>
        <div>
          <label className="lbl" htmlFor="vd-note">Motif (obligatoire)</label>
          <textarea id="vd-note" className="input" maxLength={MAX_NOTE_LENGTH} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. mauvaise pointure saisie" style={{ height: "auto", minHeight: 80, padding: "10px 14px", resize: "vertical" }} />
        </div>
        {error && <p role="alert" className="sal-error">{error}</p>}
        <div className="sal-dialog-actions">
          <button type="button" className="btn btn-secondary" onClick={() => ref.current?.close()} disabled={pending}>Retour</button>
          <button type="submit" className="btn btn-primary" disabled={!checked.ok || pending}>{pending ? "Annulation…" : "Annuler la vente"}</button>
        </div>
      </form>
    </dialog>
  );
}

function SaleForm({ products, canSeeProfit, onDone }: { products: Product[]; canSeeProfit: boolean; onDone: (text: string) => void }) {
  const firstWithStock = products.find((p) => p.sizes.some((s) => s.available > 0)) ?? products[0];
  const [channel, setChannel] = useState<SaleChannel>("whatsapp");
  const [productId, setProductId] = useState(firstWithStock?.id ?? "");
  const [sizeId, setSizeId] = useState<string | null>(null);
  const [priceText, setPriceText] = useState(firstWithStock ? String(firstWithStock.salePriceFcfa) : "");
  const [phone, setPhone] = useState("");
  const [fees, setFees] = useState<Fee[]>([]);
  const [duplicate, setDuplicate] = useState<{ at: string; by: string } | null>(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const product = products.find((p) => p.id === productId);
  const size = product?.sizes.find((s) => s.id === sizeId) ?? null;
  const price = parseFcfa(priceText);
  const feesTotal = fees.reduce((n, f) => n + (parseFcfa(f.amountText) ?? 0), 0);
  const checked = validateSale({ channel, productSizeId: sizeId, priceText, phone, fees });
  const phoneCheck = phone.trim() === "" ? null : parseBeninPhone(phone);

  const edit = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setDuplicate(null);
    setError("");
  };

  function save(force: boolean) {
    if (!checked.ok || !size || !product) return;
    setError("");
    const label = `${product.name} EU ${formatSize(size.sizeX10)}`;
    startTransition(async () => {
      const r = await recordSaleAction({ channel, productSizeId: size.id, priceText, phone, fees, force }).catch((): SaleActionResult => ({ ok: false, message: "Connexion impossible : vérifiez le journal avant de réessayer." }));
      if (r.ok) {
        onDone(`Vente enregistrée · ${label} · stock − 1 · CA + ${formatFcfa(r.revenueFcfa)}`);
        setSizeId(null);
        setPhone("");
        setFees([]);
        setDuplicate(null);
        return;
      }
      if (r.duplicate) setDuplicate(r.duplicate);
      else setError(r.message);
    });
  }

  const effect = !size || !product
    ? "choisissez une pointure."
    : `stock de ${fullName(product)} EU ${formatSize(size.sizeX10)} : ${size.available} → ${size.available - 1} · chiffre d’affaires + ${formatFcfa(price ?? 0)}${
        canSeeProfit && product.unitCostFcfa !== null
          ? ` · bénéfice ${signed(offplatformLedger({ pricePaidFcfa: price ?? 0, unitCostFcfa: product.unitCostFcfa, feesFcfa: feesTotal }).profitDeltaFcfa)}${feesTotal > 0 ? " (frais déduits)" : ""}`
          : ""
      }.`;

  return (
    <form className="sal-fields" onSubmit={(e) => { e.preventDefault(); save(false); }}>
      <div>
        <span className="lbl" id="sv-channel">Canal</span>
        <div className="seg sal-channels" role="group" aria-labelledby="sv-channel">
          {CHANNELS.map((c) => (
            <button key={c} type="button" className={channel === c ? "on" : ""} aria-pressed={channel === c} onClick={() => edit(setChannel)(c)}>{CHANNEL_LABELS[c]}</button>
          ))}
        </div>
      </div>

      <div>
        <label className="lbl" htmlFor="sv-prod">Produit</label>
        <select
          id="sv-prod"
          className="input"
          value={productId}
          onChange={(e) => {
            const next = products.find((p) => p.id === e.target.value);
            edit(setProductId)(e.target.value);
            setSizeId(null);
            if (next) setPriceText(String(next.salePriceFcfa));
          }}
        >
          {products.map((p) => (
            <option key={p.id} value={p.id}>{fullName(p)} · {formatFcfa(p.salePriceFcfa).replace(/\u00a0FCFA$/, "")}</option>
          ))}
        </select>
      </div>

      <div>
        <span className="lbl" id="sv-size">Pointure</span>
        {product && product.sizes.length === 0 && <span className="hint">Ce produit n’a aucune pointure en stock.</span>}
        <div className="sal-sizes" role="group" aria-labelledby="sv-size">
          {product?.sizes.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`sz2${sizeId === s.id ? " on" : ""}`}
              disabled={s.available === 0}
              aria-pressed={s.available === 0 ? undefined : sizeId === s.id}
              aria-label={`EU ${formatSize(s.sizeX10)}, ${s.available === 0 ? "rupture" : `${s.available} disponible${s.available > 1 ? "s" : ""}`}`}
              onClick={() => edit(setSizeId)(s.id)}
            >
              {formatSize(s.sizeX10)}
              <small>{s.available === 0 ? "rupture" : `${s.available} dispo`}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="sal-two">
        <div>
          <label className="lbl" htmlFor="sv-price">Prix encaissé</label>
          <div style={{ position: "relative" }}>
            <input id="sv-price" className="input" inputMode="numeric" autoComplete="off" value={priceText} onChange={(e) => edit(setPriceText)(e.target.value)} style={{ fontWeight: 600, paddingRight: 56 }} />
            <span className="faint sal-unit">FCFA</span>
          </div>
          <span className="hint">{product ? priceHint(price, product.salePriceFcfa) : ""}</span>
        </div>
        <div>
          <label className="lbl" htmlFor="sv-num">Numéro du client</label>
          <input id="sv-num" className={`input${phoneCheck && !phoneCheck.ok ? " err" : ""}`} inputMode="tel" autoComplete="off" placeholder="+229 01 23 45 67 89" value={phone} onChange={(e) => edit(setPhone)(e.target.value)} aria-invalid={phoneCheck && !phoneCheck.ok ? true : undefined} />
          <span className="hint">{phoneCheck && !phoneCheck.ok ? phoneCheck.message : "Pour relier la vente et l’avis éventuel."}</span>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <span className="lbl" style={{ margin: 0 }}>Frais supplémentaires <span className="faint" style={{ fontWeight: 400 }}>· payés par la boutique</span></span>
        {fees.map((f, i) => (
          <div key={i} className="sal-fee">
            <input className="input" aria-label="Libellé du frais" placeholder="Ex. livraison offerte" value={f.label} onChange={(e) => edit(setFees)(fees.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            <div style={{ position: "relative" }}>
              <input className="input" aria-label="Montant du frais" inputMode="numeric" placeholder="0" value={f.amountText} onChange={(e) => edit(setFees)(fees.map((x, j) => (j === i ? { ...x, amountText: e.target.value } : x)))} style={{ paddingRight: 52 }} />
              <span className="faint sal-unit sal-unit-d">FCFA</span>
            </div>
            <button type="button" className="btn btn-ghost btn-icon" aria-label="Retirer ce frais" onClick={() => edit(setFees)(fees.filter((_, j) => j !== i))}><Icon name="close" /></button>
          </div>
        ))}
        {fees.length < MAX_FEE_LINES && (
          <button type="button" className="btn btn-ghost btn-sm sal-add" onClick={() => edit(setFees)([...fees, { label: "", amountText: "" }])}>
            <Icon name="plus" />
            Ajouter un frais (livraison offerte, emballage…)
          </button>
        )}
        {feesTotal > 0 && <span className="hint">Total {formatFcfa(feesTotal)} · déduit du bénéfice de la vente. Aucun effet sur le montant encaissé ni sur le chiffre d’affaires.</span>}
      </div>

      {duplicate && (
        <div role="alert" className="sal-alert">
          <strong style={{ fontWeight: 600, color: "var(--signal-ink)" }}>Doublon probable</strong>
          <span style={{ fontSize: 13 }}>Même numéro, même produit, aujourd’hui à {formatTime(new Date(duplicate.at))} par {shortName(duplicate.by)}. Vérifiez que ce n’est pas la même vente.</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDuplicate(null)}>Modifier</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={pending} onClick={() => save(true)}>Enregistrer quand même</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="sal-error">{error}</p>}

      <div className="effect">
        <Icon name="check" />
        <span><strong style={{ fontWeight: 600 }}>Effet :</strong> {effect}</span>
      </div>
      <div className="sal-save">
        <button type="submit" className="btn btn-primary btn-lg" style={{ width: "100%" }} disabled={!checked.ok || pending || duplicate !== null}>
          {pending ? "Enregistrement…" : "Enregistrer la vente"}
        </button>
      </div>
    </form>
  );
}

function CorrectionForm({ onDone }: { onDone: (text: string) => void }) {
  const [sign, setSign] = useState<CorrectionSign>("minus");
  const [scope, setScope] = useState<CorrectionScope>("profit");
  const [amountText, setAmountText] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const checked = validateCorrection({ sign, scope, amountText, note });
  const amount = parseFcfa(amountText) ?? 0;
  const delta = sign === "minus" ? -amount : amount;

  function save() {
    if (!checked.ok) return;
    setError("");
    startTransition(async () => {
      const r = await recordCorrectionAction({ sign, scope, amountText, note }).catch(() => ({ ok: false as const, message: "Connexion impossible : vérifiez le journal avant de réessayer." }));
      if (!r.ok) return setError(r.message);
      onDone("Correction enregistrée");
      setAmountText("");
      setNote("");
    });
  }

  return (
    <form className="sal-fields" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div>
        <span className="lbl" id="cv-sign">Sens</span>
        <div className="seg" role="group" aria-labelledby="cv-sign">
          <button type="button" className={sign === "plus" ? "on" : ""} aria-pressed={sign === "plus"} onClick={() => setSign("plus")}>Ajouter (+)</button>
          <button type="button" className={sign === "minus" ? "on" : ""} aria-pressed={sign === "minus"} onClick={() => setSign("minus")}>Retirer (−)</button>
        </div>
      </div>
      <div>
        <label className="lbl" htmlFor="cv-amt">Montant</label>
        <div style={{ position: "relative", maxWidth: 260 }}>
          <input id="cv-amt" className="input" inputMode="numeric" autoComplete="off" value={amountText} onChange={(e) => setAmountText(e.target.value)} style={{ fontWeight: 600, paddingRight: 56 }} />
          <span className="faint sal-unit">FCFA</span>
        </div>
      </div>
      <div>
        <span className="lbl" id="cv-scope">Ce qui est corrigé</span>
        <div className="seg" role="group" aria-labelledby="cv-scope">
          <button type="button" className={scope === "both" ? "on" : ""} aria-pressed={scope === "both"} onClick={() => setScope("both")}>CA et bénéfice</button>
          <button type="button" className={scope === "profit" ? "on" : ""} aria-pressed={scope === "profit"} onClick={() => setScope("profit")}>Bénéfice seulement</button>
        </div>
        <span className="hint" style={{ display: "block", marginTop: 6 }}>« Bénéfice seulement » pour un coût oublié (transport, frais de boutique).</span>
      </div>
      <div>
        <label className="lbl" htmlFor="cv-why">Motif (obligatoire)</label>
        <textarea id="cv-why" className="input" maxLength={MAX_NOTE_LENGTH} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. frais de transport du lot 12 non saisis" style={{ height: "auto", minHeight: 80, padding: "10px 14px", resize: "vertical" }} />
      </div>
      {error && <p role="alert" className="sal-error">{error}</p>}
      <div className="effect">
        <Icon name="check" />
        <span>
          <strong style={{ fontWeight: 600 }}>Effet :</strong>{" "}
          {amount > 0 ? `${scope === "both" ? "CA et bénéfice" : "bénéfice"} de la période ajusté de ${signed(delta)} ; aucun effet sur le stock.` : "saisissez un montant."}
        </span>
      </div>
      <div className="sal-save">
        <button type="submit" className="btn btn-primary btn-lg" style={{ width: "100%" }} disabled={!checked.ok || pending}>
          {pending ? "Enregistrement…" : "Enregistrer la correction"}
        </button>
      </div>
    </form>
  );
}
