/** Une commande contient 3 paires au plus, tous modèles confondus (decisions.md §4). */
export const MAX_PAIRS_PER_ORDER = 3;

export type ReservationLimitInput = {
  /** Paires que le client veut réserver dans cette commande. */
  requestedPairs: number;
  /** Paires déjà réservées par ce numéro : commandes en attente de paiement, non expirées. */
  activeReservedPairsForPhone: number;
  /** Commandes créées depuis cet appareil / cette connexion sur les dernières 24 h. */
  ordersFromDeviceLast24h: number;
  /** Paramètres (`settings`) : 3 paires par numéro, 3 commandes par appareil / 24 h. */
  maxReservedPairsPerPhone: number;
  maxOrdersPerDevice24h: number;
  /** Numéro bloqué par l'Administrateur. */
  phoneBlocked: boolean;
};

export type ReservationLimitResult =
  | { ok: true }
  | {
      ok: false;
      reason: "phone_blocked" | "empty_order" | "order_too_large" | "phone_limit" | "device_limit";
      /** Paires encore réservables par ce numéro (utile pour le message affiché). */
      remainingPairsForPhone?: number;
    };

/**
 * Règles anti-abus (CdC §6.1 modifié par decisions.md §4). Pure : la requête SQL
 * fournit les compteurs, elle ne décide pas. Ordre des vérifications = ordre des messages.
 */
export function checkReservationLimits(input: ReservationLimitInput): ReservationLimitResult {
  if (input.phoneBlocked) return { ok: false, reason: "phone_blocked" };
  if (!Number.isInteger(input.requestedPairs) || input.requestedPairs < 1) {
    return { ok: false, reason: "empty_order" };
  }
  if (input.requestedPairs > MAX_PAIRS_PER_ORDER) return { ok: false, reason: "order_too_large" };
  if (input.ordersFromDeviceLast24h >= input.maxOrdersPerDevice24h) {
    return { ok: false, reason: "device_limit" };
  }
  const remaining = Math.max(0, input.maxReservedPairsPerPhone - input.activeReservedPairsForPhone);
  if (input.requestedPairs > remaining) {
    return { ok: false, reason: "phone_limit", remainingPairsForPhone: remaining };
  }
  return { ok: true };
}
