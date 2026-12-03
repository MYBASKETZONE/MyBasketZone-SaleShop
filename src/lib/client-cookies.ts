import { createHash, randomBytes, randomUUID } from "node:crypto";

import { cookies } from "next/headers";

/** Panier : jeton anonyme dans un cookie httpOnly (règle 6) ; seul son hash est en base. */
export const CART_COOKIE = "mbz-cart";
/** Appareil : identifiant anonyme (limite de 3 commandes / appareil / 24 h). */
export const DEVICE_COOKIE = "mbz-device";

const ONE_YEAR = 60 * 60 * 24 * 365;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: ONE_YEAR,
};

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Hash du jeton du panier, ou null (pas de cookie, ou cookie mal formé). Lecture seule. */
export async function readCartTokenHash(): Promise<string | null> {
  const token = (await cookies()).get(CART_COOKIE)?.value;
  return token && TOKEN.test(token) ? hashToken(token) : null;
}

/** Crée le cookie du panier. Uniquement depuis une server action ou un route handler. */
export async function createCartToken(): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  (await cookies()).set(CART_COOKIE, token, cookieOptions);
  return hashToken(token);
}

export async function clearCartCookie(): Promise<void> {
  (await cookies()).delete(CART_COOKIE);
}

/** Identifiant d'appareil existant, ou nouveau (créé). Uniquement depuis une server action. */
export async function getOrCreateDeviceId(): Promise<string> {
  const jar = await cookies();
  const existing = jar.get(DEVICE_COOKIE)?.value;
  if (existing && UUID.test(existing)) return existing;
  const id = randomUUID();
  jar.set(DEVICE_COOKIE, id, cookieOptions);
  return id;
}
