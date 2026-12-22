"use server";

import { createHash } from "node:crypto";

import { headers } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";

import { clearCartPromo, getCartLines, getCartPromo, removeCartItems, toPromoLines } from "@/db/queries/cart";
import { getShopInfo } from "@/db/queries/shop";
import { reserveOrder } from "@/db/queries/reservations";
import { withTransaction } from "@/db/client";
import { getOrCreateDeviceId, readCartTokenHash } from "@/lib/client-cookies";
import { cartLineStatuses, cartLots, pickLot } from "@/lib/rules/cart";
import { evaluatePromo } from "@/lib/rules/promo";
import { parseCheckout, type CheckoutErrors } from "@/lib/rules/checkout";
import { failureMessage } from "@/lib/rules/checkout-errors";
import { notifyLowStock, notifyNewOrder } from "@/lib/push";

export type PlaceOrderState = {
  errors?: CheckoutErrors;
  /** Message général (limite d'appareil, pointure prise, erreur réseau…). */
  message?: string;
  unavailableSizeIds?: string[];
  values?: { firstName: string; lastName: string; phone: string };
  /** Précommande : conditions non acceptées. */
  termsError?: string;
};

/** Empreinte de l'adresse IP (jamais l'adresse en clair) : sert seulement à repérer les abus. */
function hashIp(ip: string): string {
  return createHash("sha256").update(`${process.env.BETTER_AUTH_SECRET ?? ""}:${ip}`).digest("hex");
}

/**
 * Valide le formulaire, réserve les paires du panier (`reserveOrder` : une transaction, aucun double vente)
 * puis envoie le client sur la page de confirmation. Rien n'est réservé si une seule paire manque.
 */
export async function placeOrderAction(_prev: PlaceOrderState, formData: FormData): Promise<PlaceOrderState> {
  const raw = {
    firstName: String(formData.get("firstName") ?? ""),
    lastName: String(formData.get("lastName") ?? ""),
    phone: String(formData.get("phone") ?? ""),
  };
  const parsed = parseCheckout(raw);
  if (!parsed.ok) return { errors: parsed.errors, values: raw };

  const tokenHash = await readCartTokenHash();
  const allLines = await getCartLines(tokenHash);
  // Une commande ne porte que sur UN lot : des paires en stock, ou UNE campagne de précommande (decisions.md).
  const lot = pickLot(cartLots(allLines), String(formData.get("lot") ?? ""));
  if (!lot) return { message: "Votre panier est vide.", values: raw };
  const lines = lot.lines;
  if (lot.kind === "preorder" && formData.get("acceptTerms") !== "on") {
    return { termsError: failureMessage({ reason: "terms_required" }, 12).message, values: raw };
  }

  const statuses = cartLineStatuses(lines);
  const withdrawn = lines.filter((l, i) => l.withdrawn || statuses[i] === "unavailable");
  const shop = await getShopInfo();
  if (withdrawn.length > 0) {
    return {
      message: failureMessage({ reason: "unavailable", unavailableSizeIds: withdrawn.map((l) => l.sourceId) }, shop.reservationHours).message,
      unavailableSizeIds: withdrawn.map((l) => l.sourceId),
      values: raw,
    };
  }

  // Code promo du panier : joint à la commande s'il vise une paire de ce lot. S'il n'est plus valable, on le joint
  // quand même pour que la réservation REFUSE avec son motif : jamais une commande au plein tarif sans le dire.
  const cartPromo = await getCartPromo(tokenHash);
  let promo: { code: string; targetSourceId: string | null } | null = null;
  if (cartPromo) {
    const e = evaluatePromo(cartPromo.promo, toPromoLines(lines), new Date(), cartPromo.wantedItemId);
    if (e.ok) promo = { code: cartPromo.promo.code, targetSourceId: lines.find((l) => l.itemId === e.targetKey)?.sourceId ?? null };
    else if (e.reason !== "no_eligible_pair" && e.reason !== "preorder_forbidden") promo = { code: cartPromo.promo.code, targetSourceId: null };
  }
  const forwarded = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim();
  let result;
  try {
    result = await reserveOrder({
      phoneE164: parsed.phoneE164,
      firstName: parsed.firstName,
      lastName: parsed.lastName,
      deviceId: await getOrCreateDeviceId(),
      ipHash: forwarded ? hashIp(forwarded) : null,
      productSizeIds: lot.kind === "stock" ? lines.map((l) => l.sourceId!) : [],
      quotaIds: lot.kind === "preorder" ? lines.map((l) => l.quotaId!) : [],
      promo,
    });
  } catch {
    return { message: "La commande n’a pas pu être envoyée : la connexion a été interrompue. Rien n’a été réservé, votre panier et vos coordonnées sont conservés.", values: raw };
  }

  if (!result.ok) {
    const failure = failureMessage(result, shop.reservationHours);
    return {
      errors: failure.field ? { [failure.field]: failure.message } : undefined,
      message: failure.field ? undefined : failure.message,
      unavailableSizeIds: failure.unavailableSizeIds,
      values: raw,
    };
  }

  // Seul le lot commandé quitte le panier : le reste (l'autre lot) est conservé.
  if (tokenHash) {
    await withTransaction(async (tx) => {
      await removeCartItems(tx, tokenHash, lines.map((l) => l.itemId));
      if (promo) await clearCartPromo(tx, tokenHash); // le code a servi
    });
  }
  // Alerte du personnel APRÈS la réponse au client : un envoi lent ou en échec ne retarde jamais la commande.
  const { orderId, reference, totalFcfa, stockAlerts } = result;
  after(async () => {
    await notifyNewOrder({ orderId, reference, totalFcfa, pairs: lines.length });
    await notifyLowStock(stockAlerts);
  });
  redirect(`/confirmation/${result.trackingToken}`);
}
