import type { PhotoInput } from "./photos";
import type { ProductDraft } from "./product";

/** Données de la fiche telles qu'envoyées par le navigateur (non fiables : tout est revérifié). */
export type SaveProductPayload = {
  id: string | null;
  draft: ProductDraft;
  hidden: boolean;
  duplicatedFromId: string | null;
  /** Photos dans l'ordre ; `null` = ne pas toucher aux photos existantes. */
  images: PhotoInput[] | null;
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64;

/** Vérifie la FORME des données ; les règles métier sont dans `validateProductDraft`. */
export function parseSaveProductPayload(input: unknown): SaveProductPayload | null {
  if (!isObject(input) || !isObject(input.draft)) return null;
  const d = input.draft;
  if (typeof d.name !== "string" || d.name.length > 200) return null;
  if (typeof d.brandId !== "string" || typeof d.categoryId !== "string") return null;
  if (typeof d.salePriceFcfa !== "number" || typeof d.purchasePriceFcfa !== "number") return null;
  if (!Array.isArray(d.fees) || d.fees.length > 20) return null;
  if (!Array.isArray(d.sizes) || d.sizes.length > 60) return null;
  const fees = [];
  for (const f of d.fees) {
    if (!isObject(f) || typeof f.label !== "string" || f.label.length > 120 || typeof f.amountFcfa !== "number") return null;
    fees.push({ label: f.label, amountFcfa: f.amountFcfa });
  }
  const sizes = [];
  for (const s of d.sizes) {
    if (!isObject(s) || typeof s.sizeX10 !== "number" || typeof s.quantity !== "number") return null;
    sizes.push({ sizeX10: s.sizeX10, quantity: s.quantity });
  }
  if (typeof input.hidden !== "boolean") return null;
  const id = input.id ?? null;
  const from = input.duplicatedFromId ?? null;
  if ((id !== null && !isId(id)) || (from !== null && !isId(from))) return null;
  let images: PhotoInput[] | null = null;
  if (input.images !== undefined && input.images !== null) {
    if (!Array.isArray(input.images) || input.images.length > 6) return null;
    images = [];
    for (const img of input.images) {
      if (!isObject(img) || typeof img.url !== "string" || img.url.length > 500 || typeof img.publicId !== "string" || img.publicId.length > 200) return null;
      if (img.label !== null && img.label !== undefined && (typeof img.label !== "string" || img.label.length > 40)) return null;
      images.push({ url: img.url, publicId: img.publicId, label: (img.label as string | null | undefined) ?? null });
    }
  }
  return {
    id,
    hidden: input.hidden,
    duplicatedFromId: from,
    images,
    draft: {
      name: d.name,
      brandId: d.brandId,
      categoryId: d.categoryId,
      salePriceFcfa: d.salePriceFcfa,
      purchasePriceFcfa: d.purchasePriceFcfa,
      fees,
      sizes,
    },
  };
}

/** Liste d'identifiants (1 à 200) pour les actions groupées. */
export function parseIdList(input: unknown): string[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > 200) return null;
  return input.every(isId) ? [...new Set(input as string[])] : null;
}
