"use server";

import { revalidatePath, updateTag } from "next/cache";

import { withTransaction } from "@/db/client";
import { saveRuleSettings, saveShopSettings } from "@/db/queries/settings";
import { SETTINGS_TAG } from "@/db/queries/shop";
import { invalidateCatalog } from "@/lib/catalog-cache";
import { can } from "@/lib/rules/permissions";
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
