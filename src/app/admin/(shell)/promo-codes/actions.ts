"use server";

import { revalidatePath } from "next/cache";

import { withTransaction } from "@/db/client";
import { createPromoCode, stopPromoCode } from "@/db/queries/promo";
import { can } from "@/lib/rules/permissions";
import { type PromoForm, validatePromoForm } from "@/lib/rules/promo";
import { requireStaff } from "@/lib/staff-session";

export type PromoResult = { ok: true; id?: string } | { ok: false; message: string; errors?: Partial<Record<keyof PromoForm, string>> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Droit vérifié côté serveur à chaque action (règle 7) : seul l'Administrateur gère les codes. */
async function authorize() {
  const session = await requireStaff();
  return can(session.role, "promo.manage") ? session : null;
}
const FORBIDDEN: PromoResult = { ok: false, message: "Vous n’avez pas le droit de gérer les codes promo." };

function readForm(input: unknown): PromoForm | null {
  if (typeof input !== "object" || input === null) return null;
  const o = input as Record<string, unknown>;
  const texts = ["code", "valueText", "startDay", "endDay", "maxText"] as const;
  if (texts.some((k) => typeof o[k] !== "string" || (o[k] as string).length > 60)) return null;
  if (o.type !== "fixed" && o.type !== "percent") return null;
  if (typeof o.allowOnPreorder !== "boolean" || typeof o.oneUsePerPhone !== "boolean") return null;
  if (!Array.isArray(o.productIds) || o.productIds.length > 200 || !o.productIds.every((i) => typeof i === "string" && UUID.test(i))) return null;
  return {
    code: o.code as string, type: o.type, valueText: o.valueText as string, startDay: o.startDay as string, endDay: o.endDay as string,
    maxText: o.maxText as string, productIds: o.productIds as string[], allowOnPreorder: o.allowOnPreorder, oneUsePerPhone: o.oneUsePerPhone,
  };
}

export async function createPromoAction(input: unknown): Promise<PromoResult> {
  const session = await authorize();
  if (!session) return FORBIDDEN;
  const form = readForm(input);
  if (!form) return { ok: false, message: "Données invalides. Rechargez la page et réessayez." };
  const check = validatePromoForm(form);
  if (!check.ok) return { ok: false, message: "Corrigez les champs signalés.", errors: check.errors };
  const r = await withTransaction((tx) => createPromoCode(tx, session.user.id, check.values));
  if (!r.ok) return { ok: false, message: "Ce code existe déjà.", errors: { code: "Ce code existe déjà." } };
  revalidatePath("/admin/promo-codes");
  return { ok: true, id: r.id };
}

export async function stopPromoAction(id: unknown): Promise<PromoResult> {
  const session = await authorize();
  if (!session) return FORBIDDEN;
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, message: "Données invalides." };
  const ok = await withTransaction((tx) => stopPromoCode(tx, session.user.id, id));
  if (!ok) return { ok: false, message: "Ce code est introuvable." };
  revalidatePath("/admin/promo-codes");
  return { ok: true };
}
