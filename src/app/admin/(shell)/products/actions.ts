"use server";

import { after } from "next/server";
import { withTransaction } from "@/db/client";
import {
  archiveProducts,
  createProduct,
  restoreProducts,
  setProductsHidden,
  updateProduct,
} from "@/db/queries/products";
import { invalidateCatalog } from "@/lib/catalog-cache";
import { createUploadSignature, destroyPhotos, getCloudinaryConfig, isTrustedPhoto } from "@/lib/cloudinary";
import { parseIdList, parseSaveProductPayload } from "@/lib/rules/product-payload";
import { can } from "@/lib/rules/permissions";
import { requireStaff } from "@/lib/staff-session";
import { notifyLowStock } from "@/lib/push";

type Failure = { ok: false; message: string };
export type ActionResult<T = object> = ({ ok: true } & T) | Failure;

const FORBIDDEN: Failure = { ok: false, message: "Vous n’avez pas le droit de modifier les produits." };
const BAD_INPUT: Failure = { ok: false, message: "Données invalides. Rechargez la page et réessayez." };

const REASONS: Record<string, string> = {
  invalid: "La fiche contient des erreurs. Vérifiez le nom, les prix et les quantités.",
  not_found: "Ce produit n’existe plus.",
  below_reserved: "Une quantité est inférieure au nombre de paires déjà réservées.",
  unknown_reference: "Marque ou catégorie inconnue.",
};

/** Droit « products.manage » vérifié côté serveur à CHAQUE action (règle 7). */
async function authorize() {
  const session = await requireStaff();
  return can(session.role, "products.manage") ? session : null;
}

export async function saveProductAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  const session = await authorize();
  if (!session) return FORBIDDEN;
  const payload = parseSaveProductPayload(input);
  if (!payload) return BAD_INPUT;
  if (payload.images) {
    const config = getCloudinaryConfig();
    if (!config || !payload.images.every((img) => isTrustedPhoto(img, config.cloudName))) return BAD_INPUT;
  }

  const result = await withTransaction((tx) =>
    payload.id
      ? updateProduct(tx, session.user.id, payload.id, {
          draft: payload.draft,
          requestedHidden: payload.hidden,
          images: payload.images ?? undefined,
        }).then((r) => (r.ok ? { ...r, id: payload.id as string } : r))
      : createProduct(tx, session.user.id, {
          draft: payload.draft,
          requestedHidden: payload.hidden,
          duplicatedFromId: payload.duplicatedFromId,
          images: payload.images ?? undefined,
        }).then((r) => (r.ok ? { ...r, removedPublicIds: [] as string[], stockAlerts: undefined } : r)),
  );
  if (!result.ok) return { ok: false, message: REASONS[result.reason] ?? BAD_INPUT.message };
  invalidateCatalog();
  after(() => notifyLowStock(result.stockAlerts)); // baisse manuelle d’une quantité
  // Photos retirées : supprimées chez Cloudinary une fois la fiche enregistrée (au mieux).
  await destroyPhotos(result.removedPublicIds);
  return { ok: true, id: result.id };
}

export async function setHiddenAction(
  ids: unknown,
  hidden: unknown,
): Promise<ActionResult<{ changed: string[]; skipped: string[] }>> {
  const session = await authorize();
  if (!session) return FORBIDDEN;
  const list = parseIdList(ids);
  if (!list || typeof hidden !== "boolean") return BAD_INPUT;
  const result = await withTransaction((tx) => setProductsHidden(tx, session.user.id, list, hidden));
  invalidateCatalog();
  return { ok: true, ...result };
}

export async function archiveAction(ids: unknown): Promise<ActionResult<{ archived: string[] }>> {
  const session = await authorize();
  if (!session) return FORBIDDEN;
  const list = parseIdList(ids);
  if (!list) return BAD_INPUT;
  const archived = await withTransaction((tx) => archiveProducts(tx, session.user.id, list));
  invalidateCatalog();
  return { ok: true, archived };
}

export async function restoreAction(ids: unknown): Promise<ActionResult> {
  const session = await authorize();
  if (!session) return FORBIDDEN;
  const list = parseIdList(ids);
  if (!list) return BAD_INPUT;
  await withTransaction((tx) => restoreProducts(tx, session.user.id, list));
  invalidateCatalog();
  return { ok: true };
}

/** Paramètres signés pour envoyer une photo directement à Cloudinary depuis le navigateur. */
export async function signPhotoUploadAction(): Promise<
  ActionResult<{ upload: ReturnType<typeof createUploadSignature> }>
> {
  const session = await authorize();
  if (!session) return FORBIDDEN;
  const config = getCloudinaryConfig();
  if (!config) return { ok: false, message: "Le stockage des photos n’est pas configuré." };
  return { ok: true, upload: createUploadSignature(config) };
}
