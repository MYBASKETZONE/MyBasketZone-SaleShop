import { costPrice } from "./product";
import { availableStock } from "./stock";

/** Forme minimale d'un produit pour la liste du back-office (indépendante de la base). */
export type ListProduct = {
  id: string;
  name: string;
  brandId: string;
  brand: string;
  isHidden: boolean;
  photoCount: number;
  salePriceFcfa: number;
  purchasePriceFcfa: number;
  feesFcfa: number;
  sizes: { sizeX10: number; stock: number; sold: number; reserved: number; offered: boolean }[];
};

export type ProductTab = "all" | "visible" | "hidden" | "no_photo";

/** Paires en stock = stock − vendues, sur les pointures proposées (les réservations en font partie). */
export function pairsInStock(p: Pick<ListProduct, "sizes">): number {
  return p.sizes.filter((s) => s.offered).reduce((n, s) => n + (s.stock - s.sold), 0);
}

/** Pointures proposées sans aucune paire disponible (stock − vendues − réservations ≤ 0), triées. */
export function outOfStockSizes(p: Pick<ListProduct, "sizes">): number[] {
  return p.sizes
    .filter((s) => s.offered && availableStock(s) <= 0)
    .map((s) => s.sizeX10)
    .sort((a, b) => a - b);
}

/** Badge de visibilité : « Sans photo » prime sur « Visible / Masqué » (comme la maquette). */
export type VisibilityBadge = "no_photo" | "visible" | "hidden";
export function visibilityBadge(p: Pick<ListProduct, "photoCount" | "isHidden">): VisibilityBadge {
  if (p.photoCount === 0) return "no_photo";
  return p.isHidden ? "hidden" : "visible";
}

export function productCostFcfa(p: Pick<ListProduct, "purchasePriceFcfa" | "feesFcfa">): number {
  return costPrice(p.purchasePriceFcfa, [{ label: "frais", amountFcfa: p.feesFcfa }]);
}

const normalize = (text: string) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function filterProducts<T extends ListProduct>(
  products: readonly T[],
  filter: { tab: ProductTab; brandId: string | "all"; query: string },
): T[] {
  const q = normalize(filter.query);
  return products.filter((p) => {
    const inTab =
      filter.tab === "all" ||
      (filter.tab === "no_photo" ? p.photoCount === 0 : filter.tab === "hidden" ? p.isHidden : !p.isHidden);
    if (!inTab) return false;
    if (filter.brandId !== "all" && p.brandId !== filter.brandId) return false;
    return !q || normalize(`${p.name} ${p.brand}`).includes(q);
  });
}

export function tabCounts(products: readonly ListProduct[]): Record<ProductTab, number> {
  return {
    all: products.length,
    visible: products.filter((p) => !p.isHidden).length,
    hidden: products.filter((p) => p.isHidden).length,
    no_photo: products.filter((p) => p.photoCount === 0).length,
  };
}

/** « 46 produits · 12 masqués · 180 paires en stock » (desktop) ; sans les paires sur mobile. */
export function headline(products: readonly ListProduct[], withPairs: boolean): string {
  const hidden = products.filter((p) => p.isHidden).length;
  const base = `${products.length} produit${products.length > 1 ? "s" : ""} · ${hidden} masqué${hidden > 1 ? "s" : ""}`;
  if (!withPairs) return base;
  const pairs = products.reduce((n, p) => n + pairsInStock(p), 0);
  return `${base} · ${pairs} paire${pairs > 1 ? "s" : ""} en stock`;
}
