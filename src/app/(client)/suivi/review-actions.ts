"use server";

import { revalidatePath } from "next/cache";

import { withTransaction } from "@/db/client";
import { submitReviewInTx } from "@/db/queries/reviews";
import { getTrackedOrder } from "@/db/queries/tracking";
import { invalidateCatalog } from "@/lib/catalog-cache";
import { validateReview } from "@/lib/rules/review";

export type ReviewActionResult =
  | { ok: true; status: "published" | "pending" }
  | { ok: false; message: string };

/**
 * Envoie ou modifie l'avis d'une commande livrée, identifiée par son lien de suivi (aucun compte). Les filtres sont rejoués
 * côté serveur : un avis avec un lien, un numéro ou un mot interdit attend la décision de l'équipe.
 */
export async function submitReviewAction(token: string, input: unknown): Promise<ReviewActionResult> {
  if (typeof token !== "string" || typeof input !== "object" || input === null) return { ok: false, message: "Avis invalide." };
  const order = await getTrackedOrder(token);
  if (!order) return { ok: false, message: "Commande introuvable." };
  const raw = input as Record<string, unknown>;
  const result = await withTransaction((tx) =>
    submitReviewInTx(tx, order.id, (ids) => {
      const checked = validateReview({ items: raw.items, orderRating: raw.orderRating, orderComment: raw.orderComment }, ids);
      return checked.ok ? checked : { ok: false };
    }),
  );
  if (!result.ok) {
    const messages = {
      not_found: "Commande introuvable.",
      not_delivered: "Vous pourrez donner votre avis une fois la commande livrée.",
      invalid_items: "Notez chaque paire (étoiles et taille) ainsi que la commande, puis réessayez.",
      closed: "Cet avis ne peut plus être modifié.",
    } as const;
    return { ok: false, message: messages[result.reason] };
  }
  invalidateCatalog(); // les avis publiés s'affichent sur les fiches produit (règle 9)
  revalidatePath(`/suivi/${token}`);
  revalidatePath("/admin/reviews");
  return { ok: true, status: result.status };
}
