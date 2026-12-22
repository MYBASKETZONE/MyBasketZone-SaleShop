"use server";

import { revalidatePath } from "next/cache";

import { withTransaction } from "@/db/client";
import { moderateReviewInTx } from "@/db/queries/reviews";
import { invalidateCatalog } from "@/lib/catalog-cache";
import { can } from "@/lib/rules/permissions";
import { HIDDEN_REASONS, type HiddenReason } from "@/lib/rules/review";
import { requireStaff } from "@/lib/staff-session";

export type ModerateResult = { ok: true } | { ok: false; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Publier ou rejeter un avis en attente, ou masquer un avis publié (motif obligatoire). Droit `reviews.moderate` revérifié ici. */
export async function moderateReviewAction(input: unknown): Promise<ModerateResult> {
  const session = await requireStaff();
  if (!can(session.role, "reviews.moderate")) return { ok: false, message: "Vous n’avez pas le droit de modérer les avis." };
  if (typeof input !== "object" || input === null) return { ok: false, message: "Données invalides." };
  const { reviewId, type, reason } = input as Record<string, unknown>;
  if (typeof reviewId !== "string" || !UUID.test(reviewId)) return { ok: false, message: "Données invalides." };
  let action;
  if (type === "publish" || type === "reject") action = { type } as const;
  else if (type === "hide" && typeof reason === "string" && (HIDDEN_REASONS as readonly string[]).includes(reason)) action = { type: "hide", reason: reason as HiddenReason } as const;
  else return { ok: false, message: type === "hide" ? "Choisissez un motif pour masquer l’avis." : "Données invalides." };
  const result = await withTransaction((tx) => moderateReviewInTx(tx, session.user.id, reviewId, action));
  if (!result.ok) {
    return { ok: false, message: result.reason === "not_found" ? "Avis introuvable. Rechargez la page." : "Cet avis a déjà été traité par quelqu’un d’autre. Rechargez la page." };
  }
  if (result.invalidateCatalog) invalidateCatalog(); // les avis publiés s'affichent sur les fiches produit (règle 9)
  revalidatePath("/admin/reviews");
  return { ok: true };
}
