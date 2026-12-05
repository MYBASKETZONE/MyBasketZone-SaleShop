import { MAX_PAIRS_PER_ORDER } from "./reservation-limits";
import { formatSize } from "./sizes";

/** Une commande, et donc un panier, ne contient jamais plus de 3 paires, tous modèles confondus. */
export { MAX_PAIRS_PER_ORDER };

export type AddToCartCheck =
  | { ok: true }
  | { ok: false; reason: "cart_full" | "over_limit" | "size_unavailable" | "not_enough_stock" };

/**
 * Peut-on ajouter `quantity` paires (1 par défaut) de la même pointure ?
 * `available` = stock − vendues − réservations encore valides (en direct) de cette pointure ;
 * `sameSizeInCart` = paires de cette même pointure déjà dans le panier.
 * Le panier ne réserve rien : un autre client peut encore prendre la dernière paire avant la commande,
 * c'est `reserveOrder` qui tranche.
 */
export function checkAddToCart(input: {
  pairsInCart: number;
  sameSizeInCart: number;
  available: number;
  quantity?: number;
}): AddToCartCheck {
  const quantity = input.quantity ?? 1;
  if (input.pairsInCart >= MAX_PAIRS_PER_ORDER) return { ok: false, reason: "cart_full" };
  if (input.pairsInCart + quantity > MAX_PAIRS_PER_ORDER) return { ok: false, reason: "over_limit" };
  if (input.available <= 0) return { ok: false, reason: "size_unavailable" };
  if (input.sameSizeInCart + quantity > input.available) return { ok: false, reason: "not_enough_stock" };
  return { ok: true };
}

export const ADD_TO_CART_MESSAGES = {
  cart_full: "Votre panier contient déjà 3 paires, le maximum par commande.",
  over_limit: "3 paires au maximum par commande : réduisez la quantité.",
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

/** Quantité demandée par le navigateur (non fiable) : un entier de 1 à 3. */
export function parseQuantity(value: unknown): number | null {
  if (value === undefined) return 1;
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_PAIRS_PER_ORDER ? value : null;
}

/**
 * Regroupe des paires identiques pour l'AFFICHAGE (« × 2 ») : la base garde une ligne par paire (une remise,
 * un échange ou une libération portent sur une paire précise). L'ordre est celui de la première paire de chaque groupe.
 */
export function groupPairs<T>(items: readonly T[], keyOf: (item: T) => string): { key: string; items: T[]; quantity: number }[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups].map(([key, list]) => ({ key, items: list, quantity: list.length }));
}

/** Clé de regroupement des paires d'une COMMANDE : même pointure (ou quota), même prix, même état. */
export function orderPairKey(i: { id: string; productSizeId: string | null; quotaId: string | null; unitPriceFcfa: number; state: string }): string {
  return `${i.quotaId ?? i.productSizeId ?? i.id}|${i.unitPriceFcfa}|${i.state}`;
}

/** « 530 · EU 42 × 2 » par groupe de paires identiques (messages WhatsApp). */
export function pairLines(items: readonly { id: string; productSizeId: string | null; quotaId: string | null; unitPriceFcfa: number; state: string; productName: string; sizeX10: number }[]): string[] {
  return groupPairs(items, orderPairKey).map((g) => `${g.items[0].productName} · EU ${formatSize(g.items[0].sizeX10)}${g.quantity > 1 ? ` × ${g.quantity}` : ""}`);
}

/**
 * Panier vu avec la quantité voulue pour une pointure, SANS attendre le serveur (affichage optimiste) :
 * on retire les dernières paires, ou on ajoute des copies provisoires. Quantité 0 = ligne retirée.
 */
export function resizeLine<T extends { sourceId: string; itemId: string }>(lines: readonly T[], sourceId: string, quantity: number): T[] {
  const same = lines.filter((l) => l.sourceId === sourceId);
  if (same.length === 0 || quantity === same.length) return [...lines];
  if (quantity < same.length) {
    const dropped = new Set(same.slice(Math.max(0, quantity)).map((l) => l.itemId));
    return lines.filter((l) => !dropped.has(l.itemId));
  }
  const copies = Array.from({ length: quantity - same.length }, (_, i) => ({ ...same[0], itemId: `provisoire-${sourceId}-${i}` }));
  const after = lines.lastIndexOf(same[same.length - 1]) + 1;
  return [...lines.slice(0, after), ...copies, ...lines.slice(after)];
}
