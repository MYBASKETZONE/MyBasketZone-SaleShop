import { cacheLife, cacheTag } from "next/cache";

import { getDb } from "@/db/client";
import { settings } from "@/db/schema";
import { isE164 } from "@/lib/rules/whatsapp";

export const SETTINGS_TAG = "settings";

export type ShopInfo = {
  /** Numéro WhatsApp de la boutique (E.164), ou null s'il n'est pas renseigné. */
  whatsappE164: string | null;
  reservationHours: number;
  /** Moyens de paiement (Paramètres), repris dans le message de réponse WhatsApp ; null si non renseignés. */
  paymentInstructions: string | null;
};

/**
 * Informations publiques de la boutique, en cache (étiquette « settings »).
 * Numéro : réglage de la base, à défaut la variable d'environnement SHOP_WHATSAPP_E164 (développement).
 */
export async function getShopInfo(): Promise<ShopInfo> {
  "use cache";
  cacheTag(SETTINGS_TAG);
  cacheLife("hours");

  const [row] = await getDb().select().from(settings).limit(1);
  const candidate = row?.shopWhatsappE164 ?? process.env.SHOP_WHATSAPP_E164 ?? null;
  return {
    whatsappE164: candidate && isE164(candidate) ? candidate : null,
    reservationHours: row?.reservationHours ?? 12,
    paymentInstructions: row?.paymentInstructions ?? null,
  };
}
