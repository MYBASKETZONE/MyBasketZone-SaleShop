import { describe, expect, it } from "vitest";

import { canExchangeStatus, carriedDiscount, promoFollows, diffText, exchangePricing, validateExchange } from "./exchange";

describe("exchangePricing", () => {
  const base = { oldPriceFcfa: 50_000, oldDiscountFcfa: 0, oldCostFcfa: 30_000, newPriceFcfa: 50_000, newCostFcfa: 30_000 };

  it("même prix : seul le stock bouge", () => {
    expect(exchangePricing(base)).toEqual({ paidBeforeFcfa: 50_000, diffFcfa: 0, revenueDeltaFcfa: 0, profitDeltaFcfa: 0 });
  });
  it("modèle plus cher : le client paie l'écart, le chiffre d'affaires monte d'autant", () => {
    const r = exchangePricing({ ...base, newPriceFcfa: 65_000, newCostFcfa: 40_000 });
    expect(r.diffFcfa).toBe(15_000);
    expect(r.revenueDeltaFcfa).toBe(15_000);
    expect(r.profitDeltaFcfa).toBe(5_000); // 15 000 d'écart − 10 000 de revient en plus
  });
  it("modèle moins cher : écart négatif à rembourser", () => {
    const r = exchangePricing({ ...base, newPriceFcfa: 42_000, newCostFcfa: 25_000 });
    expect(r.diffFcfa).toBe(-8_000);
    expect(r.profitDeltaFcfa).toBe(-3_000); // −8 000 d'écart + 5 000 de revient en moins
  });
  it("même prix mais revient différent : le bénéfice bouge, pas le chiffre d'affaires", () => {
    const r = exchangePricing({ ...base, newCostFcfa: 33_000 });
    expect(r).toMatchObject({ revenueDeltaFcfa: 0, profitDeltaFcfa: -3_000 });
  });
  it("la remise suit la paire : même prix, aucun écart", () => {
    const r = exchangePricing({ ...base, oldDiscountFcfa: 5_000, newDiscountFcfa: 5_000 });
    expect(r.paidBeforeFcfa).toBe(45_000);
    expect(r.diffFcfa).toBe(0);
  });
  it("code en pourcentage sur un modèle plus cher : recalculé sur le nouveau prix", () => {
    const promo = { type: "percent" as const, value: 10, productIds: [] };
    const newDiscount = carriedDiscount(promo, 5_000, 65_000, "p2");
    expect(newDiscount).toBe(6_500);
    expect(exchangePricing({ ...base, oldDiscountFcfa: 5_000, newPriceFcfa: 65_000, newDiscountFcfa: newDiscount }).diffFcfa).toBe(13_500); // 58 500 − 45 000
  });
  it("montant fixe : conservé, sans dépasser le prix ; rien sans remise au départ", () => {
    const fixed = { type: "fixed" as const, value: 5_000, productIds: [] };
    expect(carriedDiscount(fixed, 5_000, 65_000, "p2")).toBe(5_000);
    expect(carriedDiscount(fixed, 5_000, 3_000, "p2")).toBe(3_000);
    expect(carriedDiscount(null, 4_000, 65_000, "p2")).toBe(4_000);
    expect(carriedDiscount({ ...fixed, type: "percent", value: 10 }, 0, 65_000, "p2")).toBe(0);
  });
  it("code limité à des produits : suit un modèle visé, ne s'applique pas à un autre", () => {
    const only = { type: "percent" as const, value: 10, productIds: ["p1", "p2"] };
    expect(carriedDiscount(only, 5_000, 65_000, "p2")).toBe(6_500);
    expect(carriedDiscount(only, 5_000, 65_000, "p3")).toBe(0);
    expect(promoFollows(only, "p3")).toBe(false);
    expect(promoFollows({ productIds: [] }, "p3")).toBe(true);
  });
});

describe("diffText", () => {
  it("quatre cas", () => {
    expect(diffText(null).label).toBe("Écart de prix");
    expect(diffText(1_000).label).toBe("Reste à payer");
    expect(diffText(-1_000).label).toBe("À rembourser au client");
    expect(diffText(0).label).toBe("Aucun écart de prix");
  });
});

describe("validateExchange", () => {
  const ok = {
    status: "paid" as const,
    oldItemState: "sold",
    oldItemIsPreorder: false,
    oldSizeId: "a",
    newSizeId: "b",
    newSizeOffered: true,
    newProductVisible: true,
    newAvailable: 1,
  };
  it("accepte un échange normal", () => {
    expect(validateExchange(ok)).toEqual({ ok: true });
  });
  it("seulement après paiement", () => {
    expect(canExchangeStatus("pending_payment")).toBe(false);
    expect(canExchangeStatus("cancelled")).toBe(false);
    expect(canExchangeStatus("delivered")).toBe(true);
    expect(validateExchange({ ...ok, status: "pending_payment" })).toMatchObject({ ok: false });
  });
  it("refuse la même paire, une paire déjà échangée, une précommande, une pointure épuisée ou retirée", () => {
    expect(validateExchange({ ...ok, newSizeId: "a" })).toMatchObject({ ok: false });
    expect(validateExchange({ ...ok, oldItemState: "exchanged" })).toMatchObject({ ok: false });
    expect(validateExchange({ ...ok, oldItemIsPreorder: true, oldSizeId: null })).toMatchObject({ ok: false });
    expect(validateExchange({ ...ok, newAvailable: 0 })).toMatchObject({ ok: false });
    expect(validateExchange({ ...ok, newSizeOffered: false })).toMatchObject({ ok: false });
    expect(validateExchange({ ...ok, newProductVisible: false })).toMatchObject({ ok: false });
  });
});
