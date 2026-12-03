import { describe, expect, it } from "vitest";

import { formatFcfa } from "./money";
import { isSubscriptionGone, newOrderPayload, parseSubscription } from "./push";

const key65 = "BEl62iUYgUivxIkv69yViEuiBIa-Zh0UQkGwhSTPJRmFkmCzspuCc7m5hHaE9YA6qIxMwUhBBvRInlRskAAD7IU";
const auth16 = "tBHItJI5svbpez7KI4CCXg";

describe("newOrderPayload", () => {
  it("référence, nombre de paires et montant, sans donnée personnelle", () => {
    const p = newOrderPayload({ reference: "MBZ-4821", pairs: 2, totalFcfa: 115_000, orderId: "abc" });
    expect(p.body).toBe(`MBZ-4821 · 2 paires · ${formatFcfa(115_000)}`);
    expect(p).toMatchObject({ title: "Nouvelle commande", tag: "order-abc", url: "/admin/orders?c=abc" });
  });
  it("accord au singulier", () => {
    expect(newOrderPayload({ reference: "R", pairs: 1, totalFcfa: 5000, orderId: "x" }).body).toContain("1 paire ·");
  });
});

describe("parseSubscription", () => {
  const good = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: key65, auth: auth16 } };
  it("accepte un abonnement valide", () => {
    expect(parseSubscription(good)).toEqual({ endpoint: good.endpoint, p256dh: key65, auth: auth16 });
  });
  it("refuse HTTP, adresse invalide, clés manquantes, mal formées ou de mauvaise taille", () => {
    expect(parseSubscription({ ...good, endpoint: "http://fcm.googleapis.com/x" })).toBeNull();
    expect(parseSubscription({ ...good, endpoint: "pas une adresse" })).toBeNull();
    expect(parseSubscription({ endpoint: good.endpoint })).toBeNull();
    expect(parseSubscription({ ...good, keys: { p256dh: "***", auth: auth16 } })).toBeNull();
    expect(parseSubscription({ ...good, keys: { p256dh: "abcd", auth: auth16 } })).toBeNull();
    expect(parseSubscription({ ...good, keys: { p256dh: key65, auth: "abcd" } })).toBeNull();
    expect(parseSubscription(null)).toBeNull();
    expect(parseSubscription("x")).toBeNull();
  });
});

describe("isSubscriptionGone", () => {
  it("404 et 410 seulement", () => {
    expect(isSubscriptionGone(410)).toBe(true);
    expect(isSubscriptionGone(404)).toBe(true);
    expect(isSubscriptionGone(500)).toBe(false);
    expect(isSubscriptionGone(undefined)).toBe(false);
  });
});
