import { MAX_PAIRS_PER_ORDER } from "./reservation-limits";

/** Une commande, et donc un panier, ne contient jamais plus de 3 paires, tous modèles confondus. */
export { MAX_PAIRS_PER_ORDER };

export type AddToCartCheck =
  | { ok: true }
  | { ok: false; reason: "cart_full" | "size_unavailable" | "not_enough_stock" };

/**
 * Peut-on ajouter UNE paire de plus ?
 * `available` = stock − vendues − réservations encore valides (en direct) de cette pointure ;
 * `sameSizeInCart` = paires de cette même pointure déjà dans le panier.
 * Le panier ne réserve rien : un autre client peut encore prendre la dernière paire avant la commande,
 * c'est `reserveOrder` qui tranche.
 */
export function checkAddToCart(input: {
  pairsInCart: number;
  sameSizeInCart: number;
  available: number;
}): AddToCartCheck {
  if (input.pairsInCart >= MAX_PAIRS_PER_ORDER) return { ok: false, reason: "cart_full" };
  if (input.available <= 0) return { ok: false, reason: "size_unavailable" };
  if (input.sameSizeInCart + 1 > input.available) return { ok: false, reason: "not_enough_stock" };
  return { ok: true };
}

export const ADD_TO_CART_MESSAGES = {
  cart_full: "Votre panier contient déjà 3 paires, le maximum par commande.",
  size_unavailable: "Cette pointure n’est plus disponible.",
  not_enough_stock: "Il ne reste pas assez de paires dans cette pointure.",
  campaign_closed: "Cette campagne de précommande n’est pas ouverte.",
  invalid: "Cette pointure est introuvable.",
} as const;

export type CartLineStatus = "ok" | "unavailable";

/** Une ligne est en défaut si les paires voulues d'une pointure dépassent ce qui est disponible. */
export function cartLineStatuses(
  lines: readonly { sourceId: string; available: number }[],
): CartLineStatus[] {
  const seen = new Map<string, number>();
  return lines.map((line) => {
    const rank = (seen.get(line.sourceId) ?? 0) + 1;
    seen.set(line.sourceId, rank);
    return rank <= line.available ? "ok" : "unavailable";
  });
}

export type CartLot = { key: string; kind: "stock" | "preorder"; label: string; campaignId: string | null };

/** Clé du lot d'une ligne : `stock`, ou `c:<campagne>` pour une précommande. */
export function lotKeyOf(line: { campaign: { id: string } | null }): string {
  return line.campaign ? `c:${line.campaign.id}` : "stock";
}

/**
 * Une commande ne porte que sur UN lot (decisions.md : « une précommande et des paires en stock ne peuvent pas être
 * dans la même commande » ; plusieurs modèles d'une même campagne, oui). Le panier se découpe donc en lots.
 */
export function cartLots<T extends { campaign: { id: string; name: string } | null }>(lines: readonly T[]): (CartLot & { lines: T[] })[] {
  const lots = new Map<string, CartLot & { lines: T[] }>();
  for (const line of lines) {
    const key = lotKeyOf(line);
    const lot = lots.get(key) ?? {
      key,
      kind: line.campaign ? "preorder" : "stock",
      label: line.campaign ? `Précommande « ${line.campaign.name} »` : "Paires en stock",
      campaignId: line.campaign?.id ?? null,
      lines: [],
    };
    lot.lines.push(line);
    lots.set(key, lot);
  }
  return [...lots.values()];
}

/** Lot demandé dans l'adresse (`?lot=`) ; sans valeur valide, le premier lot du panier. */
export function pickLot<T extends { key: string }>(lots: readonly T[], requested: string | null | undefined): T | null {
  return lots.find((l) => l.key === requested) ?? lots[0] ?? null;
}
