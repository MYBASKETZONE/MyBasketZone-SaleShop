import type { Metadata } from "next";

import { requireNavAccess } from "@/lib/staff-session";

import { PageStub } from "../../_components/page-stub";

// Navigation non instantanée acceptée : la session est lue à chaque requête (voir (shell)/layout.tsx).
export const instant = false;

export const metadata: Metadata = { title: "Codes promo" };

export default async function Page() {
  await requireNavAccess("promoCodes");
  return <PageStub />;
}
