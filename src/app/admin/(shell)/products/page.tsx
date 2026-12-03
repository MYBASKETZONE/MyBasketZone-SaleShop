import type { Metadata } from "next";

import { getDb } from "@/db/client";
import { listAdminProducts, listBrandsAndCategories } from "@/db/queries/products";
import { importRuns } from "@/db/schema";
import { requireNavAccess } from "@/lib/staff-session";

import { ProductsView } from "./products-view";

// Navigation non instantanée acceptée : la session est lue à chaque requête (voir (shell)/layout.tsx).
// Navigation non instantanée acceptée : la session est lue à chaque requête (voir (shell)/layout.tsx).
export const instant = false;

export const metadata: Metadata = { title: "Produits" };

const dateFr = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Africa/Porto-Novo" });

export default async function Page() {
  await requireNavAccess("products");
  const db = getDb();
  const [products, refs, runs] = await Promise.all([
    listAdminProducts(db),
    listBrandsAndCategories(db),
    db.select().from(importRuns).limit(1),
  ]);
  const run = runs[0];
  return (
    <ProductsView
      products={products}
      brands={refs.brands.map((b) => ({ id: b.id, name: b.name }))}
      categories={refs.categories.map((c) => ({ id: c.id, name: c.name }))}
      importInfo={run ? { date: dateFr.format(run.createdAt), productsCount: run.productsCount } : null}
    />
  );
}
