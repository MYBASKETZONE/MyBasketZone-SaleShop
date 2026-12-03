import type { Remaining } from "./time";

/** Statut enregistré en base (voir `orders.status`). */
export type StoredStatus = "pending_payment" | "paid" | "ordered_from_supplier" | "arrived" | "handed_to_courier" | "delivered" | "interrupted" | "cancelled";

/**
 * Statut AFFICHÉ : une commande en attente dont l'heure d'expiration est passée est « Interrompue »
 * tout de suite, sans attendre le cron (règle 4).
 */
export function displayStatus(status: StoredStatus, expiresAt: Date, now: Date): StoredStatus {
  if (status === "pending_payment" && expiresAt.getTime() <= now.getTime()) return "interrupted";
  return status;
}

export const STATUS_LABEL: Record<StoredStatus, string> = {
  pending_payment: "En attente de paiement",
  paid: "Payée",
  ordered_from_supplier: "Commandée chez le fournisseur",
  arrived: "Arrivée en boutique",
  handed_to_courier: "Remise au livreur",
  delivered: "Livrée",
  interrupted: "Interrompue",
  cancelled: "Annulée",
};

export type TimelineStep = {
  key: "validated" | "payment" | "supplier" | "arrival" | "courier" | "delivered";
  title: string;
  hint: string;
  state: "done" | "current" | "todo";
};

/**
 * Frise du suivi (maquette V2Suivi) : Commande validée → Paiement → Remise au livreur → Livrée.
 * Une précommande ajoute deux étapes après le paiement : Commandée chez le fournisseur → Arrivée en boutique.
 * Seul l'état « en attente de paiement » est dessiné dans la maquette client ; les suivants prolongent la même frise.
 */
export function timeline(status: StoredStatus, preorder = false): TimelineStep[] {
  const validated = { key: "validated", title: "Commande validée", hint: "" } as const;
  const payment = { key: "payment", title: "Paiement", hint: "Validé par l’équipe dès réception sur WhatsApp" } as const;
  const courier = { key: "courier", title: "Remise au livreur", hint: "Selon ce qui a été convenu sur WhatsApp" } as const;
  const delivered = { key: "delivered", title: "Livrée", hint: "Confirmée par l’équipe ou par vous" } as const;
  const steps: Omit<TimelineStep, "state">[] = preorder
    ? [
        validated,
        payment,
        { key: "supplier", title: "Commandée chez le fournisseur", hint: "Après la fin de la campagne" },
        { key: "arrival", title: "Arrivée en boutique", hint: "Vérifiée par l’équipe avant l’envoi" },
        courier,
        delivered,
      ]
    : [validated, payment, courier, delivered];
  // Nombre d'étapes terminées.
  const completed: Record<StoredStatus, number> = preorder
    ? { pending_payment: 1, paid: 2, ordered_from_supplier: 3, arrived: 4, handed_to_courier: 5, delivered: 6, interrupted: 1, cancelled: 1 }
    : { pending_payment: 1, paid: 2, ordered_from_supplier: 2, arrived: 2, handed_to_courier: 3, delivered: 4, interrupted: 1, cancelled: 1 };
  const done = completed[status];
  return steps.map((s, i) => ({ ...s, state: i < done ? "done" : i === done ? "current" : "todo" }));
}

export function showCountdown(status: StoredStatus, r: Remaining): boolean {
  return status === "pending_payment" && !r.expired;
}
