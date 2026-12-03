import { assertFcfa } from "./money";
import { isValidSizeX10 } from "./sizes";

export type CostLineInput = { label: string; amountFcfa: number };

/** Prix de revient = prix d'achat + somme des frais additionnels par paire (decisions.md §2). */
export function costPrice(purchaseFcfa: number, fees: readonly CostLineInput[]): number {
  return assertFcfa(purchaseFcfa) + fees.reduce((sum, f) => sum + assertFcfa(f.amountFcfa), 0);
}

/** Marge par paire en FCFA (peut être négative). */
export function marginPerPair(saleFcfa: number, costFcfa: number): number {
  return assertFcfa(saleFcfa) - assertFcfa(costFcfa);
}

/** Taux de marge en % entier (arrondi au plus proche), `null` si le prix de vente est nul. */
export function marginRatePercent(saleFcfa: number, costFcfa: number): number | null {
  if (saleFcfa <= 0) return null;
  return Math.round((marginPerPair(saleFcfa, costFcfa) / saleFcfa) * 100);
}

export type ReadinessInput = {
  name: string;
  photoCount: number;
  saleFcfa: number;
  purchaseFcfa: number;
  /** Paires en stock (stock − vendues) sur les pointures proposées. */
  pairsInStock: number;
};

export type Readiness = {
  name: boolean;
  photo: boolean;
  price: boolean;
  stock: boolean;
  ready: boolean;
};

/** « Prêt à publier » : nom, au moins une photo, prix de vente ET d'achat, au moins une paire. */
export function readiness(p: ReadinessInput): Readiness {
  const name = p.name.trim().length > 0;
  const photo = p.photoCount > 0;
  const price = p.saleFcfa > 0 && p.purchaseFcfa > 0;
  const stock = p.pairsInStock > 0;
  return { name, photo, price, stock, ready: name && photo && price && stock };
}

/** Un produit incomplet est forcé « Masqué », quelle que soit la visibilité demandée. */
export function effectiveHidden(requestedHidden: boolean, r: Readiness): boolean {
  return requestedHidden || !r.ready;
}

export type ProductDraft = {
  name: string;
  brandId: string;
  categoryId: string;
  salePriceFcfa: number;
  purchasePriceFcfa: number;
  fees: CostLineInput[];
  /** Pointures proposées avec leur quantité (paires en stock). */
  sizes: { sizeX10: number; quantity: number }[];
};

export type ProductDraftError =
  | "name_required"
  | "brand_required"
  | "category_required"
  | "sale_price_invalid"
  | "purchase_price_invalid"
  | "fee_invalid"
  | "size_invalid"
  | "size_duplicate"
  | "quantity_invalid";

export function validateProductDraft(d: ProductDraft): ProductDraftError[] {
  const errors: ProductDraftError[] = [];
  if (!d.name.trim()) errors.push("name_required");
  if (!d.brandId) errors.push("brand_required");
  if (!d.categoryId) errors.push("category_required");
  if (!Number.isSafeInteger(d.salePriceFcfa) || d.salePriceFcfa <= 0) errors.push("sale_price_invalid");
  if (!Number.isSafeInteger(d.purchasePriceFcfa) || d.purchasePriceFcfa < 0) {
    errors.push("purchase_price_invalid");
  }
  if (d.fees.some((f) => !f.label.trim() || !Number.isSafeInteger(f.amountFcfa) || f.amountFcfa < 0)) {
    errors.push("fee_invalid");
  }
  if (d.sizes.some((s) => !isValidSizeX10(s.sizeX10))) errors.push("size_invalid");
  if (new Set(d.sizes.map((s) => s.sizeX10)).size !== d.sizes.length) errors.push("size_duplicate");
  if (d.sizes.some((s) => !Number.isSafeInteger(s.quantity) || s.quantity < 0)) {
    errors.push("quantity_invalid");
  }
  return errors;
}

/**
 * Nouvelle quantité d'une pointure : le stock total est recalculé pour que
 * (stock − vendues) = quantité demandée. Refusée sous le nombre de paires réservées.
 * Retourne le delta de mouvement de stock (0 = rien à faire).
 */
export function quantityChange(
  current: { stock: number; sold: number; reserved: number },
  wantedQuantity: number,
): { ok: true; newStock: number; delta: number } | { ok: false; reason: "below_reserved" | "invalid" } {
  if (!Number.isSafeInteger(wantedQuantity) || wantedQuantity < 0) return { ok: false, reason: "invalid" };
  if (wantedQuantity < current.reserved) return { ok: false, reason: "below_reserved" };
  const newStock = current.sold + wantedQuantity;
  return { ok: true, newStock, delta: newStock - current.stock };
}

/** « Nike Dunk Low Panda » → « nike-dunk-low-panda » (sans accents, sans doublons de tirets). */
export function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** Clé de détection des doublons à l'import : marque + nom, insensible à la casse et aux accents. */
export function duplicateKey(brand: string, name: string): string {
  return slugify(`${brand} ${name}`);
}
