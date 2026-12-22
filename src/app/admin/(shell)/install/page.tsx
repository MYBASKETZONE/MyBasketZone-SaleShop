import type { Metadata } from "next";

import { getDb } from "@/db/client";
import { getSettingsForm } from "@/db/queries/settings";
import { getVapidPublicKey } from "@/lib/push";
import { can } from "@/lib/rules/permissions";
import { requireNavAccess } from "@/lib/staff-session";

import { InstallCard } from "./install-card";
import { NotificationsCard } from "./notifications-card";

// Navigation non instantanée acceptée : la session est lue à chaque requête (voir (shell)/layout.tsx).
export const instant = false;

export const metadata: Metadata = { title: "Installer l’app et les notifications" };

export default async function Page() {
  const session = await requireNavAccess("install");
  // La Comptabilité ne reçoit ni les commandes ni le stock : la carte des alertes est masquée, pas grisée (règle 7).
  const alerts = can(session.role, "orders.process") ? await getSettingsForm(getDb()) : null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 720 }}>
      <InstallCard />
      {alerts && <NotificationsCard publicKey={getVapidPublicKey()} lowStockThreshold={alerts.lowStockThreshold} />}
    </div>
  );
}
