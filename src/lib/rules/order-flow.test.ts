import { describe, expect, it } from "vitest";

import { availableActions, marginPercent, refundLedger, replyMessage, saleLedger, validateCancellation } from "./order-flow";

describe("saleLedger", () => {
  it("chiffre d'affaires = prix − remises ; bénéfice = chiffre d'affaires − prix de revient", () => {
    expect(
      saleLedger([
        { unitPriceFcfa: 65_000, discountFcfa: 0, unitCostFcfa: 44_000 },
        { unitPriceFcfa: 68_000, discountFcfa: 6_800, unitCostFcfa: 50_000 },
      ]),
    ).toEqual({ revenueDeltaFcfa: 126_200, profitDeltaFcfa: 32_200 });
  });
});

describe("refundLedger (CdC §6.6)", () => {
  it("paire récupérée : 50 000 vendue, 30 000 achetée, remboursée en totalité → bénéfice revient à 0", () => {
    const sale = saleLedger([{ unitPriceFcfa: 50_000, discountFcfa: 0, unitCostFcfa: 30_000 }]);
    const refund = refundLedger(50_000, [30_000]);
    expect(sale.profitDeltaFcfa + refund.profitDeltaFcfa).toBe(0);
    expect(sale.revenueDeltaFcfa + refund.revenueDeltaFcfa).toBe(0);
  });
  it("paire non récupérée : perte du prix d'achat", () => {
    const sale = saleLedger([{ unitPriceFcfa: 50_000, discountFcfa: 0, unitCostFcfa: 30_000 }]);
    const refund = refundLedger(50_000, []);
    expect(sale.profitDeltaFcfa + refund.profitDeltaFcfa).toBe(-30_000);
  });
  it("remboursement partiel", () => {
    expect(refundLedger(10_000, [])).toEqual({ revenueDeltaFcfa: -10_000, profitDeltaFcfa: -10_000 });
  });
});

describe("validateCancellation", () => {
  const base = { status: "paid" as const, totalPaidFcfa: 65_000, refundFcfa: 65_000, reason: "customer", note: "" };
  it("accepte un remboursement de 0 au total payé", () => {
    expect(validateCancellation(base)).toEqual({ ok: true });
    expect(validateCancellation({ ...base, refundFcfa: 0 })).toEqual({ ok: true });
  });
  it("refuse avant paiement, au-delà du total, non entier, motif manquant", () => {
    expect(validateCancellation({ ...base, status: "pending_payment" })).toMatchObject({ ok: false });
    expect(validateCancellation({ ...base, refundFcfa: 65_001 })).toMatchObject({ ok: false });
    expect(validateCancellation({ ...base, refundFcfa: -1 })).toMatchObject({ ok: false });
    expect(validateCancellation({ ...base, refundFcfa: 10.5 })).toMatchObject({ ok: false });
    expect(validateCancellation({ ...base, reason: "" })).toMatchObject({ ok: false });
    expect(validateCancellation({ ...base, reason: "other" })).toMatchObject({ ok: false });
    expect(validateCancellation({ ...base, reason: "other", note: "Doublon" })).toEqual({ ok: true });
  });
});

describe("availableActions", () => {
  it("suit le statut", () => {
    expect(availableActions("pending_payment")).toMatchObject({ pay: true, verifyContact: true, release: true, cancel: false });
    expect(availableActions("paid")).toMatchObject({ pay: false, handOver: true, cancel: true });
    expect(availableActions("handed_to_courier")).toMatchObject({ deliver: true, handOver: false });
    expect(availableActions("delivered")).toMatchObject({ cancel: true, deliver: false });
    expect(availableActions("interrupted")).toMatchObject({ pay: true, release: false });
    expect(availableActions("cancelled")).toMatchObject({ pay: false, cancel: false });
  });
});

describe("marginPercent / replyMessage", () => {
  it("marge arrondie", () => {
    expect(marginPercent(126_200, 88_000)).toBe(30);
    expect(marginPercent(0, 10)).toBe(0);
  });
  it("le message contient le montant officiel, l'heure et le lien", () => {
    const m = replyMessage({ firstName: "Fifamè", reference: "MBZ-4821", totalFcfa: 126_200, discountLabel: "remise NOEL10 incluse", expiresAtLabel: "21:14", trackingUrl: "https://x/suivi/abc" });
    expect(m).toContain("Bonjour Fifamè");
    expect(m).toContain("126 200 FCFA (remise NOEL10 incluse)");
    expect(m).toContain("jusqu’à 21:14");
    expect(m).toContain("https://x/suivi/abc");
    expect(m).toContain("[à compléter dans Paramètres]");
  });
});

describe("actions d'une précommande", () => {
  it("payée → fournisseur → arrivée → livreur, jamais de raccourci", () => {
    expect(availableActions("paid", true)).toMatchObject({ orderFromSupplier: true, handOver: false, markArrived: false, cancel: true, exchange: false });
    expect(availableActions("ordered_from_supplier", true)).toMatchObject({ orderFromSupplier: false, markArrived: true, handOver: false, cancel: true });
    expect(availableActions("arrived", true)).toMatchObject({ markArrived: false, handOver: true, cancel: true });
    expect(availableActions("handed_to_courier", true)).toMatchObject({ deliver: true });
  });
  it("une vente en stock n'a pas d'étape fournisseur et peut s'échanger", () => {
    expect(availableActions("paid")).toMatchObject({ orderFromSupplier: false, markArrived: false, handOver: true, exchange: true });
  });
  it("l'annulation après paiement couvre aussi les nouveaux statuts", () => {
    for (const status of ["ordered_from_supplier", "arrived"] as const) {
      expect(validateCancellation({ status, totalPaidFcfa: 1000, refundFcfa: 0, reason: "customer", note: "" })).toEqual({ ok: true });
    }
  });
});

describe("message de réponse d'une précommande", () => {
  it("salue la campagne et annonce la suite", () => {
    const m = replyMessage({ firstName: "Afi", reference: "MBZ-1", totalFcfa: 43_000, expiresAtLabel: "18:00", trackingUrl: "https://x.test/s", preorder: { campaignName: "Drop janvier", endsLabel: "14 déc. 2026" } });
    expect(m).toContain("merci pour votre précommande MBZ-1 (Drop janvier)");
    expect(m).toContain("après la fin de la campagne (14 déc. 2026)");
    expect(replyMessage({ firstName: "Afi", reference: "MBZ-1", totalFcfa: 1000, expiresAtLabel: "18:00", trackingUrl: "u" })).not.toContain("fournisseur");
  });
});
