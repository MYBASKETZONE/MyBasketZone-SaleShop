export type SizeStock = {
  /** Paires entrées en stock. */
  stock: number;
  /** Paires vendues (payées) et non rendues. */
  sold: number;
  /** Réservations ENCORE VALIDES (commande en attente de paiement, non expirée). */
  reserved: number;
};

/** Stock disponible = stock − réservations encore valides − vendues (règle 4). */
export function availableStock({ stock, sold, reserved }: SizeStock): number {
  return stock - sold - reserved;
}

export type StockLevel =
  /** Plus rien à vendre, et rien en cours de réservation. */
  | "out"
  /** Plus rien de disponible, mais des paires réservées peuvent se libérer. */
  | "reserving"
  /** 1 à `lowThreshold` paire(s) restante(s) : « Bientôt en rupture ». */
  | "low"
  | "ok";

export function stockLevel(size: SizeStock, lowThreshold: number): StockLevel {
  const available = availableStock(size);
  if (available <= 0) return size.reserved > 0 ? "reserving" : "out";
  return available <= lowThreshold ? "low" : "ok";
}

/**
 * Tuile « Stock bas » (decisions.md §3) : nombre de CASES produit × pointure à
 * 1 ou `lowThreshold` paire(s) restante(s) — pas le total de paires.
 */
export function countLowCells(sizes: readonly SizeStock[], lowThreshold: number): number {
  return sizes.filter((s) => {
    const available = availableStock(s);
    return available >= 1 && available <= lowThreshold;
  }).length;
}

/** Les ruptures comptent les cases à 0. */
export function countOutCells(sizes: readonly SizeStock[]): number {
  return sizes.filter((s) => availableStock(s) <= 0).length;
}
