import { formatSize } from "./sizes";
import { availableStock, stockLevel } from "./stock";

export type MatrixSize = { id: string; sizeX10: number; stock: number; sold: number; reserved: number; offered: boolean };
export type MatrixProduct = { id: string; name: string; brand: string; sizes: MatrixSize[] };

export type Cell = {
  sizeId: string;
  sizeX10: number;
  stock: number;
  sold: number;
  reserved: number;
  available: number;
  level: ReturnType<typeof stockLevel>;
};

/** Colonnes de la carte : les pointures réellement proposées, toutes marques confondues, triées. */
export function matrixSizes(products: readonly MatrixProduct[]): number[] {
  const all = new Set<number>();
  for (const p of products) for (const s of p.sizes) if (s.offered) all.add(s.sizeX10);
  return [...all].sort((a, b) => a - b);
}

/** Case produit × pointure ; `null` si la pointure n'est pas proposée pour ce produit (« — »). */
export function cellOf(p: MatrixProduct, sizeX10: number, lowThreshold: number): Cell | null {
  const s = p.sizes.find((x) => x.offered && x.sizeX10 === sizeX10);
  if (!s) return null;
  return {
    sizeId: s.id,
    sizeX10: s.sizeX10,
    stock: s.stock,
    sold: s.sold,
    reserved: s.reserved,
    available: availableStock(s),
    level: stockLevel(s, lowThreshold),
  };
}

export type HeatClass = "none" | "hout" | "hlow" | "h1" | "h2c" | "h3c";

/** Couleur d'une case : rupture, 2 paires ou moins (ou plus rien mais des réservations), puis 3–4, 5–6, 7+. */
export function heatClass(cell: Cell | null, lowThreshold: number): HeatClass {
  if (!cell) return "none";
  if (cell.level === "out") return "hout";
  if (cell.level === "reserving" || cell.available <= lowThreshold) return "hlow";
  if (cell.available <= 4) return "h1";
  if (cell.available <= 6) return "h2c";
  return "h3c";
}

const offeredCells = (p: MatrixProduct, lowThreshold: number) =>
  matrixSizes([p]).flatMap((size) => {
    const c = cellOf(p, size, lowThreshold);
    return c ? [c] : [];
  });

export const hasOut = (p: MatrixProduct, t: number) => offeredCells(p, t).some((c) => c.level === "out");
export const hasLow = (p: MatrixProduct, t: number) => offeredCells(p, t).some((c) => c.level === "low");

/** Paires disponibles d'un produit (somme des cases proposées, jamais négative). */
export function availablePairs(p: MatrixProduct, t: number): number {
  return offeredCells(p, t).reduce((n, c) => n + Math.max(0, c.available), 0);
}

export type StockTiles = {
  products: number;
  productsInStock: number;
  available: number;
  reserved: number;
  sold: number;
  outCells: number;
  outProducts: number;
  lowCells: number;
  lowProducts: number;
};

/**
 * Tuiles de l'écran. « Ruptures » et « Stock bas » comptent des CASES produit × pointure (decisions.md §3) ;
 * une case à 0 qui a encore des réservations n'est pas une rupture (la paire peut se libérer).
 */
export function stockTiles(products: readonly MatrixProduct[], t: number): StockTiles {
  const cells = products.map((p) => offeredCells(p, t));
  const flat = cells.flat();
  return {
    products: products.length,
    productsInStock: products.filter((p) => availablePairs(p, t) > 0).length,
    available: flat.reduce((n, c) => n + Math.max(0, c.available), 0),
    reserved: flat.reduce((n, c) => n + c.reserved, 0),
    sold: flat.reduce((n, c) => n + c.sold, 0),
    outCells: flat.filter((c) => c.level === "out").length,
    outProducts: cells.filter((cs) => cs.some((c) => c.level === "out")).length,
    lowCells: flat.filter((c) => c.level === "low").length,
    lowProducts: cells.filter((cs) => cs.some((c) => c.level === "low")).length,
  };
}

export type StockFilter = "all" | "out" | "low";

const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function filterStock<T extends MatrixProduct>(products: readonly T[], filter: StockFilter, query: string, t: number): T[] {
  const q = normalize(query);
  return products.filter((p) => {
    if (filter === "out" && !hasOut(p, t)) return false;
    if (filter === "low" && !hasLow(p, t)) return false;
    return !q || normalize(`${p.name} ${p.brand}`).includes(q);
  });
}

/** Formule affichée dans le détail d'une case. */
export function formula(c: Pick<Cell, "stock" | "reserved" | "sold" | "available">): string {
  return `${c.stock} en stock − ${c.reserved} réservée(s) − ${c.sold} vendue(s) = ${c.available} disponible(s)`;
}

/** Temps restant d'une réservation : « 11 h 42 », « Expirée ». */
export function timeLeft(expiresAt: number, now: number): string {
  const seconds = Math.floor((expiresAt - now) / 1000);
  if (seconds <= 0) return "Expirée";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${h} h ${String(m).padStart(2, "0")}`;
}

export type ExportRow = (string | number)[];

/** Tableau d'export : une ligne par produit, une colonne par pointure (paires disponibles), puis le total. */
export function exportRows(products: readonly MatrixProduct[], t: number): ExportRow[] {
  const sizes = matrixSizes(products);
  return [
    ["Produit", "Marque", ...sizes.map((s) => `EU ${formatSize(s)}`), "Total disponible"],
    ...products.map((p) => [
      p.name,
      p.brand,
      ...sizes.map((s) => cellOf(p, s, t)?.available ?? ""),
      availablePairs(p, t),
    ]),
  ];
}
