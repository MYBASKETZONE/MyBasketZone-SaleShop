"use server";

import { revalidatePath, updateTag } from "next/cache";

import { withTransaction } from "@/db/client";
import { saveRuleSettings, saveShopSettings, updateListInTx } from "@/db/queries/settings";
import { SETTINGS_TAG } from "@/db/queries/shop";
import { invalidateCatalog } from "@/lib/catalog-cache";
import { can } from "@/lib/rules/permissions";
import { addForbiddenWord, addReportEmail, removeForbiddenWord, removeReportEmail } from "@/lib/rules/settings-lists";
import { validateRules, validateShopForm } from "@/lib/rules/shop-settings";
import { requireStaff } from "@/lib/staff-session";

export type SaveResult = { ok: true } | { ok: false; message: string; errors?: Record<string, string> };

/** Droit vérifié côté serveur à chaque enregistrement (règle 7) : seul l'Administrateur règle la boutique. */
async function authorize() {
  const session = await requireStaff();
  return can(session.role, "settings.manage") ? session : null;
}

const FORBIDDEN: SaveResult = { ok: false, message: "Vous n’avez pas le droit de modifier les paramètres." };

export async function saveShopAction(input: unknown): Promise<SaveResult> {
  const session = await authorize();
  if (!session) return FORBIDDEN;
  if (typeof input !== "object" || input === null) return { ok: false, message: "Données invalides." };
  const { whatsapp, paymentInstructions } = input as Record<string, unknown>;
  if (typeof whatsapp !== "string" || typeof paymentInstructions !== "string") return { ok: false, message: "Données invalides." };
  const check = validateShopForm({ whatsapp, paymentInstructions });
  if (!check.ok) return { ok: false, message: "Corrigez les champs signalés.", errors: check.errors };
  await withTransaction((tx) => saveShopSettings(tx, session.user.id, check.values));
  updateTag(SETTINGS_TAG); // le numéro WhatsApp se lit dans le site client (cache « settings »)
  revalidatePath("/admin/settings");
  revalidatePath("/admin/orders");
  return { ok: true };
}

export async function saveRulesAction(input: unknown): Promise<SaveResult> {
  const session = await authorize();
  if (!session) return FORBIDDEN;
  if (typeof input !== "object" || input === null) return { ok: false, message: "Données invalides." };
  const check = validateRules(input as Record<string, unknown>);
  if (!check.ok) return { ok: false, message: check.message };
  await withTransaction((tx) => saveRuleSettings(tx, session.user.id, check.values));
  updateTag(SETTINGS_TAG); // durée de réservation lue par le site client
  invalidateCatalog(); // le seuil de stock bas est dans le catalogue en cache
  revalidatePath("/admin/settings");
  return { ok: true };
}

export type ListResult = { ok: true; list: string[] } | { ok: false; message: string };

async function changeList(
  field: "forbiddenWords" | "reportEmails",
  change: (current: string[]) => { ok: true; value: string[] } | { ok: false; message: string },
): Promise<ListResult> {
  const session = await authorize();
  if (!session) return { ok: false, message: "Vous n’avez pas le droit de modifier les paramètres." };
  const result = await withTransaction((tx) => updateListInTx(tx, session.user.id, field, change));
  if (!result.ok) return result;
  revalidatePath("/admin/settings");
  return { ok: true, list: result.value };
}

/** Mots interdits dans les avis : un avis qui en contient attend la décision de l'équipe (decisions.md §8). */
export async function addForbiddenWordAction(word: unknown): Promise<ListResult> {
  if (typeof word !== "string") return { ok: false, message: "Mot invalide." };
  return changeList("forbiddenWords", (list) => addForbiddenWord(list, word));
}

export async function removeForbiddenWordAction(word: unknown): Promise<ListResult> {
  if (typeof word !== "string") return { ok: false, message: "Mot invalide." };
  return changeList("forbiddenWords", (list) => removeForbiddenWord(list, word));
}

/** Destinataires du rapport hebdomadaire du dimanche. */
export async function addReportEmailAction(email: unknown): Promise<ListResult> {
  if (typeof email !== "string") return { ok: false, message: "Adresse invalide." };
  return changeList("reportEmails", (list) => addReportEmail(list, email));
}

export async function removeReportEmailAction(email: unknown): Promise<ListResult> {
  if (typeof email !== "string") return { ok: false, message: "Adresse invalide." };
  return changeList("reportEmails", (list) => removeReportEmail(list, email));
}
