import { formatFcfa } from "./money";

export type PushPayload = {
  title: string;
  body: string;
  /** Une notification de même `tag` remplace la précédente (pas de pile de doublons). */
  tag: string;
  /** Adresse ouverte au clic (chemin du back-office). */
  url: string;
};

/**
 * Nouvelle commande. Rien de personnel : ni nom, ni numéro (l'écran de verrouillage d'un téléphone
 * partagé les montrerait). La référence suffit à retrouver la commande.
 */
export function newOrderPayload(o: { reference: string; pairs: number; totalFcfa: number; orderId: string }): PushPayload {
  return {
    title: "Nouvelle commande",
    body: `${o.reference} · ${o.pairs} ${o.pairs > 1 ? "paires" : "paire"} · ${formatFcfa(o.totalFcfa)}`,
    tag: `order-${o.orderId}`,
    url: `/admin/orders?c=${o.orderId}`,
  };
}

export const TEST_PAYLOAD: PushPayload = {
  title: "Notifications activées",
  body: "Vous recevrez une alerte à chaque nouvelle commande.",
  tag: "test",
  url: "/admin/orders",
};

export type SubscriptionInput = { endpoint: string; p256dh: string; auth: string };

const B64URL = /^[A-Za-z0-9_-]+={0,2}$/;

/**
 * Abonnement reçu du navigateur (non fiable) : adresse HTTPS d'un service de notification, clés en
 * base64url de la bonne taille (clé publique P-256 = 65 octets, secret d'authentification = 16 octets).
 */
export function parseSubscription(input: unknown): SubscriptionInput | null {
  if (typeof input !== "object" || input === null) return null;
  const { endpoint, keys } = input as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof endpoint !== "string" || endpoint.length > 1000) return null;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const p256dh = keys?.p256dh;
  const auth = keys?.auth;
  if (typeof p256dh !== "string" || typeof auth !== "string") return null;
  if (!B64URL.test(p256dh) || !B64URL.test(auth)) return null;
  const bytes = (s: string) => Math.floor((s.replace(/=+$/, "").length * 3) / 4);
  if (bytes(p256dh) !== 65 || bytes(auth) !== 16) return null;
  return { endpoint, p256dh, auth };
}

/** 404 et 410 : l'abonnement n'existe plus chez le service de notification, on l'oublie. */
export function isSubscriptionGone(statusCode: number | undefined): boolean {
  return statusCode === 404 || statusCode === 410;
}
