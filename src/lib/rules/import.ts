import { duplicateKey } from "./product";
import { MAX_SIZE_X10, formatSize, parseSize } from "./sizes";

/** Forfait de frais par paire appliqué aux produits importés (decisions.md, 29 nov.). */
export const IMPORT_FLAT_FEE_FCFA = 4500;
export const IMPORT_FEE_LABEL = "Forfait import initial";
export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;

export type ImportField = "name" | "brand" | "category" | "sale" | "buy" | "size" | "qty" | "size_col" | "none";

export const IMPORT_FIELD_LABELS: Record<ImportField, string> = {
  name: "Nom du produit",
  brand: "Marque",
  category: "Catégorie",
  sale: "Prix de vente",
  buy: "Prix d’achat",
  size: "Pointure (EU)",
  qty: "Quantité",
  size_col: "Quantité de cette pointure",
  none: "Ne pas importer",
};

/** Champs sans lesquels l'import est impossible (la pointure peut venir de colonnes `size_col`). */
export const REQUIRED_FIELDS = ["name", "brand", "category", "sale", "buy"] as const;

export type RawTable = { headers: string[]; rows: string[][] };
/** Champ associé à chaque colonne, par position (les en-têtes peuvent se répéter). */
export type ColumnMapping = ImportField[];

const normalize = (text: string) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const SYNONYMS: Record<Exclude<ImportField, "size_col" | "none">, string[]> = {
  name: ["nom", "nom du produit", "produit", "modele", "article", "name", "designation"],
  brand: ["marque", "brand"],
  category: ["type", "categorie", "category", "style", "genre"],
  sale: ["prix vente", "prix de vente", "pv", "vente", "prix", "price", "sale price"],
  buy: ["prix achat", "prix d achat", "prix achat fcfa", "achat", "cout", "cost", "prix de revient"],
  size: ["taille", "pointure", "size", "pointure eu"],
  qty: ["qte", "quantite", "stock", "quantity", "qty", "nombre"],
};

/** Devine le champ de chaque colonne. Une colonne dont l'en-tête est une pointure (« 40,5 ») devient `size_col`. */
export function guessMapping(headers: readonly string[]): ColumnMapping {
  const used = new Set<ImportField>();
  return headers.map((header) => {
    const n = normalize(header);
    if (/^\d{2}( \d)?$/.test(n) && parseSize(header.trim()) !== null) return "size_col";
    for (const [field, words] of Object.entries(SYNONYMS) as [ImportField, string[]][]) {
      if (!used.has(field) && words.includes(n)) {
        used.add(field);
        return field;
      }
    }
    return "none";
  });
}

export function missingRequiredFields(mapping: ColumnMapping): ImportField[] {
  const used = new Set(mapping);
  const missing: ImportField[] = REQUIRED_FIELDS.filter((f) => !used.has(f));
  const hasSizes = used.has("size_col") || (used.has("size") && used.has("qty"));
  if (!hasSizes) {
    if (!used.has("size")) missing.push("size");
    if (!used.has("qty") && !used.has("size_col")) missing.push("qty");
  }
  return missing;
}

/* ------------------------------------------------------------------ valeurs */

/** « 65 000 », « 65000 FCFA » → 65000 ; null si ce n'est pas un montant entier. */
export function parseFcfaCell(value: string): number | null {
  const cleaned = value.replace(/[\s  ]/g, "").replace(/(fcfa|cfa|f)$/i, "");
  if (!/^\d{1,9}$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isSafeInteger(n) ? n : null;
}

export function parseQuantityCell(value: string): number | null {
  const cleaned = value.trim();
  if (!/^\d{1,5}$/.test(cleaned)) return null;
  return Number(cleaned);
}

export type FieldKey = "name" | "brand" | "category" | "sale" | "buy" | "size" | "qty";

/** Une ligne du fichier, éclatée par pointure (une entrée par pointure). */
export type RawEntry = {
  line: number;
  name: string;
  brand: string;
  category: string;
  sale: string;
  buy: string;
  size: string;
  qty: string;
};

/** Format long (une ligne par pointure) et large (une colonne par pointure) se lisent tous deux. */
export function buildEntries(table: RawTable, mapping: ColumnMapping): RawEntry[] {
  const col = (field: ImportField) => mapping.indexOf(field);
  const idx = {
    name: col("name"),
    brand: col("brand"),
    category: col("category"),
    sale: col("sale"),
    buy: col("buy"),
    size: col("size"),
    qty: col("qty"),
  };
  const sizeCols = mapping.flatMap((f, i) => (f === "size_col" ? [i] : []));
  const entries: RawEntry[] = [];
  let carry = { name: "", brand: "", category: "", sale: "", buy: "" };
  table.rows.forEach((row, rowIndex) => {
    const get = (i: number) => (i >= 0 ? (row[i] ?? "").toString().trim() : "");
    const line = rowIndex + 2; // la ligne 1 du fichier est l'en-tête
    const base = { line, name: get(idx.name), brand: get(idx.brand), category: get(idx.category), sale: get(idx.sale), buy: get(idx.buy) };
    // Cellules fusionnées / répétées vides : une ligne sans nom mais avec une pointure prolonge le produit précédent.
    const hasProduct = base.name !== "";
    if (hasProduct) carry = { name: base.name, brand: base.brand, category: base.category, sale: base.sale, buy: base.buy };
    const filled = hasProduct ? base : { ...base, ...Object.fromEntries(Object.entries(carry).filter(([k]) => base[k as keyof typeof base] === "")) };
    if (sizeCols.length > 0) {
      const cells = sizeCols.map((i) => ({ size: table.headers[i]?.trim() ?? "", qty: get(i) })).filter((c) => c.qty !== "");
      if (cells.length === 0) entries.push({ ...filled, size: "", qty: "" });
      for (const c of cells) entries.push({ ...filled, size: c.size, qty: c.qty });
    } else {
      entries.push({ ...filled, size: get(idx.size), qty: get(idx.qty) });
    }
  });
  return entries.filter((e) => e.name !== "" || e.size !== "" || e.sale !== "" || e.buy !== "");
}

/* ------------------------------------------------------------------ validation */

export type ImportProduct = {
  key: string;
  name: string;
  brand: string;
  category: string;
  salePriceFcfa: number;
  purchasePriceFcfa: number;
  sizes: { sizeX10: number; quantity: number }[];
  lines: number[];
};

export type ImportError = {
  line: number;
  field: FieldKey;
  product: string;
  problem: string;
  /** Valeur lue dans le fichier (pour l'afficher). */
  value: string;
};

export type ImportContext = {
  /** Noms des marques existantes (une marque inconnue est créée à l'import). */
  brands: readonly string[];
  /** Noms des catégories existantes (une catégorie inconnue est une erreur). */
  categories: readonly string[];
};

/** Corrections saisies par ligne et champ (`${line}:${field}`), et lignes ignorées. */
export type ImportFixes = { values: Record<string, string>; skipped: readonly number[] };
export const fixKey = (line: number, field: FieldKey) => `${line}:${field}`;

const looseName = (s: string) => normalize(s);

export type ImportResolution = {
  products: ImportProduct[];
  errors: ImportError[];
  /** Marques du fichier absentes de la base, créées à l'import. */
  newBrands: string[];
  /** Nombre de lignes du fichier prises en compte (hors lignes ignorées). */
  lineCount: number;
};

export function resolveImport(entries: readonly RawEntry[], ctx: ImportContext, fixes: ImportFixes): ImportResolution {
  const errors: ImportError[] = [];
  const reported = new Set<string>();
  const skipped = new Set(fixes.skipped);
  const groups = new Map<string, ImportProduct>();
  const newBrands = new Map<string, string>();
  const brandByLoose = new Map(ctx.brands.map((b) => [looseName(b), b]));
  const categoryByLoose = new Map(ctx.categories.map((c) => [looseName(c), c]));
  const lines = new Set<number>();

  const report = (e: RawEntry, field: FieldKey, problem: string, value: string) => {
    const k = fixKey(e.line, field);
    if (reported.has(k)) return;
    reported.add(k);
    errors.push({ line: e.line, field, product: e.name || "Ligne sans nom", problem, value });
  };

  for (const e of entries) {
    if (skipped.has(e.line)) continue;
    lines.add(e.line);
    const v = (field: FieldKey) => (fixes.values[fixKey(e.line, field)] ?? e[field]).trim();
    const name = v("name");
    let ok = true;

    if (!name) {
      report(e, "name", "Nom du produit manquant", "");
      ok = false;
    }
    const brandRaw = v("brand");
    let brand = brandRaw;
    if (!brandRaw) {
      report(e, "brand", "Marque manquante", "");
      ok = false;
    } else {
      const known = brandByLoose.get(looseName(brandRaw));
      if (known) brand = known;
      else newBrands.set(looseName(brandRaw), brandRaw);
    }
    const categoryRaw = v("category");
    let category = categoryRaw;
    if (!categoryRaw) {
      report(e, "category", "Catégorie manquante", "");
      ok = false;
    } else {
      const known = categoryByLoose.get(looseName(categoryRaw));
      if (known) category = known;
      else {
        report(e, "category", `Catégorie inconnue : « ${categoryRaw} »`, categoryRaw);
        ok = false;
      }
    }
    const saleRaw = v("sale");
    const sale = parseFcfaCell(saleRaw);
    if (sale === null || sale <= 0) {
      report(e, "sale", saleRaw ? `Prix de vente invalide : « ${saleRaw} »` : "Prix de vente manquant", saleRaw);
      ok = false;
    }
    const buyRaw = v("buy");
    const buy = parseFcfaCell(buyRaw);
    if (buy === null || buy <= 0) {
      report(e, "buy", buyRaw ? `Prix d’achat invalide : « ${buyRaw} »` : "Prix d’achat manquant", buyRaw);
      ok = false;
    }
    const sizeRaw = v("size");
    const size = parseSize(sizeRaw);
    if (size === null) {
      report(
        e,
        "size",
        sizeRaw ? `Pointure invalide : « ${sizeRaw} » (EU ${formatSize(360)} à ${formatSize(MAX_SIZE_X10)}, demi-pointures acceptées)` : "Pointure manquante",
        sizeRaw,
      );
      ok = false;
    }
    const qtyRaw = v("qty");
    const qty = parseQuantityCell(qtyRaw);
    if (qty === null) {
      report(e, "qty", qtyRaw ? `Quantité invalide : « ${qtyRaw} »` : "Quantité manquante", qtyRaw);
      ok = false;
    }
    if (!ok) continue;

    const key = duplicateKey(brand, name);
    const group = groups.get(key);
    if (!group) {
      groups.set(key, {
        key,
        name,
        brand,
        category,
        salePriceFcfa: sale!,
        purchasePriceFcfa: buy!,
        sizes: [{ sizeX10: size!, quantity: qty! }],
        lines: [e.line],
      });
      continue;
    }
    // Même produit sur plusieurs lignes : les prix et la catégorie doivent concorder, une pointure ne se répète pas.
    if (group.salePriceFcfa !== sale) {
      report(e, "sale", `Prix de vente différent des autres lignes de ce produit (${group.salePriceFcfa} contre ${sale})`, saleRaw);
      continue;
    }
    if (group.purchasePriceFcfa !== buy) {
      report(e, "buy", `Prix d’achat différent des autres lignes de ce produit (${group.purchasePriceFcfa} contre ${buy})`, buyRaw);
      continue;
    }
    if (group.sizes.some((s) => s.sizeX10 === size)) {
      report(e, "size", `Pointure ${formatSize(size!)} déjà présente pour ce produit`, sizeRaw);
      continue;
    }
    group.sizes.push({ sizeX10: size!, quantity: qty! });
    group.lines.push(e.line);
  }

  // Marques créées : uniquement celles dont au moins un produit est retenu.
  const usedBrands = new Set([...groups.values()].map((p) => looseName(p.brand)));
  const created = [...newBrands].filter(([k]) => usedBrands.has(k)).map(([, name]) => name);
  const products = [...groups.values()].map((p) => ({ ...p, sizes: [...p.sizes].sort((a, b) => a.sizeX10 - b.sizeX10) }));
  return { products, errors: errors.sort((a, b) => a.line - b.line), newBrands: created, lineCount: lines.size };
}

/* ------------------------------------------------------------------ doublons et bilan */

export type ExistingProductInfo = {
  key: string;
  name: string;
  brand: string;
  salePriceFcfa: number;
  purchasePriceFcfa: number;
  pairs: number;
};

export type DuplicateDecision = "skip" | "price" | "create";

export type Duplicate = { product: ImportProduct; existing: ExistingProductInfo };

/** Produits du fichier qui ont le même nom et la même marque qu'un produit du catalogue. */
export function findDuplicates(products: readonly ImportProduct[], existing: readonly ExistingProductInfo[]): Duplicate[] {
  const byKey = new Map(existing.map((e) => [e.key, e]));
  return products.flatMap((product) => {
    const match = byKey.get(product.key);
    return match ? [{ product, existing: match }] : [];
  });
}

export type ImportSummary = { created: number; updated: number; skipped: number; pairs: number };

export function summarizeImport(
  products: readonly ImportProduct[],
  decisions: Readonly<Record<string, DuplicateDecision>>,
  existingKeys: ReadonlySet<string>,
  skippedLines: number,
): ImportSummary {
  let created = 0;
  let updated = 0;
  let skipped = skippedLines;
  let pairs = 0;
  for (const p of products) {
    const decision = existingKeys.has(p.key) ? (decisions[p.key] ?? "skip") : "create";
    if (decision === "skip") skipped++;
    else if (decision === "price") updated++;
    else {
      created++;
      pairs += p.sizes.reduce((n, s) => n + s.quantity, 0);
    }
  }
  return { created, updated, skipped, pairs };
}

export const pairsOf = (p: Pick<ImportProduct, "sizes">) => p.sizes.reduce((n, s) => n + s.quantity, 0);

/** Valide la correction saisie pour une erreur ; renvoie `null` si elle est acceptable. */
export function validateFixValue(field: FieldKey, value: string, ctx: ImportContext): string | null {
  const v = value.trim();
  switch (field) {
    case "name":
    case "brand":
      return v ? null : "Valeur obligatoire";
    case "category":
      return ctx.categories.some((c) => looseName(c) === looseName(v)) ? null : "Catégorie inconnue";
    case "sale":
    case "buy": {
      const n = parseFcfaCell(v);
      return n !== null && n > 0 ? null : "Montant entier en FCFA";
    }
    case "size":
      return parseSize(v) !== null ? null : "Pointure de 36 à 50";
    case "qty":
      return parseQuantityCell(v) !== null ? null : "Quantité entière";
  }
}

/** Texte d'aide dans le champ de correction. */
export const FIX_PLACEHOLDERS: Record<FieldKey, string> = {
  name: "Nom du produit",
  brand: "Marque",
  category: "Catégorie",
  sale: "Prix de vente en FCFA",
  buy: "Prix d’achat en FCFA",
  size: "Pointure, ex. 42 ou 42,5",
  qty: "Quantité, ex. 3",
};
