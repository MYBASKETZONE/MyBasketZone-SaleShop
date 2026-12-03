import { formatFcfa } from "./money";
import type { StoredStatus } from "./order-status";

/** Statuts où un échange est possible : la commande est payée (CdC §6.2, « après accord sur WhatsApp »). */
export const EXCHANGE_STATUSES: readonly StoredStatus[] = ["paid", "handed_to_courier", "delivered"];

export function canExchangeStatus(status: StoredStatus): boolean {
  return EXCHANGE_STATUSES.includes(status);
}

export type ExchangePricingInput = {
  /** Prix de la paire rendue et remise éventuellement accordée sur cette paire. */
  oldPriceFcfa: number;
  oldDiscountFcfa: number;
  oldCostFcfa: number;
  /** Nouvelle paire : prix actuel du produit et prix de revient actuel (achat + frais). */
  newPriceFcfa: number;
  newCostFcfa: number;
};

/**
 * Effets d'un échange (CdC §6.2 : « un écart de prix corrige le chiffre d'affaires »).
 * - `diffFcfa` : nouveau prix − ce que le client avait payé pour la paire rendue (positif = il paie plus).
 *   La remise de l'ancienne paire ne se reporte pas sur la nouvelle (decisions.md, échange).
 * - Chiffre d'affaires : + écart.
 * - Bénéfice : + écart − (prix de revient de la nouvelle paire − prix de revient de l'ancienne), car
 *   l'ancienne paire revient en stock et la nouvelle en sort.
 */
export function exchangePricing(i: ExchangePricingInput): {
  paidBeforeFcfa: number;
  diffFcfa: number;
  revenueDeltaFcfa: number;
  profitDeltaFcfa: number;
} {
  const paidBefore = i.oldPriceFcfa - i.oldDiscountFcfa;
  const diff = i.newPriceFcfa - paidBefore;
  return {
    paidBeforeFcfa: paidBefore,
    diffFcfa: diff,
    revenueDeltaFcfa: diff,
    profitDeltaFcfa: diff - (i.newCostFcfa - i.oldCostFcfa),
  };
}

/** Libellés de l'écart de prix affichés dans le panneau (maquette « Échange »). */
export function diffText(diffFcfa: number | null): { label: string; note: string } {
  if (diffFcfa === null) return { label: "Écart de prix", note: "Calculé dès que la nouvelle pointure est choisie." };
  if (diffFcfa > 0) {
    return { label: "Reste à payer", note: `Le client règle l’écart sur WhatsApp. Le chiffre d’affaires est corrigé de + ${formatFcfa(diffFcfa)}.` };
  }
  if (diffFcfa < 0) {
    return { label: "À rembourser au client", note: `Le remboursement de l’écart est enregistré : chiffre d’affaires corrigé de ${formatFcfa(diffFcfa)}.` };
  }
  return { label: "Aucun écart de prix", note: "Seul le stock bouge." };
}

export type ExchangeCheckInput = {
  status: StoredStatus;
  oldItemState: string | null;
  /** Précommande : pas de pointure en stock, l'échange se règle à la main (CdC §6.4). */
  oldItemIsPreorder: boolean;
  oldSizeId: string | null;
  newSizeId: string;
  newSizeOffered: boolean;
  newProductVisible: boolean;
  newAvailable: number;
};

export type ExchangeCheck = { ok: true } | { ok: false; message: string };

export function validateExchange(i: ExchangeCheckInput): ExchangeCheck {
  if (!canExchangeStatus(i.status)) return { ok: false, message: "Un échange ne se fait que sur une commande payée." };
  if (i.oldItemState !== "sold") return { ok: false, message: "Cette paire n’est plus vendue sur cette commande." };
  if (i.oldItemIsPreorder) {
    return { ok: false, message: "Une paire en précommande ne s’échange pas ici : réglez-le avec le client, puis enregistrez une annulation." };
  }
  if (i.oldSizeId === i.newSizeId) {
    return { ok: false, message: "C’est la paire rendue : choisissez une autre pointure ou un autre modèle." };
  }
  if (!i.newProductVisible || !i.newSizeOffered) return { ok: false, message: "Cette pointure n’est plus proposée à la vente." };
  if (i.newAvailable <= 0) return { ok: false, message: "Plus aucune paire disponible dans cette pointure." };
  return { ok: true };
}
