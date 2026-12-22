import { sql } from "drizzle-orm";

import type { TxClient } from "@/db/client";
import { settings } from "@/db/schema";
import { stockAlerts, type StockDrop } from "@/lib/rules/stock-alerts";

type Row = { id: string; name: string; size_x10: number; available: number };

/** Disponible en direct des pointures EN VENTE (proposées, produit visible) : une fiche masquée n'alerte personne. */
async function read(tx: TxClient, sizeIds: readonly string[]): Promise<Row[]> {
  const r = await tx.execute<Row>(sql`
    SELECT ps.id, p.name, ps.size_x10,
           (ps.stock - ps.sold - (
              SELECT count(*)::int FROM order_items oi JOIN orders o ON o.id = oi.order_id
              WHERE oi.product_size_id = ps.id AND oi.state = 'reserved'
                AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp()
           ))::int AS available
    FROM product_sizes ps JOIN products p ON p.id = ps.product_id
    WHERE ps.id IN (${sql.join(sizeIds.map((id) => sql`${id}`), sql`, `)})
      AND ps.offered AND NOT p.is_hidden AND p.archived_at IS NULL`);
  return r.rows;
}

/**
 * Photographie le disponible AVANT une opération ; la fonction rendue compare APRÈS et renvoie les pointures à signaler.
 * À appeler dans la transaction, une fois les pointures verrouillées : aucune autre commande ne fausse la comparaison.
 * Rien n'est envoyé ici : l'alerte part après l'enregistrement (voir `notifyLowStock`).
 */
export async function watchStock(tx: TxClient, sizeIds: readonly string[]): Promise<() => Promise<StockDrop[]>> {
  if (sizeIds.length === 0) return async () => [];
  const before = new Map((await read(tx, sizeIds)).map((r) => [r.id, r.available]));
  return async () => {
    const after = await read(tx, sizeIds);
    const [config] = await tx.select({ low: settings.lowStockThreshold }).from(settings).limit(1);
    const drops = after
      .filter((r) => before.has(r.id))
      .map((r) => ({ sizeId: r.id, productName: r.name, sizeX10: r.size_x10, before: before.get(r.id)!, after: r.available }));
    return stockAlerts(drops, config?.low ?? 2);
  };
}
