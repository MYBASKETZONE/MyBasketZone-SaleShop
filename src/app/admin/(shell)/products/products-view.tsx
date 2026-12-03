"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import type { AdminProductRow } from "@/db/queries/products";
import { formatFcfa } from "@/lib/rules/money";
import { marginRatePercent } from "@/lib/rules/product";
import {
  type ProductTab,
  filterProducts,
  headline,
  outOfStockSizes,
  pairsInStock,
  productCostFcfa,
  tabCounts,
  visibilityBadge,
} from "@/lib/rules/product-list";
import { formatSize } from "@/lib/rules/sizes";

import { Icon } from "../../_components/icons";
import { archiveAction, restoreAction, setHiddenAction } from "./actions";
import { DEFAULT_FEES, type NewSeed, type Option, ProductEditor, type SavedInfo } from "./product-editor";
import "./products.css";

export type ImportInfo = { date: string; productsCount: number } | null;

type Props = {
  products: AdminProductRow[];
  brands: Option[];
  categories: Option[];
  importInfo: ImportInfo;
};

type EditorTarget = { kind: "edit"; id: string } | { kind: "new"; seed: NewSeed | null } | null;
type Toast = { text: string; undo?: () => Promise<void> } | null;

const TABS: [ProductTab, string][] = [
  ["all", "Tous"],
  ["visible", "Visibles"],
  ["hidden", "Masqués"],
  ["no_photo", "Sans photo"],
];

const badgeOf = {
  no_photo: { label: "Sans photo", cls: "badge st-attente" },
  visible: { label: "Visible", cls: "badge st-payee" },
  hidden: { label: "Masqué", cls: "badge st-livreur" },
} as const;

const SHOE = (
  <>
    <path d="M3 15c0-2 .5-6 1.5-8l3 1 2.5 3 5 1.5c2.5.7 5 1.8 6 3.5v2H4a1 1 0 0 1-1-1z" />
    <path d="M3 17.5h19" />
  </>
);
const NO_PHOTO = (
  <>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="m3 15 5-5 4 4 3-3 6 6M3 3l18 18" />
  </>
);

function Thumb({ p, size }: { p: AdminProductRow; size: number }) {
  return (
    <span className="ph-tile" style={{ width: size, height: size, borderRadius: size > 40 ? 12 : 10 }}>
      {p.coverUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.coverUrl} alt="" />
      ) : (
        <svg className={size > 40 ? "i" : "i i-sm"} viewBox="0 0 24 24" aria-hidden="true" style={{ color: p.photoCount === 0 ? "var(--signal-ink)" : undefined }}>
          {p.photoCount === 0 ? NO_PHOTO : SHOE}
        </svg>
      )}
    </span>
  );
}

export function ProductsView({ products, brands, categories, importInfo }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [tab, setTab] = useState<ProductTab>("all");
  const [brandId, setBrandId] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [compact, setCompact] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editor, setEditor] = useState<EditorTarget>(null);
  const [bulkConfirm, setBulkConfirm] = useState(false);
  const [bannerHidden, setBannerHidden] = useState(false);
  const [toast, setToast] = useState<Toast>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const note = (text: string, undo?: () => Promise<void>) => {
    clearTimeout(timer.current);
    setToast({ text, undo });
    timer.current = setTimeout(() => setToast(null), 6000);
  };
  const refresh = () => startTransition(() => router.refresh());

  const counts = tabCounts(products);
  const list = filterProducts(products, { tab, brandId, query });
  const selIds = products.filter((p) => selected.has(p.id)).map((p) => p.id);
  const allSel = list.length > 0 && list.every((p) => selected.has(p.id));
  const editing = editor?.kind === "edit" ? (products.find((p) => p.id === editor.id) ?? null) : null;
  const brandCount = (id: string) => products.filter((p) => p.brandId === id).length;

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const p of list) {
        if (allSel) next.delete(p.id);
        else next.add(p.id);
      }
      return next;
    });

  const newProduct = () => setEditor({ kind: "new", seed: null });

  const onSaved = (info: SavedInfo) => {
    setEditor(null);
    if (info.created) setTab("all");
    note(`${info.created ? "Produit créé" : "Produit enregistré"} · ${info.hidden ? "Masqué" : "Visible"}`);
    refresh();
  };

  const archive = async (ids: string[], text: string) => {
    const res = await archiveAction(ids);
    if (!res.ok) return note(res.message);
    setSelected(new Set());
    setBulkConfirm(false);
    setEditor(null);
    note(text, async () => {
      await restoreAction(res.archived);
      refresh();
    });
    refresh();
  };

  const bulkHide = async () => {
    const before = products.filter((p) => selected.has(p.id) && !p.isHidden).map((p) => p.id);
    const res = await setHiddenAction(selIds, true);
    if (!res.ok) return note(res.message);
    setSelected(new Set());
    note(`${selIds.length} produit${selIds.length > 1 ? "s" : ""} masqué${selIds.length > 1 ? "s" : ""}`, async () => {
      if (before.length > 0) await setHiddenAction(before, false);
      refresh();
    });
    refresh();
  };

  const bulkShow = async () => {
    const res = await setHiddenAction(selIds, false);
    if (!res.ok) return note(res.message);
    setSelected(new Set());
    const n = res.skipped.length;
    note(n ? `${n} produit${n > 1 ? "s" : ""} incomplet${n > 1 ? "s" : ""} laissé${n > 1 ? "s" : ""} masqué${n > 1 ? "s" : ""}` : "Produits rendus visibles", async () => {
      if (res.changed.length > 0) await setHiddenAction(res.changed, true);
      refresh();
    });
    refresh();
  };

  const selLabel = `${selIds.length} produit${selIds.length > 1 ? "s" : ""}`;
  const emptyTitle = tab === "no_photo" ? "Tous les produits ont une photo" : "Aucun produit ne correspond";
  const emptySub = tab === "no_photo" ? "Rien à compléter après l’import." : "Essayez une autre marque ou effacez la recherche.";

  const money = (p: AdminProductRow) => {
    const cost = productCostFcfa(p);
    const hasBuy = p.purchasePriceFcfa > 0;
    const margin = p.salePriceFcfa - cost;
    const rate = marginRatePercent(p.salePriceFcfa, cost);
    return { cost, hasBuy, margin, rate };
  };

  return (
    <div className="prod">
      <header className="page-head">
        <span className="ov only-d">{headline(products, true)}</span>
        <span className="ov only-m" style={{ fontSize: 10 }}>{headline(products, false)}</span>
        <div className="only-d" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {!importInfo && (
            <Link className="btn btn-secondary btn-sm" href="/admin/products/import">Import initial</Link>
          )}
          <button type="button" className="btn btn-primary btn-sm" onClick={newProduct}>
            <Icon name="plus" small />Nouveau produit
          </button>
        </div>
      </header>

      {importInfo && !bannerHidden && (
        <div className="banner only-d" style={{ background: "var(--sunken)", border: "1px solid var(--line)" }}>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ color: "var(--olive)" }}><path d="m5 12.5 4.5 4.5L19 7" /></svg>
          <span style={{ flex: 1 }}>
            <strong style={{ fontWeight: 600 }}>Import initial terminé le {importInfo.date} ({importInfo.productsCount} produits).</strong>{" "}
            Les ajouts se font désormais un par un.{counts.no_photo > 0 ? ` Il reste ${counts.no_photo} produit${counts.no_photo > 1 ? "s" : ""} sans photo à compléter.` : ""}
          </span>
          {counts.no_photo > 0 && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTab("no_photo")}>Compléter</button>}
          <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => setBannerHidden(true)} aria-label="Masquer ce message">
            <svg className="i i-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
      )}

      {/* Onglets (desktop) + recherche + densité */}
      <div className="only-d" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 16, flexWrap: "wrap" }}>
        <div className="tabs" role="tablist" aria-label="Filtrer les produits">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" role="tab" className={tab === id ? "on" : ""} aria-selected={tab === id} onClick={() => setTab(id)}>
              {label}<span className="n">{counts[id]}</span>
            </button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <div className="search-d">
            <svg className="i i-sm" viewBox="0 0 24 24" aria-hidden="true" style={{ position: "absolute", left: 12, top: 12, color: "var(--ink-3)" }}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input className="input" aria-label="Rechercher un produit" placeholder="Nom ou marque" value={query} onChange={(e) => setQuery(e.target.value)} style={{ height: 40, paddingLeft: 36 }} />
          </div>
          <div className="seg" role="group" aria-label="Densité">
            <button type="button" className={!compact ? "on" : ""} aria-pressed={!compact} onClick={() => setCompact(false)}>Confort</button>
            <button type="button" className={compact ? "on" : ""} aria-pressed={compact} onClick={() => setCompact(true)}>Compacte</button>
          </div>
        </div>
      </div>
      <div className="only-d" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className={brandId === "all" ? "pill on" : "pill"} aria-pressed={brandId === "all"} onClick={() => setBrandId("all")}>Toutes marques<span className="n">{products.length}</span></button>
        {brands.map((b) => (
          <button key={b.id} type="button" className={brandId === b.id ? "pill on" : "pill"} aria-pressed={brandId === b.id} onClick={() => setBrandId(b.id)}>{b.name}<span className="n">{brandCount(b.id)}</span></button>
        ))}
      </div>

      {/* Recherche + onglets (mobile) */}
      <div className="only-m" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ position: "relative" }}>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ position: "absolute", left: 12, top: 14, color: "var(--ink-3)" }}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input className="input" aria-label="Rechercher un produit" placeholder="Nom ou marque" value={query} onChange={(e) => setQuery(e.target.value)} style={{ height: 48, fontSize: 16, paddingLeft: 40 }} />
        </div>
        <div className="chips">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" className={tab === id ? "pill on" : "pill"} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}<span className="n">{counts[id]}</span></button>
          ))}
        </div>
        {counts.no_photo > 0 && tab !== "no_photo" && (
          <button type="button" className="banner" onClick={() => setTab("no_photo")} style={{ background: "var(--signal-tint)", border: 0, width: "100%", textAlign: "left", cursor: "pointer", color: "var(--ink)", fontFamily: "inherit" }}>
            <svg className="i i-sm" viewBox="0 0 24 24" aria-hidden="true" style={{ color: "var(--signal-ink)" }}>{NO_PHOTO}</svg>
            <span style={{ flex: 1 }}><strong style={{ fontWeight: 600 }}>{counts.no_photo} produit{counts.no_photo > 1 ? "s" : ""} sans photo.</strong> Prenez-les en photo pour les publier.</span>
            <Icon name="chevron" small />
          </button>
        )}
      </div>

      {/* Tableau (desktop) */}
      <div className="tbl-wrap only-d">
        <div style={{ overflowX: "auto" }}>
          <table className={compact ? "tbl compact" : "tbl"} style={{ minWidth: 1080 }}>
            <thead>
              <tr>
                <th className="fix fix-col"><span style={{ display: "flex", alignItems: "center", gap: 12 }}><input type="checkbox" aria-label="Tout sélectionner" checked={allSel} onChange={toggleAll} />Produit</span></th>
                <th>Visibilité</th>
                <th className="r">Stock</th>
                <th>Ruptures</th>
                <th className="r">Prix de vente</th>
                <th className="r">Prix de revient</th>
                <th className="r">Marge</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((p) => {
                const b = badgeOf[visibilityBadge(p)];
                const m = money(p);
                const outs = outOfStockSizes(p);
                return (
                  <tr key={p.id} className={selected.has(p.id) ? "sel" : ""}>
                    <td className="fix">
                      <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <input type="checkbox" aria-label={`Sélectionner ${p.name}`} checked={selected.has(p.id)} onChange={() => toggle(p.id)} />
                        <Thumb p={p} size={40} />
                        <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                          <button type="button" className="rowlink" onClick={() => setEditor({ kind: "edit", id: p.id })}>{p.name}</button>
                          <span className="faint" style={{ fontSize: 12 }}>{p.brand} · {p.category}</span>
                        </span>
                      </span>
                    </td>
                    <td><span className={b.cls}>{b.label}</span></td>
                    <td className="r" style={{ fontWeight: 600 }}>{pairsInStock(p)}</td>
                    <td className="muted">{outs.length ? outs.map((s) => `EU ${formatSize(s)}`).join(", ") : "—"}</td>
                    <td className="r">{formatFcfa(p.salePriceFcfa)}</td>
                    <td className="r muted">{m.hasBuy ? formatFcfa(m.cost) : "Prix d’achat manquant"}</td>
                    <td className="r">
                      <strong style={{ fontWeight: 600 }}>{m.hasBuy ? formatFcfa(m.margin) : "—"}</strong>{" "}
                      <span className="faint">{m.hasBuy && m.rate !== null ? `${m.rate} %` : ""}</span>
                    </td>
                    <td className="r"><button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditor({ kind: "edit", id: p.id })}>Modifier</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {list.length === 0 && (
          <div style={{ padding: "48px 16px", display: "flex", flexDirection: "column", alignItems: "center", gap: 10, textAlign: "center" }}>
            <svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" strokeWidth=".8" aria-hidden="true" style={{ color: "var(--line-2)" }}><path d="M12 1c.6 6.4 4.6 10.4 11 11-6.4.6-10.4 4.6-11 11-.6-6.4-4.6-10.4-11-11C7.4 11.4 11.4 7.4 12 1z" /></svg>
            <strong style={{ fontWeight: 600 }}>{emptyTitle}</strong>
            <span className="faint" style={{ fontSize: 13 }}>{emptySub}</span>
          </div>
        )}
        {selIds.length > 0 && (
          <div className="bulkbar pop">
            <strong style={{ fontWeight: 600, fontSize: 13, marginRight: 8 }}>{selLabel}</strong>
            <button type="button" className="btn btn-sm" onClick={bulkHide}>Masquer</button>
            <button type="button" className="btn btn-sm" onClick={bulkShow}>Rendre visible</button>
            <button type="button" className="btn btn-sm btn-danger" onClick={() => setBulkConfirm(true)}>Supprimer…</button>
            <button type="button" className="btn btn-sm btn-icon" onClick={() => setSelected(new Set())} aria-label="Tout désélectionner">
              <svg className="i i-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </div>
        )}
      </div>

      {/* Cartes (mobile) */}
      <div className="only-m" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {list.map((p) => {
          const b = badgeOf[visibilityBadge(p)];
          const m = money(p);
          return (
            <button key={p.id} type="button" className="mcardb" onClick={() => setEditor({ kind: "edit", id: p.id })}>
              <Thumb p={p} size={56} />
              <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
                <strong style={{ fontWeight: 600, fontSize: 14, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</strong>
                <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <span className={b.cls} style={{ height: 20, fontSize: 11, padding: "0 8px" }}>{b.label}</span>
                  <span className="faint" style={{ fontSize: 12 }}>{pairsInStock(p)} paires</span>
                </span>
              </span>
              <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2, flex: "none" }}>
                <strong style={{ fontWeight: 600, fontSize: 14 }}>{formatFcfa(p.salePriceFcfa)}</strong>
                <span className="faint" style={{ fontSize: 12 }}>{m.hasBuy ? formatFcfa(m.margin) : "—"}</span>
              </span>
            </button>
          );
        })}
        {list.length === 0 && <div className="card muted" style={{ padding: 32, textAlign: "center" }}>{tab === "no_photo" ? "Tous les produits ont une photo." : "Aucun produit ne correspond."}</div>}
      </div>

      <button type="button" className="fab only-m" onClick={newProduct} aria-label="Nouveau produit">
        <Icon name="plus" size={24} />
      </button>

      {bulkConfirm && (
        <div className="float pop bulk-confirm" role="alertdialog" aria-label="Confirmer la suppression">
          <strong style={{ fontWeight: 600 }}>Supprimer {selLabel} ?</strong>
          <span className="muted" style={{ fontSize: 13 }}>Ils disparaissent du catalogue. Les commandes et les statistiques passées restent intactes. Préférez « Masquer » pour une rupture temporaire.</span>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="btn btn-ghost" onClick={() => setBulkConfirm(false)}>Retour</button>
            <button type="button" className="btn btn-danger" onClick={() => archive(selIds, `${selLabel} supprimé${selIds.length > 1 ? "s" : ""}`)}>Supprimer</button>
          </div>
        </div>
      )}

      {editor && (editor.kind === "new" || editing) && (
        <ProductEditor
          key={editor.kind === "edit" ? editor.id : `new-${editor.seed?.fromId ?? "blank"}-${editor.seed?.name ?? ""}`}
          product={editing}
          seed={editor.kind === "new" ? (editor.seed ?? { mode: "new", name: "", brandId: "", categoryId: "", sale: "", buy: "", fees: DEFAULT_FEES }) : null}
          brands={brands}
          categories={categories}
          onClose={() => setEditor(null)}
          onSaved={onSaved}
          onDuplicate={(seed) => setEditor({ kind: "new", seed })}
          onArchive={(id, name) => archive([id], `Produit supprimé · ${name}`)}
        />
      )}

      {toast && (
        <div className="toast-wrap" role="status" aria-live="polite">
          <div className="toast">
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ color: "var(--toast-accent)" }}><path d="m5 12.5 4.5 4.5L19 7" /></svg>
            <span style={{ minWidth: 220 }}>{toast.text}</span>
            {toast.undo && (
              <button
                type="button"
                className="undo"
                onClick={async () => {
                  const undo = toast.undo;
                  clearTimeout(timer.current);
                  setToast(null);
                  await undo?.();
                }}
              >
                Annuler
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
