import { sql } from "drizzle-orm";

import type { TxClient } from "@/db/client";
import { stockMovements } from "@/db/schema";

/**
 * Surplus de précommande → STOCK NORMAL, au prix de vente classique du catalogue (decisions.md, 2 déc.).
 * La pointure est créée si le modèle ne la proposait pas encore ; un mouvement « arrivage » garde l'auteur.
 * La fiche garde sa visibilité : un nouveau modèle masqué le reste jusqu'à ce que le personnel l'affiche.
 */
export async function addSurplusStock(
  tx: TxClient,
  input: { productId: string; sizeX10: number; count: number; actorId: string; note: string },
): Promise<void> {
  if (input.count <= 0) return;
  const r = await tx.execute<{ id: string }>(sql`
    INSERT INTO product_sizes (product_id, size_x10, stock, offered)
    VALUES (${input.productId}, ${input.sizeX10}, ${input.count}, true)
    ON CONFLICT (product_id, size_x10) DO UPDATE SET stock = product_sizes.stock + ${input.count}, updated_at = now()
    RETURNING id`);
  await tx.insert(stockMovements).values({ productSizeId: r.rows[0].id, delta: input.count, reason: "arrival", note: input.note, actorId: input.actorId });
}
