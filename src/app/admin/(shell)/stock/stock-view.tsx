"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import type { StockReservation } from "@/db/queries/stock";
import { NEW_SALE_HREF } from "@/lib/rules/admin-nav";
import { formatSize } from "@/lib/rules/sizes";
import {
  type Cell,
  type MatrixProduct,
  type StockFilter,
  availablePairs,
  cellOf,
  exportRows,
  filterStock,
  formula,
  hasLow,
  hasOut,
  heatClass,
  matrixSizes,
  stockTiles,
  timeLeft,
} from "@/lib/rules/stock-matrix";

import { Icon } from "../../_components/icons";
import "./stock.css";

type Product = MatrixProduct & { coverUrl: string | null };

type Props = {
  products: Product[];
  reservations: StockReservation[];
  lowThreshold: number;
  reservationHours: number;
  canEdit: boolean;
  canSell: boolean;
};

type Selection = { productId: string; sizeId: string | null } | null;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

export function StockView({ products, reservations, lowThreshold: t, reservationHours, canEdit, canSell }: Props) {
  const [filter, setFilter] = useState<StockFilter>("all");
  const [query, setQuery] = useState("");
  const [sel, setSel] = useState<Selection>(null);
  const [sheet, setSheet] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [now, setNow] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const i = setInterval(tick, 1000);
    return () => {
      clearInterval(i);
      clearTimeout(timer.current);
    };
  }, []);

  const sizes = matrixSizes(products);
  const tiles = stockTiles(products, t);
  const list = filterStock(products, filter, query, t);
  const counts = { all: products.length, out: products.filter((p) => hasOut(p, t)).length, low: products.filter((p) => hasLow(p, t)).length };
  const left = (r: StockReservation) => (now ? timeLeft(r.expiresAt, now) : "…");
  const timerCls = (r: StockReservation) => (now && r.expiresAt - now < 3600_000 ? "timer timer-urgent" : "timer");

  const FILTERS: [StockFilter, string][] = [["all", "Tous"], ["out", "Ruptures"], ["low", "Stock bas"]];

  const exportCsv = () => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const csv = exportRows(list, t).map((r) => r.map(esc).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "stock.csv";
    a.click();
    URL.revokeObjectURL(url);
    clearTimeout(timer.current);
    setToast("Export du stock prêt (fichier CSV, s’ouvre dans Excel)");
    timer.current = setTimeout(() => setToast(""), 4000);
  };

  const cellFaint = (c: Cell | null) =>
    (filter === "out" && c?.level !== "out") || (filter === "low" && c?.level !== "low");

  /* ---- détail (desktop) ---- */
  const selProduct = products.find((p) => p.id === sel?.productId) ?? null;
  const selCell = selProduct && sel?.sizeId ? (sizes.map((s) => cellOf(selProduct, s, t)).find((c) => c?.sizeId === sel.sizeId) ?? null) : null;
  const resFor = (sizeId: string) => reservations.filter((r) => r.productSizeId === sizeId);

  const detailLines = (p: Product) =>
    sizes.flatMap((s) => {
      const c = cellOf(p, s, t);
      return c ? [c] : [];
    });

  const tileDefs: { id: string; label: string; value: number; sub: string; color: string; filter?: StockFilter }[] = [
    { id: "all", label: "Produits référencés", value: tiles.products, sub: `${tiles.productsInStock} en stock`, color: "var(--ink)" },
    { id: "avail", label: "Paires disponibles", value: tiles.available, sub: "prêtes à vendre", color: "var(--ink)" },
    { id: "res", label: "Réservées", value: tiles.reserved, sub: `non payées, ${reservationHours} h max`, color: "var(--signal-ink)" },
    { id: "sold", label: "Vendues", value: tiles.sold, sub: "depuis le début", color: "var(--ink)" },
    { id: "out", label: "Ruptures", value: tiles.outCells, sub: `${plural(tiles.outProducts, "produit")} concerné${tiles.outProducts > 1 ? "s" : ""}`, color: "var(--signal-ink)", filter: "out" },
    { id: "low", label: "Stock bas", value: tiles.lowCells, sub: `${plural(tiles.lowProducts, "produit")} · ≤ ${t} paires`, color: "var(--signal-ink)", filter: "low" },
  ];

  const sheetProduct = products.find((p) => p.id === sheet) ?? null;
  const readOnly = !canEdit;

  return (
    <div className="stk">
      <header className="page-head">
        <span className="ov only-d">Stock disponible = stock − réservations valides − vendues</span>
        <span className="ov only-m" style={{ fontSize: 10 }}>{plural(products.length, "produit")} · {tiles.available} paires dispo</span>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {readOnly && <span className="badge st-livreur">Lecture seule</span>}
          {canEdit && <Link className="btn btn-secondary btn-sm only-d" href="/admin/products">Modifier les quantités</Link>}
          <button type="button" className="btn btn-secondary btn-sm only-d" onClick={exportCsv}>
            <svg className="i i-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M4 20h16" /></svg>Exporter
          </button>
        </div>
      </header>

      {/* Tuiles */}
      <div className="kpi-grid only-d">
        {tileDefs.map((d) => {
          const on = d.filter !== undefined && filter === d.filter;
          return (
            <button
              key={d.id}
              type="button"
              className={`kpi-t${on ? " on" : ""}${d.filter ? "" : " static"}`}
              aria-pressed={d.filter ? on : undefined}
              onClick={() => d.filter && setFilter(on ? "all" : d.filter)}
            >
              <span className="ov" style={{ fontSize: 10 }}>{d.label}</span>
              <span className="disp" style={{ fontSize: 28, lineHeight: "36px", color: d.color }}>{d.value}</span>
              <span className="faint" style={{ fontSize: 12 }}>{d.sub}</span>
            </button>
          );
        })}
      </div>

      {/* Mobile : recherche, filtres, tuiles */}
      <div className="only-m" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ position: "relative" }}>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ position: "absolute", left: 12, top: 14, color: "var(--ink-3)" }}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input className="input" aria-label="Rechercher un produit" placeholder="Produit ou marque" value={query} onChange={(e) => setQuery(e.target.value)} style={{ height: 48, fontSize: 16, paddingLeft: 40 }} />
        </div>
        <div className="chips">
          {FILTERS.map(([id, label]) => (
            <button key={id} type="button" className={filter === id ? "pill on" : "pill"} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}<span className="n">{counts[id]}</span></button>
          ))}
        </div>
        <div className="chips">
          {[["Disponibles", tiles.available, "var(--ink)"], ["Réservées", tiles.reserved, "var(--signal-ink)"], ["Ruptures", tiles.outCells, "var(--signal-ink)"], ["Stock bas", tiles.lowCells, "var(--signal-ink)"]].map(([label, value, color]) => (
            <div className="mt" key={label as string}>
              <span className="ov" style={{ fontSize: 9 }}>{label}</span>
              <span className="disp" style={{ fontSize: 22, lineHeight: "28px", color: color as string }}>{value}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="split">
        {/* Carte de chaleur (desktop) */}
        <section className="card only-d" style={{ padding: "20px 20px 16px", display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }} aria-label="Carte de chaleur du stock">
          <div className="tabs-sec">
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {FILTERS.map(([id, label]) => (
                <button key={id} type="button" className={filter === id ? "pill on" : "pill"} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}<span className="n">{counts[id]}</span></button>
              ))}
            </div>
            <div style={{ position: "relative", width: 240 }}>
              <svg className="i i-sm" viewBox="0 0 24 24" aria-hidden="true" style={{ position: "absolute", left: 12, top: 12, color: "var(--ink-3)" }}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <input className="input" aria-label="Rechercher un produit" placeholder="Produit ou marque" value={query} onChange={(e) => setQuery(e.target.value)} style={{ height: 40, paddingLeft: 36 }} />
            </div>
          </div>
          <div style={{ overflowX: "auto" }}>
            <div style={{ minWidth: 240 + 72 + sizes.length * 50, display: "flex", flexDirection: "column", gap: 6, ["--hmcols" as string]: `240px repeat(${sizes.length},minmax(44px,1fr)) 72px` }}>
              <div className="hm">
                <span className="hm-h" style={{ textAlign: "left" }}>Produit</span>
                {sizes.map((s) => <span className="hm-h" key={s}>EU {formatSize(s)}</span>)}
                <span className="hm-h" style={{ textAlign: "right" }}>Total</span>
              </div>
              {list.map((p) => (
                <div className="hm" key={p.id}>
                  <button type="button" className="prow-d" onClick={() => setSel({ productId: p.id, sizeId: null })}>
                    <span className="thumb-s">
                      {p.coverUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.coverUrl} alt="" />
                      )}
                    </span>
                    <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                      <strong style={{ fontWeight: 600, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</strong>
                      <span className="faint" style={{ fontSize: 11 }}>{p.brand}</span>
                    </span>
                  </button>
                  {sizes.map((s) => {
                    const c = cellOf(p, s, t);
                    const selected = !!c && sel?.sizeId === c.sizeId;
                    const aria = c
                      ? `${p.name} EU ${formatSize(s)} : ${c.available} disponible(s)${c.reserved ? `, ${c.reserved} réservée(s)` : ""}`
                      : `${p.name} EU ${formatSize(s)} : non proposée`;
                    return (
                      <button
                        key={s}
                        type="button"
                        className={`cellb ${heatClass(c, t)}${cellFaint(c) && c ? " faint" : ""}${selected ? " sel" : ""}`}
                        aria-label={aria}
                        disabled={!c}
                        onClick={() => c && setSel({ productId: p.id, sizeId: c.sizeId })}
                      >
                        {c ? Math.max(0, c.available) : "—"}
                        {c && c.reserved > 0 && <span className="rdot" />}
                      </button>
                    );
                  })}
                  <strong style={{ textAlign: "right", fontWeight: 600 }}>{availablePairs(p, t)}</strong>
                </div>
              ))}
              {list.length === 0 && <div className="muted" style={{ padding: 32, textAlign: "center" }}>{products.length === 0 ? "Aucun produit pour l’instant." : "Aucun produit ne correspond à ce filtre."}</div>}
            </div>
          </div>
          <div className="legend muted">
            <span><span className="cell hout" style={{ width: 18, height: 18 }} />Rupture</span>
            <span><span className="cell hlow" style={{ width: 18, height: 18 }} />{t} paire{t > 1 ? "s" : ""} ou moins</span>
            <span><span className="cell h1" style={{ width: 18, height: 18 }} />{t + 1} – 4</span>
            <span><span className="cell h2c" style={{ width: 18, height: 18 }} />5 – 6</span>
            <span><span className="cell h3c" style={{ width: 18, height: 18 }} />7 et plus</span>
            <span><span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--signal)" }} />Paire réservée, non payée</span>
          </div>
        </section>

        {/* Détail (desktop) */}
        <aside className="card only-d" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 16, position: "sticky", top: 16 }} aria-label="Détail">
          {selProduct ? (
            <>
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span className="ov">{selProduct.brand} · {selCell ? `EU ${formatSize(selCell.sizeX10)}` : "toutes pointures"}</span>
                <h2 style={{ margin: 0, fontWeight: 600, fontSize: 18, lineHeight: "24px" }}>{selProduct.name}</h2>
              </div>
              {(() => {
                const cs = selCell ? [selCell] : detailLines(selProduct);
                const stock = cs.reduce((n, c) => n + c.stock, 0);
                const res = cs.reduce((n, c) => n + c.reserved, 0);
                const sold = cs.reduce((n, c) => n + c.sold, 0);
                const avail = cs.reduce((n, c) => n + Math.max(0, c.available), 0);
                return (
                  <>
                    <div className="pop" style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 8 }}>
                      <div style={{ padding: 12, borderRadius: 12, background: "var(--surface-2)", border: "1px solid var(--line)" }}><span className="faint" style={{ fontSize: 12 }}>Stock</span><div style={{ fontWeight: 600, fontSize: 20 }}>{stock}</div></div>
                      <div style={{ padding: 12, borderRadius: 12, background: "var(--signal-tint)" }}><span style={{ fontSize: 12, color: "var(--signal-ink)" }}>Réservées</span><div style={{ fontWeight: 600, fontSize: 20 }}>{res}</div></div>
                      <div style={{ padding: 12, borderRadius: 12, background: "var(--surface-2)", border: "1px solid var(--line)" }}><span className="faint" style={{ fontSize: 12 }}>Vendues</span><div style={{ fontWeight: 600, fontSize: 20 }}>{sold}</div></div>
                      <div style={{ padding: 12, borderRadius: 12, background: "var(--acid-tint)", border: "1px solid var(--olive)" }}><span style={{ fontSize: 12 }}>Disponibles</span><div style={{ fontWeight: 600, fontSize: 20 }}>{avail}</div></div>
                    </div>
                    <span className="faint" style={{ fontSize: 12 }}>{selCell ? formula(selCell) : "Détail par pointure ci-dessous."}</span>
                  </>
                );
              })()}
              {!selCell && (
                <table className="tbl compact">
                  <thead><tr><th>Pointure</th><th className="r">Stock</th><th className="r">Rés.</th><th className="r">Vend.</th><th className="r">Dispo</th></tr></thead>
                  <tbody>
                    {detailLines(selProduct).map((c) => (
                      <tr key={c.sizeId}>
                        <td>EU {formatSize(c.sizeX10)}</td><td className="r">{c.stock}</td>
                        <td className="r" style={{ color: "var(--signal-ink)" }}>{c.reserved || "—"}</td>
                        <td className="r muted">{c.sold || "—"}</td>
                        <td className="r" style={{ fontWeight: 600 }}>{Math.max(0, c.available)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {selCell && selCell.reserved > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <span className="lbl" style={{ margin: 0, fontSize: 12 }}>Réservations en cours</span>
                  {resFor(selCell.sizeId).map((r) => (
                    <Link key={r.reference} href="/admin/orders" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 12px", borderRadius: 12, border: "1px solid var(--line)", textDecoration: "none", color: "var(--ink)" }}>
                      <strong style={{ fontWeight: 600, fontSize: 13 }}>{r.reference}</strong><span className={timerCls(r)}>{left(r)}</span>
                    </Link>
                  ))}
                  <span className="faint" style={{ fontSize: 12 }}>Côté client : « En cours de réservation, peut se libérer » quand toutes les paires restantes sont réservées.</span>
                </div>
              )}
              {selCell && selCell.level === "low" && (
                <div className="banner" style={{ background: "var(--signal-tint)", padding: "10px 12px", display: "flex", gap: 12, alignItems: "center", borderRadius: 14, fontSize: 13 }}>
                  <svg className="i i-sm" viewBox="0 0 24 24" aria-hidden="true" style={{ color: "var(--signal-ink)" }}><path d="M12 3 2 20h20z" /><path d="M12 10v4M12 17.5v.01" /></svg>
                  <span>Le client voit « Bientôt en rupture ».</span>
                </div>
              )}
            </>
          ) : (
            <div className="muted" style={{ padding: "24px 8px", textAlign: "center" }}>Choisissez une case pour voir le détail d’une pointure.</div>
          )}
        </aside>

        {/* Matrice (mobile) */}
        <section className="card only-m" style={{ padding: "0 12px 4px", ["--n" as string]: sizes.length }} aria-label="Paires disponibles par pointure">
          <div className="mx mx-h" aria-hidden="true">{sizes.map((s) => <span key={s}>{formatSize(s)}</span>)}</div>
          {list.map((p) => (
            <button
              key={p.id}
              type="button"
              className="prow-m"
              onClick={() => setSheet(p.id)}
              aria-label={`${p.name}, ${availablePairs(p, t)} paires disponibles. ${sizes.flatMap((s) => { const c = cellOf(p, s, t); return c ? [`EU ${formatSize(s)} : ${Math.max(0, c.available)}`] : []; }).join(", ")}`}
            >
              <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, width: "100%" }}>
                <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                  <strong style={{ fontWeight: 600, fontSize: 14, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</strong>
                  <span className="faint" style={{ fontSize: 12 }}>{p.brand}{hasOut(p, t) ? " · rupture" : hasLow(p, t) ? " · stock bas" : ""}</span>
                </span>
                <span style={{ display: "flex", alignItems: "baseline", gap: 4, flex: "none" }}>
                  <strong className="disp" style={{ fontSize: 17 }}>{availablePairs(p, t)}</strong><span className="faint" style={{ fontSize: 11 }}>dispo</span>
                </span>
              </span>
              <span className="mx" style={{ width: "100%" }}>
                {sizes.map((s) => {
                  const c = cellOf(p, s, t);
                  return (
                    <span key={s} className={`mc ${heatClass(c, t)}${cellFaint(c) && c ? " faint" : ""}`}>
                      {c ? Math.max(0, c.available) : "—"}
                      {c && c.reserved > 0 && <i className="rd" />}
                    </span>
                  );
                })}
              </span>
            </button>
          ))}
          {list.length === 0 && <div className="muted" style={{ padding: "32px 8px", textAlign: "center" }}>{products.length === 0 ? "Aucun produit pour l’instant." : "Aucun produit ne correspond."}</div>}
        </section>
      </div>

      <div className="only-m" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="muted" style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: "8px 12px", fontSize: 12 }}>
          <span style={{ display: "flex", gap: 6, alignItems: "center" }}><span className="mc hout" style={{ width: 22, height: 18 }} />Rupture</span>
          <span style={{ display: "flex", gap: 6, alignItems: "center" }}><span className="mc hlow" style={{ width: 22, height: 18 }} />{t} paire{t > 1 ? "s" : ""} ou moins</span>
          <span style={{ display: "flex", gap: 6, alignItems: "center" }}><span className="mc h1" style={{ width: 22, height: 18 }} />{t + 1} – 4</span>
          <span style={{ display: "flex", gap: 6, alignItems: "center" }}><span className="mc h2c" style={{ width: 22, height: 18 }} />5 – 6</span>
          <span style={{ display: "flex", gap: 6, alignItems: "center" }}><span className="mc h3c" style={{ width: 22, height: 18 }} />7 et plus</span>
          <span style={{ display: "flex", gap: 6, alignItems: "center" }}><span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--signal)" }} />Réservée, non payée</span>
        </div>
        <span className="faint" style={{ fontSize: 12 }}>Colonnes = pointures EU, chiffre = paires disponibles. « — » : pointure non proposée.</span>
      </div>

      {canSell && (
        <Link className="fab only-m" href={NEW_SALE_HREF} aria-label="Saisir une vente hors plateforme" style={{ textDecoration: "none" }}>
          <Icon name="plus" size={24} />
        </Link>
      )}

      {/* Feuille de détail (mobile) */}
      {sheetProduct && (
        <div className="only-m">
          <button type="button" className="catch" aria-label="Fermer" onClick={() => setSheet(null)} />
          <div className="sheet" role="dialog" aria-label={sheetProduct.name}>
            <span className="grab" />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span className="ov" style={{ fontSize: 10 }}>{sheetProduct.brand}</span>
                <h2 style={{ margin: 0, fontWeight: 600, fontSize: 18 }}>{sheetProduct.name}</h2>
              </div>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setSheet(null)} aria-label="Fermer">
                <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
              </button>
            </div>
            <div className="sheet-body">
              {(() => {
                const cs = detailLines(sheetProduct);
                const sum = (f: (c: Cell) => number) => cs.reduce((n, c) => n + f(c), 0);
                return (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8 }}>
                    <div style={{ padding: 10, borderRadius: 12, background: "var(--acid-tint)", border: "1px solid var(--olive)" }}><span style={{ fontSize: 11 }}>Disponibles</span><div style={{ fontWeight: 600, fontSize: 20 }}>{sum((c) => Math.max(0, c.available))}</div></div>
                    <div style={{ padding: 10, borderRadius: 12, background: "var(--signal-tint)" }}><span style={{ fontSize: 11, color: "var(--signal-ink)" }}>Réservées</span><div style={{ fontWeight: 600, fontSize: 20 }}>{sum((c) => c.reserved)}</div></div>
                    <div style={{ padding: 10, borderRadius: 12, background: "var(--surface-2)", border: "1px solid var(--line)" }}><span className="faint" style={{ fontSize: 11 }}>Vendues</span><div style={{ fontWeight: 600, fontSize: 20 }}>{sum((c) => c.sold)}</div></div>
                  </div>
                );
              })()}
              <table className="tbl compact">
                <thead><tr><th>Pointure</th><th className="r">Stock</th><th className="r">Rés.</th><th className="r">Vend.</th><th className="r">Dispo</th></tr></thead>
                <tbody>
                  {detailLines(sheetProduct).map((c) => (
                    <tr key={c.sizeId}>
                      <td>EU {formatSize(c.sizeX10)}</td><td className="r">{c.stock}</td>
                      <td className="r" style={{ color: "var(--signal-ink)" }}>{c.reserved || "—"}</td>
                      <td className="r muted">{c.sold || "—"}</td>
                      <td className="r"><span className={`cell ${heatClass(c, t)}`} style={{ height: 24, minWidth: 32, display: "inline-flex", padding: "0 6px" }}>{Math.max(0, c.available)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {(() => {
                const orders = detailLines(sheetProduct).flatMap((c) => resFor(c.sizeId).map((r) => ({ ...r, size: c.sizeX10 })));
                return orders.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <span className="lbl" style={{ margin: 0, fontSize: 12 }}>Réservations en cours</span>
                    {orders.map((o) => (
                      <Link key={`${o.reference}-${o.size}`} href="/admin/orders" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: 12, border: "1px solid var(--line)", borderRadius: 16, textDecoration: "none", color: "var(--ink)" }}>
                        <strong style={{ fontWeight: 600, fontSize: 13 }}>{o.reference} · EU {formatSize(o.size)}</strong><span className={timerCls(o)}>{left(o)}</span>
                      </Link>
                    ))}
                  </div>
                ) : null;
              })()}
              <span className="faint" style={{ fontSize: 12 }}>Disponible = stock − réservations valides − vendues.</span>
              {canEdit && <Link className="btn btn-secondary btn-lg" href="/admin/products">Modifier les quantités</Link>}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast-wrap" role="status" aria-live="polite">
          <div className="toast">
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ color: "var(--toast-accent)" }}><path d="m5 12.5 4.5 4.5L19 7" /></svg>
            <span style={{ minWidth: 220 }}>{toast}</span>
          </div>
        </div>
      )}
    </div>
  );
}
