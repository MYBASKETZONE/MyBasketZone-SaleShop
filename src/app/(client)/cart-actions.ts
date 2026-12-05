"use server";

import { refresh } from "next/cache";

import { addQuotaToCart, addToCart, applyCartPromoInTx, chooseCartPromoItem, clearCartPromo, setCartQuantityInTx } from "@/db/queries/cart";
import { withTransaction } from "@/db/client";
import { createCartToken, readCartTokenHash } from "@/lib/client-cookies";
import { ADD_TO_CART_MESSAGES, parseQuantity } from "@/lib/rules/cart";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

/**
 * Quantité voulue pour une ligne du panier (0 = retirer la ligne). Le panier se redessine tout de suite côté
 * navigateur ; `refresh` renvoie ensuite l'état réel, qui remplace l'affichage provisoire (y compris en cas de refus).
 */
export async function setCartQuantityAction(sourceId: unknown, preorder: unknown, quantity: unknown): Promise<{ ok: true } | { ok: false; message: string }> {
  const tokenHash = await readCartTokenHash();
  const n = quantity === 0 ? 0 : parseQuantity(quantity);
  if (!tokenHash || typeof sourceId !== "string" || !UUID.test(sourceId) || typeof preorder !== "boolean" || n === null) {
    return { ok: false, message: ADD_TO_CART_MESSAGES.invalid };
  }
  const r = await withTransaction((tx) => setCartQuantityInTx(tx, { tokenHash, sourceId, preorder, quantity: n }));
  refresh();
  return r.ok ? { ok: true } : { ok: false, message: ADD_TO_CART_MESSAGES[r.reason] };
}
