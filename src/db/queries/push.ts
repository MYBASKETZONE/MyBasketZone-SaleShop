import { randomUUID } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";

import type { Db, TxClient } from "@/db/client";
import { pushSubscriptions } from "@/db/schema";
import type { SubscriptionInput } from "@/lib/rules/push";

type Client = Db | TxClient;

/**
 * Enregistre l'appareil d'un membre du personnel. Un même appareil (même adresse d'abonnement) qui change
 * de compte est rattaché au dernier connecté : il ne doit jamais recevoir les alertes de l'ancien.
 */
export async function saveSubscription(client: Client, userId: string, sub: SubscriptionInput, userAgent: string | null): Promise<void> {
  await client
    .insert(pushSubscriptions)
    .values({ id: randomUUID(), userId, endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth, userAgent })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: { userId, p256dh: sub.p256dh, auth: sub.auth, userAgent },
    });
}

/** Retire l'appareil, mais seulement s'il appartient bien à ce compte. */
export async function removeSubscription(client: Client, userId: string, endpoint: string): Promise<void> {
  await client.delete(pushSubscriptions).where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)));
}

export async function removeSubscriptionByEndpoint(client: Client, endpoint: string): Promise<void> {
  await client.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
}

export async function listUserSubscriptions(client: Client, userId: string): Promise<(SubscriptionInput & { id: string })[]> {
  const rows = await client.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
  return rows.map((r) => ({ id: r.id, endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth }));
}

/** Appareils des comptes qui traitent les commandes (Administrateur, Chargé du flow), hors comptes désactivés. */
export async function listOrderRecipients(client: Client): Promise<SubscriptionInput[]> {
  const r = await (client as Db).execute<{ endpoint: string; p256dh: string; auth: string }>(sql`
    SELECT s.endpoint, s.p256dh, s.auth
    FROM push_subscriptions s JOIN "user" u ON u.id = s.user_id
    WHERE u.role IN ('admin', 'flow') AND COALESCE(u.banned, false) = false`);
  return r.rows.map((x) => ({ endpoint: x.endpoint, p256dh: x.p256dh, auth: x.auth }));
}

export async function isDeviceSubscribed(client: Client, userId: string, endpoint: string): Promise<boolean> {
  const [row] = await client
    .select({ id: pushSubscriptions.id })
    .from(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)))
    .limit(1);
  return Boolean(row);
}
