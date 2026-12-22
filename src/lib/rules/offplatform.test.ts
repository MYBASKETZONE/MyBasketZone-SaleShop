import { describe, expect, it } from "vitest";

import { correctionLedger, offplatformLedger, parseFcfa, priceHint, shortName, validateCorrection, validateSale, validateVoidNote, voidLedger } from "./offplatform";

const SIZE = "3f6c1b8e-1111-4222-8333-444455556666";
const sale = (over: Partial<Parameters<typeof validateSale>[0]> = {}) => ({ channel: "whatsapp", productSizeId: SIZE, priceText: "65 000", phone: "+229 01 96 22 41 08", fees: [], ...over });

describe("parseFcfa", () => {
  it("entiers, avec ou sans espaces et FCFA", () => {
    expect(parseFcfa("65000")).toBe(65000);
    expect(parseFcfa("65\u00a0000 FCFA")).toBe(65000);
  });
  it("refuse vide, décimal, négatif, texte, trop grand", () => {
    for (const bad of ["", "12,5", "-5", "abc", "1000000000"]) expect(parseFcfa(bad)).toBeNull();
  });
});

describe("offplatformLedger", () => {
  it("les frais ne réduisent que le bénéfice", () => {
    expect(offplatformLedger({ pricePaidFcfa: 65_000, unitCostFcfa: 42_500, feesFcfa: 0 })).toEqual({ revenueDeltaFcfa: 65_000, profitDeltaFcfa: 22_500 });
    expect(offplatformLedger({ pricePaidFcfa: 65_000, unitCostFcfa: 42_500, feesFcfa: 2_000 })).toEqual({ revenueDeltaFcfa: 65_000, profitDeltaFcfa: 20_500 });
  });
  it("une vente sous le revient donne un bénéfice négatif", () => {
    expect(offplatformLedger({ pricePaidFcfa: 30_000, unitCostFcfa: 42_500, feesFcfa: 0 }).profitDeltaFcfa).toBe(-12_500);
  });
});

describe("correctionLedger", () => {
  it("CA et bénéfice, ou bénéfice seulement ; le signe suit le sens", () => {
    expect(correctionLedger({ sign: "minus", amountFcfa: 60_000, scope: "both" })).toEqual({ revenueDeltaFcfa: -60_000, profitDeltaFcfa: -60_000 });
    expect(correctionLedger({ sign: "minus", amountFcfa: 12_000, scope: "profit" })).toEqual({ revenueDeltaFcfa: 0, profitDeltaFcfa: -12_000 });
    expect(correctionLedger({ sign: "plus", amountFcfa: 5_000, scope: "both" })).toEqual({ revenueDeltaFcfa: 5_000, profitDeltaFcfa: 5_000 });
  });
});

describe("validateSale", () => {
  it("valide et normalise le numéro", () => {
    const r = validateSale(sale({ fees: [{ label: " Livraison offerte ", amountText: "1 500" }, { label: "", amountText: "" }] }));
    expect(r).toEqual({ ok: true, values: { channel: "whatsapp", productSizeId: SIZE, pricePaidFcfa: 65_000, phoneE164: "+2290196224108", fees: [{ label: "Livraison offerte", amountFcfa: 1_500 }] } });
  });
  it("signale chaque champ invalide", () => {
    const r = validateSale(sale({ channel: "tiktok", productSizeId: null, priceText: "0", phone: "12", fees: [{ label: "", amountText: "500" }] }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["channel", "fees", "phone", "price", "productSizeId"]);
  });
  it("limite le nombre de frais", () => {
    const fees = Array.from({ length: 6 }, () => ({ label: "x", amountText: "1" }));
    expect(validateSale(sale({ fees })).ok).toBe(false);
  });
});

describe("validateCorrection", () => {
  it("exige un montant et un motif", () => {
    expect(validateCorrection({ sign: "minus", scope: "profit", amountText: "12000", note: "  Transport lot 12  " })).toEqual({ ok: true, values: { sign: "minus", scope: "profit", amountFcfa: 12_000, note: "Transport lot 12" } });
    const r = validateCorrection({ sign: "minus", scope: "both", amountText: "", note: " " });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["amount", "note"]);
  });
});

describe("shortName et priceHint", () => {
  it("abrège le nom", () => {
    expect(shortName("Ruth Akpo")).toBe("Ruth A.");
    expect(shortName("Carine")).toBe("Carine");
  });
  it("compare au prix du catalogue", () => {
    expect(priceHint(65_000, 65_000)).toBe("Prix catalogue proposé.");
    expect(priceHint(60_000, 65_000)).toBe("5\u00a0000\u00a0FCFA sous le prix catalogue.");
    expect(priceHint(70_000, 65_000)).toBe("5\u00a0000\u00a0FCFA au-dessus du prix catalogue.");
  });
});

describe("annulation d'une vente", () => {
  it("exige un motif de 300 caractères au plus", () => {
    expect(validateVoidNote("  Mauvaise pointure  ")).toEqual({ ok: true, note: "Mauvaise pointure" });
    expect(validateVoidNote("  ").ok).toBe(false);
    expect(validateVoidNote("x".repeat(301)).ok).toBe(false);
  });
  it("l'écriture inverse annule exactement le CA et le bénéfice d'origine", () => {
    const original = offplatformLedger({ pricePaidFcfa: 65_000, unitCostFcfa: 42_500, feesFcfa: 0 });
    const inverse = voidLedger(original);
    expect(inverse).toEqual({ revenueDeltaFcfa: -65_000, profitDeltaFcfa: -22_500 });
    expect(original.revenueDeltaFcfa + inverse.revenueDeltaFcfa).toBe(0);
    expect(original.profitDeltaFcfa + inverse.profitDeltaFcfa).toBe(0);
  });
});
