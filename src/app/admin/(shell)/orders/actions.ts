"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { withTransaction } from "@/db/client";
import {
  type ActionResult as DbResult,
  cancelAfterPaymentInTx,
  correctPhoneInTx,
  exchangeItemInTx,
  handOverInTx,
  markArrivedInTx,
  markDeliveredInTx,
  orderFromSupplierInTx,
  releaseItemInTx,
  setContactVerifiedInTx,
  validatePaymentInTx,
} from "@/db/queries/order-actions";
import { invalidateCatalog } from "@/lib/catalog-cache";
import { type CancelReason, CANCEL_REASON_LABELS } from "@/lib/rules/order-flow";
import { parseBeninPhone } from "@/lib/rules/phone";
import { can } from "@/lib/rules/permissions";
import { requireStaff } from "@/lib/staff-session";
import { notifyLowStock } from "@/lib/push";

export type ActionResult = DbResult;

const FORBIDDEN: ActionResult = { ok: false, message: "Vous n’avez pas le droit de traiter les commandes." };
const BAD_INPUT: ActionResult = { ok: false, message: "Données invalides. Rechargez la page et réessayez." };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Droit vérifié côté serveur à CHAQUE action (règle 7) ; l'interface masque les boutons, elle ne protège rien. */
async function authorize(capability: "orders.process" | "orders.cancel" | "orders.exchange") {
  const session = await requireStaff();
  return can(session.role, capability) ? session : null;
}

const done = (): ActionResult => {
  revalidatePath("/admin/orders");
  return { ok: true };
};

export async function validatePaymentAction(orderId: unknown): Promise<ActionResult> {
  const session = await authorize("orders.process");
  if (!session) return FORBIDDEN;
  if (typeof orderId !== "string" || !UUID.test(orderId)) return BAD_INPUT;
  const result = await withTransaction((tx) => validatePaymentInTx(tx, { orderId, actorId: session.user.id }));
  if (!result.ok) return result;
  invalidateCatalog(); // les paires vendues changent la disponibilité du catalogue (règle 9)
  after(() => notifyLowStock(result.stockAlerts)); // paiement tardif : des paires redevenues libres sont reprises
  return done();
}

export async function setContactVerifiedAction(orderId: unknown, verified: unknown): Promise<ActionResult> {
  const session = await authorize("orders.process");
  if (!session) return FORBIDDEN;
  if (typeof orderId !== "string" || !UUID.test(orderId) || typeof verified !== "boolean") return BAD_INPUT;
  const result = await withTransaction((tx) => setContactVerifiedInTx(tx, { orderId, actorId: session.user.id, verified }));
  return result.ok ? done() : result;
}

export async function correctPhoneAction(orderId: unknown, phone: unknown): Promise<ActionResult> {
  const session = await authorize("orders.process");
  if (!session) return FORBIDDEN;
  if (typeof orderId !== "string" || !UUID.test(orderId) || typeof phone !== "string") return BAD_INPUT;
  const parsed = parseBeninPhone(phone);
  if (!parsed.ok) return { ok: false, message: parsed.message };
  const result = await withTransaction((tx) => correctPhoneInTx(tx, { orderId, actorId: session.user.id, phoneE164: parsed.e164 }));
  return result.ok ? done() : result;
}

export async function releaseItemAction(orderId: unknown, itemId: unknown): Promise<ActionResult> {
  const session = await authorize("orders.process");
  if (!session) return FORBIDDEN;
  if (typeof orderId !== "string" || !UUID.test(orderId) || typeof itemId !== "string" || !UUID.test(itemId)) return BAD_INPUT;
  const result = await withTransaction((tx) => releaseItemInTx(tx, { orderId, itemId, actorId: session.user.id }));
  return result.ok ? done() : result;
}

export async function handOverAction(orderId: unknown): Promise<ActionResult> {
  const session = await authorize("orders.process");
  if (!session) return FORBIDDEN;
  if (typeof orderId !== "string" || !UUID.test(orderId)) return BAD_INPUT;
  const result = await withTransaction((tx) => handOverInTx(tx, { orderId, actorId: session.user.id }));
  return result.ok ? done() : result;
}

export async function orderFromSupplierAction(orderId: unknown): Promise<ActionResult> {
  const session = await authorize("orders.process");
  if (!session) return FORBIDDEN;
  if (typeof orderId !== "string" || !UUID.test(orderId)) return BAD_INPUT;
  const result = await withTransaction((tx) => orderFromSupplierInTx(tx, { orderId, actorId: session.user.id }));
  return result.ok ? done() : result;
}

export async function markArrivedAction(orderId: unknown): Promise<ActionResult> {
  const session = await authorize("orders.process");
  if (!session) return FORBIDDEN;
  if (typeof orderId !== "string" || !UUID.test(orderId)) return BAD_INPUT;
  const result = await withTransaction((tx) => markArrivedInTx(tx, { orderId, actorId: session.user.id }));
  return result.ok ? done() : result;
}

export async function markDeliveredAction(orderId: unknown): Promise<ActionResult> {
  const session = await authorize("orders.process");
  if (!session) return FORBIDDEN;
  if (typeof orderId !== "string" || !UUID.test(orderId)) return BAD_INPUT;
  const result = await withTransaction((tx) => markDeliveredInTx(tx, { orderId, actorId: session.user.id }));
  return result.ok ? done() : result;
}

/** Annulation après paiement : motif, montant remboursé, paires récupérées. */
export async function cancelOrderAction(input: unknown): Promise<ActionResult> {
  const session = await authorize("orders.cancel");
  if (!session) return FORBIDDEN;
  if (typeof input !== "object" || input === null) return BAD_INPUT;
  const { orderId, reason, note, refundFcfa, recoveredItemIds } = input as Record<string, unknown>;
  if (
    typeof orderId !== "string" || !UUID.test(orderId) ||
    typeof reason !== "string" || !(reason in CANCEL_REASON_LABELS) ||
    typeof note !== "string" || note.length > 500 ||
    typeof refundFcfa !== "number" || !Number.isSafeInteger(refundFcfa) ||
    !Array.isArray(recoveredItemIds) || recoveredItemIds.length > 10 ||
    !recoveredItemIds.every((id) => typeof id === "string" && UUID.test(id))
  ) {
    return BAD_INPUT;
  }
  const result = await withTransaction((tx) =>
    cancelAfterPaymentInTx(tx, { orderId, actorId: session.user.id, reason: reason as CancelReason, note, refundFcfa, recoveredItemIds: recoveredItemIds as string[] }),
  );
  if (!result.ok) return result;
  invalidateCatalog(); // des paires reviennent en stock
  return done();
}

/** Échange : la paire rendue retourne en stock, la nouvelle en sort, l'écart de prix corrige le chiffre d'affaires. */
export async function exchangeItemAction(input: unknown): Promise<ActionResult & { diffFcfa?: number }> {
  const session = await authorize("orders.exchange");
  if (!session) return { ok: false, message: "Vous n’avez pas le droit d’enregistrer un échange." };
  if (typeof input !== "object" || input === null) return BAD_INPUT;
  const { orderId, itemId, newProductSizeId, note } = input as Record<string, unknown>;
  if (
    typeof orderId !== "string" || !UUID.test(orderId) ||
    typeof itemId !== "string" || !UUID.test(itemId) ||
    typeof newProductSizeId !== "string" || !UUID.test(newProductSizeId) ||
    (note !== undefined && (typeof note !== "string" || note.length > 500))
  ) {
    return BAD_INPUT;
  }
  const result = await withTransaction((tx) =>
    exchangeItemInTx(tx, { orderId, actorId: session.user.id, itemId, newProductSizeId, note }),
  );
  if (!result.ok) return result;
  invalidateCatalog(); // une paire revient en stock, une autre en sort
  revalidatePath("/admin/orders");
  after(() => notifyLowStock(result.stockAlerts));
  return { ok: true, diffFcfa: result.diffFcfa };
}
