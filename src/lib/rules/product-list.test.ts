import { describe, expect, it } from "vitest";

import {
  type ListProduct,
  filterProducts,
  headline,
  outOfStockSizes,
  pairsInStock,
  productCostFcfa,
  tabCounts,
  visibilityBadge,
} from "./product-list";

const make = (over: Partial<ListProduct> = {}): ListProduct => ({
  id: "1", name: "Nike Dunk Low Panda", brandId: "nike", brand: "Nike", isHidden: false, photoCount: 2,
  salePriceFcfa: 65000, purchasePriceFcfa: 38000, feesFcfa: 4500,
  sizes: [
    { sizeX10: 390, stock: 2, sold: 0, reserved: 0, offered: true },
    { sizeX10: 380, stock: 1, sold: 1, reserved: 0, offered: true },
    { sizeX10: 400, stock: 3, sold: 0, reserved: 3, offered: true },
    { sizeX10: 410, stock: 5, sold: 0, reserved: 0, offered: false },
  ],
  ...over,
});

describe("liste des produits", () => {
  it("compte les paires en stock sur les pointures proposées", () => expect(pairsInStock(make())).toBe(5));
  it("liste les ruptures (stock − vendues − réservées ≤ 0), triées", () =>
    expect(outOfStockSizes(make())).toEqual([380, 400]));
  it("« Sans photo » prime sur la visibilité", () => {
    expect(visibilityBadge(make({ photoCount: 0, isHidden: false }))).toBe("no_photo");
    expect(visibilityBadge(make({ isHidden: true }))).toBe("hidden");
    expect(visibilityBadge(make())).toBe("visible");
  });
  it("prix de revient = achat + frais", () => expect(productCostFcfa(make())).toBe(42500));

  const all = [
    make({ id: "a" }),
    make({ id: "b", name: "Adidas Samba OG", brandId: "adidas", brand: "Adidas", isHidden: true }),
    make({ id: "c", name: "Puma Suede", brandId: "puma", brand: "Puma", photoCount: 0, isHidden: true }),
  ];
  it("filtre par onglet", () => {
    const f = (tab: "all" | "visible" | "hidden" | "no_photo") =>
      filterProducts(all, { tab, brandId: "all", query: "" }).map((p) => p.id);
    expect(f("all")).toEqual(["a", "b", "c"]);
    expect(f("visible")).toEqual(["a"]);
    expect(f("hidden")).toEqual(["b", "c"]);
    expect(f("no_photo")).toEqual(["c"]);
  });
  it("filtre par marque et par recherche (sans accents ni casse)", () => {
    expect(filterProducts(all, { tab: "all", brandId: "adidas", query: "" }).map((p) => p.id)).toEqual(["b"]);
    expect(filterProducts(all, { tab: "all", brandId: "all", query: "  SUÈDE " }).map((p) => p.id)).toEqual(["c"]);
    expect(filterProducts(all, { tab: "all", brandId: "all", query: "nike" }).map((p) => p.id)).toEqual(["a"]);
  });
  it("compteurs et titre", () => {
    expect(tabCounts(all)).toEqual({ all: 3, visible: 1, hidden: 2, no_photo: 1 });
    expect(headline(all, true)).toBe("3 produits · 2 masqués · 15 paires en stock");
    expect(headline(all, false)).toBe("3 produits · 2 masqués");
  });
});
