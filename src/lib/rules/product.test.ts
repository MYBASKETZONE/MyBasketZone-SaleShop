import { describe, expect, it } from "vitest";

import {
  costPrice,
  duplicateKey,
  effectiveHidden,
  marginPerPair,
  marginRatePercent,
  quantityChange,
  readiness,
  slugify,
  validateProductDraft,
} from "./product";

describe("prix de revient et marge", () => {
  const fees = [
    { label: "Transport fournisseur", amountFcfa: 1500 },
    { label: "Acheminement au Bénin", amountFcfa: 2000 },
    { label: "Frais de boutique", amountFcfa: 1000 },
  ];
  it("additionne achat et frais", () => expect(costPrice(38000, fees)).toBe(42500));
  it("calcule la marge et son taux", () => {
    expect(marginPerPair(65000, 42500)).toBe(22500);
    expect(marginRatePercent(65000, 42500)).toBe(35);
  });
  it("marge négative possible", () => expect(marginPerPair(40000, 42500)).toBe(-2500));
  it("pas de taux sans prix de vente", () => expect(marginRatePercent(0, 100)).toBeNull());
  it("refuse les montants non entiers", () => expect(() => costPrice(10.5, [])).toThrow());
});

describe("prêt à publier", () => {
  const base = { name: "Dunk", photoCount: 1, saleFcfa: 65000, purchaseFcfa: 38000, pairsInStock: 3 };
  it("complet", () => expect(readiness(base).ready).toBe(true));
  it.each([
    ["photo", { photoCount: 0 }],
    ["price", { purchaseFcfa: 0 }],
    ["stock", { pairsInStock: 0 }],
    ["name", { name: "  " }],
  ] as const)("incomplet sans %s", (key, patch) => {
    const r = readiness({ ...base, ...patch });
    expect(r[key]).toBe(false);
    expect(r.ready).toBe(false);
  });
  it("incomplet = forcé masqué", () => {
    expect(effectiveHidden(false, readiness({ ...base, photoCount: 0 }))).toBe(true);
    expect(effectiveHidden(false, readiness(base))).toBe(false);
    expect(effectiveHidden(true, readiness(base))).toBe(true);
  });
});

describe("validation de la fiche", () => {
  const ok = {
    name: "Dunk", brandId: "b", categoryId: "c", salePriceFcfa: 65000, purchasePriceFcfa: 38000,
    fees: [], sizes: [{ sizeX10: 405, quantity: 2 }],
  };
  it("accepte une fiche valide", () => expect(validateProductDraft(ok)).toEqual([]));
  it("détecte les erreurs", () => {
    const errors = validateProductDraft({
      ...ok, name: " ", salePriceFcfa: 0, sizes: [{ sizeX10: 355, quantity: 1 }, { sizeX10: 355, quantity: -1 }],
    });
    expect(errors).toEqual(
      expect.arrayContaining(["name_required", "sale_price_invalid", "size_invalid", "size_duplicate", "quantity_invalid"]),
    );
  });
});

describe("changement de quantité", () => {
  it("augmente le stock", () =>
    expect(quantityChange({ stock: 5, sold: 2, reserved: 1 }, 6)).toEqual({ ok: true, newStock: 8, delta: 3 }));
  it("diminue le stock", () =>
    expect(quantityChange({ stock: 5, sold: 2, reserved: 0 }, 1)).toEqual({ ok: true, newStock: 3, delta: -2 }));
  it("refuse sous les réservations", () =>
    expect(quantityChange({ stock: 5, sold: 2, reserved: 2 }, 1)).toEqual({ ok: false, reason: "below_reserved" }));
  it("refuse une quantité invalide", () =>
    expect(quantityChange({ stock: 5, sold: 0, reserved: 0 }, 1.5)).toEqual({ ok: false, reason: "invalid" }));
});

describe("slug et doublons", () => {
  it("slugify", () => expect(slugify("Nike Air Force 1 ’07")).toBe("nike-air-force-1-07"));
  it("accents", () => expect(slugify("Été Bénin")).toBe("ete-benin"));
  it("duplicateKey insensible à la casse", () =>
    expect(duplicateKey("NIKE", "dunk low")).toBe(duplicateKey("Nike", "Dunk  Low")));
});
