"use server";

import { refresh } from "next/cache";

import { addQuotaToCart, addToCart, applyCartPromoInTx, chooseCartPromoItem, clearCartPromo, removeCartItem, removeCartItems } from "@/db/queries/cart";
import { withTransaction } from "@/db/client";
import { createCartToken, readCartTokenHash } from "@/lib/client-cookies";
import { ADD_TO_CART_MESSAGES, MAX_PAIRS_PER_ORDER, parseQuantity } from "@/lib/rules/cart";

export type AddToCartActionResult = { ok: true; count: number } | { ok: false; message: string };

/** Ajoute une paire au panier (le panier ne réserve rien : la réservation a lieu à la commande). */
export async function addToCartAction(productSizeId: unknown, quantity?: unknown): Promise<AddToCartActionResult> {
  const n = parseQuantity(quantity);
  if (typeof productSizeId !== "string" || n === null) return { ok: false, message: ADD_TO_CART_MESSAGES.invalid };
  const result = await addToCart({
    tokenHash: await readCartTokenHash(),
    newTokenHash: createCartToken,
    productSizeId,
    quantity: n,
  });
  if (!result.ok) return { ok: false, message: ADD_TO_CART_MESSAGES[result.reason] };
  refresh(); // pastille du panier dans l'en-tête
  return { ok: true, count: result.count };
}

/** Ajoute une paire de PRÉCOMMANDE (un quota) au panier ; la réservation a lieu à la commande, contre le quota. */
export async function addQuotaToCartAction(quotaId: unknown, quantity?: unknown): Promise<AddToCartActionResult> {
  const n = parseQuantity(quantity);
  if (typeof quotaId !== "string" || n === null) return { ok: false, message: ADD_TO_CART_MESSAGES.invalid };
  const result = await addQuotaToCart({ tokenHash: await readCartTokenHash(), newTokenHash: createCartToken, quotaId, quantity: n });
  if (!result.ok) return { ok: false, message: ADD_TO_CART_MESSAGES[result.reason] };
  refresh();
  return { ok: true, count: result.count };
}

export async function removeFromCartAction(itemId: unknown): Promise<{ ok: true }> {
  if (typeof itemId === "string") await removeCartItem(await readCartTokenHash(), itemId);
  refresh();
  return { ok: true };
}

/** Code promo saisi au panier : vérifié ici pour l'affichage, puis REVÉRIFIÉ sous verrou à la commande. */
export async function applyPromoAction(code: unknown): Promise<{ ok: true } | { ok: false; message: string }> {
  const tokenHash = await readCartTokenHash();
  if (!tokenHash || typeof code !== "string" || code.length > 60) return { ok: false, message: "Ce code n’existe pas." };
  const r = await withTransaction((tx) => applyCartPromoInTx(tx, tokenHash, code, new Date()));
  if (!r.ok) return r;
  refresh();
  return { ok: true };
}

export async function choosePromoPairAction(itemId: unknown): Promise<void> {
  if (typeof itemId === "string") await chooseCartPromoItem(await readCartTokenHash(), itemId);
  refresh();
}

export async function removePromoAction(): Promise<void> {
  const tokenHash = await readCartTokenHash();
  if (tokenHash) await withTransaction((tx) => clearCartPromo(tx, tokenHash));
  refresh();
}

/** Retire plusieurs paires du panier (toute une ligne « × 2 », ou l'excédent d'une pointure). */
export async function removeLinesAction(itemIds: unknown): Promise<{ ok: true }> {
  const tokenHash = await readCartTokenHash();
  if (tokenHash && Array.isArray(itemIds) && itemIds.length <= MAX_PAIRS_PER_ORDER && itemIds.every((i) => typeof i === "string")) {
    await withTransaction((tx) => removeCartItems(tx, tokenHash, itemIds as string[]));
  }
  refresh();
  return { ok: true };
}
