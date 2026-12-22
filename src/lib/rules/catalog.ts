import { formatSize, sortSizes } from "./sizes";
import { availableStock } from "./stock";

/** Une pointure PROPOSÉE d'un produit visible (données mises en cache, sans les réservations). */
export type CatalogSize = {
  id: string;
  sizeX10: number;
  stock: number;
  sold: number;
};

export type CatalogProduct = {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: string;
  priceFcfa: number;
  soldCount: number;
  /** ISO 8601 (les données en cache restent sérialisables). */
  createdAt: string;
  imageUrl: string | null;
  sizes: CatalogSize[];
};

/** Réservations encore valides, par pointure (lues en direct, jamais en cache). */
export type ReservedBySize = ReadonlyMap<string, number>;

/** « Nouveau » : produit ajouté depuis moins de 14 jours (valeur par défaut, voir decisions.md). */
export const NEW_PRODUCT_DAYS = 14;
const DAY_MS = 86_400_000;

export type SizeView = {
  id: string;
  sizeX10: number;
  label: string;
  available: number;
  /** Rien de disponible, mais des paires réservées peuvent se libérer. */
  reserving: boolean;
  /** 1 à `lowThreshold` paire(s) : « Bientôt en rupture ». */
  low: boolean;
};

export function sizeViews(
  product: Pick<CatalogProduct, "sizes">,
  reserved: ReservedBySize,
  lowThreshold: number,
): SizeView[] {
  return sortSizes(product.sizes.map((s) => s.sizeX10)).map((x10) => {
    const size = product.sizes.find((s) => s.sizeX10 === x10)!;
    const held = reserved.get(size.id) ?? 0;
    const available = Math.max(0, availableStock({ stock: size.stock, sold: size.sold, reserved: held }));
    return {
      id: size.id,
      sizeX10: x10,
      label: formatSize(x10),
      available,
      reserving: available === 0 && held > 0,
      low: available > 0 && available <= lowThreshold,
    };
  });
}

/** « EU 38–46 » (pointures proposées, quel que soit leur stock) ; null sans pointure. */
export function sizeRange(sizes: readonly { sizeX10: number }[]): string | null {
  if (sizes.length === 0) return null;
  const sorted = sortSizes(sizes.map((s) => s.sizeX10));
  const first = formatSize(sorted[0]);
  const last = formatSize(sorted[sorted.length - 1]);
  return first === last ? `EU ${first}` : `EU ${first}–${last}`;
}

export type CardBadge =
  | { kind: "soldout"; label: "Épuisée" }
  | { kind: "reserved"; label: "Réservée" }
  | { kind: "low"; label: string }
  | { kind: "new"; label: "Nouveau" }
  | { kind: "preorder"; label: "Précommande" };

/**
 * Étiquette « papier » d'une carte produit (une seule, par ordre de priorité) :
 * Épuisée > Réservée (tout est réservé, peut se libérer) > Plus que N > Nouveau.
 * N = nombre total de paires disponibles, annoncé seulement s'il est ≤ au seuil de stock bas.
 */
export function cardBadge(
  product: Pick<CatalogProduct, "sizes" | "createdAt">,
  reserved: ReservedBySize,
  lowThreshold: number,
  now: Date,
  /** Le modèle est dans une campagne de précommande ouverte. */
  preorder = false,
): CardBadge | null {
  const views = sizeViews(product, reserved, lowThreshold);
  const total = views.reduce((sum, v) => sum + v.available, 0);
  const pre: CardBadge = { kind: "preorder", label: "Précommande" };
  if (total === 0 && views.length > 0) {
    if (preorder) return pre; // plus en stock, mais réservable en précommande
    return views.some((v) => v.reserving)
      ? { kind: "reserved", label: "Réservée" }
      : { kind: "soldout", label: "Épuisée" };
  }
  if (total > 0 && total <= lowThreshold) return { kind: "low", label: `Plus que ${total}` };
  if (preorder) return pre;
  const age = now.getTime() - new Date(product.createdAt).getTime();
  if (age >= 0 && age < NEW_PRODUCT_DAYS * DAY_MS) return { kind: "new", label: "Nouveau" };
  return null;
}

/** Minuscules, sans accents ni ponctuation superflue : « Rétro » ↔ « retro ». */
export function normalizeSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export const SORTS = ["popularite", "prix-croissant", "prix-decroissant", "nouveautes"] as const;
export type CatalogSort = (typeof SORTS)[number];
export const SORT_LABELS: Record<CatalogSort, string> = {
  popularite: "Trier : popularité",
  "prix-croissant": "Prix croissant",
  "prix-decroissant": "Prix décroissant",
  nouveautes: "Nouveautés",
};

export type CatalogQuery = {
  q: string;
  categories: string[];
  brands: string[];
  minPrice: number | null;
  maxPrice: number | null;
  /** Pointures ×10 (405 = 40,5). */
  sizes: number[];
  availableOnly: boolean;
  sort: CatalogSort;
};

type RawParams = Record<string, string | string[] | undefined>;

const list = (v: string | string[] | undefined): string[] =>
  (Array.isArray(v) ? v : v === undefined ? [] : [v]).map((s) => s.trim()).filter(Boolean);
const first = (v: string | string[] | undefined): string => list(v)[0] ?? "";
const price = (v: string | string[] | undefined): number | null => {
  const raw = first(v).replace(/[\s ]/g, "");
  if (!/^\d{1,9}$/.test(raw)) return null;
  return Number(raw);
};

/** Lit les paramètres d'adresse de façon défensive (entrée non fiable). */
export function parseCatalogQuery(params: RawParams): CatalogQuery {
  const sort = first(params.tri);
  const sizes = list(params.pointure)
    .map((s) => Math.round(Number(s.replace(",", ".")) * 10))
    .filter((n) => Number.isInteger(n) && n > 0 && n % 5 === 0);
  return {
    q: first(params.q).slice(0, 80),
    categories: list(params.categorie).slice(0, 10),
    brands: list(params.marque).slice(0, 20),
    minPrice: price(params.min),
    maxPrice: price(params.max),
    sizes: [...new Set(sizes)].slice(0, 40),
    availableOnly: first(params.dispo) === "1",
    sort: (SORTS as readonly string[]).includes(sort) ? (sort as CatalogSort) : "popularite",
  };
}

/** Paramètres d'adresse d'une requête (sans valeur par défaut) ; l'inverse de `parseCatalogQuery`. */
export function catalogSearchParams(query: Partial<CatalogQuery>): URLSearchParams {
  const p = new URLSearchParams();
  if (query.q) p.set("q", query.q);
  for (const c of query.categories ?? []) p.append("categorie", c);
  for (const b of query.brands ?? []) p.append("marque", b);
  if (query.minPrice != null) p.set("min", String(query.minPrice));
  if (query.maxPrice != null) p.set("max", String(query.maxPrice));
  for (const s of query.sizes ?? []) p.append("pointure", formatSize(s).replace(",", "."));
  if (query.availableOnly) p.set("dispo", "1");
  if (query.sort && query.sort !== "popularite") p.set("tri", query.sort);
  return p;
}

function hasAvailable(product: CatalogProduct, reserved: ReservedBySize, wanted: readonly number[]): boolean {
  return product.sizes.some((s) => {
    if (wanted.length > 0 && !wanted.includes(s.sizeX10)) return false;
    return availableStock({ stock: s.stock, sold: s.sold, reserved: reserved.get(s.id) ?? 0 }) > 0;
  });
}

/** Filtre, recherche (nom ou marque) et tri. Ne modifie pas le tableau d'origine. */
export function filterCatalog(
  products: readonly CatalogProduct[],
  query: CatalogQuery,
  reserved: ReservedBySize,
): CatalogProduct[] {
  const terms = normalizeSearch(query.q).split(" ").filter(Boolean);
  const out = products.filter((p) => {
    if (terms.length > 0) {
      const haystack = normalizeSearch(`${p.brand} ${p.name}`);
      if (!terms.every((t) => haystack.includes(t))) return false;
    }
    if (query.categories.length > 0 && !query.categories.includes(p.category)) return false;
    if (query.brands.length > 0 && !query.brands.includes(p.brand)) return false;
    if (query.minPrice != null && p.priceFcfa < query.minPrice) return false;
    if (query.maxPrice != null && p.priceFcfa > query.maxPrice) return false;
    if (query.sizes.length > 0 || query.availableOnly) {
      // Pointure demandée : elle doit être proposée ; « disponible » : au moins une paire libre.
      if (query.sizes.length > 0 && !p.sizes.some((s) => query.sizes.includes(s.sizeX10))) return false;
      if (query.availableOnly && !hasAvailable(p, reserved, query.sizes)) return false;
    }
    return true;
  });
  const byNewest = (a: CatalogProduct, b: CatalogProduct) => b.createdAt.localeCompare(a.createdAt);
  switch (query.sort) {
    case "prix-croissant":
      return out.sort((a, b) => a.priceFcfa - b.priceFcfa || byNewest(a, b));
    case "prix-decroissant":
      return out.sort((a, b) => b.priceFcfa - a.priceFcfa || byNewest(a, b));
    case "nouveautes":
      return out.sort(byNewest);
    default:
      return out.sort((a, b) => b.soldCount - a.soldCount || byNewest(a, b));
  }
}

export type Facet = { value: string; count: number };

/** Valeurs distinctes d'un champ avec leur nombre de produits, triées par nom. */
export function facet(products: readonly CatalogProduct[], pick: (p: CatalogProduct) => string): Facet[] {
  const counts = new Map<string, number>();
  for (const p of products) counts.set(pick(p), (counts.get(pick(p)) ?? 0) + 1);
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => a.value.localeCompare(b.value, "fr"));
}

/** Pointures proposées par au moins un produit, triées numériquement. */
export function offeredSizes(products: readonly CatalogProduct[]): number[] {
  return sortSizes([...new Set(products.flatMap((p) => p.sizes.map((s) => s.sizeX10)))]);
}

/** Miniature Cloudinary (format et qualité automatiques) ; toute autre URL est renvoyée telle quelle. */
export function thumbnailUrl(url: string, width: number): string {
  const marker = "/image/upload/";
  const i = url.indexOf(marker);
  if (!url.startsWith("https://res.cloudinary.com/") || i < 0) return url;
  return `${url.slice(0, i + marker.length)}f_auto,q_auto,w_${width}/${url.slice(i + marker.length)}`;
}

/** Libellé d'une page « n paires ». */
export function pairsLabel(n: number): string {
  return `${n} ${n > 1 ? "paires" : "paire"}`;
}
