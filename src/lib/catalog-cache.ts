import { updateTag } from "next/cache";

/** Étiquette de cache du catalogue client et des fiches produit (règle 9). */
export const CATALOG_TAG = "catalog";

/** À appeler depuis une server action après toute modification de produit ou de stock. */
export function invalidateCatalog(): void {
  updateTag(CATALOG_TAG);
}
