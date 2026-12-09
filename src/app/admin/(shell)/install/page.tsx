import type { Metadata } from "next";

import { getVapidPublicKey } from "@/lib/push";
import { requireNavAccess } from "@/lib/staff-session";

import { InstallCard } from "./install-card";
import { NotificationsCard } from "./notifications-card";

// Navigation non instantanée acceptée : la session est lue à chaque requête (voir (shell)/layout.tsx).
export const instant = false;

export const metadata: Metadata = { title: "Installer l’app et les notifications" };

export default async function Page() {
  await requireNavAccess("install");
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 720 }}>
      <InstallCard />
      <NotificationsCard publicKey={getVapidPublicKey()} />
    </div>
  );
}
