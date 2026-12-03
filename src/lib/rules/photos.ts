/** Angles proposés, dans l'ordre d'ajout (maquette Produits) : la première photo est la couverture. */
export const PHOTO_ANGLES = ["Profil", "Face", "Dessus", "Semelle", "Arrière", "Détail"] as const;
export const MAX_PHOTOS = PHOTO_ANGLES.length;
export const CLOUDINARY_FOLDER = "mybasketzone/products";

/** Premier angle pas encore utilisé ; `null` quand les six angles sont pris. */
export function nextAngle(used: readonly (string | null)[]): string | null {
  return PHOTO_ANGLES.find((angle) => !used.includes(angle)) ?? null;
}

/** Déplace l'élément `from` vers `to` (échange de voisins), sans modifier le tableau d'origine. */
export function movePhoto<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return [...list];
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export type PhotoInput = { url: string; publicId: string; label: string | null };
