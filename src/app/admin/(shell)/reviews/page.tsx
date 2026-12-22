import type { Metadata } from "next";

import { ReviewsPage } from "./reviews-page";

// Navigation non instantanée acceptée : la session est lue à chaque requête (voir (shell)/layout.tsx).
export const instant = false;

export const metadata: Metadata = { title: "Avis" };

export default function Page() {
  return <ReviewsPage />;
}
