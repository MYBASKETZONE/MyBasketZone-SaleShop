/** Paramètres de la boutique, contre la base Neon de .env.local, dans une transaction ANNULÉE (rien n'est écrit). */
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { type TxClient, withTransaction } from "@/db/client";
import { getSettingsForm, saveRuleSettings, saveShopSettings } from "@/db/queries/settings";
import { auditLog } from "@/db/schema";

class Rollback extends Error {}
async function inRollback(fn: (tx: TxClient, actorId: string) => Promise<void>): Promise<void> {
  try {
    await withTransaction(async (tx) => {
      const [u] = (await tx.execute<{ id: string }>(sql`SELECT id FROM "user" LIMIT 1`)).rows;
      await fn(tx, u.id);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}

describe("paramètres", () => {
  it("enregistre la boutique et garde le texte de paiement HORS du journal d'audit", async () => {
    await inRollback(async (tx, actorId) => {
      await saveShopSettings(tx, actorId, { whatsappE164: "+2290197704010", paymentInstructions: "MTN : 01 97 70 40 10" });
      expect(await getSettingsForm(tx)).toMatchObject({ whatsappE164: "+2290197704010", paymentInstructions: "MTN : 01 97 70 40 10" });
      const [entry] = await tx.select().from(auditLog).where(eq(auditLog.action, "settings.shop")).orderBy(sql`created_at DESC`).limit(1);
      expect(entry.actorId).toBe(actorId);
      expect(JSON.stringify(entry.diff)).not.toContain("MTN");
      expect(entry.diff).toMatchObject({ paymentInstructionsSet: true });

      await saveShopSettings(tx, actorId, { whatsappE164: null, paymentInstructions: null });
      expect(await getSettingsForm(tx)).toMatchObject({ whatsappE164: null, paymentInstructions: null });
    });
  });

  it("enregistre les règles de réservation", async () => {
    await inRollback(async (tx, actorId) => {
      const rules = { reservationHours: 6, maxReservedPairsPerPhone: 2, maxOrdersPerDevice24h: 4, suspectAfterExpirations: 3, lowStockThreshold: 0 };
      await saveRuleSettings(tx, actorId, rules);
      expect(await getSettingsForm(tx)).toMatchObject(rules);
    });
  });
});
