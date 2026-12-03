import { sql } from "drizzle-orm";

import type { Db, TxClient } from "@/db/client";
import { settings } from "@/db/schema";

import { type AdminProductRow, listAdminProducts } from "./products";

type Reader = Db | TxClient;

export type StockReservation = { productSizeId: string; reference: string; expiresAt: number };

export type StockData = {
  products: AdminProductRow[];
  reservations: StockReservation[];
  lowStockThreshold: number;
  reservationHours: number;
};

/**
 * Réservations ENCORE VALIDES (commande en attente de paiement, non expirée) : même définition que la
 * réservation et le calcul du stock disponible (règle 4).
 */
export async function listActiveReservations(db: Reader): Promise<StockReservation[]> {
  const result = await db.execute<{ product_size_id: string; reference: string; expires_at: Date | string }>(sql`
    SELECT oi.product_size_id, o.reference, o.expires_at
    FROM order_items oi JOIN orders o ON o.id = oi.order_id
    WHERE oi.state = 'reserved' AND oi.product_size_id IS NOT NULL
      AND o.status = 'pending_payment' AND o.expires_at > clock_timestamp()
    ORDER BY o.expires_at`);
  return result.rows.map((r) => ({
    productSizeId: r.product_size_id,
    reference: r.reference,
    expiresAt: new Date(r.expires_at).getTime(),
  }));
}

export async function getStockData(db: Reader): Promise<StockData> {
  const [products, reservations, [config]] = await Promise.all([
    listAdminProducts(db),
    listActiveReservations(db),
    db.select({ low: settings.lowStockThreshold, hours: settings.reservationHours }).from(settings).limit(1),
  ]);
  return { products, reservations, lowStockThreshold: config?.low ?? 2, reservationHours: config?.hours ?? 12 };
}
