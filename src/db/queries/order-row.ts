import { type SQL, sql } from "drizzle-orm";

import type { TxClient } from "@/db/client";
import { orders } from "@/db/schema";
import { generateOrderReference, generateTrackingToken } from "@/lib/rules/order-reference";

const MAX_REFERENCE_ATTEMPTS = 5;

/** Insère la commande (référence et lien de suivi aléatoires, nouvel essai en cas de doublon). Partagé stock / précommande. */
export async function insertOrderRow(
  tx: TxClient,
  o: { customerId: string; firstName: string; lastName: string; deviceId: string; ipHash: string | null; subtotal: number; discount?: number; expiresAt: SQL },
): Promise<{ id: string; reference: string; trackingToken: string; expiresAt: Date }> {
  for (let attempt = 0; attempt < MAX_REFERENCE_ATTEMPTS; attempt++) {
    const [row] = await tx
      .insert(orders)
      .values({
        reference: generateOrderReference(),
        trackingToken: generateTrackingToken(),
        customerId: o.customerId,
        firstName: o.firstName,
        lastName: o.lastName,
        deviceId: o.deviceId,
        ipHash: o.ipHash,
        reservedAt: sql`clock_timestamp()`,
        expiresAt: o.expiresAt,
        subtotalFcfa: o.subtotal,
        discountFcfa: o.discount ?? 0,
        totalFcfa: o.subtotal - (o.discount ?? 0),
      })
      .onConflictDoNothing()
      .returning({ id: orders.id, reference: orders.reference, trackingToken: orders.trackingToken, expiresAt: orders.expiresAt });
    if (row) return row;
  }
  throw new Error("Impossible de générer une référence de commande unique.");
}
