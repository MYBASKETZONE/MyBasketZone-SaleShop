import { describe, expect, it } from "vitest";

import { parseIdList, parseSaveProductPayload } from "./product-payload";

const valid = {
  id: null,
  hidden: true,
  duplicatedFromId: null,
  images: null,
  draft: {
    name: "Dunk", brandId: "b", categoryId: "c", salePriceFcfa: 65000, purchasePriceFcfa: 38000,
    fees: [{ label: "Transport", amountFcfa: 1500 }], sizes: [{ sizeX10: 405, quantity: 2 }],
  },
};

describe("lecture des données de la fiche", () => {
  it("accepte une fiche bien formée", () => expect(parseSaveProductPayload(valid)).toEqual(valid));
  it.each([
    ["null", null],
    ["brouillon manquant", { ...valid, draft: undefined }],
    ["prix texte", { ...valid, draft: { ...valid.draft, salePriceFcfa: "65000" } }],
    ["frais mal formé", { ...valid, draft: { ...valid.draft, fees: [{ label: 1 }] } }],
    ["hidden manquant", { ...valid, hidden: undefined }],
    ["id vide", { ...valid, id: "" }],
  ])("refuse : %s", (_name, input) => expect(parseSaveProductPayload(input)).toBeNull());
  it("lit les photos", () => {
    const images = [{ url: "https://res.cloudinary.com/x/a.jpg", publicId: "mybasketzone/products/a", label: "Profil" }];
    expect(parseSaveProductPayload({ ...valid, images })?.images).toEqual(images);
    expect(parseSaveProductPayload({ ...valid, images: [{ url: 1 }] })).toBeNull();
    expect(parseSaveProductPayload({ ...valid, images: Array(7).fill(images[0]) })).toBeNull();
  });
  it("liste d'ids", () => {
    expect(parseIdList(["a", "a", "b"])).toEqual(["a", "b"]);
    expect(parseIdList([])).toBeNull();
    expect(parseIdList([1])).toBeNull();
  });
});
