import type { Metadata } from "next";

import { getDb } from "@/db/client";
import { listBlockedNumbers, listSuspectNumbers } from "@/db/queries/blocked";
import { getSettingsForm } from "@/db/queries/settings";
import { listTeam } from "@/db/queries/team";
import { isMailConfigured } from "@/lib/mail";
import { formatNational } from "@/lib/rules/phone";
import { activityLabel, memberStatus } from "@/lib/rules/team";
import { requireNavAccess } from "@/lib/staff-session";

import { SettingsView } from "./settings-view";

// Navigation non instantanée acceptée : la session est lue à chaque requête (voir (shell)/layout.tsx).
export const instant = false;

export const metadata: Metadata = { title: "Paramètres" };

const phone = (e164: string) => `+229 ${formatNational(e164.replace(/^\+229/, ""))}`;
const when = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Porto-Novo", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export default async function Page() {
  const session = await requireNavAccess("settings"); // Administrateur seulement (admin-nav) ; les actions revérifient le droit
  const db = getDb();
  const form = await getSettingsForm(db);
  const [team, blocked, suspects] = await Promise.all([listTeam(db), listBlockedNumbers(db), listSuspectNumbers(db, form.suspectAfterExpirations)]);
  const now = new Date();
  return (
    <SettingsView
      initial={form}
      mailReady={isMailConfigured()}
      extras={{
        selfId: session.user.id,
        team: team.map((m) => ({ id: m.id, name: m.name, email: m.email, role: m.role, status: memberStatus(m), activity: m.lastActivity || m.banned ? activityLabel(m.lastActivity, now) : "Invitation envoyée" })),
        blocked: blocked.map((b) => ({ id: b.id, phone: phone(b.phoneE164), reason: b.reason ?? "Sans motif", when: `${when.format(b.at)}${b.by ? ` · par ${b.by}` : ""}` })),
        suspects: suspects.map((s) => ({ id: s.id, phone: phone(s.phoneE164), expired: s.expired })),
      }}
    />
  );
}
