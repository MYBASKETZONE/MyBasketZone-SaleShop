import { describe, expect, it } from "vitest";

import { cartLineStatuses, cartLots, groupPairs, parseQuantity, pickLot, resizeLine, checkAddToCart, MAX_PAIRS_PER_ORDER } from "./cart";

describe("checkAddToCart", () => {
  it("accepte tant qu'il reste de la place et des paires", () => {
    expect(checkAddToCart({ pairsInCart: 0, sameSizeInCart: 0, available: 1 })).toEqual({ ok: true });
    expect(checkAddToCart({ pairsInCart: 2, sameSizeInCart: 1, available: 2 })).toEqual({ ok: true });
  });
  it("refuse au-delà de 3 paires, tous modèles confondus", () => {
    expect(MAX_PAIRS_PER_ORDER).toBe(3);
    expect(checkAddToCart({ pairsInCart: 3, sameSizeInCart: 0, available: 9 })).toEqual({ ok: false, reason: "cart_full" });
  });
  it("refuse une pointure sans paire disponible, ou déjà prise en totalité par le panier", () => {
    expect(checkAddToCart({ pairsInCart: 0, sameSizeInCart: 0, available: 0 })).toEqual({ ok: false, reason: "size_unavailable" });
    expect(checkAddToCart({ pairsInCart: 1, sameSizeInCart: 1, available: 1 })).toEqual({ ok: false, reason: "not_enough_stock" });
  });
});

describe("cartLineStatuses", () => {
  it("marque en défaut les paires au-delà du disponible", () => {
    const lines = [
      { sourceId: "a", available: 1 },
      { sourceId: "a", available: 1 },
      { sourceId: "b", available: 0 },
    ];
    expect(cartLineStatuses(lines)).toEqual(["ok", "unavailable", "unavailable"]);
  });
});

describe("lots du panier", () => {
  const stock = (id: string) => ({ id, campaign: null });
  const pre = (id: string, campaign: string) => ({ id, campaign: { id: campaign, name: `Drop ${campaign}` } });
  it("un panier de stock seul ou d'une seule campagne n'a qu'un lot", () => {
    expect(cartLots([stock("a"), stock("b")]).map((l) => [l.key, l.kind, l.lines.length])).toEqual([["stock", "stock", 2]]);
    expect(cartLots([pre("a", "x"), pre("b", "x")]).map((l) => [l.key, l.kind, l.lines.length])).toEqual([["c:x", "preorder", 2]]);
  });
  it("précommande et stock, ou deux campagnes, font des lots séparés dans l'ordre d'ajout", () => {
    const lots = cartLots([pre("a", "x"), stock("b"), pre("c", "y"), pre("d", "x")]);
    expect(lots.map((l) => [l.key, l.lines.map((x) => x.id)])).toEqual([["c:x", ["a", "d"]], ["stock", ["b"]], ["c:y", ["c"]]]);
    expect(lots[0].label).toBe("Précommande « Drop x »");
    expect(lots[1].label).toBe("Paires en stock");
  });
  it("pickLot : le lot demandé, sinon le premier", () => {
    const lots = cartLots([stock("a"), pre("b", "x")]);
    expect(pickLot(lots, "c:x")?.key).toBe("c:x");
    expect(pickLot(lots, "n'importe quoi")?.key).toBe("stock");
    expect(pickLot(lots, null)?.key).toBe("stock");
    expect(pickLot([], "stock")).toBeNull();
  });
});

describe("quantité par pointure", () => {
  it("jamais plus de 3 paires au total, ni plus que le disponible", () => {
    expect(checkAddToCart({ pairsInCart: 0, sameSizeInCart: 0, available: 5, quantity: 3 })).toEqual({ ok: true });
    expect(checkAddToCart({ pairsInCart: 2, sameSizeInCart: 0, available: 5, quantity: 2 })).toEqual({ ok: false, reason: "over_limit" });
    expect(checkAddToCart({ pairsInCart: 3, sameSizeInCart: 0, available: 5 })).toEqual({ ok: false, reason: "cart_full" });
    expect(checkAddToCart({ pairsInCart: 0, sameSizeInCart: 1, available: 2, quantity: 2 })).toEqual({ ok: false, reason: "not_enough_stock" });
  });
  it("parseQuantity n'accepte qu'un entier de 1 à 3", () => {
    expect(parseQuantity(undefined)).toBe(1);
    expect(parseQuantity(3)).toBe(3);
    for (const bad of [0, 4, 1.5, "2", null, Number.NaN]) expect(parseQuantity(bad)).toBeNull();
  });
  it("groupPairs réunit les paires identiques, dans l'ordre de la première", () => {
    const g = groupPairs(["a", "b", "a", "c", "a"], (x) => x);
    expect(g.map((x) => [x.key, x.quantity])).toEqual([["a", 3], ["b", 1], ["c", 1]]);
  });
});

describe("resizeLine (affichage optimiste)", () => {
  const l = (itemId: string, sourceId: string) => ({ itemId, sourceId });
  const cart = [l("1", "a"), l("2", "b"), l("3", "a")];
  it("ajoute des paires provisoires à côté de la ligne, retire les dernières, ou vide la ligne", () => {
    expect(resizeLine(cart, "a", 3).map((x) => x.itemId)).toEqual(["1", "2", "3", "provisoire-a-0"]);
    expect(resizeLine(cart, "b", 2).map((x) => x.sourceId)).toEqual(["a", "b", "b", "a"]);
    expect(resizeLine(cart, "a", 1).map((x) => x.itemId)).toEqual(["1", "2"]);
    expect(resizeLine(cart, "a", 0).map((x) => x.itemId)).toEqual(["2"]);
  });
  it("sans changement ou pointure inconnue : même contenu, sans modifier l'original", () => {
    expect(resizeLine(cart, "a", 2)).toEqual(cart);
    expect(resizeLine(cart, "z", 3)).toEqual(cart);
    expect(cart).toHaveLength(3);
  });
});
