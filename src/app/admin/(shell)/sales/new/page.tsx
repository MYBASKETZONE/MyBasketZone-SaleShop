import type { Metadata } from "next";

import { SalesPage } from "../sales-page";

// Navigation non instantanée acceptée : la session est lue à chaque requête (voir (shell)/layout.tsx).
export const instant = false;

export const metadata: Metadata = { title: "Nouvelle vente" };

export default function Page() {
  return <SalesPage />;
}
