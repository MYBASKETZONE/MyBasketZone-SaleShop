"use server";

import { revalidatePath } from "next/cache";

import { withTransaction } from "@/db/client";
import { markCampaignOrderedInTx, recordArrivalInTx, type ArrivalReport } from "@/db/queries/preorder-arrival";
import { createCampaign, setCampaignStatus } from "@/db/queries/preorders";
import { getCloudinaryConfig, isTrustedPhoto } from "@/lib/cloudinary";
import { CAMPAIGN_ERROR_TEXT, type CampaignStatus } from "@/lib/rules/preorder";
import { parseWizardState, toDraft } from "@/lib/rules/preorder-form";
import { can } from "@/lib/rules/permissions";
import { requireStaff } from "@/lib/staff-session";

export type CampaignResult = { ok: true; id?: string } | { ok: false; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Droit vérifié côté serveur à chaque action (règle 7) : seul l'Administrateur crée et publie une campagne. */
async function authorize() {
  const session = await requireStaff();
  return can(session.role, "preorders.manage") ? session : null;
}
const FORBIDDEN: CampaignResult = { ok: false, message: "Vous n’avez pas le droit de gérer les campagnes." };

export async function createCampaignAction(input: unknown): Promise<CampaignResult> {
  const session = await authorize();
  if (!session) return FORBIDDEN;
  const state = parseWizardState(input);
  if (!state) return { ok: false, message: "Données invalides. Rechargez la page et réessayez." };
  // Seules les photos de NOTRE compte Cloudinary sont acceptées (le navigateur n'est pas fiable).
  const photos = state.newModels.flatMap((m) => m.photos ?? []);
  const cloud = getCloudinaryConfig();
  if (photos.length > 0 && (!cloud || !photos.every((p) => isTrustedPhoto(p, cloud.cloudName)))) {
    return { ok: false, message: "Une photo n’est pas reconnue. Retirez-la et envoyez-la à nouveau." };
  }
  const result = await withTransaction((tx) => createCampaign(tx, session.user.id, toDraft(state)));
  if (!result.ok) {
    if (result.reason === "invalid") return { ok: false, message: CAMPAIGN_ERROR_TEXT[result.details?.[0] ?? "name_required"] };
    if (result.reason === "unknown_reference") return { ok: false, message: "La marque ou la catégorie choisie n’existe plus." };
    return { ok: false, message: "Un des modèles n’existe plus ou a été archivé." };
  }
  revalidatePath("/admin/preorders");
  revalidatePath("/admin/products");
  return { ok: true, id: result.id };
}

export async function setCampaignStatusAction(id: unknown, next: unknown): Promise<CampaignResult> {
  const session = await authorize();
  if (!session) return FORBIDDEN;
  if (typeof id !== "string" || !UUID.test(id) || (next !== "active" && next !== "closed")) return { ok: false, message: "Données invalides." };
  const result = await withTransaction((tx) => setCampaignStatus(tx, session.user.id, id, next as CampaignStatus));
  if (!result.ok) return { ok: false, message: result.reason === "not_found" ? "Cette campagne est introuvable." : "Ce changement d’état n’est pas possible." };
  revalidatePath("/admin/preorders");
  return { ok: true };
}

/** L'arrivage et la commande fournisseur : droit `preorders.receive` (Administrateur et Chargé du flow). */
async function authorizeReceive() {
  const session = await requireStaff();
  return can(session.role, "preorders.receive") ? session : null;
}
const FORBIDDEN_RECEIVE = { ok: false, message: "Vous n’avez pas le droit de pointer un arrivage." } as const;

export async function markCampaignOrderedAction(campaignId: unknown): Promise<CampaignResult & { orders?: number }> {
  const session = await authorizeReceive();
  if (!session) return FORBIDDEN_RECEIVE;
  if (typeof campaignId !== "string" || !UUID.test(campaignId)) return { ok: false, message: "Données invalides." };
  const r = await withTransaction((tx) => markCampaignOrderedInTx(tx, { campaignId, actorId: session.user.id }));
  if (!r.ok) return r;
  revalidatePath("/admin/preorders");
  revalidatePath("/admin/orders");
  return { ok: true, orders: r.orders };
}

export async function recordArrivalAction(campaignId: unknown, received: unknown): Promise<{ ok: true; report: ArrivalReport } | { ok: false; message: string }> {
  const session = await authorizeReceive();
  if (!session) return FORBIDDEN_RECEIVE;
  if (typeof campaignId !== "string" || !UUID.test(campaignId) || !Array.isArray(received) || received.length > 200) return { ok: false, message: "Données invalides." };
  const lines: { quotaId: string; count: number }[] = [];
  for (const r of received) {
    const x = r as { quotaId?: unknown; count?: unknown };
    if (typeof x?.quotaId !== "string" || !UUID.test(x.quotaId) || typeof x.count !== "number") return { ok: false, message: "Données invalides." };
    lines.push({ quotaId: x.quotaId, count: x.count });
  }
  const r = await withTransaction((tx) => recordArrivalInTx(tx, { campaignId, actorId: session.user.id, received: lines }));
  if (!r.ok) return r;
  revalidatePath("/admin/preorders");
  revalidatePath("/admin/orders");
  revalidatePath("/admin/stock");
  return r;
}
