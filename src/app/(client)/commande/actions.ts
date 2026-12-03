"use server";

import { createHash } from "node:crypto";

import { headers } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";

import { getCartLines, removeCartItems } from "@/db/queries/cart";
import { getShopInfo } from "@/db/queries/shop";
import { reserveOrder } from "@/db/queries/reservations";
import { withTransaction } from "@/db/client";
import { getOrCreateDeviceId, readCartTokenHash } from "@/lib/client-cookies";
import { cartLineStatuses, cartLots, pickLot } from "@/lib/rules/cart";
import { parseCheckout, type CheckoutErrors } from "@/lib/rules/checkout";
import { failureMessage } from "@/lib/rules/checkout-errors";
import { notifyNewOrder } from "@/lib/push";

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
  if (tokenHash) await withTransaction((tx) => removeCartItems(tx, tokenHash, lines.map((l) => l.itemId)));
  // Alerte du personnel APRÈS la réponse au client : un envoi lent ou en échec ne retarde jamais la commande.
  const { orderId, reference, totalFcfa } = result;
  after(() => notifyNewOrder({ orderId, reference, totalFcfa, pairs: lines.length }));
  redirect(`/confirmation/${result.trackingToken}`);
}
