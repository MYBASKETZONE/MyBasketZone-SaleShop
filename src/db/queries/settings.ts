import { eq, sql } from "drizzle-orm";

import type { Db, TxClient } from "@/db/client";
import { auditLog, settings } from "@/db/schema";
import type { RuleValues, ShopValues } from "@/lib/rules/shop-settings";

export type SettingsForm = ShopValues & RuleValues & { forbiddenWords: string[]; reportEmails: string[] };

/** Valeurs actuelles pour l'écran Paramètres (jamais en cache : l'Administrateur doit voir l'état réel). */
export async function getSettingsForm(db: Db | TxClient): Promise<SettingsForm> {
  const [row] = await (db as Db).select().from(settings).limit(1);
  return {
    whatsappE164: row?.shopWhatsappE164 ?? null,
    paymentInstructions: row?.paymentInstructions ?? null,
    reservationHours: row?.reservationHours ?? 12,
    maxReservedPairsPerPhone: row?.maxReservedPairsPerPhone ?? 3,
    maxOrdersPerDevice24h: row?.maxOrdersPerDevice24h ?? 3,
    suspectAfterExpirations: row?.suspectAfterExpirations ?? 2,
    lowStockThreshold: row?.lowStockThreshold ?? 2,
    forbiddenWords: row?.forbiddenWords ?? [],
    reportEmails: row?.reportEmails ?? [],
  };
}

/** Liste modifiable de Paramètres, relue sous verrou : deux ajouts simultanés ne s'écrasent pas. */
export async function updateListInTx(
  tx: TxClient,
  actorId: string,
  field: "forbiddenWords" | "reportEmails",
  change: (current: string[]) => { ok: true; value: string[] } | { ok: false; message: string },
): Promise<{ ok: true; value: string[] } | { ok: false; message: string }> {
  const column = field === "forbiddenWords" ? "forbidden_words" : "report_emails";
  const locked = await tx.execute<{ list: string[] | null }>(sql`SELECT ${sql.raw(column)} AS list FROM settings WHERE id = 1 FOR UPDATE`);
  const result = change(locked.rows[0]?.list ?? []);
  if (!result.ok) return result;
  await tx.update(settings).set({ [field]: result.value, updatedBy: actorId, updatedAt: new Date() }).where(eq(settings.id, 1));
  await tx.insert(auditLog).values({
    actorId,
    action: field === "forbiddenWords" ? "settings.forbidden_words" : "settings.report_emails",
    entityType: "settings",
    entityId: "1",
    diff: { count: result.value.length },
  });
  return result;
}

/** Enregistre la boutique (numéro, moyens de paiement) et garde l'auteur au journal d'audit. */
export async function saveShopSettings(tx: TxClient, actorId: string, values: ShopValues): Promise<void> {
  await tx
    .update(settings)
    .set({ shopWhatsappE164: values.whatsappE164, paymentInstructions: values.paymentInstructions, updatedBy: actorId, updatedAt: new Date() })
    .where(eq(settings.id, 1));
  await tx.insert(auditLog).values({
    actorId,
    action: "settings.shop",
    entityType: "settings",
    entityId: "1",
    // Le texte de paiement peut contenir des numéros de compte : le journal garde seulement qu'il a changé.
    diff: { whatsappE164: values.whatsappE164, paymentInstructionsSet: values.paymentInstructions !== null },
  });
}

export async function saveRuleSettings(tx: TxClient, actorId: string, values: RuleValues): Promise<void> {
  await tx.update(settings).set({ ...values, updatedBy: actorId, updatedAt: new Date() }).where(eq(settings.id, 1));
  await tx.insert(auditLog).values({ actorId, action: "settings.rules", entityType: "settings", entityId: "1", diff: values });
}
