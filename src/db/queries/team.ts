import { sql } from "drizzle-orm";

import type { Db, TxClient } from "@/db/client";
import type { StaffRole } from "@/db/schema/enums";
import { auditLog } from "@/db/schema";
import { isStaffRole } from "@/lib/rules/permissions";
import { teamChangeError } from "@/lib/rules/team";

type Client = Db | TxClient;
const q = (c: Client) => c as Db;

export type TeamMember = { id: string; name: string; email: string; role: StaffRole; banned: boolean; lastActivity: Date | null; createdAt: Date };

/** Le personnel, administrateurs d'abord. Dernière activité = dernière session vue ; jamais connecté = invité. */
export async function listTeam(client: Client): Promise<TeamMember[]> {
  const r = await q(client).execute<{ id: string; name: string; email: string; role: string | null; banned: boolean | null; last: Date | string | null; created_at: Date | string }>(sql`
    SELECT u.id, u.name, u.email, u.role, u.banned, u.created_at,
           (SELECT max(s.updated_at) FROM session s WHERE s.user_id = u.id) AS last
    FROM "user" u
    WHERE u.role IN ('admin','flow','accounting')
    ORDER BY (u.role = 'admin') DESC, u.banned NULLS FIRST, u.created_at`);
  return r.rows
    .filter((u): u is typeof u & { role: StaffRole } => isStaffRole(u.role))
    .map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, banned: Boolean(u.banned), lastActivity: u.last ? new Date(u.last) : null, createdAt: new Date(u.created_at) }));
}

export type TeamResult = { ok: true } | { ok: false; message: string };

/** Verrouille la ligne visée et compte les administrateurs actifs, puis applique `apply` si la règle l'autorise. */
async function guarded(
  tx: TxClient,
  actorId: string,
  targetId: string,
  change: (target: { role: StaffRole; active: boolean }, activeAdmins: number) => string | null,
  apply: (target: { role: StaffRole; active: boolean }) => Promise<void>,
): Promise<TeamResult> {
  // Les administrateurs actifs sont verrouillés dans un ordre stable : deux démotions simultanées ne laissent pas zéro admin.
  await tx.execute(sql`SELECT id FROM "user" WHERE role = 'admin' ORDER BY id FOR UPDATE`);
  const rows = await tx.execute<{ role: string | null; banned: boolean | null }>(sql`SELECT role, banned FROM "user" WHERE id = ${targetId} FOR UPDATE`);
  const row = rows.rows[0];
  if (!row || !isStaffRole(row.role)) return { ok: false, message: "Membre introuvable." };
  const admins = await tx.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM "user" WHERE role = 'admin' AND COALESCE(banned, false) = false`);
  const target = { role: row.role, active: !row.banned };
  const error = change(target, admins.rows[0]?.n ?? 0);
  if (error) return { ok: false, message: error };
  await apply(target);
  return { ok: true };
}

export async function changeRoleInTx(tx: TxClient, actorId: string, targetId: string, newRole: StaffRole): Promise<TeamResult> {
  return guarded(
    tx, actorId, targetId,
    (t, activeAdmins) => teamChangeError({ kind: "role", actorId, targetId, targetRole: t.role, newRole, targetActive: t.active, activeAdmins }),
    async (t) => {
      if (t.role === newRole) return;
      await tx.execute(sql`UPDATE "user" SET role = ${newRole}, updated_at = now() WHERE id = ${targetId}`);
      await tx.insert(auditLog).values({ actorId, action: "staff.role", entityType: "user", entityId: targetId, diff: { from: t.role, to: newRole } });
    },
  );
}

/** Désactiver = bannir et fermer les sessions ouvertes (accès coupé tout de suite) ; on ne supprime jamais un compte. */
export async function setActiveInTx(tx: TxClient, actorId: string, targetId: string, active: boolean): Promise<TeamResult> {
  return guarded(
    tx, actorId, targetId,
    (t, activeAdmins) => (active ? null : teamChangeError({ kind: "deactivate", actorId, targetId, targetRole: t.role, targetActive: t.active, activeAdmins })),
    async () => {
      await tx.execute(sql`UPDATE "user" SET banned = ${!active}, ban_reason = ${active ? null : "Désactivé par un administrateur"}, updated_at = now() WHERE id = ${targetId}`);
      if (!active) {
        await tx.execute(sql`DELETE FROM session WHERE user_id = ${targetId}`);
        await tx.execute(sql`DELETE FROM push_subscriptions WHERE user_id = ${targetId}`);
      }
      await tx.insert(auditLog).values({ actorId, action: active ? "staff.reactivate" : "staff.deactivate", entityType: "user", entityId: targetId, diff: {} });
    },
  );
}
