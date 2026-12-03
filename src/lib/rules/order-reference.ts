/**
 * Références de commande et liens de suivi ALÉATOIRES (règle 5) : jamais séquentiels,
 * jamais devinables. Le hasard est injectable pour tester sans dépendre du temps.
 */
export type RandomBytes = (length: number) => Uint8Array;

const defaultRandom: RandomBytes = (length) =>
  crypto.getRandomValues(new Uint8Array(length));

/** 31 caractères sans ambiguïté à l'oral ou à l'écran (ni 0/O, ni 1/I/L). */
export const REFERENCE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const REFERENCE_PREFIX = "MBZ-";
export const REFERENCE_LENGTH = 6;

/** Ex. « MBZ-K7Q2XM ». ~887 millions de combinaisons ; le doublon est géré par un nouvel essai. */
export function generateOrderReference(
  random: RandomBytes = defaultRandom,
  length: number = REFERENCE_LENGTH,
): string {
  const size = REFERENCE_ALPHABET.length;
  // Rejet des octets qui fausseraient la répartition (256 n'est pas multiple de 31).
  const limit = Math.floor(256 / size) * size;
  let out = "";
  while (out.length < length) {
    for (const byte of random(length * 2)) {
      if (byte < limit) out += REFERENCE_ALPHABET[byte % size];
      if (out.length === length) break;
    }
  }
  return REFERENCE_PREFIX + out;
}

/** Jeton de la page de suivi : 32 octets aléatoires en base64url (43 caractères). */
export function generateTrackingToken(random: RandomBytes = defaultRandom): string {
  const bytes = random(32);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
