"use server";

import { redirect } from "next/navigation";

import { addQuotaToCart, addToCart } from "@/db/queries/cart";
import { getTrackedOrder } from "@/db/queries/tracking";
import { createCartToken, readCartTokenHash } from "@/lib/client-cookies";

/** « Recommencer les mêmes paires » : remet dans le panier les paires d'une commande interrompue, quand elles sont encore disponibles. */
export async function reorderAction(token: string): Promise<void> {
  const order = await getTrackedOrder(token);
  for (const item of order?.items ?? []) {
    if (!item.productSizeId && !item.quotaId) continue;
    // Relu à chaque tour : le cookie du panier peut venir d'être créé par l'ajout précédent.
    const base = { tokenHash: await readCartTokenHash(), newTokenHash: createCartToken };
    const result = item.quotaId
      ? await addQuotaToCart({ ...base, quotaId: item.quotaId }) // précommande : seulement si la campagne est encore ouverte
      : await addToCart({ ...base, productSizeId: item.productSizeId! });
    if (!result.ok && result.reason === "cart_full") break;
  }
  redirect("/panier");
}
