import { sendNotification, setVapidDetails } from "web-push";

import { getDb } from "@/db/client";
import { listOrderRecipients, removeSubscriptionByEndpoint } from "@/db/queries/push";
import { isSubscriptionGone, newOrderPayload, type PushPayload, type SubscriptionInput } from "@/lib/rules/push";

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
export async function sendPush(subs: readonly SubscriptionInput[], payload: PushPayload): Promise<SendReport> {
  const report: SendReport = { sent: 0, removed: 0, failed: 0 };
  if (subs.length === 0 || !configure()) return report;
  const body = JSON.stringify(payload);
  await Promise.allSettled(
    subs.map(async (s) => {
      try {
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, {
          TTL: 60 * 60, // une alerte de commande n'a plus d'intérêt après une heure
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
    await sendPush(await listOrderRecipients(getDb()), newOrderPayload(order));
  } catch {
    // Au mieux : la commande est déjà enregistrée.
  }
}
