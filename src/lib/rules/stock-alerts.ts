/** Alerte « stock bas » (CdC §5.1, decisions.md §3) : règle pure. Le « disponible » = stock − vendues − réservations valides. */

export type StockDrop = { sizeId: string; productName: string; sizeX10: number; before: number; after: number };

/**
 * Une pointure mérite une alerte quand son disponible vient de BAISSER et qu'il passe sous le seuil (de 3 à 2 par
 * défaut), puis une dernière fois quand elle tombe à zéro. Pas d'alerte à chaque paire entre les deux.
 */
export function stockAlerts(drops: readonly StockDrop[], threshold: number): StockDrop[] {
  return drops.filter((d) => d.after < d.before && ((d.before > threshold && d.after <= threshold) || (d.after <= 0 && d.before > 0)));
}
