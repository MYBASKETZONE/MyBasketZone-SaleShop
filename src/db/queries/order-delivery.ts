import { sql } from "drizzle-orm";

import { type TxClient, withTransaction } from "@/db/client";
import { orderEvents } from "@/db/schema";
import { TRACKING_TOKEN } from "@/db/queries/tracking";

export type ConfirmReceiptResult = { ok: true } | { ok: false; reason: "not_found" | "not_handed" };

/**
 * « J'ai reçu ma commande » : le client confirme lui-même la livraison depuis son lien de suivi.
 * Possible uniquement une fois le colis remis au livreur ; `delivered_by` reste vide (CdC §4.4).
 */
export function confirmReceipt(token: string): Promise<ConfirmReceiptResult> {
  return withTransaction((tx) => confirmReceiptInTx(tx, token));
}

export async function confirmReceiptInTx(tx: TxClient, token: string): Promise<ConfirmReceiptResult> {
  if (!TRACKING_TOKEN.test(token)) return { ok: false, reason: "not_found" };
  const updated = await tx.execute<{ id: string }>(sql`
    UPDATE orders SET status = 'delivered', delivered_at = clock_timestamp(), delivered_by = NULL
    WHERE tracking_token = ${token} AND status = 'handed_to_courier'
    RETURNING id`);
  if (updated.rows.length === 1) {
    await tx.insert(orderEvents).values({
      orderId: updated.rows[0].id,
      type: "delivered",
      actorId: null,
      data: { by: "customer" },
    });
    return { ok: true };
  }
  const exists = await tx.execute(sql`SELECT 1 FROM orders WHERE tracking_token = ${token}`);
  return { ok: false, reason: exists.rows.length === 0 ? "not_found" : "not_handed" };
}
