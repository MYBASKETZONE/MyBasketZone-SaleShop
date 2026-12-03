"use server";

import { withTransaction } from "@/db/client";
import { type ImportResult, runInitialImport } from "@/db/queries/import";
import { invalidateCatalog } from "@/lib/catalog-cache";
import { parseImportPayload } from "@/lib/rules/import-payload";
import { can } from "@/lib/rules/permissions";
import { requireStaff } from "@/lib/staff-session";

export type RunImportResponse = ImportResult | { ok: false; reason: "forbidden" | "bad_input" };

/** Import initial : réservé à qui gère les produits, droit revérifié ici (règle 7). */
export async function runImportAction(input: unknown): Promise<RunImportResponse> {
  const session = await requireStaff();
  if (!can(session.role, "products.manage")) return { ok: false, reason: "forbidden" };
  const payload = parseImportPayload(input);
  if (!payload) return { ok: false, reason: "bad_input" };
  const result = await withTransaction((tx) => runInitialImport(tx, session.user.id, payload));
  if (result.ok) invalidateCatalog();
  return result;
}
