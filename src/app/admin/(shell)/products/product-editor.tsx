"use client";

import { useRef, useState, useTransition } from "react";

import type { AdminProductRow } from "@/db/queries/products";
import { formatFcfa } from "@/lib/rules/money";
import {
  costPrice,
  marginPerPair,
  marginRatePercent,
  readiness,
  validateProductDraft,
} from "@/lib/rules/product";
import { MAX_PHOTOS, type PhotoInput, movePhoto, nextAngle } from "@/lib/rules/photos";
import { allSizes, formatSize } from "@/lib/rules/sizes";

import { Icon } from "../../_components/icons";
import { saveProductAction, signPhotoUploadAction } from "./actions";
import { uploadPhoto } from "./upload-photo";

export type Option = { id: string; name: string };

/** Valeurs de départ d'une nouvelle fiche (ajout manuel ou copie « autre coloris »). */
export type NewSeed = {
  mode: "new" | "dup";
  name: string;
  brandId: string;
  categoryId: string;
  sale: string;
  buy: string;
  fees: { label: string; amount: string }[];
  fromId?: string;
  fromName?: string;
};

export type SavedInfo = { id: string; name: string; created: boolean; hidden: boolean };

type Props = {
  product: AdminProductRow | null;
  seed: NewSeed | null;
  brands: Option[];
  categories: Option[];
  onClose: () => void;
  onSaved: (info: SavedInfo) => void;
  onDuplicate: (draft: NewSeed) => void;
  onArchive: (id: string, name: string) => void;
};

/** Aucun frais par défaut : le personnel ajoute les siens, s'il y en a. */
export const DEFAULT_FEES: { label: string; amount: string }[] = [];

const digits = (v: string) => v.replace(/\D/g, "");
const num = (v: string) => parseInt(digits(v), 10) || 0;
const SIZES = allSizes();

type Draft = {
  name: string;
  brandId: string;
  categoryId: string;
  sale: string;
  buy: string;
  fees: { label: string; amount: string }[];
  /** Pointures cochées → quantité saisie (texte). */
  sizes: Record<number, string>;
  hidden: boolean;
};

function initialDraft(product: AdminProductRow | null, seed: NewSeed | null, brands: Option[], categories: Option[]): Draft {
  if (product) {
    return {
      name: product.name,
      brandId: product.brandId,
      categoryId: product.categoryId,
      sale: String(product.salePriceFcfa),
      buy: product.purchasePriceFcfa > 0 ? String(product.purchasePriceFcfa) : "",
      fees: product.fees.map((f) => ({ label: f.label, amount: String(f.amountFcfa) })),
      sizes: Object.fromEntries(product.sizes.filter((s) => s.offered).map((s) => [s.sizeX10, String(s.stock - s.sold)])),
      hidden: product.isHidden,
    };
  }
  return {
    name: seed?.name ?? "",
    brandId: seed?.brandId || brands[0]?.id || "",
    categoryId: seed?.categoryId || categories[0]?.id || "",
    sale: seed?.sale ?? "",
    buy: seed?.buy ?? "",
    fees: seed?.fees ?? DEFAULT_FEES,
    sizes: {},
    hidden: true,
  };
}

export function ProductEditor({ product, seed, brands, categories, onClose, onSaved, onDuplicate, onArchive }: Props) {
  const mode = product ? "edit" : (seed?.mode ?? "new");
  const [d, setD] = useState<Draft>(() => initialDraft(product, seed, brands, categories));
  const [tried, setTried] = useState(false);
  const [delAsk, setDelAsk] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const initialPhotos: PhotoInput[] = (product?.images ?? []).map((i) => ({ url: i.url, publicId: i.publicId, label: i.label }));
  const [photos, setPhotos] = useState<PhotoInput[]>(initialPhotos);
  const [uploading, setUploading] = useState(0);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const patch = (p: Partial<Draft>) => setD((prev) => ({ ...prev, ...p }));
  /** Mise à jour à partir de l'état le plus récent (évite d'écraser deux changements rapprochés). */
  const update = (fn: (prev: Draft) => Partial<Draft>) => setD((prev) => ({ ...prev, ...fn(prev) }));

  const sale = num(d.sale);
  const buy = num(d.buy);
  const fees = d.fees.map((f) => ({ label: f.label, amountFcfa: num(f.amount) }));
  const cost = costPrice(buy, fees);
  const margin = marginPerPair(sale, cost);
  const rate = marginRatePercent(sale, cost);
  const selected = SIZES.filter((s) => d.sizes[s] !== undefined);
  const totalPairs = selected.reduce((n, s) => n + num(d.sizes[s]), 0);
  const photosChanged = photos.length !== initialPhotos.length || photos.some((p, i) => p.publicId !== initialPhotos[i]?.publicId);
  const ready = readiness({
    name: d.name,
    photoCount: photos.length,
    saleFcfa: sale,
    purchaseFcfa: buy,
    pairsInStock: totalPairs,
  });
  const visible = ready.ready && !d.hidden;
  const hasMargin = buy > 0 && sale > 0;
  const nameErr = tried && !ready.name;
  const saleErr = tried && sale === 0;
  const buyErr = buy === 0 && (tried || mode === "edit");

  const title = mode === "edit" ? d.name : mode === "dup" ? "Nouveau coloris" : "Nouveau produit";
  const brandName = brands.find((b) => b.id === d.brandId)?.name ?? "";
  const over = mode === "edit" ? `${brandName} · fiche produit` : mode === "dup" ? `Copie de ${seed?.fromName ?? ""}` : "Ajout manuel";
  const saveLabel = mode === "edit" ? "Enregistrer" : "Créer le produit";

  const addFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.type.startsWith("image/") || f.name !== "");
    if (list.length === 0) return;
    setPhotoError(null);
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) return setPhotoError(`Six photos au maximum par produit.`);
    const batch = list.slice(0, room);
    if (list.length > room) setPhotoError(`Six photos au maximum : seules les ${room} premières sont ajoutées.`);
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
    if (added.length > 0) setPhotos((prev) => [...prev, ...added].slice(0, MAX_PHOTOS));
  };

  const save = () => {
    if (!ready.name || sale === 0) {
      setTried(true);
      return;
    }
    const draft = {
      name: d.name,
      brandId: d.brandId,
      categoryId: d.categoryId,
      salePriceFcfa: sale,
      purchasePriceFcfa: buy,
      fees: fees.filter((f) => f.label.trim() || f.amountFcfa > 0).map((f) => ({ ...f, label: f.label.trim() || "Frais" })),
      sizes: selected.map((s) => ({ sizeX10: s, quantity: num(d.sizes[s]) })),
    };
    if (validateProductDraft(draft).length > 0) {
      setTried(true);
      setError("La fiche contient des erreurs. Vérifiez le nom, les prix et les quantités.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await saveProductAction({
        id: product?.id ?? null,
        draft,
        hidden: d.hidden,
        duplicatedFromId: seed?.fromId ?? null,
        images: photosChanged || !product ? photos : null,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      onSaved({ id: res.id, name: d.name.trim(), created: !product, hidden: !visible });
    });
  };

  const duplicate = () => {
    onDuplicate({
      mode: "dup",
      name: d.name.replace(/\s+\S+$/, "") + " ",
      brandId: d.brandId,
      categoryId: d.categoryId,
      sale: d.sale,
      buy: d.buy,
      fees: d.fees,
      fromId: product?.id,
      fromName: d.name,
    });
  };

  const readyRows: [string, boolean][] = [
    ["Au moins une photo", ready.photo],
    ["Prix de vente et prix d’achat renseignés", ready.price],
    ["Au moins une paire en stock", ready.stock],
  ];

  return (
    <aside
      className="panel"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="panel-head">
        {/* Mobile : retour à la liste */}
        <button type="button" className="mback only-m" onClick={onClose} aria-label="Retour à la liste">
          <Icon name="back" />
        </button>
        <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1, minWidth: 0 }}>
          <span className="ov">{over}</span>
          <h2 style={{ margin: 0, fontWeight: 600, fontSize: 20, lineHeight: "26px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</h2>
        </div>
        {mode === "edit" && (
          <button type="button" className="btn btn-secondary btn-icon only-m" onClick={() => setMoreOpen(true)} aria-label="Plus d’actions" style={{ width: 44, height: 44 }}>
            <Icon name="more" />
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-icon only-d" onClick={onClose} aria-label="Fermer">
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>

      <div className="panel-body">
        <section className="sec" aria-label="Photos">
          <div className="sec-title">
            <span className="lbl" style={{ margin: 0 }}>Photos · {photos.length}</span>
            <span className="faint" style={{ fontSize: 12 }}>
              <span className="vis-sub-d">La première est la couverture</span>
              <span className="vis-sub-m">1re = couverture</span>
            </span>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {photos.map((ph, i) => (
              <div className="thumb" key={ph.publicId}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ph.url} alt={ph.label ?? "Photo du produit"} />
                {i === 0 && <span className="cover">Couverture</span>}
                {ph.label && <span className="angle">{ph.label}</span>}
                <div className="tools">
                  <button type="button" onClick={() => setPhotos((l) => movePhoto(l, i, i - 1))} disabled={i === 0} aria-label="Déplacer vers la gauche">
                    <Icon name="back" small />
                  </button>
                  <button type="button" onClick={() => setPhotos((l) => l.filter((_, j) => j !== i))} aria-label="Retirer la photo">
                    <svg className="i i-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                  </button>
                  <button type="button" onClick={() => setPhotos((l) => movePhoto(l, i, i + 1))} disabled={i === photos.length - 1} aria-label="Déplacer vers la droite">
                    <Icon name="chevron" small />
                  </button>
                </div>
              </div>
            ))}
            {Array.from({ length: uploading }, (_, i) => (
              <div className="thumb" key={`up-${i}`} role="status" aria-label="Envoi de la photo en cours"><span className="skel" style={{ position: "absolute", inset: 0 }} /></div>
            ))}
            {photos.length + uploading < MAX_PHOTOS && (
              <>
                <button
                  type="button"
                  className={dragOver ? "drop over" : "drop"}
                  style={{ width: 96, height: 96, padding: 8, cursor: "pointer", color: "var(--ink)" }}
                  onClick={() => fileInput.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => { e.preventDefault(); setDragOver(false); void addFiles(e.dataTransfer.files); }}
                  aria-label="Ajouter une photo"
                >
                  <svg className="i only-d" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                  <svg className="i only-m" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
                  <span style={{ fontSize: 11, fontWeight: 500 }}><span className="vis-sub-d">Ajouter</span><span className="vis-sub-m">Photo</span></span>
                </button>
              </>
            )}
            <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = ""; }} />
          </div>
          {photoError && <span className="err-t" role="alert">{photoError}</span>}
          <span className="faint only-d" style={{ fontSize: 12 }}>Glissez-déposez vos photos ici (plusieurs angles). Elles sont allégées automatiquement pour le mobile.</span>
        </section>

        <section className="grid2" aria-label="Informations">
          <div style={{ gridColumn: "span 2" }}>
            <label className="lbl" htmlFor="p-name">Nom du produit</label>
            <input id="p-name" className={nameErr ? "input err" : "input"} value={d.name} onChange={(e) => patch({ name: e.target.value })} placeholder="Ex. Nike Dunk Low Panda" autoFocus={mode === "new"} />
            <span className="hint">Un coloris = un produit. Pour un autre coloris, utilisez « Dupliquer ».</span>
          </div>
          <div>
            <label className="lbl" htmlFor="p-brand">Marque</label>
            <select id="p-brand" className="input" value={d.brandId} onChange={(e) => patch({ brandId: e.target.value })}>
              {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          <div>
            <label className="lbl" htmlFor="p-cat">Catégorie</label>
            <select id="p-cat" className="input" value={d.categoryId} onChange={(e) => patch({ categoryId: e.target.value })}>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        </section>

        <section className="sec" style={{ gap: 14 }} aria-label="Prix">
          <span className="lbl" style={{ margin: 0 }}>Prix</span>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 16 }}>
            <div>
              <label className="lbl" htmlFor="p-sale">Prix de vente</label>
              <div style={{ position: "relative" }}>
                <input id="p-sale" className={saleErr ? "input err" : "input"} inputMode="numeric" value={d.sale} onChange={(e) => patch({ sale: digits(e.target.value) })} style={{ fontWeight: 600, paddingRight: 56 }} />
                <span className="faint" style={{ position: "absolute", right: 12, top: 12, fontSize: 12 }}>FCFA</span>
              </div>
            </div>
            <div>
              <label className="lbl" htmlFor="p-buy">Prix d’achat</label>
              <div style={{ position: "relative" }}>
                <input id="p-buy" className={buyErr ? "input err" : "input"} inputMode="numeric" value={d.buy} onChange={(e) => patch({ buy: digits(e.target.value) })} style={{ fontWeight: 600, paddingRight: 56 }} />
                <span className="faint" style={{ position: "absolute", right: 12, top: 12, fontSize: 12 }}>FCFA</span>
              </div>
              {buyErr && <span className="err-t">Obligatoire pour calculer la marge.</span>}
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <span className="lbl" style={{ margin: 0, fontSize: 12 }}>Frais additionnels par paire</span>
            {d.fees.map((f, i) => (
              <div className="fee-row" key={i}>
                <input className="input" aria-label="Libellé du frais" value={f.label} onChange={(e) => update((p) => ({ fees: p.fees.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) }))} style={{ height: 40 }} />
                <div style={{ position: "relative" }}>
                  <input className="input" aria-label="Montant du frais" inputMode="numeric" value={f.amount} onChange={(e) => update((p) => ({ fees: p.fees.map((x, j) => (j === i ? { ...x, amount: digits(e.target.value) } : x)) }))} style={{ height: 40, paddingRight: 52, textAlign: "right" }} />
                  <span className="faint" style={{ position: "absolute", right: 12, top: 10, fontSize: 12 }}>FCFA</span>
                </div>
                <button type="button" className="btn btn-ghost btn-icon" onClick={() => update((p) => ({ fees: p.fees.filter((_, j) => j !== i) }))} aria-label="Retirer ce frais">
                  <svg className="i i-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                </button>
              </div>
            ))}
            <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => update((p) => ({ fees: [...p.fees, { label: "", amount: "" }] }))}>
              <Icon name="plus" small />Ajouter un frais (transport, acheminement, boutique…)
            </button>
          </div>
          <div className="calc">
            <div><span className="faint" style={{ fontSize: 12 }}>Prix de revient</span><strong>{formatFcfa(cost)}</strong></div>
            <div><span className="faint" style={{ fontSize: 12 }}>Marge par paire</span><strong style={{ color: margin < 0 ? "var(--danger)" : "var(--ink)" }}>{hasMargin ? formatFcfa(margin) : "—"}</strong></div>
            <div style={{ background: margin > 0 && buy > 0 ? "var(--acid-tint)" : "transparent" }}><span className="faint" style={{ fontSize: 12 }}>Taux de marge</span><strong>{hasMargin && rate !== null ? `${rate} %` : "—"}</strong></div>
          </div>
        </section>

        <section className="sec" aria-label="Pointures">
          <div className="sec-title">
            <span className="lbl" style={{ margin: 0 }}>Pointures proposées au client</span>
            <span className="faint" style={{ fontSize: 12 }}>{selected.length} pointure{selected.length > 1 ? "s" : ""} · {totalPairs} paire{totalPairs > 1 ? "s" : ""}</span>
          </div>
          <span className="faint" style={{ fontSize: 12 }}>Cochez les pointures que le client pourra choisir (36 à 50, demi-pointures incluses), puis indiquez la quantité de chacune.</span>
          <div className="szpick" role="group" aria-label="Pointures proposées">
            {SIZES.map((s) => {
              const on = d.sizes[s] !== undefined;
              return (
                <button
                  key={s}
                  type="button"
                  className={`${on ? "on" : ""}${s % 10 !== 0 ? " half" : ""}`}
                  aria-pressed={on}
                  aria-label={`EU ${formatSize(s)}`}
                  onClick={() =>
                    update((p) => {
                      const next = { ...p.sizes };
                      if (next[s] !== undefined) delete next[s];
                      else next[s] = "";
                      return { sizes: next };
                    })
                  }
                >
                  {formatSize(s)}
                </button>
              );
            })}
          </div>
          {selected.length > 0 ? (
            <>
              <span className="lbl" style={{ margin: "4px 0 0", fontSize: 12 }}>Quantités</span>
              <div className="szgrid">
                {selected.map((s) => (
                  <label className="szcell" key={s}>
                    <span>EU {formatSize(s)}</span>
                    <input className={d.sizes[s] !== "" && num(d.sizes[s]) === 0 ? "input err" : "input"} inputMode="numeric" value={d.sizes[s]} placeholder="0" aria-label={`Quantité EU ${formatSize(s)}`} onChange={(e) => update((p) => ({ sizes: { ...p.sizes, [s]: digits(e.target.value) } }))} />
                  </label>
                ))}
              </div>
            </>
          ) : (
            <span className="hint">Aucune pointure cochée.</span>
          )}
          <span className="faint" style={{ fontSize: 12 }}>Une alerte part quand il reste 2 paires ou moins sur une pointure.</span>
        </section>

        <section className="sec" aria-label="Visibilité">
          <span className="lbl" style={{ margin: 0 }}>Visibilité</span>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 14, borderRadius: 14, background: "var(--sunken)" }}>
            <span className="ov" style={{ fontSize: 10 }}>Prêt à publier</span>
            {readyRows.map(([label, ok]) => (
              <span key={label} className={`check ${ok ? "ok" : "ko"}`}>
                <span className="ck">
                  <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ width: 12, height: 12, strokeWidth: 3 }}>
                    <path d={ok ? "m5 12.5 4.5 4.5L19 7" : "M6 6l12 12M18 6 6 18"} />
                  </svg>
                </span>
                {label}
              </span>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className={visible ? "choice on" : "choice"} onClick={() => patch({ hidden: false })} disabled={!ready.ready} aria-pressed={visible} style={{ flex: 1 }}>
              <span style={{ flex: 1, display: "flex", flexDirection: "column" }}>
                <strong style={{ fontWeight: 600 }}>Visible</strong>
                <span className="faint" style={{ fontSize: 12 }}><span className="vis-sub-d">Dans le catalogue client</span><span className="vis-sub-m">{ready.ready ? "Proposé" : "Liste incomplète"}</span></span>
              </span>
              {ready.ready && <span className="badge st-payee vis-sub-d" style={{ height: 20, fontSize: 11 }}>Proposé</span>}
            </button>
            <button type="button" className={!visible ? "choice on" : "choice"} onClick={() => patch({ hidden: true })} aria-pressed={!visible} style={{ flex: 1 }}>
              <span style={{ flex: 1, display: "flex", flexDirection: "column" }}>
                <strong style={{ fontWeight: 600 }}>Masqué</strong>
                <span className="faint" style={{ fontSize: 12 }}><span className="vis-sub-d">Visible par l’équipe seulement</span><span className="vis-sub-m">{ready.ready ? "Équipe seulement" : "Imposé pour l’instant"}</span></span>
              </span>
              {!ready.ready && <span className="badge st-attente vis-sub-d" style={{ height: 20, fontSize: 11 }}>Imposé</span>}
            </button>
          </div>
          {!ready.ready && <span style={{ fontSize: 12, color: "var(--signal-ink)" }}>Masqué automatiquement tant que la liste « Prêt à publier » n’est pas complète.</span>}
        </section>

        {error && <span className="err-t" role="alert">{error}</span>}
      </div>

      <div className="panel-foot">
        {mode === "edit" && product ? (
          delAsk ? (
            <span className="only-d" style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <span className="muted" style={{ fontSize: 13 }}>Supprimer définitivement ?</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDelAsk(false)}>Non</button>
              <button type="button" className="btn btn-danger btn-sm" onClick={() => onArchive(product.id, product.name)}>Supprimer</button>
            </span>
          ) : (
            <span className="only-d" style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn btn-danger-ghost btn-sm" onClick={() => setDelAsk(true)}>Supprimer</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={duplicate}>
                <svg className="i i-sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="13" height="13" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></svg>
                Dupliquer pour un autre coloris
              </button>
            </span>
          )
        ) : (
          <span className="only-d" />
        )}
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="btn btn-ghost only-d" onClick={onClose}>Annuler</button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={pending}>{pending ? "Enregistrement…" : saveLabel}</button>
        </div>
      </div>

      {moreOpen && product && (
        <>
          <button type="button" className="catch" aria-label="Fermer" onClick={() => { setMoreOpen(false); setDelAsk(false); }} />
          <div className="sheet" role="dialog" aria-label="Actions sur le produit">
            <span className="grab" />
            {delAsk ? (
              <>
                <strong style={{ fontWeight: 600 }}>Supprimer « {product.name} » ?</strong>
                <span className="muted" style={{ fontSize: 13 }}>Il disparaît du catalogue. Les commandes et statistiques passées restent intactes. Pour une rupture temporaire, préférez « Masqué ».</span>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <button type="button" className="btn btn-secondary btn-lg" onClick={() => setDelAsk(false)}>Retour</button>
                  <button type="button" className="btn btn-danger btn-lg" onClick={() => onArchive(product.id, product.name)}>Supprimer</button>
                </div>
              </>
            ) : (
              <div style={{ display: "flex", flexDirection: "column" }}>
                <button type="button" className="sitem" onClick={() => { setMoreOpen(false); duplicate(); }}>
                  <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="13" height="13" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></svg>
                  Dupliquer pour un autre coloris
                </button>
                <button type="button" className="sitem danger" onClick={() => setDelAsk(true)}>
                  <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>
                  Supprimer le produit
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </aside>
  );
}
