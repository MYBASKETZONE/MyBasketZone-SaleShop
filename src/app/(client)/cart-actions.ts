"use server";

import { refresh } from "next/cache";

import { addQuotaToCart, addToCart, removeCartItem } from "@/db/queries/cart";
import { createCartToken, readCartTokenHash } from "@/lib/client-cookies";
import { ADD_TO_CART_MESSAGES } from "@/lib/rules/cart";

export type AddToCartActionResult = { ok: true; count: number } | { ok: false; message: string };

/** Ajoute une paire au panier (le panier ne réserve rien : la réservation a lieu à la commande). */
export async function addToCartAction(productSizeId: unknown): Promise<AddToCartActionResult> {
  if (typeof productSizeId !== "string") return { ok: false, message: ADD_TO_CART_MESSAGES.invalid };
  const result = await addToCart({
    tokenHash: await readCartTokenHash(),
    newTokenHash: createCartToken,
    productSizeId,
  });
  if (!result.ok) return { ok: false, message: ADD_TO_CART_MESSAGES[result.reason] };
  refresh(); // pastille du panier dans l'en-tête
  return { ok: true, count: result.count };
}

/** Ajoute une paire de PRÉCOMMANDE (un quota) au panier ; la réservation a lieu à la commande, contre le quota. */
export async function addQuotaToCartAction(quotaId: unknown): Promise<AddToCartActionResult> {
  if (typeof quotaId !== "string") return { ok: false, message: ADD_TO_CART_MESSAGES.invalid };
  const result = await addQuotaToCart({ tokenHash: await readCartTokenHash(), newTokenHash: createCartToken, quotaId });
  if (!result.ok) return { ok: false, message: ADD_TO_CART_MESSAGES[result.reason] };
  refresh();
  return { ok: true, count: result.count };
}

export async function removeFromCartAction(itemId: unknown): Promise<{ ok: true }> {
  if (typeof itemId === "string") await removeCartItem(await readCartTokenHash(), itemId);
  refresh();
  return { ok: true };
}
