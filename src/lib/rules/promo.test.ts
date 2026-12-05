import { describe, expect, it } from "vitest";

import { beninDayStart, evaluatePromo, generatePromoCode, normalizeCode, type PromoCode, type PromoForm, type PromoLine, promoDiscount, promoStatus, validatePromoForm } from "./promo";

const now = new Date("2026-12-04T12:00:00Z");
const code = (o: Partial<PromoCode> = {}): PromoCode => ({ id: "c", code: "ZONE10", type: "percent", value: 10, startsAt: null, endsAt: null, maxUses: 20, uses: 0, isActive: true, oneUsePerPhone: true, allowOnPreorder: false, productIds: [], ...o });
const line = (key: string, price: number, o: Partial<PromoLine> = {}): PromoLine => ({ key, productId: `p-${key}`, priceFcfa: price, preorder: null, ...o });

describe("promoDiscount", () => {
  it("pourcentage arrondi au franc, montant fixe plafonné au prix", () => {
    expect(promoDiscount(code({ value: 10 }), 65_000)).toBe(6_500);
    expect(promoDiscount(code({ value: 15 }), 33_333)).toBe(5_000);
    expect(promoDiscount(code({ type: "fixed", value: 5_000 }), 65_000)).toBe(5_000);
    expect(promoDiscount(code({ type: "fixed", value: 90_000 }), 65_000)).toBe(65_000);
  });
});

describe("promoStatus", () => {
  it("désactivé, épuisé, programmé, expiré, actif", () => {
    expect(promoStatus(code({ isActive: false }), now)).toBe("stopped");
    expect(promoStatus(code({ uses: 20 }), now)).toBe("exhausted");
    expect(promoStatus(code({ startsAt: new Date("2026-12-05T00:00:00Z") }), now)).toBe("scheduled");
    expect(promoStatus(code({ endsAt: now }), now)).toBe("expired");
    expect(promoStatus(code({ maxUses: null, uses: 999 }), now)).toBe("active");
  });
});

describe("evaluatePromo", () => {
  it("une seule paire remisée : la plus avantageuse, sauf choix du client", () => {
    const lines = [line("a", 50_000), line("b", 80_000)];
    expect(evaluatePromo(code(), lines, now)).toMatchObject({ ok: true, targetKey: "b", discountFcfa: 8_000 });
    expect(evaluatePromo(code(), lines, now, "a")).toMatchObject({ ok: true, targetKey: "a", discountFcfa: 5_000 });
    expect(evaluatePromo(code(), lines, now, "disparue")).toMatchObject({ targetKey: "b" });
  });
  it("produits concernés seulement", () => {
    const lines = [line("a", 50_000), line("b", 80_000)];
    expect(evaluatePromo(code({ productIds: ["p-a"] }), lines, now, "b")).toMatchObject({ ok: true, targetKey: "a" });
    expect(evaluatePromo(code({ productIds: ["autre"] }), lines, now)).toEqual({ ok: false, reason: "no_eligible_pair" });
  });
  it("précommande : il faut l'autorisation du code ET de la campagne", () => {
    const pre = (allows: boolean) => [line("a", 50_000, { preorder: { campaignAllowsPromo: allows } })];
    expect(evaluatePromo(code(), pre(true), now)).toEqual({ ok: false, reason: "preorder_forbidden" });
    expect(evaluatePromo(code({ allowOnPreorder: true }), pre(false), now)).toEqual({ ok: false, reason: "preorder_forbidden" });
    expect(evaluatePromo(code({ allowOnPreorder: true }), pre(true), now)).toMatchObject({ ok: true, discountFcfa: 5_000 });
  });
  it("code inconnu ou non actif", () => {
    expect(evaluatePromo(null, [line("a", 1000)], now)).toEqual({ ok: false, reason: "unknown" });
    expect(evaluatePromo(code({ isActive: false }), [line("a", 1000)], now)).toEqual({ ok: false, reason: "stopped" });
    expect(evaluatePromo(code({ uses: 20 }), [line("a", 1000)], now)).toEqual({ ok: false, reason: "exhausted" });
  });
});

describe("formulaire de création", () => {
  const form: PromoForm = { code: " zone 10 ", type: "percent", valueText: "10", startDay: "2026-12-05", endDay: "2026-12-06", maxText: "20", productIds: [], allowOnPreorder: false, oneUsePerPhone: true };
  it("normalise le code et inclut le dernier jour (heure du Bénin)", () => {
    const r = validatePromoForm(form);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.values.code).toBe("ZONE10");
    expect(r.values.startsAt?.toISOString()).toBe("2026-12-04T23:00:00.000Z");
    expect(r.values.endsAt?.toISOString()).toBe("2026-12-06T23:00:00.000Z");
  });
  it("refuse les valeurs hors bornes et les dates impossibles", () => {
    expect(validatePromoForm({ ...form, valueText: "91" }).ok).toBe(false);
    expect(validatePromoForm({ ...form, type: "fixed", valueText: "100" }).ok).toBe(false);
    expect(validatePromoForm({ ...form, endDay: "2026-12-04" }).ok).toBe(false);
    expect(validatePromoForm({ ...form, startDay: "2026-02-30" }).ok).toBe(false);
    expect(validatePromoForm({ ...form, maxText: "0" }).ok).toBe(false);
    expect(validatePromoForm({ ...form, code: "a" }).ok).toBe(false);
    expect(beninDayStart("x")).toBeNull();
  });
  it("code aléatoire sans caractères ambigus", () => {
    for (let i = 0; i < 30; i++) expect(generatePromoCode()).toMatch(/^MBZ[A-HJ-NP-Z2-9]{5}$/);
    expect(normalizeCode("Été-2026 !")).toBe("ETE2026");
  });
});
