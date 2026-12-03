import type { Metadata } from "next";

import { getDb } from "@/db/client";
import { getImportRun } from "@/db/queries/import";
import { listAdminProducts, listBrandsAndCategories } from "@/db/queries/products";
import { duplicateKey } from "@/lib/rules/product";
import { pairsInStock } from "@/lib/rules/product-list";
import { requireNavAccess } from "@/lib/staff-session";

import { ImportWizard } from "./import-wizard";

// Navigation non instantanée acceptée : la session est lue à chaque requête (voir (shell)/layout.tsx).
export const instant = false;

export const metadata: Metadata = { title: "Import initial" };

const dateFr = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "Africa/Porto-Novo" });

export default async function Page() {
  await requireNavAccess("products");
  const db = getDb();
  const [run, products, refs] = await Promise.all([getImportRun(db), listAdminProducts(db), listBrandsAndCategories(db)]);
  return (
    <ImportWizard
      brands={refs.brands.map((b) => b.name)}
      categories={refs.categories.map((c) => c.name)}
      existing={products.map((p) => ({
        key: duplicateKey(p.brand, p.name),
        name: p.name,
        brand: p.brand,
        salePriceFcfa: p.salePriceFcfa,
        purchasePriceFcfa: p.purchasePriceFcfa,
        pairs: pairsInStock(p),
      }))}
      done={run ? { date: dateFr.format(run.createdAt), productsCount: run.productsCount, pairsCount: run.pairsCount } : null}
    />
  );
}
