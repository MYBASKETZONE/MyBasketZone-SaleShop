/**
 * Pointures stockées en entier ×10 (405 = 40,5). Jamais de texte trié alphabétiquement.
 * Plage : 36 → 50 par demi-pointure (51 mentionné en réunion : point ouvert).
 */
export const MIN_SIZE_X10 = 360;
export const MAX_SIZE_X10 = 500;

export function isValidSizeX10(size: number, max = MAX_SIZE_X10): boolean {
  return (
    Number.isInteger(size) &&
    size >= MIN_SIZE_X10 &&
    size <= max &&
    size % 5 === 0
  );
}

/** 405 → « 40,5 » ; 400 → « 40 ». */
export function formatSize(sizeX10: number): string {
  const whole = Math.floor(sizeX10 / 10);
  return sizeX10 % 10 === 0 ? String(whole) : `${whole},${sizeX10 % 10}`;
}

/** « 40,5 » ou « 40.5 » → 405 ; null si la saisie n'est pas une demi-pointure valide. */
export function parseSize(input: string, max = MAX_SIZE_X10): number | null {
  const normalized = input.trim().replace(",", ".");
  if (!/^\d{2}(\.[05])?$/.test(normalized)) return null;
  const size = Math.round(Number(normalized) * 10);
  return isValidSizeX10(size, max) ? size : null;
}

/** Tri numérique croissant (sans modifier le tableau d'origine). */
export function sortSizes<T extends number>(sizes: readonly T[]): T[] {
  return [...sizes].sort((a, b) => a - b);
}

/** 36 → 50 par demi-pointure, pour afficher la grille de cases à cocher. */
export function allSizes(max = MAX_SIZE_X10): number[] {
  const out: number[] = [];
  for (let s = MIN_SIZE_X10; s <= max; s += 5) out.push(s);
  return out;
}
