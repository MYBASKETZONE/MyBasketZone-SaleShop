"use server";

import { randomBytes } from "node:crypto";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { getDb, withTransaction } from "@/db/client";
import { changeRoleInTx, setActiveInTx } from "@/db/queries/team";
import { auditLog, user } from "@/db/schema";
import { auth } from "@/lib/auth";
import { isMailConfigured } from "@/lib/mail";
import { can, isStaffRole } from "@/lib/rules/permissions";
import { isEmail, normalizeEmail } from "@/lib/rules/settings-lists";
import { nameFromEmail } from "@/lib/rules/team";
import { requireStaff } from "@/lib/staff-session";

export type TeamActionResult = { ok: true; message: string } | { ok: false; message: string };

const DENIED: TeamActionResult = { ok: false, message: "Vous n’avez pas le droit de gérer l’équipe." };

async function authorize() {
  const session = await requireStaff();
  return can(session.role, "staff.manage") ? session : null;
}

/** Envoie (ou renvoie) le lien « choisir mon mot de passe » : même mécanisme que « mot de passe oublié », valable 24 h. */
async function sendAccessLink(email: string): Promise<TeamActionResult | null> {
  try {
    await auth.api.requestPasswordReset({ body: { email, redirectTo: "/admin/reset-password?invited=1" }, headers: await headers() });
    return null;
  } catch {
    return { ok: false, message: "L’e-mail n’a pas pu être envoyé. Vérifiez la configuration SMTP, puis cliquez sur « Renvoyer »." };
  }
}

export async function inviteMemberAction(emailInput: unknown, roleInput: unknown): Promise<TeamActionResult> {
  const session = await authorize();
  if (!session) return DENIED;
  if (typeof emailInput !== "string" || !isEmail(emailInput) || !isStaffRole(roleInput)) return { ok: false, message: "Saisissez une adresse e-mail valide et un rôle." };
  if (!isMailConfigured()) return { ok: false, message: "L’envoi d’e-mails n’est pas configuré sur ce serveur (variables SMTP_*) : l’invitation ne peut pas partir." };
  const email = normalizeEmail(emailInput);
  const ctx = await auth.$context;
  if (await ctx.internalAdapter.findUserByEmail(email)) return { ok: false, message: "Un compte existe déjà avec cette adresse (s’il est désactivé, réactivez-le)." };

  // Compte créé avec un mot de passe aléatoire que personne ne connaît : le membre choisit le sien via le lien reçu.
  const created = await ctx.internalAdapter.createUser({ email, name: nameFromEmail(email), role: roleInput, emailVerified: true }, { method: "admin" });
  await ctx.internalAdapter.linkAccount({ userId: created.id, providerId: "credential", accountId: created.id, password: await ctx.password.hash(randomBytes(32).toString("base64url")) });
  await getDb().insert(auditLog).values({ actorId: session.user.id, action: "staff.invite", entityType: "user", entityId: created.id, diff: { role: roleInput } });
  revalidatePath("/admin/settings");

  const failure = await sendAccessLink(email);
  return failure ?? { ok: true, message: `Invitation envoyée à ${email}.` };
}

export async function resendInviteAction(userId: unknown): Promise<TeamActionResult> {
  const session = await authorize();
  if (!session) return DENIED;
  if (typeof userId !== "string") return { ok: false, message: "Membre introuvable." };
  if (!isMailConfigured()) return { ok: false, message: "L’envoi d’e-mails n’est pas configuré sur ce serveur (variables SMTP_*)." };
  const [member] = await getDb().select({ email: user.email, banned: user.banned }).from(user).where(eq(user.id, userId));
  if (!member || member.banned) return { ok: false, message: "Membre introuvable ou désactivé." };
  const failure = await sendAccessLink(member.email);
  return failure ?? { ok: true, message: `Lien renvoyé à ${member.email}.` };
}

export async function changeRoleAction(userId: unknown, role: unknown): Promise<TeamActionResult> {
  const session = await authorize();
  if (!session) return DENIED;
  if (typeof userId !== "string" || !isStaffRole(role)) return { ok: false, message: "Données invalides." };
  const result = await withTransaction((tx) => changeRoleInTx(tx, session.user.id, userId, role));
  if (!result.ok) return result;
  revalidatePath("/admin/settings");
  return { ok: true, message: "Rôle modifié. Il s’applique à sa prochaine action." };
}

export async function setActiveAction(userId: unknown, active: unknown): Promise<TeamActionResult> {
  const session = await authorize();
  if (!session) return DENIED;
  if (typeof userId !== "string" || typeof active !== "boolean") return { ok: false, message: "Données invalides." };
  const result = await withTransaction((tx) => setActiveInTx(tx, session.user.id, userId, active));
  if (!result.ok) return result;
  revalidatePath("/admin/settings");
  return { ok: true, message: active ? "Compte réactivé." : "Compte désactivé : il est déconnecté." };
}
