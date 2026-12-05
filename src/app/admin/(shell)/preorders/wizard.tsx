"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import type { CatalogModel } from "@/db/queries/preorders";
import { formatFcfa } from "@/lib/rules/money";
import { campaignUnitCost, CAMPAIGN_ERROR_TEXT, NEW_MODEL_PREFIX } from "@/lib/rules/preorder";
import { EMPTY_WIZARD, stepErrors, toDraft, totalQuota, WIZARD_STEPS, type WizardModel, type WizardState } from "@/lib/rules/preorder-form";
import { marginRatePercent } from "@/lib/rules/product";
import { allSizes, formatSize } from "@/lib/rules/sizes";

import { thumbnailUrl } from "@/lib/rules/catalog";
import { MAX_PHOTOS, nextAngle, type PhotoInput } from "@/lib/rules/photos";

import { Icon } from "../../_components/icons";
import { signPhotoUploadAction } from "../products/actions";
import { uploadPhoto } from "../products/upload-photo";

import { createCampaignAction } from "./actions";

type Ref = { id: string; name: string };

const STEP_TITLES = ["Nom et modèles", "Frais prévus", "Dates de la campagne", "Pointures et quotas", "Options et récapitulatif"];
const SIZES = allSizes();
const digits = (text: string): number => (/^\d{1,9}$/.test(text.replace(/[\s  ]/g, "")) ? Number(text.replace(/[\s  ]/g, "")) : Number.NaN);

export function Wizard({ models, brands, categories }: { models: CatalogModel[]; brands: Ref[]; categories: Ref[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [step, setStep] = useState(1);
  const [s, setS] = useState<WizardState>(EMPTY_WIZARD);
  const [serverError, setServerError] = useState<string | null>(null);

  const errors = stepErrors(step, s);
  const blocked = errors.length > 0;
  const set = (patch: Partial<WizardState>) => setS((prev) => ({ ...prev, ...patch }));
  const setModel = (id: string, patch: Partial<WizardModel>) => set({ models: s.models.map((m) => (m.id === id ? { ...m, ...patch } : m)) });

  function create() {
    setServerError(null);
    start(async () => {
      const r = await createCampaignAction(s);
      if (r.ok) router.push(`/admin/preorders?c=${r.id}`);
      else setServerError(r.message);
    });
  }

  const draft = toDraft(s);
  return (
    <>
      <div className="head-row" style={{ alignItems: "flex-start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span className="ov">Nouvelle campagne · étape {step} sur 5</span>
          <h2 className="disp" style={{ margin: 0, fontSize: 26, lineHeight: "32px" }}>{STEP_TITLES[step - 1]}</h2>
        </div>
        <Link className="btn btn-ghost btn-sm" href="/admin/preorders">Annuler</Link>
      </div>

      <nav className="wiz card" style={{ padding: "14px 18px" }} aria-label="Étapes">
        {WIZARD_STEPS.map((label, i) => {
          const n = i + 1;
          return (
            <span key={label} style={{ display: "contents" }}>
              <span className={`stp${n === step ? " cur" : ""}`} aria-current={n === step ? "step" : undefined}>
                <span className={`step-n${n < step ? " done" : n === step ? " cur" : ""}`}>{n < step ? <Icon name="check" small /> : n}</span>
                {label}
              </span>
              {n < 5 && <span className="ln" aria-hidden="true" />}
            </span>
          );
        })}
      </nav>

      <section className="card" style={{ padding: 24, display: "flex", flexDirection: "column", gap: 20, minHeight: 360 }}>
        {step === 1 && <StepModels s={s} set={set} setModel={setModel} models={models} brands={brands} categories={categories} />}
        {step === 2 && <StepFees s={s} set={set} />}
        {step === 3 && <StepDates s={s} set={set} />}
        {step === 4 && <StepQuotas s={s} setModel={setModel} />}
        {step === 5 && (
          <>
            <label style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "14px 16px", border: "1px solid var(--line)", borderRadius: 12, maxWidth: 720, cursor: "pointer" }}>
              <input type="checkbox" checked={s.allowPromo} onChange={(e) => set({ allowPromo: e.target.checked })} style={{ marginTop: 3, width: 18, height: 18, accentColor: "var(--ink)" }} />
              <span style={{ display: "flex", flexDirection: "column" }}>
                <strong style={{ fontWeight: 600 }}>Autoriser les codes promo sur cette campagne</strong>
                <span className="muted" style={{ fontSize: 13 }}>Exception : par défaut, les codes ne se cumulent pas avec un prix de précommande.</span>
              </span>
            </label>
            <div className="card" style={{ padding: 16, maxWidth: 720, display: "flex", flexDirection: "column", gap: 6, background: "var(--surface-2)" }}>
              <span className="ov" style={{ fontSize: 10 }}>Récapitulatif</span>
              <Kv k="Nom" v={s.name} />
              <Kv k="Modèles" v={s.models.map((m) => m.name).join(", ")} />
              <Kv k="Quota total" v={`${s.models.reduce((n, m) => n + totalQuota(m), 0)} paires`} />
              <Kv k="Dates" v={draft.startsAt && draft.endsAt ? `${s.startText.replace("T", " ")} → ${s.endText.replace("T", " ")}` : "—"} />
              <Kv k="Codes promo" v={s.allowPromo ? "autorisés" : "non autorisés"} />
            </div>
            <span className="faint" style={{ fontSize: 12 }}>
              La campagne est créée en brouillon : invisible des clients tant que vous ne l’avez pas publiée. Le client accepte les conditions de précommande avant de valider (texte défini dans les CGV).
            </span>
          </>
        )}

        <div style={{ marginTop: "auto", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, paddingTop: 16, borderTop: "1px solid var(--line)", flexWrap: "wrap" }}>
          <span role="alert" className="err-t">{serverError ?? (blocked ? CAMPAIGN_ERROR_TEXT[errors[0]] : "")}</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn btn-ghost" disabled={step === 1 || pending} onClick={() => setStep(step - 1)}>Retour</button>
            {step < 5 ? (
              <button type="button" className="btn btn-primary" disabled={blocked} onClick={() => setStep(step + 1)}>Continuer</button>
            ) : (
              <button type="button" className="btn btn-primary" disabled={pending} onClick={create}>{pending ? "…" : "Créer la campagne"}</button>
            )}
          </div>
        </div>
      </section>
    </>
  );
}

function Kv({ k, v }: { k: string; v: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, minHeight: 28, alignItems: "baseline" }}>
      <span>{k}</span>
      <strong style={{ fontWeight: 600, textAlign: "right" }}>{v}</strong>
    </div>
  );
}

type StepProps = { s: WizardState; set: (p: Partial<WizardState>) => void };

function StepModels({ s, set, setModel, models, brands, categories }: StepProps & { setModel: (id: string, p: Partial<WizardModel>) => void; models: CatalogModel[]; brands: Ref[]; categories: Ref[] }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [nm, setNm] = useState({ name: "", brandId: "", categoryId: "", sale: "", buy: "" });
  const [photos, setPhotos] = useState<PhotoInput[]>([]);
  const [uploading, setUploading] = useState(0);
  const [photoError, setPhotoError] = useState<string | null>(null);

  async function addPhotos(files: FileList) {
    const room = MAX_PHOTOS - photos.length;
    const batch = [...files].slice(0, Math.max(0, room));
    setPhotoError(files.length > batch.length ? `${MAX_PHOTOS} photos au maximum.` : null);
    if (batch.length === 0) return;
    const signed = await signPhotoUploadAction();
    if (!signed.ok) return setPhotoError(signed.message);
    setUploading(batch.length);
    const added: PhotoInput[] = [];
    for (const file of batch) {
      try {
        const up = await uploadPhoto(file, signed.upload);
        added.push({ ...up, label: nextAngle([...photos, ...added].map((p) => p.label)) });
      } catch (e) {
        setPhotoError(e instanceof Error ? e.message : "L’envoi de la photo a échoué.");
      }
      setUploading((n) => n - 1);
    }
    setPhotos((prev) => [...prev, ...added].slice(0, MAX_PHOTOS));
  }

  const term = q.trim().toLowerCase();
  const results = models.filter((m) => !s.models.some((x) => x.id === m.id) && (term === "" || `${m.brand} ${m.name}`.toLowerCase().includes(term))).slice(0, 6);
  const nmValid = nm.name.trim() !== "" && nm.brandId !== "" && nm.categoryId !== "" && digits(nm.sale) > 0 && Number.isFinite(digits(nm.buy));

  function add(m: CatalogModel) {
    set({ models: [...s.models, { id: m.id, name: `${m.brand} ${m.name}`, brand: m.brand, salePriceFcfa: m.salePriceFcfa, priceText: "", purchaseText: String(m.purchasePriceFcfa), sizes: {} }] });
  }
  function addNew() {
    const key = Math.random().toString(36).slice(2, 10);
    const brand = brands.find((b) => b.id === nm.brandId)?.name ?? "";
    set({
      newModels: [...s.newModels, { key, name: nm.name.trim(), brandId: nm.brandId, categoryId: nm.categoryId, salePriceFcfa: digits(nm.sale), purchasePriceFcfa: digits(nm.buy), ...(photos.length ? { photos } : {}) }],
      models: [...s.models, { id: `${NEW_MODEL_PREFIX}${key}`, name: `${brand} ${nm.name.trim()}`, brand, salePriceFcfa: digits(nm.sale), priceText: "", purchaseText: nm.buy, sizes: {} }],
    });
    setNm({ name: "", brandId: "", categoryId: "", sale: "", buy: "" });
    setPhotos([]);
    setPhotoError(null);
    setOpen(false);
  }
  function remove(id: string) {
    set({ models: s.models.filter((m) => m.id !== id), newModels: s.newModels.filter((n) => `${NEW_MODEL_PREFIX}${n.key}` !== id) });
  }

  return (
    <>
      <div className="field" style={{ maxWidth: 560 }}>
        <label className="lbl" htmlFor="c-name">Nom de la campagne</label>
        <input id="c-name" className="input" value={s.name} maxLength={120} placeholder="Ex. Drop New Balance 1906R · janvier" onChange={(e) => set({ name: e.target.value })} />
      </div>
      <div className="two">
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <span className="lbl" style={{ margin: 0 }}>Modèles de la campagne, prix spécial et prix d’achat (FCFA)</span>
          {s.models.map((m) => {
            const isNew = m.id.startsWith(NEW_MODEL_PREFIX);
            return (
              <div key={m.id} className="model-row">
                <span className="name" style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                  <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <strong style={{ fontWeight: 600, fontSize: 14 }}>{m.name}</strong>
                    {isNew && <span className="badge st-livreur" style={{ height: 20, fontSize: 11 }}>Nouveau</span>}
                  </span>
                  <span className="faint" style={{ fontSize: 12 }}>Catalogue {formatFcfa(m.salePriceFcfa)}</span>
                </span>
                <input className="input" inputMode="numeric" aria-label={`Prix spécial, ${m.name}`} placeholder="Prix spécial" value={m.priceText} onChange={(e) => setModel(m.id, { priceText: e.target.value })} style={{ height: 40 }} />
                <input className="input" inputMode="numeric" aria-label={`Prix d’achat, ${m.name}`} placeholder="Prix d’achat" value={m.purchaseText} onChange={(e) => setModel(m.id, { purchaseText: e.target.value })} style={{ height: 40 }} />
                <button type="button" className="btn btn-ghost btn-icon" aria-label={`Retirer ${m.name}`} onClick={() => remove(m.id)}><Icon name="close" small /></button>
              </div>
            );
          })}
          {s.models.length === 0 && (
            <div className="muted" style={{ padding: 20, border: "1.5px dashed var(--line-2)", borderRadius: 12, textAlign: "center", fontSize: 13 }}>
              Aucun modèle. Ajoutez-en depuis le catalogue ou créez-en un pour cette précommande.
            </div>
          )}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 14, borderRadius: 14, background: "var(--sunken)", border: "1px solid var(--line)" }}>
          <input className="input" aria-label="Ajouter un modèle du catalogue" placeholder="Ajouter un modèle du catalogue…" value={q} onChange={(e) => setQ(e.target.value)} style={{ height: 40 }} />
          {results.map((m) => (
            <button key={m.id} type="button" className="choice" onClick={() => add(m)}>
              <span style={{ flex: 1, display: "flex", flexDirection: "column" }}>
                <strong style={{ fontWeight: 600, fontSize: 13 }}>{m.brand} {m.name}</strong>
                <span className="faint" style={{ fontSize: 12 }}>{m.category} · {formatFcfa(m.salePriceFcfa)}</span>
              </span>
              <Icon name="plus" small />
            </button>
          ))}
          {results.length === 0 && <span className="faint" style={{ fontSize: 12 }}>Aucun modèle correspondant.</span>}
          <div style={{ height: 1, background: "var(--line-2)" }} />
          {!open ? (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}><Icon name="plus" small />Nouveau modèle pour cette précommande</button>
              <span className="faint" style={{ fontSize: 12 }}>Pour un modèle pas encore au catalogue.</span>
            </>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <strong style={{ fontWeight: 600, fontSize: 14 }}>Nouveau modèle</strong>
              <input className="input" aria-label="Nom du modèle" placeholder="Nom (ex. 1906R Silver)" value={nm.name} onChange={(e) => setNm({ ...nm, name: e.target.value })} style={{ height: 40 }} />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <select className="input" aria-label="Marque" value={nm.brandId} onChange={(e) => setNm({ ...nm, brandId: e.target.value })} style={{ height: 40 }}>
                  <option value="">Marque…</option>
                  {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
                <select className="input" aria-label="Catégorie" value={nm.categoryId} onChange={(e) => setNm({ ...nm, categoryId: e.target.value })} style={{ height: 40 }}>
                  <option value="">Catégorie…</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <input className="input" inputMode="numeric" aria-label="Prix du catalogue" placeholder="Prix du catalogue" value={nm.sale} onChange={(e) => setNm({ ...nm, sale: e.target.value })} style={{ height: 40 }} />
                <input className="input" inputMode="numeric" aria-label="Prix d’achat prévu" placeholder="Prix d’achat prévu" value={nm.buy} onChange={(e) => setNm({ ...nm, buy: e.target.value })} style={{ height: 40 }} />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {photos.map((p, i) => (
                    <span key={p.publicId} style={{ position: "relative" }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={thumbnailUrl(p.url, 160)} alt={`Photo ${i + 1}${p.label ? ` (${p.label})` : ""}`} width={64} height={64} style={{ borderRadius: 10, objectFit: "cover", border: "1px solid var(--line-2)", display: "block" }} />
                      <button type="button" className="btn btn-secondary btn-sm btn-icon" aria-label={`Retirer la photo ${i + 1}`} onClick={() => setPhotos((prev) => prev.filter((x) => x.publicId !== p.publicId))} style={{ position: "absolute", top: -8, right: -8, width: 28, height: 28 }}><Icon name="close" small /></button>
                    </span>
                  ))}
                </div>
                <label className="btn btn-secondary btn-sm" style={{ alignSelf: "flex-start", cursor: "pointer", minHeight: 44 }}>
                  <Icon name="plus" small />{uploading > 0 ? `Envoi… (${uploading})` : "Ajouter des photos"}
                  <input type="file" accept="image/*" multiple hidden disabled={uploading > 0 || photos.length >= MAX_PHOTOS} onChange={(e) => { if (e.target.files) void addPhotos(e.target.files); e.target.value = ""; }} />
                </label>
                {photoError && <span role="alert" className="err-t">{photoError}</span>}
              </div>
              <span className="faint" style={{ fontSize: 12 }}>La fiche est créée « Masqué », sans stock, visible seulement dans la campagne. La première photo sert de vignette ; {MAX_PHOTOS} au maximum.</span>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Annuler</button>
                <button type="button" className="btn btn-primary btn-sm" disabled={!nmValid || uploading > 0} onClick={addNew}>Ajouter à la campagne</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function StepFees({ s, set }: StepProps) {
  const fees = s.fees;
  const update = (i: number, patch: Partial<(typeof fees)[number]>) => set({ fees: fees.map((f, j) => (j === i ? { ...f, ...patch } : f)) });
  const total = fees.reduce((n, f) => n + (Number.isFinite(digits(f.amountText)) ? digits(f.amountText) : 0), 0);
  const draft = toDraft(s);
  return (
    <>
      <span className="muted">Frais prévus par paire, ajoutés au prix d’achat pour estimer le prix de revient et la marge. Vous pouvez laisser vide.</span>
      {fees.map((f, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 200px 44px", gap: 12, maxWidth: 700 }}>
          <input className="input" aria-label="Libellé du frais" placeholder="Ex. Transport, douane…" value={f.label} onChange={(e) => update(i, { label: e.target.value })} />
          <input className="input" inputMode="numeric" aria-label="Montant du frais (FCFA)" placeholder="Montant (FCFA)" value={f.amountText} onChange={(e) => update(i, { amountText: e.target.value })} />
          <button type="button" className="btn btn-ghost btn-icon" aria-label="Retirer ce frais" onClick={() => set({ fees: fees.length > 1 ? fees.filter((_, j) => j !== i) : [{ label: "", amountText: "" }] })}><Icon name="close" small /></button>
        </div>
      ))}
      <div><button type="button" className="btn btn-secondary btn-sm" onClick={() => set({ fees: [...fees, { label: "", amountText: "" }] })}><Icon name="plus" small />Ajouter un frais</button></div>
      <div className="card" style={{ padding: "14px 16px", maxWidth: 700, background: "var(--surface-2)" }}>
        {s.models.map((m, i) => {
          const price = draft.products[i].priceFcfa;
          const buy = draft.products[i].purchasePriceFcfa;
          const cost = Number.isFinite(buy) ? campaignUnitCost(buy, [{ label: "", amountFcfa: total }]) : null;
          const margin = cost !== null && Number.isFinite(price) ? marginRatePercent(price, cost) : null;
          return (
            <div key={m.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, minHeight: 28, alignItems: "baseline" }}>
              <span>{m.name}</span>
              <span><span className="faint">revient {cost === null ? "—" : formatFcfa(cost)} · </span><strong style={{ fontWeight: 600 }}>marge {margin === null ? "—" : `${margin} %`}</strong></span>
            </div>
          );
        })}
      </div>
    </>
  );
}

function StepDates({ s, set }: StepProps) {
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,280px))", gap: 16 }}>
        <div className="field">
          <label className="lbl" htmlFor="c-start">Début</label>
          <input id="c-start" className="input" type="datetime-local" value={s.startText} onChange={(e) => set({ startText: e.target.value })} />
        </div>
        <div className="field">
          <label className="lbl" htmlFor="c-end">Fin</label>
          <input id="c-end" className="input" type="datetime-local" value={s.endText} onChange={(e) => set({ endText: e.target.value })} />
        </div>
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>Heures du Bénin (UTC+1).</p>
      <div className="banner" style={{ background: "var(--sunken)", maxWidth: 720 }}>
        À la fin : plus de nouvelle réservation. Les réservations en cours expirent au plus tard 12 h après la fin (délai de grâce).
      </div>
    </>
  );
}

function StepQuotas({ s, setModel }: { s: WizardState; setModel: (id: string, p: Partial<WizardModel>) => void }) {
  return (
    <>
      <span className="muted">Cochez les pointures proposées pour chaque modèle (36 à 50, demi-pointures comprises), puis indiquez le quota : le nombre maximum de paires réservables.</span>
      {s.models.map((m) => {
        const checked = Object.keys(m.sizes).map(Number).sort((a, b) => a - b);
        return (
          <div key={m.id} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <strong style={{ fontWeight: 600 }}>{m.name}</strong>
              <span className="faint" style={{ fontSize: 12 }}>{checked.length} pointure{checked.length > 1 ? "s" : ""} cochée{checked.length > 1 ? "s" : ""}</span>
            </div>
            <div className="szpick" role="group" aria-label={`Pointures proposées · ${m.name}`}>
              {SIZES.map((z) => {
                const on = z in m.sizes;
                return (
                  <button
                    key={z}
                    type="button"
                    className={`${z % 10 === 5 ? "half " : ""}${on ? "on" : ""}`}
                    aria-pressed={on}
                    onClick={() => {
                      const next = { ...m.sizes };
                      if (on) delete next[z];
                      else next[z] = "";
                      setModel(m.id, { sizes: next });
                    }}
                  >
                    {formatSize(z)}
                  </button>
                );
              })}
            </div>
            {checked.length > 0 && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(64px,1fr))", gap: 8 }}>
                {checked.map((z) => (
                  <label key={z} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <span className="faint" style={{ fontSize: 11, textAlign: "center" }}>EU {formatSize(z)}</span>
                    <input className="input" inputMode="numeric" placeholder="—" aria-label={`Quota ${m.name} EU ${formatSize(z)}`} value={m.sizes[z]} onChange={(e) => setModel(m.id, { sizes: { ...m.sizes, [z]: e.target.value } })} style={{ height: 44, padding: 0, textAlign: "center", fontWeight: 600 }} />
                  </label>
                ))}
              </div>
            )}
            <span className="faint" style={{ fontSize: 12 }}>{totalQuota(m)} paires au total</span>
          </div>
        );
      })}
    </>
  );
}
