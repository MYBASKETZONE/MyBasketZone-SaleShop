/** Échecs de `reserveOrder`, ramenés à ce que l'écran doit afficher. */
export type ReserveFailure =
  | { reason: "phone_blocked" | "empty_order" | "order_too_large" | "device_limit" | "invalid_phone" | "invalid_name" | "unknown_size" | "mixed_order" | "mixed_campaigns" | "terms_required" }
  | { reason: "phone_limit"; remainingPairsForPhone?: number }
  | { reason: "unavailable"; unavailableSizeIds: string[] }
  | { reason: "promo_refused"; message: string };

export type FailureMessage = { field?: "phone"; message: string; unavailableSizeIds?: string[] };

/**
 * Messages de la maquette « États & erreurs ». Limite par numéro : 3 paires au total (decisions.md §4),
 * la maquette parlait encore de « 2 réservations ».
 */
export function failureMessage(failure: ReserveFailure, reservationHours: number): FailureMessage {
  switch (failure.reason) {
    case "phone_limit": {
      const left = failure.remainingPairsForPhone ?? 0;
      return {
        field: "phone",
        message:
          left > 0
            ? `Ce numéro peut encore réserver ${left} ${left > 1 ? "paires" : "paire"} : réduisez votre panier, ou payez une réservation en cours.`
            : "Ce numéro a déjà le maximum de paires réservées. Payez-en une ou attendez son expiration pour réserver à nouveau.",
      };
    }
    case "device_limit":
      return { message: "Trop de commandes depuis cet appareil : 3 commandes au maximum en 24 h. Réessayez demain, ou écrivez-nous." };
    case "promo_refused":
      return { message: `${failure.message} Retirez le code ou corrigez-le dans votre panier.` };
    case "phone_blocked":
      return { field: "phone", message: "Ce numéro ne peut pas réserver en ligne pour le moment. Écrivez-nous sur WhatsApp." };
    case "order_too_large":
      return { message: "3 paires maximum par commande. Passez une seconde commande pour la suivante." };
    case "empty_order":
      return { message: "Votre panier est vide." };
    case "unavailable":
      return {
        message: `Une pointure vient d’être réservée par un autre client. Elle peut se libérer d’ici ${reservationHours} h.`,
        unavailableSizeIds: failure.unavailableSizeIds,
      };
    case "mixed_order":
      return { message: "Une précommande et des paires en stock ne peuvent pas être dans la même commande. Commandez d’abord l’une, puis l’autre." };
    case "mixed_campaigns":
      return { message: "Une commande ne peut porter que sur une seule campagne de précommande. Commandez la seconde séparément." };
    case "terms_required":
      return { message: "Acceptez les conditions de précommande pour valider." };
    case "invalid_phone":
      return { field: "phone", message: "Ce numéro n’est pas valide." };
    case "invalid_name":
      return { message: "Vérifiez votre prénom et votre nom." };
    default:
      return { message: "Une pointure de votre panier n’existe plus. Retirez-la puis réessayez." };
  }
}
