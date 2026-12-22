import { getDb } from "@/db/client";
import { listJournal, listSellableProducts } from "@/db/queries/offplatform";
import { can } from "@/lib/rules/permissions";
import { requireNavAccess } from "@/lib/staff-session";

import { SalesView } from "./sales-view";

/** Écran des saisies : desktop `/admin/sales`, mobile `/admin/sales/new` (bouton + de la tab bar). Même contenu. */
export async function SalesPage() {
  const session = await requireNavAccess("sales");
  const db = getDb();
  const [products, journal] = await Promise.all([listSellableProducts(db), listJournal(db)]);
  // Prix de revient et bénéfice : jamais transmis au Chargé du flow (decisions.md, droits).
  const canSeeProfit = can(session.role, "reports.view");
  return (
    <SalesView
      products={products.map((p) => ({ ...p, unitCostFcfa: canSeeProfit ? p.unitCostFcfa : null }))}
      journal={journal}
      canCorrect={can(session.role, "ledger.correction.create")}
      canVoid={can(session.role, "sales.offplatform.void")}
      canSeeProfit={canSeeProfit}
      now={new Date().toISOString()}
    />
  );
}
