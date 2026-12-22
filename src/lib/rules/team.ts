/** Équipe (Paramètres › Équipe) : règles pures de gestion des comptes du personnel. */
import type { StaffRole } from "@/db/schema/enums";

export type MemberStatus = "active" | "disabled" | "invited";

/** Invité = jamais connecté ; désactivé = banni (un membre n'est jamais supprimé, règle 8). */
export function memberStatus(m: { banned: boolean; lastActivity: Date | null }): MemberStatus {
  if (m.banned) return "disabled";
  return m.lastActivity ? "active" : "invited";
}

export const statusLabels: Record<MemberStatus, string> = { active: "Actif", disabled: "Désactivé", invited: "Invité" };

/** « ruth.akpo@exemple.com » → « Ruth Akpo ». L'invitation ne demande que l'e-mail et le rôle (maquette). */
export function nameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? "";
  const words = local.split(/[._\-+]+/).filter((w) => /[\p{L}]/u.test(w));
  const name = words.map((w) => w.charAt(0).toLocaleUpperCase("fr-FR") + w.slice(1).toLocaleLowerCase("fr-FR")).join(" ").trim();
  return name === "" ? "Membre" : name.slice(0, 80);
}

export type TeamChange =
  | { kind: "role"; actorId: string; targetId: string; targetRole: StaffRole; newRole: StaffRole; targetActive: boolean; activeAdmins: number }
  | { kind: "deactivate"; actorId: string; targetId: string; targetRole: StaffRole; targetActive: boolean; activeAdmins: number };

/**
 * Refus d'un changement : on ne modifie ni ne désactive son propre compte (évite de se couper l'accès), et il reste
 * toujours au moins un Administrateur actif.
 */
export function teamChangeError(c: TeamChange): string | null {
  if (c.actorId === c.targetId) return c.kind === "role" ? "Vous ne pouvez pas changer votre propre rôle." : "Vous ne pouvez pas désactiver votre propre compte.";
  const losesAdmin = c.targetActive && c.targetRole === "admin" && (c.kind === "deactivate" || c.newRole !== "admin");
  if (losesAdmin && c.activeAdmins <= 1) return "Il doit rester au moins un Administrateur actif.";
  return null;
}

/** Dernière activité lisible : « À l'instant », « Il y a 4 min », « Hier, 18:20 », « 2 nov. ». */
export function activityLabel(last: Date | null, now: Date): string {
  if (!last) return "Jamais connecté";
  const minutes = Math.floor((now.getTime() - last.getTime()) / 60_000);
  if (minutes < 2) return "À l’instant";
  if (minutes < 60) return `Il y a ${minutes} min`;
  const zone = "Africa/Porto-Novo";
  const day = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(d);
  const hhmm = new Intl.DateTimeFormat("fr-FR", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(last);
  if (day(last) === day(now)) return `Aujourd’hui, ${hhmm}`;
  if (day(last) === day(new Date(now.getTime() - 86_400_000))) return `Hier, ${hhmm}`;
  return new Intl.DateTimeFormat("fr-FR", { timeZone: zone, day: "numeric", month: "short" }).format(last);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toLocaleUpperCase("fr-FR") || "?";
}
