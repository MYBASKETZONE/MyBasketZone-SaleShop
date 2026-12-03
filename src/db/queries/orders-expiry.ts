import { and, eq, inArray, lte, sql } from "drizzle-orm";

import type { TxClient } from "@/db/client";
import { orderEvents, orderItems, orders, promoRedemptions } from "@/db/schema";

/**
 * Enregistre « Interrompue » pour les commandes dont la réservation a expiré.
 *
 * L'état réel n'attend pas cette fonction : une réservation expirée cesse de compter
 * dès `expires_at` dans tous les calculs de disponibilité (règle 4). Cette fonction ne
 * fait que consigner le statut (statistiques, numéro suspect) et libérer les codes promo.
 * Appelée par le cron horaire, et au passage lors d'une nouvelle commande du même numéro.
 *
 * Doit tourner dans une transaction (`withTransaction`). Renvoie les ids interrompus.
 */
export async function interruptExpiredOrders(
  tx: TxClient,
  options: { customerId?: string } = {},
): Promise<string[]> {
  const interrupted = await tx
    .update(orders)
    .set({
      status: "interrupted",
      interruptedReason: "expired",
      interruptedAt: sql`${orders.expiresAt}`,
    })
    .where(
      and(
        eq(orders.status, "pending_payment"),
        lte(orders.expiresAt, sql`clock_timestamp()`),
        options.customerId ? eq(orders.customerId, options.customerId) : undefined,
      ),
    )
    .returning({ id: orders.id });

  const ids = interrupted.map((o) => o.id);
  if (ids.length === 0) return ids;

  await tx
    .update(orderItems)
    .set({ state: "released", releasedAt: sql`clock_timestamp()` })
    .where(and(inArray(orderItems.orderId, ids), eq(orderItems.state, "reserved")));

  // L'utilisation d'un code promo est rendue quand la commande est interrompue (CdC §6.3).
  await tx
    .update(promoRedemptions)
    .set({ state: "released", releasedAt: sql`clock_timestamp()` })
    .where(and(inArray(promoRedemptions.orderId, ids), eq(promoRedemptions.state, "reserved")));

  await tx.insert(orderEvents).values(
    ids.map((orderId) => ({
      orderId,
      type: "interrupted",
      actorId: null,
      data: { reason: "expired" },
    })),
  );

  return ids;
}
