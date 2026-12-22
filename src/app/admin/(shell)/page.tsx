import type { Metadata } from "next";

import { DashboardPage, type SearchParams } from "./dashboard/dashboard-page";

// Navigation non instantanée acceptée : la session est lue à chaque requête (voir (shell)/layout.tsx).
export const instant = false;

export const metadata: Metadata = { title: "Tableau de bord" };

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  return <DashboardPage searchParams={searchParams} />;
}
