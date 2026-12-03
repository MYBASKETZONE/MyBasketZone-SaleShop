import { describe, expect, it } from "vitest";

import { formatFcfa } from "./money";
import { announcementText, parseWizardState, EMPTY_WIZARD, formatLocalInput, parseLocalDateTime, stepErrors, toDraft, totalQuota, type WizardState } from "./preorder-form";

describe("dates en heure du Bénin (UTC+1)", () => {
  it("8 h au Bénin = 7 h UTC, et l'aller-retour est exact", () => {
    expect(parseLocalDateTime("2026-12-10T08:00")?.toISOString()).toBe("2026-12-10T07:00:00.000Z");
    expect(formatLocalInput(new Date("2026-12-10T07:00:00Z"))).toBe("2026-12-10T08:00");
    expect(formatLocalInput(parseLocalDateTime("2026-12-31T23:30")!)).toBe("2026-12-31T23:30");
  });
  it("minuit passe sur la veille en UTC", () => {
    expect(parseLocalDateTime("2026-12-10T00:30")?.toISOString()).toBe("2026-12-09T23:30:00.000Z");
  });
  it("refuse un format ou une date impossibles", () => {
    expect(parseLocalDateTime("")).toBeNull();
    expect(parseLocalDateTime("2026-02-31T10:00")).toBeNull();
    expect(parseLocalDateTime("2026-12-10T25:00")).toBeNull();
    expect(parseLocalDateTime("10/12/2026 08:00")).toBeNull();
  });
});

const ok: WizardState = {
  name: "Drop janvier",
  models: [{ id: "p1", name: "Jordan 4", brand: "Jordan", salePriceFcfa: 120_000, priceText: "95 000", purchaseText: "60000", sizes: { 420: "4", 425: "2" } }],
  newModels: [],
  fees: [{ label: "Transport", amountText: "3000" }, { label: "", amountText: "" }],
  startText: "2026-12-10T08:00",
  endText: "2026-12-14T20:00",
  allowPromo: false,
};

describe("toDraft", () => {
  it("convertit les textes (espaces insécables tolérés) et ignore les frais vides", () => {
    const d = toDraft(ok);
    expect(d.products[0]).toMatchObject({ priceFcfa: 95_000, purchasePriceFcfa: 60_000, quotas: [{ sizeX10: 420, quota: 4 }, { sizeX10: 425, quota: 2 }] });
    expect(d.fees).toEqual([{ label: "Transport", amountFcfa: 3000 }]);
    expect(d.startsAt?.toISOString()).toBe("2026-12-10T07:00:00.000Z");
  });
  it("un quota illisible reste invalide", () => {
    const d = toDraft({ ...ok, models: [{ ...ok.models[0], sizes: { 420: "abc" } }] });
    expect(Number.isNaN(d.products[0].quotas[0].quota)).toBe(true);
  });
});

describe("stepErrors : on ne continue pas avec une étape incomplète", () => {
  it("une campagne complète passe toutes les étapes", () => {
    for (const step of [1, 2, 3, 4, 5]) expect(stepErrors(step, ok)).toEqual([]);
  });
  it("étape 1 : nom, modèle et prix", () => {
    expect(stepErrors(1, EMPTY_WIZARD)).toEqual(expect.arrayContaining(["name_required", "no_product"]));
    expect(stepErrors(1, { ...ok, models: [{ ...ok.models[0], priceText: "" }] })).toContain("price_invalid");
  });
  it("étape 2 : un frais à moitié rempli bloque", () => {
    expect(stepErrors(2, { ...ok, fees: [{ label: "Transport", amountText: "" }] })).toEqual(["fee_invalid"]);
  });
  it("étape 3 : dates absentes ou dans le mauvais ordre", () => {
    expect(stepErrors(3, { ...ok, startText: "" })).toEqual(["dates_required"]);
    expect(stepErrors(3, { ...ok, endText: ok.startText })).toEqual(["dates_order"]);
  });
  it("étape 4 : aucune pointure cochée, ou une pointure cochée sans quota", () => {
    expect(stepErrors(4, { ...ok, models: [{ ...ok.models[0], sizes: {} }] })).toEqual(["no_size"]);
    expect(stepErrors(4, { ...ok, models: [{ ...ok.models[0], sizes: { 420: "", 425: "2" } }] })).toEqual(["quota_invalid"]);
  });
  it("les erreurs des autres étapes ne bloquent pas celle-ci", () => {
    expect(stepErrors(3, { ...EMPTY_WIZARD, startText: ok.startText, endText: ok.endText })).toEqual([]);
  });
});

describe("totalQuota et annonce", () => {
  it("additionne les quotas lisibles", () => {
    expect(totalQuota(ok.models[0])).toBe(6);
    expect(totalQuota({ ...ok.models[0], sizes: { 420: "x", 425: "2" } })).toBe(2);
  });
  it("l'annonce donne modèles, prix, dates (heure du Bénin) et lien", () => {
    const t = announcementText({ name: "Drop janvier", models: [{ name: "Jordan 4", priceFcfa: 95_000 }], startsAt: new Date("2026-12-10T07:00:00Z"), endsAt: new Date("2026-12-14T19:00:00Z"), link: "https://x.test/precommande/drop" });
    expect(t).toContain("Précommande Drop janvier");
    expect(t).toContain(`• Jordan 4 : ${formatFcfa(95_000)}`);
    expect(t).toContain("jeudi 10 décembre à 08:00");
    expect(t).toContain("lundi 14 décembre à 20:00");
    expect(t).toContain("Je réserve : https://x.test/precommande/drop");
  });
});

describe("parseWizardState (entrée non fiable)", () => {
  it("relit un formulaire valide à l'identique", () => {
    expect(parseWizardState(JSON.parse(JSON.stringify(ok)))).toEqual(ok);
  });
  it("refuse toute forme inattendue", () => {
    expect(parseWizardState(null)).toBeNull();
    expect(parseWizardState("x")).toBeNull();
    expect(parseWizardState({ ...ok, name: 5 })).toBeNull();
    expect(parseWizardState({ ...ok, allowPromo: "oui" })).toBeNull();
    expect(parseWizardState({ ...ok, models: "x" })).toBeNull();
    expect(parseWizardState({ ...ok, models: [{ ...ok.models[0], sizes: { abc: "4" } }] })).toBeNull();
    expect(parseWizardState({ ...ok, models: Array.from({ length: 21 }, () => ok.models[0]) })).toBeNull();
    expect(parseWizardState({ ...ok, name: "x".repeat(300) })).toBeNull();
    expect(parseWizardState({ ...ok, fees: [{ label: 1, amountText: "2" }] })).toBeNull();
  });
});
