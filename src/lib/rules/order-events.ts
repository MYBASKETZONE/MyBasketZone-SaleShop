import { formatFcfa } from "./money";
import { formatSize } from "./sizes";
import { CANCEL_REASON_LABELS, type CancelReason } from "./order-flow";

type Ev = { type: string; actorName: string | null; data: Record<string, unknown> | null };

export type EventTone = "plain" | "acid" | "sig";

const n = (v: unknown): number | null => (typeof v === "number" ? v : null);

/** Texte d'une ligne de l'historique (ordre chronologique conservé, decisions.md §4). */
export function describeEvent(e: Ev, customerName: string): { who: string; text: string; tone: EventTone } {
  const d = e.data ?? {};
  const staff = e.actorName ?? "Équipe";
  switch (e.type) {
    case "created": {
      const pairs = n(d.pairs);
      return { who: `${customerName} · client`, text: `Commande validée sur le site${pairs ? ` · ${pairs} ${pairs > 1 ? "paires réservées" : "paire réservée"}` : ""}`, tone: "sig" };
    }
    case "paid": {
      const late = d.late === true ? " (réservation expirée, paires encore libres)" : "";
      return { who: staff, text: `Paiement validé${late}`, tone: "acid" };
    }
    case "contact_verified":
      return { who: staff, text: "Contact vérifié · message WhatsApp reçu", tone: "acid" };
    case "contact_unverified":
      return { who: staff, text: "« Contact vérifié » retiré", tone: "plain" };
    case "phone_corrected":
      return { who: staff, text: `Numéro corrigé${typeof d.from === "string" ? ` · ancien ${d.from}` : ""}`, tone: "plain" };
    case "item_released":
      return { who: staff, text: d.orderInterrupted === true ? "Dernière paire libérée · commande interrompue" : "Paire libérée à la main", tone: "plain" };
    case "interrupted":
      return { who: "Système", text: "Réservation expirée sans paiement · paires remises en vente", tone: "plain" };
    case "ordered_from_supplier":
      return { who: staff, text: "Commandée chez le fournisseur", tone: "acid" };
    case "arrived":
      return { who: staff, text: "Arrivée en boutique", tone: "acid" };
    case "handed_to_courier":
      return { who: staff, text: "Colis remis au livreur", tone: "acid" };
    case "delivered":
      return { who: d.by === "customer" ? `${customerName} · client` : staff, text: d.by === "customer" ? "Réception confirmée par le client" : "Livraison confirmée", tone: "acid" };
    case "exchanged": {
      const diff = n(d.diffFcfa);
      const size = (x: unknown) => (typeof x === "number" ? ` EU ${formatSize(x)}` : "");
      const gap = diff ? ` · écart ${diff > 0 ? "+ " : ""}${formatFcfa(diff)}` : "";
      const kept = n(d.discountFcfa) ? ` · remise ${typeof d.promo === "string" ? `${d.promo} ` : ""}reportée (−${formatFcfa(n(d.discountFcfa)!)})` : "";
      const back = typeof d.promoReturned === "string" ? ` · code ${d.promoReturned} non applicable à ce modèle, rendu pour un prochain achat` : "";
      return { who: staff, text: `Échange · ${typeof d.fromName === "string" ? d.fromName : "paire"}${size(d.fromSizeX10)} → ${typeof d.toName === "string" ? d.toName : "paire"}${size(d.toSizeX10)}${gap}${kept}${back}`, tone: "acid" };
    }
    case "cancelled": {
      const reason = typeof d.reason === "string" && d.reason in CANCEL_REASON_LABELS ? CANCEL_REASON_LABELS[d.reason as CancelReason] : "Annulée";
      const refund = n(d.refundFcfa);
      return { who: staff, text: `Commande annulée · ${reason}${refund !== null ? ` · remboursement ${formatFcfa(refund)}` : ""}`, tone: "plain" };
    }
    case "review_created":
    case "review_updated": {
      const pending = d.status === "pending";
      const verb = e.type === "review_created" ? "Avis" : "Avis modifié";
      return { who: `${customerName} · client`, text: pending ? `${verb} · en attente de vérification` : `${verb} · publié`, tone: pending ? "sig" : "acid" };
    }
    default:
      return { who: staff, text: e.type, tone: "plain" };
  }
}
