/** Abonnements push, contre la base Neon de .env.local, dans une transaction ANNULÉE (rien n'est écrit). */
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { type TxClient, withTransaction } from "@/db/client";
import { getDeviceAlerts, setDeviceAlert, listAlertRecipients, listUserSubscriptions, removeSubscription, saveSubscription } from "@/db/queries/push";

class Rollback extends Error {}
async function inRollback(fn: (tx: TxClient) => Promise<void>): Promise<void> {
  try {
    await withTransaction(async (tx) => {
      await fn(tx);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}

async function makeUser(tx: TxClient, role: string, banned = false): Promise<string> {
  const id = randomUUID();
  await tx.execute(sql`INSERT INTO "user" (id, name, email, email_verified, role, banned) VALUES (${id}, 'Test', ${`t-${id}@example.test`}, true, ${role}, ${banned})`);
  return id;
}
const sub = (tag: string) => ({ endpoint: `https://push.example/${tag}-${randomUUID()}`, p256dh: "p", auth: "a" });

describe("abonnements push", () => {
  it("enregistre, retrouve et retire un appareil, seulement pour son propriétaire", async () => {
    await inRollback(async (tx) => {
      const a = await makeUser(tx, "flow");
      const b = await makeUser(tx, "flow");
      const s = sub("a");
      await saveSubscription(tx, a, s, "Test UA");
      expect(await getDeviceAlerts(tx, a, s.endpoint)).toEqual({ orders: true, stock: true });
      expect(await getDeviceAlerts(tx, b, s.endpoint)).toBeNull();
      await removeSubscription(tx, b, s.endpoint); // pas son appareil : sans effet
      expect(await listUserSubscriptions(tx, a)).toHaveLength(1);
      await removeSubscription(tx, a, s.endpoint);
      expect(await listUserSubscriptions(tx, a)).toHaveLength(0);
    });
  });

  it("un appareil qui change de compte est rattaché au dernier connecté", async () => {
    await inRollback(async (tx) => {
      const a = await makeUser(tx, "flow");
      const b = await makeUser(tx, "admin");
      const s = sub("shared");
      await saveSubscription(tx, a, s, null);
      await saveSubscription(tx, b, s, null);
      expect(await listUserSubscriptions(tx, a)).toHaveLength(0);
      expect(await listUserSubscriptions(tx, b)).toHaveLength(1);
    });
  });

  it("chaque appareil choisit ses alertes ; le réglage reste, sauf si un autre compte prend l'appareil", async () => {
    await inRollback(async (tx) => {
      const a = await makeUser(tx, "flow");
      const b = await makeUser(tx, "admin");
      const s = sub("prefs");
      await saveSubscription(tx, a, s, null);
      await setDeviceAlert(tx, b, s.endpoint, "stock", false); // pas son appareil : sans effet
      await setDeviceAlert(tx, a, s.endpoint, "orders", false);
      expect(await getDeviceAlerts(tx, a, s.endpoint)).toEqual({ orders: false, stock: true });
      const has = async (kind: "orders" | "stock") => (await listAlertRecipients(tx, kind)).some((r) => r.endpoint === s.endpoint);
      expect(await has("orders")).toBe(false);
      expect(await has("stock")).toBe(true);
      await saveSubscription(tx, a, s, null);
      expect(await getDeviceAlerts(tx, a, s.endpoint)).toEqual({ orders: false, stock: true });
      await saveSubscription(tx, b, s, null);
      expect(await getDeviceAlerts(tx, b, s.endpoint)).toEqual({ orders: true, stock: true });
    });
  });

  it("les destinataires d'une commande sont l'Administrateur et le Chargé du flow, jamais la Comptabilité ni un compte désactivé", async () => {
    await inRollback(async (tx) => {
      const admin = await makeUser(tx, "admin");
      const flow = await makeUser(tx, "flow");
      const accounting = await makeUser(tx, "accounting");
      const banned = await makeUser(tx, "flow", true);
      const subs = { admin: sub("admin"), flow: sub("flow"), accounting: sub("acc"), banned: sub("ban") };
      await saveSubscription(tx, admin, subs.admin, null);
      await saveSubscription(tx, flow, subs.flow, null);
      await saveSubscription(tx, accounting, subs.accounting, null);
      await saveSubscription(tx, banned, subs.banned, null);
      expect(new Set((await listAlertRecipients(tx, "stock")).map((r) => r.endpoint)).has(subs.flow.endpoint)).toBe(true);
      const endpoints = new Set((await listAlertRecipients(tx, "orders")).map((r) => r.endpoint));
      expect(endpoints.has(subs.admin.endpoint)).toBe(true);
      expect(endpoints.has(subs.flow.endpoint)).toBe(true);
      expect(endpoints.has(subs.accounting.endpoint)).toBe(false);
      expect(endpoints.has(subs.banned.endpoint)).toBe(false);
    });
  });
});
