import type { StoredStatus } from "./order-status";

/** Chiffre d'affaires et bénéfice d'une vente payée (journal financier). */
export function saleLedger(items: readonly { unitPriceFcfa: number; discountFcfa: number; unitCostFcfa: number }[]): {
  revenueDeltaFcfa: number;
  profitDeltaFcfa: number;
} {
  const revenue = items.reduce((sum, i) => sum + i.unitPriceFcfa - i.discountFcfa, 0);
  const cost = items.reduce((sum, i) => sum + i.unitCostFcfa, 0);
  return { revenueDeltaFcfa: revenue, profitDeltaFcfa: revenue - cost };
}

/**
 * Remboursement (CdC §6.6, decisions.md §11) : chiffre d'affaires − montant remboursé ;
 * bénéfice − montant remboursé + prix de revient des paires RÉCUPÉRÉES (elles retournent en stock).
 */
export function refundLedger(refundFcfa: number, recoveredCostsFcfa: readonly number[]): {
  revenueDeltaFcfa: number;
  profitDeltaFcfa: number;
} {
  const recovered = recoveredCostsFcfa.reduce((sum, c) => sum + c, 0);
  return { revenueDeltaFcfa: -refundFcfa, profitDeltaFcfa: -refundFcfa + recovered };
}

export type CancelReason = "customer" | "exchange_impossible" | "other";
export const CANCEL_REASON_LABELS: Record<CancelReason, string> = {
  customer: "Annulation par le client",
  exchange_impossible: "Échange impossible",
  other: "Autre motif",
};

export type CancelCheck = { ok: true } | { ok: false; message: string };

export function validateCancellation(input: {
  status: StoredStatus;
  totalPaidFcfa: number;
  refundFcfa: number;
  reason: string;
  note: string;
}): CancelCheck {
  if (!(["paid", "ordered_from_supplier", "arrived", "handed_to_courier", "delivered"] as StoredStatus[]).includes(input.status)) {
    return { ok: false, message: "Seule une commande payée peut être annulée ; avant paiement, libérez la paire." };
  }
  if (!(input.reason in CANCEL_REASON_LABELS)) return { ok: false, message: "Choisissez le motif de l’annulation." };
  if (!Number.isInteger(input.refundFcfa) || input.refundFcfa < 0) {
    return { ok: false, message: "Le montant remboursé doit être un entier, 0 ou plus." };
  }
  if (input.refundFcfa > input.totalPaidFcfa) {
    return { ok: false, message: "Le remboursement ne peut pas dépasser le total payé." };
  }
  if (input.reason === "other" && input.note.trim() === "") {
    return { ok: false, message: "Précisez le motif de l’annulation." };
  }
  return { ok: true };
}

/** Actions possibles du personnel selon le statut AFFICHÉ (une réservation expirée est interrompue). */
export function availableActions(status: StoredStatus, isPreorder = false): {
  pay: boolean;
  verifyContact: boolean;
  release: boolean;
  orderFromSupplier: boolean;
  markArrived: boolean;
  handOver: boolean;
  deliver: boolean;
  cancel: boolean;
  exchange: boolean;
} {
  const paidLike = status === "paid" || status === "ordered_from_supplier" || status === "arrived" || status === "handed_to_courier" || status === "delivered";
  return {
    pay: status === "pending_payment" || status === "interrupted",
    verifyContact: status === "pending_payment",
    release: status === "pending_payment",
    // Précommande : payée → commandée chez le fournisseur → arrivée → remise au livreur.
    orderFromSupplier: isPreorder && status === "paid",
    markArrived: isPreorder && status === "ordered_from_supplier",
    handOver: (!isPreorder && status === "paid") || status === "arrived",
    deliver: status === "handed_to_courier",
    cancel: paidLike,
    // Une paire de précommande ne s'échange pas ici (CdC §6.4) : le panneau l'explique.
    exchange: paidLike && !isPreorder,
  };
}

/** Prix de revient = achat + frais ; marge en % du prix de vente (entier arrondi). */
export function marginPercent(revenueFcfa: number, costFcfa: number): number {
  if (revenueFcfa <= 0) return 0;
  return Math.round(((revenueFcfa - costFcfa) / revenueFcfa) * 100);
}

/**
 * Message de réponse à copier dans WhatsApp (decisions §4 : le montant officiel y figure,
 * il est identique à la page de suivi). Le texte des moyens de paiement viendra de Paramètres.
 */
export function replyMessage(input: {
  firstName: string;
  reference: string;
  totalFcfa: number;
  discountLabel?: string;
  expiresAtLabel: string;
  trackingUrl: string;
  paymentInstructions?: string | null;
  /** Précommande : campagne et date de fin (formatée). */
  preorder?: { campaignName: string; endsLabel: string } | null;
}): string {
  const amount = `${new Intl.NumberFormat("fr-FR").format(input.totalFcfa).replace(/[  ]/g, " ")} FCFA`;
  const hello = input.preorder
    ? `Bonjour ${input.firstName}, merci pour votre précommande ${input.reference} (${input.preorder.campaignName}) 🙌`
    : `Bonjour ${input.firstName}, nous avons bien reçu votre commande ${input.reference}.`;
  return [
    hello,
    `Montant à régler : ${amount}${input.discountLabel ? ` (${input.discountLabel})` : ""}.`,
    `Moyens de paiement : ${input.paymentInstructions?.trim() || "[à compléter dans Paramètres]"}`,
    `Votre réservation est garantie jusqu’à ${input.expiresAtLabel}.`,
    ...(input.preorder ? [`Dès le paiement reçu, votre paire sera commandée au fournisseur après la fin de la campagne (${input.preorder.endsLabel}). Nous vous écrirons dès son arrivée.`] : []),
    `Suivi de commande : ${input.trackingUrl}`,
  ].join("\n");
}
