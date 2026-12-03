import { displayStatus, type StoredStatus } from "./order-status";

export type ListOrder = {
  reference: string;
  customerName: string;
  status: StoredStatus;
  expiresAt: string;
  handedAt: string | null;
  contactVerified: boolean;
  isPreorder: boolean;
};

export type OrderFilter = "all" | "pending" | "toVerify" | "paid" | "preorder" | "courier3d" | "closed";

export const FILTER_LABELS: Record<OrderFilter, string> = {
  all: "Toutes",
  pending: "En attente",
  toVerify: "Contact à vérifier",
  paid: "Payées",
  preorder: "Précommande",
  courier3d: "Livreur > 3 j",
  closed: "Clôturées",
};

const DAY_MS = 86_400_000;
const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Statut AFFICHÉ de la liste : une réservation expirée est « Interrompue » dès son heure. */
export function shownStatus(o: Pick<ListOrder, "status" | "expiresAt">, now: Date): StoredStatus {
  return displayStatus(o.status, new Date(o.expiresAt), now);
}

export function matchesFilter(o: ListOrder, filter: OrderFilter, now: Date): boolean {
  const status = shownStatus(o, now);
  switch (filter) {
    case "all":
      return true;
    case "pending":
      return status === "pending_payment";
    case "toVerify":
      return status === "pending_payment" && !o.contactVerified;
    case "paid":
      return status === "paid" || status === "ordered_from_supplier" || status === "arrived" || status === "handed_to_courier";
    case "preorder":
      return o.isPreorder && status !== "interrupted" && status !== "cancelled" && status !== "delivered";
    case "courier3d":
      return status === "handed_to_courier" && o.handedAt !== null && now.getTime() - new Date(o.handedAt).getTime() > 3 * DAY_MS;
    case "closed":
      return status === "delivered" || status === "cancelled" || status === "interrupted";
  }
}

export function filterCounts(orders: readonly ListOrder[], now: Date): Record<OrderFilter, number> {
  const counts = { all: 0, pending: 0, toVerify: 0, paid: 0, preorder: 0, courier3d: 0, closed: 0 } satisfies Record<OrderFilter, number>;
  for (const o of orders) for (const f of Object.keys(counts) as OrderFilter[]) if (matchesFilter(o, f, now)) counts[f]++;
  return counts;
}

/** Recherche par référence, nom ou numéro (les 4 derniers chiffres suffisent). */
export function matchesSearch(o: ListOrder & { phoneE164?: string }, query: string): boolean {
  const q = normalize(query).replace(/\s+/g, "");
  if (q === "") return true;
  const hay = normalize(`${o.reference}${o.customerName}`).replace(/\s+/g, "");
  if (hay.includes(q)) return true;
  const digits = q.replace(/\D/g, "");
  return digits.length >= 3 && (o.phoneE164 ?? "").endsWith(digits);
}

/** « 4 EN ATTENTE · 2 CONTACTS À VÉRIFIER · 1 LIVRAISON À RELANCER » */
export function headline(orders: readonly ListOrder[], now: Date): string {
  const c = filterCounts(orders, now);
  const parts: string[] = [];
  if (c.pending) parts.push(`${c.pending} en attente`);
  if (c.toVerify) parts.push(`${c.toVerify} ${c.toVerify > 1 ? "contacts à vérifier" : "contact à vérifier"}`);
  if (c.courier3d) parts.push(`${c.courier3d} ${c.courier3d > 1 ? "livraisons à relancer" : "livraison à relancer"}`);
  return parts.length ? parts.join(" · ") : "Aucune commande à traiter";
}

export type KanbanColumnId = "pending" | "paid" | "preorder" | "courier" | "delivered";

/** Colonnes de la vue Kanban (maquette Commande) : classe du badge = celle du statut correspondant. */
export const KANBAN_COLUMNS: readonly { id: KanbanColumnId; title: string; badge: string }[] = [
  { id: "pending", title: "En attente", badge: "badge st-attente" },
  { id: "paid", title: "Payées", badge: "badge st-payee" },
  { id: "preorder", title: "Précommande en cours", badge: "badge st-fournisseur" },
  { id: "courier", title: "Remise au livreur", badge: "badge st-livreur" },
  { id: "delivered", title: "Livrées", badge: "badge st-livree" },
];

/**
 * Colonne d'une commande dans le Kanban ; `null` pour les commandes closes sans livraison
 * (interrompues, annulées), qui ne s'y affichent pas. Une précommande payée attend l'arrivage :
 * elle est dans « Précommande en cours » (payée, commandée chez le fournisseur, arrivée) tant qu'elle n'est pas remise au livreur.
 */
export function kanbanColumnOf(o: Pick<ListOrder, "status" | "expiresAt" | "isPreorder">, now: Date): KanbanColumnId | null {
  switch (shownStatus(o, now)) {
    case "pending_payment":
      return "pending";
    case "paid":
      return o.isPreorder ? "preorder" : "paid";
    case "ordered_from_supplier":
    case "arrived":
      return "preorder";
    case "handed_to_courier":
      return "courier";
    case "delivered":
      return "delivered";
    default:
      return null;
  }
}
