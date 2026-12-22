"use server";

import { revalidatePath } from "next/cache";

import { withTransaction } from "@/db/client";
import { blockNumberInTx, unblockNumberInTx } from "@/db/queries/blocked";
import { validateBlock, validateReason } from "@/lib/rules/blocked-numbers";
import { can } from "@/lib/rules/permissions";
import { requireStaff } from "@/lib/staff-session";

export type BlockedActionResult = { ok: true; message: string } | { ok: false; message: string };

async function authorize() {
  const session = await requireStaff();
  return can(session.role, "settings.manage") ? session : null;
}
const DENIED: BlockedActionResult = { ok: false, message: "Vous n’avez pas le droit de modifier les numéros bloqués." };

/** Bloquer un numéro (Administrateur) : il ne peut plus réserver. Motif obligatoire. */
export async function blockNumberAction(phone: unknown, reason: unknown): Promise<BlockedActionResult> {
  const session = await authorize();
  if (!session) return DENIED;
  if (typeof phone !== "string" || typeof reason !== "string") return { ok: false, message: "Données invalides." };
  const check = validateBlock(phone, reason);
  if (!check.ok) return check;
  const r = await withTransaction((tx) => blockNumberInTx(tx, session.user.id, check.e164, check.reason));
  if (!r.ok) return r;
  revalidatePath("/admin/settings");
  revalidatePath("/admin");
  return { ok: true, message: "Numéro bloqué." };
}

export async function unblockNumberAction(customerId: unknown, reason: unknown): Promise<BlockedActionResult> {
  const session = await authorize();
  if (!session) return DENIED;
  if (typeof customerId !== "string" || typeof reason !== "string") return { ok: false, message: "Données invalides." };
  const check = validateReason(reason);
  if (!check.ok) return check;
  const r = await withTransaction((tx) => unblockNumberInTx(tx, session.user.id, customerId, check.reason));
  if (!r.ok) return r;
  revalidatePath("/admin/settings");
  revalidatePath("/admin");
  return { ok: true, message: "Numéro débloqué." };
}
