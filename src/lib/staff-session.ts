import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import type { StaffRole } from "@/db/schema/enums";
import { auth } from "@/lib/auth";
import { canAccess, HOME_HREF, LOGIN_HREF, type NavKey } from "@/lib/rules/admin-nav";
import { isStaffRole } from "@/lib/rules/permissions";

export type StaffSession = {
  user: { id: string; name: string; email: string };
  role: StaffRole;
};

/**
 * Session du personnel, lue UNE fois par requête (`cache`). Lit les en-têtes : à appeler derrière
 * un <Suspense> (Cache Components). Refuse un compte sans rôle valide ou banni (désactivé).
 */
export const getStaffSession = cache(async (): Promise<StaffSession | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const { id, name, email, role, banned } = session.user;
  if (banned || !isStaffRole(role)) return null;
  return { user: { id, name, email }, role };
});

/** Exige un membre du personnel connecté ; sinon renvoie vers la connexion. */
export async function requireStaff(): Promise<StaffSession> {
  const session = await getStaffSession();
  if (!session) redirect(LOGIN_HREF);
  return session;
}

/**
 * Garde d'une page du back-office : les droits se vérifient côté serveur (règle 7),
 * le menu masqué ne suffit pas. Une page interdite renvoie au tableau de bord.
 */
export async function requireNavAccess(key: NavKey): Promise<StaffSession> {
  const session = await requireStaff();
  if (!canAccess(session.role, key)) redirect(HOME_HREF);
  return session;
}
