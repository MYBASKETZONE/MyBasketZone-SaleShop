import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { send, remove, recipients } = vi.hoisted(() => ({
  send: vi.fn(),
  remove: vi.fn(async () => {}),
  recipients: vi.fn(),
}));
vi.mock("web-push", () => ({ setVapidDetails: vi.fn(), sendNotification: (...a: unknown[]) => send(...a) }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/db/queries/push", () => ({ removeSubscriptionByEndpoint: remove, listAlertRecipients: recipients }));

import { notifyLowStock, notifyNewOrder, sendPush } from "./push";

const sub = (n: number) => ({ endpoint: `https://push.example/${n}`, p256dh: "k", auth: "a" });
const payload = { title: "t", body: "b", tag: "x", url: "/admin/orders" };

describe("sendPush", () => {
  beforeEach(() => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
    send.mockReset();
    remove.mockClear();
    recipients.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("envoie à chaque appareil avec une durée de vie courte", async () => {
    send.mockResolvedValue({});
    expect(await sendPush([sub(1), sub(2)], payload)).toEqual({ sent: 2, removed: 0, failed: 0 });
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][2]).toMatchObject({ TTL: 3600, urgency: "high" });
    expect(JSON.parse(send.mock.calls[0][1])).toEqual(payload);
  });
  it("oublie un abonnement disparu (410) et compte les autres échecs sans lever d'erreur", async () => {
    send.mockRejectedValueOnce({ statusCode: 410 }).mockRejectedValueOnce({ statusCode: 500 }).mockResolvedValueOnce({});
    expect(await sendPush([sub(1), sub(2), sub(3)], payload)).toEqual({ sent: 1, removed: 1, failed: 1 });
    expect(remove).toHaveBeenCalledWith({}, "https://push.example/1");
  });
  it("sans clés VAPID, n'envoie rien", async () => {
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    expect(await sendPush([sub(1)], payload)).toEqual({ sent: 0, removed: 0, failed: 0 });
    expect(send).not.toHaveBeenCalled();
  });
  it("notifyNewOrder ne lève jamais d'erreur, même si la base ou l'envoi échoue", async () => {
    recipients.mockRejectedValue(new Error("base indisponible"));
    await expect(notifyNewOrder({ reference: "MBZ-1", pairs: 1, totalFcfa: 5000, orderId: "o" })).resolves.toBeUndefined();
    recipients.mockResolvedValue([sub(1)]);
    send.mockResolvedValue({});
    await notifyNewOrder({ reference: "MBZ-1", pairs: 2, totalFcfa: 5000, orderId: "o" });
    expect(JSON.parse(send.mock.calls[0][1]).body).toContain("MBZ-1 · 2 paires");
  });
  it("notifyLowStock : rien sans alerte ; sinon aux appareils abonnés au stock, gardée 24 h", async () => {
    await notifyLowStock([]);
    await notifyLowStock(undefined);
    expect(recipients).not.toHaveBeenCalled();
    recipients.mockResolvedValue([sub(1)]);
    send.mockResolvedValue({});
    await notifyLowStock([{ sizeId: "a", productName: "Campus", sizeX10: 380, before: 3, after: 2 }]);
    expect(recipients).toHaveBeenCalledWith({}, "stock");
    expect(send.mock.calls[0][2]).toMatchObject({ TTL: 86_400 });
  });
});
