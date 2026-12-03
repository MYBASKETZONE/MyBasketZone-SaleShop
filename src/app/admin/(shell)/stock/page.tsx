import type { Metadata } from "next";

import { getDb } from "@/db/client";
import { getStockData } from "@/db/queries/stock";
import { can } from "@/lib/rules/permissions";
import { requireNavAccess } from "@/lib/staff-session";

import { StockView } from "./stock-view";

// Navigation non instantanée acceptée : la session est lue à chaque requête (voir (shell)/layout.tsx).
// Navigation non instantanée acceptée : la session est lue à chaque requête (voir (shell)/layout.tsx).
export const instant = false;

export const metadata: Metadata = { title: "Stock" };

export default async function Page() {
  const session = await requireNavAccess("stock");
  const data = await getStockData(getDb());
  return (
    <StockView
      products={data.products.map((p) => ({
        id: p.id,
        name: p.name,
        brand: p.brand,
        coverUrl: p.coverUrl,
        sizes: p.sizes,
      }))}
      reservations={data.reservations}
      lowThreshold={data.lowStockThreshold}
      reservationHours={data.reservationHours}
      canEdit={can(session.role, "products.manage")}
      canSell={can(session.role, "sales.offplatform.create")}
    />
  );
}
