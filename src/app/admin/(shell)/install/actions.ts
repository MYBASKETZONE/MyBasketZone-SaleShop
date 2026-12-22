"use server";

import { headers } from "next/headers";

import { getDb } from "@/db/client";
import { type DeviceAlerts, getDeviceAlerts, listUserSubscriptions, removeSubscription, saveSubscription, setDeviceAlert } from "@/db/queries/push";
import { sendPush } from "@/lib/push";
import { parseSubscription, TEST_PAYLOAD } from "@/lib/rules/push";
import { requireStaff } from "@/lib/staff-session";

export type PushResult = { ok: true } | { ok: false; message: string };

/** Réglages de CET appareil, ou null s'il n'est pas abonné (le navigateur donne l'adresse de son abonnement). */
export async function deviceAlertsAction(endpoint: unknown): Promise<DeviceAlerts | null> {
  const session = await requireStaff();
  return typeof endpoint === "string" ? getDeviceAlerts(getDb(), session.user.id, endpoint) : null;
}

export async function setAlertAction(endpoint: unknown, kind: unknown, on: unknown): Promise<PushResult> {
  const session = await requireStaff();
  if (typeof endpoint !== "string" || (kind !== "orders" && kind !== "stock") || typeof on !== "boolean") return { ok: false, message: "Données invalides." };
  await setDeviceAlert(getDb(), session.user.id, endpoint, kind, on);
  return { ok: true };
}

export async function subscribePushAction(input: unknown): Promise<PushResult> {
  const session = await requireStaff();
  const sub = parseSubscription(input);
  if (!sub) return { ok: false, message: "Cet abonnement n’est pas valide. Réessayez." };
  const userAgent = (await headers()).get("user-agent")?.slice(0, 200) ?? null;
  await saveSubscription(getDb(), session.user.id, sub, userAgent);
  return { ok: true };
}

export async function unsubscribePushAction(endpoint: unknown): Promise<PushResult> {
  const session = await requireStaff();
  if (typeof endpoint !== "string") return { ok: false, message: "Données invalides." };
  await removeSubscription(getDb(), session.user.id, endpoint);
  return { ok: true };
}

/** Notification d'essai vers les appareils de ce compte seulement. */
export async function sendTestPushAction(): Promise<PushResult & { sent?: number }> {
  const session = await requireStaff();
  const subs = await listUserSubscriptions(getDb(), session.user.id);
  if (subs.length === 0) return { ok: false, message: "Aucun appareil n’est abonné." };
  const report = await sendPush(subs, TEST_PAYLOAD);
  if (report.sent === 0) return { ok: false, message: "L’envoi a échoué. Désactivez puis réactivez les notifications sur cet appareil." };
  return { ok: true, sent: report.sent };
}
