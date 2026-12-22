import { describe, expect, it } from "vitest";

import {
  arrivalGap,
  buyList,
  campaignPhase,
  campaignUnitCost,
  canReserve,
  countdownLabel,
  takenPercent,
  type CampaignDraft,
  PREORDER_GRACE_HOURS,
  quotaRemaining,
  reservationExpiry,
  validateCampaignDraft,
} from "./preorder";

const d = (s: string) => new Date(s);
const campaign = { status: "active" as const, startsAt: d("2026-12-10T08:00:00Z"), endsAt: d("2026-12-14T20:00:00Z") };

describe("campaignPhase", () => {
  it("suit le calendrier : à venir, en cours, délai de grâce, terminée", () => {
    expect(campaignPhase(campaign, d("2026-12-10T07:59:59Z"))).toBe("upcoming");
    expect(campaignPhase(campaign, d("2026-12-10T08:00:00Z"))).toBe("open");
    expect(campaignPhase(campaign, d("2026-12-14T19:59:59Z"))).toBe("open");
    expect(campaignPhase(campaign, d("2026-12-14T20:00:00Z"))).toBe("grace");
    expect(campaignPhase(campaign, d("2026-12-15T07:59:59Z"))).toBe("grace");
    expect(campaignPhase(campaign, d("2026-12-15T08:00:00Z"))).toBe("ended");
    expect(PREORDER_GRACE_HOURS).toBe(12);
  });
  it("brouillon et clôturée priment sur les dates", () => {
    expect(campaignPhase({ ...campaign, status: "draft" }, d("2026-12-12T00:00:00Z"))).toBe("draft");
    expect(campaignPhase({ ...campaign, status: "closed" }, d("2026-12-12T00:00:00Z"))).toBe("closed");
  });
  it("seule la phase « en cours » accepte une réservation", () => {
    expect(["draft", "upcoming", "open", "grace", "ended", "closed"].filter((p) => canReserve(p as never))).toEqual(["open"]);
  });
});

describe("reservationExpiry", () => {
  it("12 h normalement", () => {
    expect(reservationExpiry(d("2026-12-11T10:00:00Z"), 12, campaign.endsAt).toISOString()).toBe("2026-12-11T22:00:00.000Z");
  });
  it("jamais au-delà de la fin de campagne + 12 h", () => {
    expect(reservationExpiry(d("2026-12-14T19:00:00Z"), 12, campaign.endsAt).toISOString()).toBe("2026-12-15T07:00:00.000Z");
    expect(reservationExpiry(d("2026-12-14T19:59:00Z"), 24, campaign.endsAt).toISOString()).toBe("2026-12-15T08:00:00.000Z");
  });
});

describe("quotaRemaining", () => {
  it("quota − réservées − payées, jamais négatif", () => {
    expect(quotaRemaining({ quota: 10, reserved: 3, paid: 4 })).toBe(3);
    expect(quotaRemaining({ quota: 2, reserved: 2, paid: 1 })).toBe(0);
  });
});

describe("validateCampaignDraft", () => {
  const ok: CampaignDraft = {
    name: "Drop janvier",
    startsAt: d("2026-12-10T08:00:00Z"),
    endsAt: d("2026-12-14T20:00:00Z"),
    terms: "",
    fees: [{ label: "Transport", amountFcfa: 3000 }],
    allowPromo: false,
    newModels: [],
    products: [{ productId: "p1", priceFcfa: 95_000, purchasePriceFcfa: 60_000, quotas: [{ sizeX10: 420, quota: 4 }, { sizeX10: 425, quota: 2 }] }],
  };
  it("accepte une campagne complète", () => {
    expect(validateCampaignDraft(ok)).toEqual([]);
  });
  it("signale chaque manque", () => {
    expect(validateCampaignDraft({ ...ok, name: " ", startsAt: null })).toEqual(["name_required", "dates_required"]);
    expect(validateCampaignDraft({ ...ok, endsAt: ok.startsAt })).toEqual(["dates_order"]);
    expect(validateCampaignDraft({ ...ok, products: [] })).toEqual(["no_product"]);
    const p = ok.products[0];
    expect(validateCampaignDraft({ ...ok, products: [p, p] })).toContain("product_duplicate");
    expect(validateCampaignDraft({ ...ok, products: [{ ...p, priceFcfa: 0 }] })).toEqual(["price_invalid"]);
    expect(validateCampaignDraft({ ...ok, products: [{ ...p, purchasePriceFcfa: -1 }] })).toEqual(["purchase_invalid"]);
    expect(validateCampaignDraft({ ...ok, products: [{ ...p, quotas: [] }] })).toEqual(["no_size"]);
    expect(validateCampaignDraft({ ...ok, products: [{ ...p, quotas: [{ sizeX10: 421, quota: 1 }] }] })).toEqual(["size_invalid"]);
    expect(validateCampaignDraft({ ...ok, products: [{ ...p, quotas: [{ sizeX10: 420, quota: 1 }, { sizeX10: 420, quota: 2 }] }] })).toEqual(["size_duplicate"]);
    expect(validateCampaignDraft({ ...ok, products: [{ ...p, quotas: [{ sizeX10: 420, quota: 0 }] }] })).toEqual(["quota_invalid"]);
  });
});

describe("frais et nouveaux modèles", () => {
  const base: CampaignDraft = {
    name: "Drop",
    startsAt: d("2026-12-10T08:00:00Z"),
    endsAt: d("2026-12-14T20:00:00Z"),
    terms: "",
    fees: [],
    allowPromo: false,
    newModels: [{ key: "a", name: "1906R Silver", brandId: "b", categoryId: "c", salePriceFcfa: 90_000, purchasePriceFcfa: 55_000 }],
    products: [{ productId: "new:a", priceFcfa: 80_000, purchasePriceFcfa: 55_000, quotas: [{ sizeX10: 420, quota: 3 }] }],
  };
  it("accepte un nouveau modèle avec catégorie", () => {
    expect(validateCampaignDraft(base)).toEqual([]);
  });
  it("exige une catégorie, une marque, un nom et des prix pour un nouveau modèle", () => {
    const bad = (over: Partial<CampaignDraft["newModels"][number]>) => validateCampaignDraft({ ...base, newModels: [{ ...base.newModels[0], ...over }] });
    expect(bad({ categoryId: "" })).toEqual(["new_model_invalid"]);
    expect(bad({ brandId: "" })).toEqual(["new_model_invalid"]);
    expect(bad({ name: " " })).toEqual(["new_model_invalid"]);
    expect(bad({ salePriceFcfa: 0 })).toEqual(["new_model_invalid"]);
    expect(bad({ purchasePriceFcfa: -5 })).toEqual(["new_model_invalid"]);
  });
  it("un modèle de campagne ne peut pas viser un nouveau modèle inconnu", () => {
    expect(validateCampaignDraft({ ...base, newModels: [] })).toEqual(["unknown_new_model"]);
  });
  it("frais valides : libellé et montant entier", () => {
    expect(validateCampaignDraft({ ...base, fees: [{ label: "Transport", amountFcfa: 3000 }] })).toEqual([]);
    expect(validateCampaignDraft({ ...base, fees: [{ label: " ", amountFcfa: 3000 }] })).toEqual(["fee_invalid"]);
    expect(validateCampaignDraft({ ...base, fees: [{ label: "x", amountFcfa: -1 }] })).toEqual(["fee_invalid"]);
  });
  it("prix de revient = achat + frais", () => {
    expect(campaignUnitCost(55_000, [{ label: "a", amountFcfa: 3000 }, { label: "b", amountFcfa: 1500 }])).toBe(59_500);
    expect(campaignUnitCost(55_000, [])).toBe(55_000);
  });
});

describe("buyList", () => {
  it("ne compte que les paires payées, avec totaux par ligne et par pointure", () => {
    const r = buyList([
      { productId: "a", productName: "Jordan 4", sizeX10: 420, paid: 2 },
      { productId: "a", productName: "Jordan 4", sizeX10: 430, paid: 1 },
      { productId: "b", productName: "530", sizeX10: 420, paid: 3 },
      { productId: "b", productName: "530", sizeX10: 440, paid: 0 },
    ]);
    expect(r.sizes).toEqual([420, 430]);
    expect(r.lines.map((l) => [l.productName, l.total])).toEqual([["530", 3], ["Jordan 4", 3]]);
    expect(r.totals).toEqual({ 420: 5, 430: 1 });
    expect(r.grand).toBe(6);
  });
  it("liste vide", () => {
    expect(buyList([])).toEqual({ sizes: [], lines: [], totals: {}, grand: 0 });
  });
});

describe("arrivalGap", () => {
  it("égal, surplus, manquant", () => {
    expect(arrivalGap(3, 3)).toMatchObject({ kind: "ok", label: "OK" });
    expect(arrivalGap(3, 5)).toMatchObject({ kind: "surplus", gap: 2, label: "+2 surplus" });
    expect(arrivalGap(3, 1)).toMatchObject({ kind: "missing", gap: -2, label: "-2 manquante(s)" });
  });
});

describe("countdownLabel", () => {
  const now = new Date("2026-11-18T02:00:00Z");
  const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
  it("jours et heures, puis heures, puis minutes", () => {
    expect(countdownLabel(at(12 * 1440 + 20 * 60 + 59), now)).toBe("12 j 20 h");
    expect(countdownLabel(at(20 * 60), now)).toBe("20 h");
    expect(countdownLabel(at(35), now)).toBe("35 min");
    expect(countdownLabel(at(-5), now)).toBe("0 min");
  });
});

describe("takenPercent", () => {
  it("part du quota déjà prise, bornée", () => {
    expect(takenPercent(48, 14)).toBe(71);
    expect(takenPercent(6, 6)).toBe(0);
    expect(takenPercent(4, 0)).toBe(100);
    expect(takenPercent(0, 0)).toBe(100);
  });
});
