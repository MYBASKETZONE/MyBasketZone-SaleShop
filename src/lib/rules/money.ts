const NBSP = " ";

/** Montants en FCFA : toujours des entiers (règle 1). */
export function assertFcfa(amount: number): number {
  if (!Number.isSafeInteger(amount)) {
    throw new RangeError(`Montant FCFA invalide : ${amount}`);
  }
  return amount;
}

/** 65000 → « 65 000 FCFA » (espace insécable entre les milliers et avant FCFA). */
export function formatFcfa(amount: number): string {
  assertFcfa(amount);
  const sign = amount < 0 ? "-" : "";
  const digits = String(Math.abs(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return `${sign}${digits}${NBSP}FCFA`;
}

/** 1245000 → « 1 245 000 » ; un montant négatif prend « − » : « − 65 000 ». Sans l'unité (à afficher à côté). */
export function formatAmount(amount: number): string {
  assertFcfa(amount);
  const digits = String(Math.abs(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return amount < 0 ? `−${NBSP}${digits}` : digits;
}
