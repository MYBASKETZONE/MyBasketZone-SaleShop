"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import type { ImportReportLine } from "@/db/queries/import";
import {
  type ColumnMapping,
  type DuplicateDecision,
  type ExistingProductInfo,
  FIX_PLACEHOLDERS,
  type FieldKey,
  IMPORT_FIELD_LABELS,
  IMPORT_FLAT_FEE_FCFA,
  type ImportError,
  type ImportField,
  type ImportFixes,
  type ImportSummary,
  buildEntries,
  findDuplicates,
  fixKey,
  guessMapping,
  missingRequiredFields,
  pairsOf,
  resolveImport,
  summarizeImport,
  validateFixValue,
} from "@/lib/rules/import";
import { formatFcfa } from "@/lib/rules/money";
import { formatSize } from "@/lib/rules/sizes";

import { Icon } from "../../../_components/icons";
import { runImportAction } from "./actions";
import "./import.css";
import { type ReadResult, readImportFile } from "./read-file";

export type ImportDone = { date: string; productsCount: number; pairsCount: number } | null;

type Props = {
  brands: string[];
  categories: string[];
  existing: ExistingProductInfo[];
  done: ImportDone;
};

type Handled = { line: number; field: FieldKey; product: string; problem: string; status: "fixed" | "skip"; value: string };

const STEPS = ["Fichier", "Colonnes", "Aperçu", "Erreurs", "Doublons", "Confirmation", "Récapitulatif"];
const FIELD_ORDER: ImportField[] = ["name", "brand", "category", "sale", "buy", "size", "qty", "size_col", "none"];
const LABEL_LOWER: Partial<Record<ImportField, string>> = { name: "nom", brand: "marque", category: "catégorie", sale: "prix de vente", buy: "prix d’achat", size: "pointure", qty: "quantité" };

const REASONS: Record<string, string> = {
  already_done: "L’import initial a déjà été effectué : il ne peut pas être relancé.",
  invalid: "Certaines données sont invalides. Revenez aux étapes précédentes et relancez la lecture du fichier.",
  unknown_category: "Une catégorie du fichier n’existe pas.",
  unresolved_duplicate: "Un doublon n’a pas reçu de choix. Revenez à l’étape « Doublons ».",
  empty: "Il n’y a rien à importer.",
  forbidden: "Vous n’avez pas le droit de lancer l’import.",
  bad_input: "Données invalides. Rechargez la page et recommencez.",
};

const sizesLabel = (p: { sizes: { sizeX10: number; quantity: number }[] }) => p.sizes.map((s) => `${formatSize(s.sizeX10)} (${s.quantity})`).join(" · ");

function downloadReport(fileName: string, summary: ImportSummary, report: ImportReportLine[]) {
  const label = { created: "Créé", updated: "Prix mis à jour", skipped: "Ignoré" } as const;
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [
    ["Produit", "Marque", "Résultat", "Paires"].map(esc).join(";"),
    ...report.map((r) => [r.name, r.brand, label[r.result], r.pairs].map(esc).join(";")),
    "",
    [`Fichier : ${fileName}`, `Créés : ${summary.created}`, `Mis à jour : ${summary.updated}`, `Ignorés : ${summary.skipped}`, `Paires : ${summary.pairs}`].map(esc).join(";"),
  ];
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "recapitulatif-import.csv";
  a.click();
  URL.revokeObjectURL(url);
}

export function ImportWizard({ brands, categories, existing, done }: Props) {
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<ReadResult & { name: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [mapping, setMapping] = useState<ColumnMapping>([]);
  const [fixes, setFixes] = useState<ImportFixes>({ values: {}, skipped: [] });
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [handled, setHandled] = useState<Record<string, Handled>>({});
  const [decisions, setDecisions] = useState<Record<string, DuplicateDecision>>({});
  const [ack, setAck] = useState(false);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [result, setResult] = useState<{ summary: ImportSummary; report: ImportReportLine[] } | null>(null);
  const [toast, setToast] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const ctx = useMemo(() => ({ brands, categories }), [brands, categories]);
  const entries = useMemo(() => (file ? buildEntries(file.table, mapping) : []), [file, mapping]);
  const resolution = useMemo(() => resolveImport(entries, ctx, fixes), [entries, ctx, fixes]);
  const missing = missingRequiredFields(mapping);
  const existingKeys = useMemo(() => new Set(existing.map((e) => e.key)), [existing]);
  const dups = useMemo(() => findDuplicates(resolution.products, existing), [resolution.products, existing]);
  const decisionOf = (key: string): DuplicateDecision => decisions[key] ?? "skip";
  const effectiveDecisions = useMemo(() => Object.fromEntries(dups.map((d) => [d.product.key, decisions[d.product.key] ?? "skip"])), [dups, decisions]);
  const summary = summarizeImport(resolution.products, effectiveDecisions, existingKeys, fixes.skipped.length);

  const openErrors = resolution.errors;
  const cards = [
    ...openErrors.map((e) => ({ ...e, status: "open" as const })),
    ...Object.values(handled).map((h) => ({ line: h.line, field: h.field, product: h.product, problem: h.problem, value: h.value, status: h.status })),
  ].sort((a, b) => a.line - b.line);

  const note = (text: string) => {
    clearTimeout(timer.current);
    setToast(text);
    timer.current = setTimeout(() => setToast(""), 5000);
  };

  const loadFile = async (f: File) => {
    setLoading(true);
    setReadError(null);
    try {
      const r = await readImportFile(f);
      setFile({ ...r, name: f.name });
      setMapping(guessMapping(r.table.headers));
      setFixes({ values: {}, skipped: [] });
      setTyped({});
      setHandled({});
      setDecisions({});
      setAck(false);
    } catch (e) {
      setFile(null);
      setReadError(e instanceof Error ? e.message : "Lecture impossible.");
    } finally {
      setLoading(false);
    }
  };

  const fix = (card: ImportError) => {
    const k = fixKey(card.line, card.field);
    const value = (typed[k] ?? "").trim();
    if (validateFixValue(card.field, value, ctx)) return;
    setFixes((f) => ({ ...f, values: { ...f.values, [k]: value } }));
    setHandled((h) => ({ ...h, [k]: { line: card.line, field: card.field, product: card.product, problem: card.problem, status: "fixed", value } }));
  };
  const skipLine = (line: number) => {
    setFixes((f) => ({ ...f, skipped: [...new Set([...f.skipped, line])] }));
    setHandled((h) => {
      const next = { ...h };
      for (const e of openErrors.filter((x) => x.line === line)) {
        next[fixKey(e.line, e.field)] = { line: e.line, field: e.field, product: e.product, problem: e.problem, status: "skip", value: typed[fixKey(e.line, e.field)] ?? "" };
      }
      return next;
    });
  };
  const reopen = (line: number, field: FieldKey, status: "fixed" | "skip") => {
    const k = fixKey(line, field);
    if (status === "fixed") {
      setFixes((f) => {
        const values = { ...f.values };
        delete values[k];
        return { ...f, values };
      });
      setHandled((h) => {
        const next = { ...h };
        delete next[k];
        return next;
      });
    } else {
      setFixes((f) => ({ ...f, skipped: f.skipped.filter((l) => l !== line) }));
      setHandled((h) => Object.fromEntries(Object.entries(h).filter(([, v]) => !(v.line === line && v.status === "skip"))));
    }
  };

  const launch = async () => {
    setRunning(true);
    setRunError(null);
    try {
      const res = await runImportAction({
        fileName: file?.name ?? "import",
        products: resolution.products,
        decisions: effectiveDecisions,
        skippedLines: fixes.skipped.length,
      });
      if (!res.ok) {
        setRunError(REASONS[res.reason] ?? "L’import a échoué.");
        return;
      }
      setResult({ summary: res.summary, report: res.report });
      setStep(6);
      note(`Import terminé · ${res.summary.created} produit${res.summary.created > 1 ? "s" : ""} créé${res.summary.created > 1 ? "s" : ""}`);
    } catch {
      setRunError("L’import a échoué (connexion ?). Rien n’a été créé : vous pouvez réessayer.");
    } finally {
      setRunning(false);
    }
  };

  /* ---- navigation ---- */
  const cant = [
    !file,
    missing.length > 0,
    resolution.products.length === 0 && resolution.errors.length === 0,
    openErrors.length > 0,
    false,
    !ack || summary.created + summary.updated === 0 || running,
  ][step] ?? true;
  const hints = [
    file ? `Fichier lu, ${file.table.rows.length} ligne${file.table.rows.length > 1 ? "s" : ""}` : "Aucun fichier",
    missing.length ? "" : "Toutes les colonnes obligatoires sont reliées",
    `${resolution.lineCount} ligne${resolution.lineCount > 1 ? "s" : ""} lue${resolution.lineCount > 1 ? "s" : ""} · ${resolution.products.length} produit${resolution.products.length > 1 ? "s" : ""}`,
    openErrors.length ? `${openErrors.length} ligne${openErrors.length > 1 ? "s" : ""} à traiter` : "Toutes les erreurs sont traitées",
    "Choix enregistrés",
    summary.created + summary.updated === 0 ? "Rien à importer : revenez aux étapes précédentes" : "Rien n’est créé avant de cliquer sur « Lancer l’import »",
    "",
  ];

  if (done && !result) {
    return (
      <div className="imp">
        <header className="page-head">
          <span className="ov">Utilisé une seule fois · reprise du stock existant</span>
        </header>
        <div className="card" style={{ padding: "56px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 12, textAlign: "center" }}>
          <span style={{ width: 64, height: 64, borderRadius: 18, background: "var(--acid)", color: "#111111", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ width: 28, height: 28 }}><path d="m5 12.5 4.5 4.5L19 7" /></svg>
          </span>
          <h2 style={{ margin: 0, fontWeight: 600, fontSize: 20 }}>Import initial terminé le {done.date}</h2>
          <p className="muted" style={{ margin: 0, maxWidth: 480 }}>
            {done.productsCount} produit{done.productsCount > 1 ? "s" : ""} et {done.pairsCount} paire{done.pairsCount > 1 ? "s" : ""} ont été repris. Les ajouts se font désormais un par un depuis Produits, pour garder un stock exact.
          </p>
          <div style={{ marginTop: 8 }}><Link className="btn btn-primary" href="/admin/products">Aller aux produits</Link></div>
        </div>
      </div>
    );
  }

  return (
    <div className="imp">
      <header className="page-head">
        <span className="ov">Utilisé une seule fois · reprise du stock existant</span>
        <Link className="btn btn-ghost btn-sm" href="/admin/products">Quitter l’import</Link>
      </header>

      <nav className="stepper card" style={{ padding: "16px 20px" }} aria-label="Étapes de l’import">
        {STEPS.map((label, i) => (
          <span key={label} style={{ display: "contents" }}>
            <span className={i === step ? "stp cur" : "stp"} aria-current={i === step ? "step" : undefined}>
              <span className={i < step ? "step-n done" : i === step ? "step-n cur" : "step-n"}>
                {i < step ? <Icon name="check" small /> : i + 1}
              </span>
              {label}
            </span>
            {i < STEPS.length - 1 && <span className={i < step ? "ln done" : "ln"} />}
          </span>
        ))}
      </nav>

      <section className="card" style={{ padding: 28, display: "flex", flexDirection: "column", gap: 20, minHeight: 520 }}>
        {/* 1 · Fichier */}
        {step === 0 && (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <h2 className="h3" style={{ fontSize: 18, lineHeight: "24px" }}>Déposez le fichier exporté</h2>
              <span className="muted">Export Notion (CSV) ou fichier Excel (.xlsx). Une ligne par produit et par pointure, ou une colonne par pointure : les deux se lisent.</span>
            </div>
            <input
              ref={input}
              type="file"
              accept=".xlsx,.csv,text/csv"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void loadFile(f);
                e.target.value = "";
              }}
            />
            {!file && !loading && (
              <button
                type="button"
                className={dragOver ? "drop over" : "drop"}
                style={{ minHeight: 240, cursor: "pointer", color: "var(--ink)", width: "100%" }}
                onClick={() => input.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) void loadFile(f);
                }}
              >
                <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ width: 36, height: 36 }}><path d="M12 15V4M7 9l5-5 5 5" /><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" /></svg>
                <strong style={{ fontWeight: 600, fontSize: 16 }}>Glissez le fichier ici</strong>
                <span className="muted">ou cliquez pour le choisir · .xlsx, .csv · 10 Mo max.</span>
              </button>
            )}
            {readError && <span className="err-t" role="alert" style={{ fontSize: 13 }}>{readError}</span>}
            {loading && (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }} role="status">
                <span className="skel" style={{ height: 56 }} />
                <span className="muted" style={{ fontSize: 13 }}>Lecture du fichier…</span>
              </div>
            )}
            {file && (
              <div className="pop" style={{ display: "flex", alignItems: "center", gap: 14, padding: 16, borderRadius: 14, border: "1px solid var(--ink)", background: "var(--acid-tint)" }}>
                <span style={{ width: 44, height: 44, borderRadius: 12, background: "var(--surface)", border: "1px solid var(--line)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 11 }}>{file.kind.toUpperCase()}</span>
                <span style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
                  <strong style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{file.name}</strong>
                  <span className="muted" style={{ fontSize: 13 }}>
                    {file.table.rows.length} ligne{file.table.rows.length > 1 ? "s" : ""} · {file.table.headers.length} colonnes détectées{file.sheet ? ` · feuille « ${file.sheet} »` : ""}
                  </span>
                </span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setFile(null); setReadError(null); }}>Changer</button>
              </div>
            )}
          </>
        )}

        {/* 2 · Colonnes */}
        {step === 1 && file && (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <h2 className="h3" style={{ fontSize: 18, lineHeight: "24px" }}>Faites correspondre les colonnes</h2>
              <span className="muted">Nous avons deviné la plupart. Vérifiez celles marquées en orange.</span>
            </div>
            <div>
              <div className="map-row" style={{ paddingTop: 0 }}>
                <span className="faint" style={{ fontSize: 12, fontWeight: 600 }}>Colonne du fichier</span><span />
                <span className="faint" style={{ fontSize: 12, fontWeight: 600 }}>Champ Mybasketzone</span>
                <span className="faint" style={{ fontSize: 12, fontWeight: 600 }}>Exemple</span>
              </div>
              {file.table.headers.map((header, i) => {
                const example = file.table.rows.map((r) => r[i]).find((c) => c) ?? "";
                const unsure = mapping[i] === "none" && example !== "";
                return (
                  <div className="map-row" key={i}>
                    <strong style={{ fontWeight: 600, fontFamily: "ui-monospace, Menlo, monospace", fontSize: 13 }}>{header || `(colonne ${i + 1})`}</strong>
                    <Icon name="arrow" small />
                    <select
                      className="input"
                      value={mapping[i] ?? "none"}
                      onChange={(e) => setMapping((m) => m.map((f, j) => (j === i ? (e.target.value as ImportField) : f)))}
                      aria-label={`Champ pour ${header || `la colonne ${i + 1}`}`}
                      style={{ height: 40, borderColor: unsure ? "var(--signal)" : undefined }}
                    >
                      {FIELD_ORDER.map((f) => <option key={f} value={f}>{IMPORT_FIELD_LABELS[f]}</option>)}
                    </select>
                    <span className="muted" style={{ fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{example}</span>
                  </div>
                );
              })}
            </div>
            {missing.length > 0 && (
              <span className="err-t" style={{ fontSize: 13 }} role="alert">
                Champs obligatoires non reliés : {missing.map((m) => LABEL_LOWER[m] ?? m).join(", ")}.
              </span>
            )}
          </>
        )}

        {/* 3 · Aperçu */}
        {step === 2 && (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <h2 className="h3" style={{ fontSize: 18, lineHeight: "24px" }}>Aperçu</h2>
              <span className="muted">{Math.min(6, resolution.products.length)} premier{resolution.products.length > 1 ? "s" : ""} produit{resolution.products.length > 1 ? "s" : ""}, tels qu’ils seront créés. Les pointures sont regroupées par produit.</span>
            </div>
            <div style={{ overflowX: "auto", border: "1px solid var(--line)", borderRadius: 12 }}>
              <table className="tbl compact">
                <thead><tr><th>Produit</th><th>Marque</th><th>Catégorie</th><th className="r">Prix de vente</th><th className="r">Prix d’achat</th><th>Pointures (quantité)</th></tr></thead>
                <tbody>
                  {resolution.products.slice(0, 6).map((p) => (
                    <tr key={p.key}>
                      <td style={{ fontWeight: 600 }}>{p.name}</td><td>{p.brand}</td><td className="muted">{p.category}</td>
                      <td className="r">{formatFcfa(p.salePriceFcfa)}</td><td className="r">{formatFcfa(p.purchasePriceFcfa)}</td><td className="muted">{sizesLabel(p)}</td>
                    </tr>
                  ))}
                  {resolution.products.length === 0 && <tr><td colSpan={6} className="muted">Aucune ligne exploitable pour l’instant : les lignes du fichier ont des erreurs, traitées à l’étape suivante.</td></tr>}
                </tbody>
              </table>
            </div>
            {resolution.newBrands.length > 0 && (
              <div className="banner" style={{ background: "var(--sunken)", border: "1px solid var(--line)" }}>
                <Icon name="plus" small />
                <span>Marque{resolution.newBrands.length > 1 ? "s" : ""} absente{resolution.newBrands.length > 1 ? "s" : ""} du catalogue, créée{resolution.newBrands.length > 1 ? "s" : ""} à l’import : <strong style={{ fontWeight: 600 }}>{resolution.newBrands.join(", ")}</strong>.</span>
              </div>
            )}
            <span className="faint" style={{ fontSize: 13 }}>Les frais additionnels (transport, acheminement, boutique) ne sont pas dans le fichier : un forfait de {formatFcfa(IMPORT_FLAT_FEE_FCFA)} par paire sera appliqué, modifiable ensuite produit par produit.</span>
          </>
        )}

        {/* 4 · Erreurs */}
        {step === 3 && (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <h2 className="h3" style={{ fontSize: 18, lineHeight: "24px" }}>
                {openErrors.length ? `${openErrors.length} ligne${openErrors.length > 1 ? "s" : ""} à corriger` : cards.length ? "Erreurs traitées" : "Aucune erreur"}
              </h2>
              <span className="muted">{cards.length ? "Corrigez chaque ligne ou ignorez-la. Une ligne ignorée pourra être ajoutée plus tard à la main." : "Toutes les lignes du fichier sont valides."}</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {cards.map((c) => {
                const k = fixKey(c.line, c.field);
                const open = c.status === "open";
                const value = typed[k] ?? "";
                const valid = validateFixValue(c.field, value, ctx) === null;
                return (
                  <div className="err-card" key={k} style={open ? undefined : { color: "var(--ink-3)" }}>
                    <span className="faint" style={{ fontSize: 12, fontWeight: 600 }}>Ligne {c.line}</span>
                    <span style={{ display: "flex", flexDirection: "column" }}>
                      <strong style={{ fontWeight: 600 }}>{c.product}</strong>
                      <span style={{ fontSize: 13, color: open ? "var(--danger)" : c.status === "fixed" ? "var(--olive)" : "var(--ink-3)" }}>
                        {c.status === "fixed" ? "Corrigé" : c.status === "skip" ? "Ligne ignorée" : c.problem}
                      </span>
                    </span>
                    {open ? (
                      c.field === "category" ? (
                        <select className="input" aria-label={`Correction ligne ${c.line}`} value={value} onChange={(e) => setTyped((t) => ({ ...t, [k]: e.target.value }))} style={{ height: 40 }}>
                          <option value="">Choisir une catégorie</option>
                          {categories.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
                        </select>
                      ) : (
                        <input className="input" aria-label={`Correction ligne ${c.line}`} placeholder={FIX_PLACEHOLDERS[c.field]} value={value} onChange={(e) => setTyped((t) => ({ ...t, [k]: e.target.value }))} style={{ height: 40 }} />
                      )
                    ) : (
                      <span className="muted" style={{ fontSize: 13 }}>
                        {c.status === "fixed" ? `${IMPORT_FIELD_LABELS[c.field]} : ${c.value}` : "Ne sera pas importée"}
                      </span>
                    )}
                    <div style={{ display: "flex", gap: 6 }}>
                      {open ? (
                        <>
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => fix(c)} disabled={!valid}>Corriger</button>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => skipLine(c.line)}>Ignorer la ligne</button>
                        </>
                      ) : (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => reopen(c.line, c.field, c.status as "fixed" | "skip")}>Modifier</button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* 5 · Doublons */}
        {step === 4 && (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <h2 className="h3" style={{ fontSize: 18, lineHeight: "24px" }}>
                {dups.length === 0 ? "Aucun doublon" : `${dups.length} produit${dups.length > 1 ? "s existent" : " existe"} déjà`}
              </h2>
              <span className="muted">{dups.length === 0 ? "Aucun produit du fichier n’existe déjà dans le catalogue." : "Même nom et même marque qu’un produit du catalogue. Choisissez quoi faire pour chacun."}</span>
            </div>
            {dups.map((d) => {
              const same = d.existing.salePriceFcfa === d.product.salePriceFcfa && d.existing.purchasePriceFcfa === d.product.purchasePriceFcfa;
              return (
                <div key={d.product.key} style={{ display: "flex", flexDirection: "column", gap: 12, padding: 16, borderRadius: 14, border: "1px solid var(--line)" }}>
                  <div className="dup-grid">
                    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <span className="faint" style={{ fontSize: 12 }}>Dans le catalogue</span>
                      <strong style={{ fontWeight: 600 }}>{d.existing.name}</strong>
                      <span className="muted" style={{ fontSize: 13 }}>{formatFcfa(d.existing.salePriceFcfa)} · prix d’achat {formatFcfa(d.existing.purchasePriceFcfa)} · {d.existing.pairs} paire{d.existing.pairs > 1 ? "s" : ""}</span>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <span className="faint" style={{ fontSize: 12 }}>Dans le fichier · ligne {d.product.lines[0]}</span>
                      <strong style={{ fontWeight: 600 }}>{d.product.name}</strong>
                      <span className="muted" style={{ fontSize: 13 }}>{formatFcfa(d.product.salePriceFcfa)} · prix d’achat {formatFcfa(d.product.purchasePriceFcfa)} · {pairsOf(d.product)} paires{same ? " (prix identiques)" : ""}</span>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {([["skip", "Ignorer"], ["price", "Mettre à jour le prix"], ["create", "Créer un nouveau produit"]] as const).map(([id, label]) => (
                      <button key={id} type="button" className={decisionOf(d.product.key) === id ? "opt on" : "opt"} aria-pressed={decisionOf(d.product.key) === id} onClick={() => setDecisions((x) => ({ ...x, [d.product.key]: id }))}>{label}</button>
                    ))}
                  </div>
                </div>
              );
            })}
          </>
        )}

        {/* 6 · Confirmation */}
        {step === 5 && (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <h2 className="h3" style={{ fontSize: 18, lineHeight: "24px" }}>Tout est prêt</h2>
              <span className="muted">Vérifiez une dernière fois. L’import ne se fait qu’une fois.</span>
            </div>
            <div className="sum-grid">
              {([["Produits créés", summary.created], ["Mis à jour", summary.updated], ["Ignorés", summary.skipped], ["Paires", summary.pairs]] as const).map(([label, n]) => (
                <div className="card" key={label} style={{ padding: 16, background: "var(--surface-2)" }}>
                  <span className="ov" style={{ fontSize: 10 }}>{label}</span>
                  <div className="disp" style={{ fontSize: 28 }}>{n}</div>
                </div>
              ))}
            </div>
            <div className="banner" style={{ background: "var(--signal-tint)" }}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ color: "var(--signal-ink)" }}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8v.01" /></svg>
              <span>Le fichier ne contient pas de photos : <strong style={{ fontWeight: 600 }}>tous les produits importés arrivent « Masqué »</strong>. Ils apparaîtront dans la file « Sans photo » pour être complétés.</span>
            </div>
            <label style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 14 }}>
              <input type="checkbox" checked={ack} onChange={() => setAck((a) => !a)} />
              J’ai compris que l’import initial ne peut être lancé qu’une fois.
            </label>
            {runError && <span className="err-t" role="alert" style={{ fontSize: 13 }}>{runError}</span>}
          </>
        )}

        {/* 7 · Récapitulatif */}
        {step === 6 && result && (
          <div className="pop" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, textAlign: "center", padding: "24px 0" }}>
            <span style={{ width: 64, height: 64, borderRadius: 18, background: "var(--acid)", color: "#111111", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ width: 28, height: 28 }}><path d="m5 12.5 4.5 4.5L19 7" /></svg>
            </span>
            <h2 style={{ margin: 0, fontWeight: 600, fontSize: 20 }}>Import terminé</h2>
            <p className="muted" style={{ margin: 0, maxWidth: 520 }}>
              {result.summary.created} produit{result.summary.created > 1 ? "s" : ""} créé{result.summary.created > 1 ? "s" : ""}, {result.summary.updated} mis à jour, {result.summary.pairs} paire{result.summary.pairs > 1 ? "s" : ""} en stock. Prochaine étape : ajouter les photos pour pouvoir les publier.
            </p>
            <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap", justifyContent: "center" }}>
              <Link className="btn btn-primary" href="/admin/products">Compléter les photos</Link>
              <button type="button" className="btn btn-secondary" onClick={() => { downloadReport(file?.name ?? "import", result.summary, result.report); note("Récapitulatif d’import téléchargé"); }}>
                <svg className="i i-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M4 20h16" /></svg>Télécharger le récapitulatif
              </button>
            </div>
          </div>
        )}

        {step < 6 && (
          <div style={{ marginTop: "auto", display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 20, borderTop: "1px solid var(--line)", gap: 12, flexWrap: "wrap" }}>
            <span className="faint" style={{ fontSize: 13 }}>{hints[step]}</span>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn btn-ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0 || running}>Retour</button>
              <button type="button" className="btn btn-primary" disabled={cant} onClick={() => (step === 5 ? void launch() : setStep((s) => s + 1))}>
                {running ? "Import en cours…" : step === 5 ? "Lancer l’import" : "Continuer"}
              </button>
            </div>
          </div>
        )}
      </section>

      {toast && (
        <div className="toast-wrap" role="status">
          <div className="toast">
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ color: "var(--toast-accent)" }}><path d="m5 12.5 4.5 4.5L19 7" /></svg>
            <span style={{ minWidth: 220 }}>{toast}</span>
          </div>
        </div>
      )}
    </div>
  );
}
