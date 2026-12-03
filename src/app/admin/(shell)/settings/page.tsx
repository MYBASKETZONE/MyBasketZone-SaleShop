import type { Metadata } from "next";

import { getDb } from "@/db/client";
import { getSettingsForm } from "@/db/queries/settings";
import { requireNavAccess } from "@/lib/staff-session";

import { SettingsView } from "./settings-view";

// Navigation non instantanée acceptée : la session est lue à chaque requête (voir (shell)/layout.tsx).
export const instant = false;

export const metadata: Metadata = { title: "Paramètres" };

export default async function Page() {
  await requireNavAccess("settings"); // Administrateur seulement (admin-nav) ; les actions revérifient le droit
  const form = await getSettingsForm(getDb());
  return <SettingsView initial={form} />;
}
