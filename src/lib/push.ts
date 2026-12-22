import { sendNotification, setVapidDetails } from "web-push";

import { getDb } from "@/db/client";
import { listAlertRecipients, removeSubscriptionByEndpoint } from "@/db/queries/push";
import { isSubscriptionGone, newOrderPayload, type PushPayload, stockPayload, type SubscriptionInput } from "@/lib/rules/push";
import type { StockDrop } from "@/lib/rules/stock-alerts";

/** Clé publique VAPID : donnée au navigateur pour s'abonner (jamais la clé privée). */
export function getVapidPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY || null;
}

function configure(): boolean {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return false;
  setVapidDetails(process.env.VAPID_SUBJECT || "https://mybasketzone.com", publicKey, privateKey);
  return true;
}

export type SendReport = { sent: number; removed: number; failed: number };

/**
 * Envoie une notification à ces appareils. Au mieux : une erreur d'envoi ne doit jamais empêcher
 * l'action qui l'a déclenchée (une commande reste enregistrée même si l'alerte échoue).
 * Un abonnement disparu chez le service de notification (404, 410) est oublié.
 */
export async function sendPush(subs: readonly SubscriptionInput[], payload: PushPayload, ttlSeconds = 3600): Promise<SendReport> {
  const report: SendReport = { sent: 0, removed: 0, failed: 0 };
  if (subs.length === 0 || !configure()) return report;
  const body = JSON.stringify(payload);
  await Promise.allSettled(
    subs.map(async (s) => {
      try {
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, {
          TTL: ttlSeconds, // au-delà, le service de notification abandonne (téléphone éteint ou hors réseau)
          urgency: "high",
          timeout: 8000,
        });
        report.sent++;
      } catch (error) {
        if (isSubscriptionGone((error as { statusCode?: number }).statusCode)) {
          await removeSubscriptionByEndpoint(getDb(), s.endpoint).catch(() => {});
          report.removed++;
        } else {
          report.failed++;
        }
      }
    }),
  );
  return report;
}

/** Alerte « nouvelle commande » à tout le personnel qui traite les commandes. */
export async function notifyNewOrder(order: { reference: string; pairs: number; totalFcfa: number; orderId: string }): Promise<void> {
  try {
    // 12 h : un téléphone hors réseau doit encore recevoir l'alerte tant que la réservation court.
    await sendPush(await listAlertRecipients(getDb(), "orders"), newOrderPayload(order), 12 * 3600);
  } catch {
    // Au mieux : la commande est déjà enregistrée.
  }
}

/** Alerte « stock bas » (ou rupture) pour les pointures relevées par `watchStock`. */
export async function notifyLowStock(alerts: readonly StockDrop[] | undefined): Promise<void> {
  if (!alerts?.length) return;
  try {
    await sendPush(await listAlertRecipients(getDb(), "stock"), stockPayload(alerts), 24 * 3600);
  } catch {
    // Au mieux : l'écran Stock reste la référence.
  }
}
