import { describe, expect, it } from "vitest";

import { DEFAULT_RULES, PAYMENT_TEXT_MAX, RULE_FIELDS, validateRules, validateShopForm } from "./shop-settings";

describe("validateShopForm", () => {
  it("accepte un numéro béninois (espaces tolérés) et normalise en E.164", () => {
    const r = validateShopForm({ whatsapp: "01 97 70 40 10", paymentInstructions: "  MTN : 01 97 70 40 10\r\nNom : Mybasketzone  " });
    expect(r).toEqual({ ok: true, values: { whatsappE164: "+2290197704010", paymentInstructions: "MTN : 01 97 70 40 10\nNom : Mybasketzone" } });
  });
  it("numéro vide : WhatsApp désactivé ; texte vide : aucune instruction", () => {
    expect(validateShopForm({ whatsapp: "  ", paymentInstructions: " " })).toEqual({ ok: true, values: { whatsappE164: null, paymentInstructions: null } });
  });
  it("refuse un numéro invalide et un texte trop long", () => {
    const r = validateShopForm({ whatsapp: "12345", paymentInstructions: "x".repeat(PAYMENT_TEXT_MAX + 1) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["paymentInstructions", "whatsapp"]);
  });
});

describe("validateRules", () => {
  it("valeurs par défaut du cahier des charges", () => {
    expect(DEFAULT_RULES).toEqual({ reservationHours: 12, maxReservedPairsPerPhone: 3, maxOrdersPerDevice24h: 3, suspectAfterExpirations: 2, lowStockThreshold: 2 });
    expect(validateRules(DEFAULT_RULES)).toEqual({ ok: true, values: DEFAULT_RULES });
  });
  it("refuse un hors-bornes, un décimal ou un texte", () => {
    expect(validateRules({ ...DEFAULT_RULES, reservationHours: 0 }).ok).toBe(false);
    expect(validateRules({ ...DEFAULT_RULES, reservationHours: 49 }).ok).toBe(false);
    expect(validateRules({ ...DEFAULT_RULES, lowStockThreshold: 0 }).ok).toBe(true);
    expect(validateRules({ ...DEFAULT_RULES, maxOrdersPerDevice24h: 2.5 }).ok).toBe(false);
    expect(validateRules({ ...DEFAULT_RULES, maxReservedPairsPerPhone: "3" }).ok).toBe(false);
    expect(RULE_FIELDS).toHaveLength(5);
  });
});
