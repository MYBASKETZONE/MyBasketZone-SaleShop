import { describe, expect, it } from "vitest";

import {
  type CatalogProduct,
  cardBadge,
  catalogSearchParams,
  facet,
  filterCatalog,
  normalizeSearch,
  offeredSizes,
  pairsLabel,
  parseCatalogQuery,
  sizeRange,
  sizeViews,
  thumbnailUrl,
} from "./catalog";

const NOW = new Date("2026-12-01T10:00:00Z");
const none = new Map<string, number>();

function product(over: Partial<CatalogProduct> & { id: string }): CatalogProduct {
  return {
    slug: over.id,
    name: "Air Force 1",
    brand: "Nike",
    category: "Streetwear",
    priceFcfa: 65000,
    soldCount: 0,
    createdAt: "2026-01-01T00:00:00Z",
    imageUrl: null,
    sizes: [
      { id: `${over.id}-42`, sizeX10: 420, stock: 5, sold: 0 },
      { id: `${over.id}-425`, sizeX10: 425, stock: 5, sold: 0 },
    ],
    ...over,
  };
}

describe("sizeViews", () => {
  it("trie numériquement et calcule la disponibilité en direct", () => {
    const p = product({
      id: "a",
      sizes: [
        { id: "s2", sizeX10: 425, stock: 3, sold: 1 },
        { id: "s1", sizeX10: 420, stock: 2, sold: 0 },
        { id: "s3", sizeX10: 380, stock: 1, sold: 0 },
      ],
    });
    const views = sizeViews(p, new Map([["s1", 1]]), 2);
    expect(views.map((v) => v.label)).toEqual(["38", "42", "42,5"]);
    expect(views.map((v) => v.available)).toEqual([1, 1, 2]);
    expect(views.map((v) => v.low)).toEqual([true, true, true]);
  });

  it("une pointure entièrement réservée est « peut se libérer », pas épuisée", () => {
    const p = product({ id: "a", sizes: [{ id: "s", sizeX10: 420, stock: 1, sold: 0 }] });
    const [v] = sizeViews(p, new Map([["s", 1]]), 2);
    expect(v).toMatchObject({ available: 0, reserving: true, low: false });
    const [sold] = sizeViews(
      product({ id: "b", sizes: [{ id: "t", sizeX10: 420, stock: 1, sold: 1 }] }),
      none,
      2,
    );
    expect(sold).toMatchObject({ available: 0, reserving: false });
  });
});

describe("sizeRange", () => {
  it("affiche la plage des pointures proposées", () => {
    expect(sizeRange([{ sizeX10: 465 }, { sizeX10: 380 }, { sizeX10: 420 }])).toBe("EU 38–46,5");
    expect(sizeRange([{ sizeX10: 420 }])).toBe("EU 42");
    expect(sizeRange([])).toBeNull();
  });
});

describe("cardBadge", () => {
  const old = product({ id: "old" });
  it("Précommande : passe avant Nouveau et Épuisée, après le stock bas", () => {
    const pre = { kind: "preorder", label: "Précommande" };
    const fresh = product({ id: "n", createdAt: "2026-11-25T00:00:00Z" });
    expect(cardBadge(fresh, none, 2, NOW, true)).toEqual(pre);
    const gone = product({ id: "g", sizes: [{ id: "s", sizeX10: 420, stock: 1, sold: 1 }] });
    expect(cardBadge(gone, none, 2, NOW, true)).toEqual(pre);
    const low = product({ id: "l", sizes: [{ id: "s", sizeX10: 420, stock: 2, sold: 0 }] });
    expect(cardBadge(low, none, 2, NOW, true)).toEqual({ kind: "low", label: "Plus que 2" });
  });
  it("Nouveau : moins de 14 jours", () => {
    const fresh = product({ id: "n", createdAt: "2026-11-25T00:00:00Z" });
    expect(cardBadge(fresh, none, 2, NOW)).toEqual({ kind: "new", label: "Nouveau" });
    expect(cardBadge(old, none, 2, NOW)).toBeNull();
  });
  it("Plus que N : total des paires disponibles ≤ seuil", () => {
    const p = product({ id: "l", sizes: [{ id: "s", sizeX10: 420, stock: 3, sold: 1 }] });
    expect(cardBadge(p, none, 2, NOW)).toEqual({ kind: "low", label: "Plus que 2" });
    expect(cardBadge(p, new Map([["s", 1]]), 2, NOW)).toEqual({ kind: "low", label: "Plus que 1" });
  });
  it("Réservée quand tout est réservé, Épuisée sinon", () => {
    const p = product({ id: "r", sizes: [{ id: "s", sizeX10: 420, stock: 1, sold: 0 }] });
    expect(cardBadge(p, new Map([["s", 1]]), 2, NOW)).toEqual({ kind: "reserved", label: "Réservée" });
    const gone = product({ id: "g", sizes: [{ id: "s", sizeX10: 420, stock: 1, sold: 1 }] });
    expect(cardBadge(gone, none, 2, NOW)).toEqual({ kind: "soldout", label: "Épuisée" });
  });
  it("une réservation expirée ne compte plus (elle n'est pas dans la map)", () => {
    const p = product({ id: "e", sizes: [{ id: "s", sizeX10: 420, stock: 5, sold: 0 }] });
    expect(cardBadge(p, none, 2, NOW)).toBeNull();
  });
});

describe("normalizeSearch", () => {
  it("ignore casse, accents et ponctuation", () => {
    expect(normalizeSearch("  Rétro-Air  Force ’07 ")).toBe("retro air force 07");
  });
});

describe("parseCatalogQuery / catalogSearchParams", () => {
  it("valeurs par défaut", () => {
    expect(parseCatalogQuery({})).toEqual({
      q: "",
      categories: [],
      brands: [],
      minPrice: null,
      maxPrice: null,
      sizes: [],
      availableOnly: false,
      sort: "popularite",
    });
  });
  it("entrées invalides ignorées", () => {
    const q = parseCatalogQuery({ tri: "hack", min: "abc", max: "-4", pointure: ["42,5", "42.3", "x"], dispo: "oui" });
    expect(q).toMatchObject({ sort: "popularite", minPrice: null, maxPrice: null, sizes: [425], availableOnly: false });
  });
  it("aller-retour", () => {
    const q = parseCatalogQuery({
      q: "samba",
      categorie: ["Casual", "Classic"],
      marque: "Adidas",
      min: "50 000",
      max: "70000",
      pointure: ["42", "42,5"],
      dispo: "1",
      tri: "prix-croissant",
    });
    const again = parseCatalogQuery(Object.fromEntries(
      [...new Set(catalogSearchParams(q).keys())].map((k) => [k, catalogSearchParams(q).getAll(k)]),
    ));
    expect(again).toEqual(q);
    expect(q.minPrice).toBe(50000);
  });
});

describe("filterCatalog", () => {
  const a = product({ id: "a", name: "Air Force 1", brand: "Nike", category: "Streetwear", priceFcfa: 65000, soldCount: 5 });
  const b = product({ id: "b", name: "Samba OG", brand: "Adidas", category: "Casual", priceFcfa: 55000, soldCount: 9, createdAt: "2026-06-01T00:00:00Z" });
  const c = product({
    id: "c",
    name: "550",
    brand: "New Balance",
    category: "Classic",
    priceFcfa: 72000,
    soldCount: 9,
    createdAt: "2026-07-01T00:00:00Z",
    sizes: [{ id: "c-44", sizeX10: 440, stock: 1, sold: 0 }],
  });
  const all = [a, b, c];
  const q = (over: Record<string, string | string[]>) => parseCatalogQuery(over);
  const ids = (list: CatalogProduct[]) => list.map((p) => p.id);

  it("popularité : ventes décroissantes, puis plus récent", () => {
    expect(ids(filterCatalog(all, q({}), none))).toEqual(["c", "b", "a"]);
  });
  it("prix et nouveautés", () => {
    expect(ids(filterCatalog(all, q({ tri: "prix-croissant" }), none))).toEqual(["b", "a", "c"]);
    expect(ids(filterCatalog(all, q({ tri: "prix-decroissant" }), none))).toEqual(["c", "a", "b"]);
    expect(ids(filterCatalog(all, q({ tri: "nouveautes" }), none))).toEqual(["c", "b", "a"]);
  });
  it("recherche par nom ou par marque, sans accents", () => {
    expect(ids(filterCatalog(all, q({ q: "samba" }), none))).toEqual(["b"]);
    expect(ids(filterCatalog(all, q({ q: "new bal" }), none))).toEqual(["c"]);
    expect(ids(filterCatalog(all, q({ q: "ADIDAS og" }), none))).toEqual(["b"]);
    expect(filterCatalog(all, q({ q: "zzz" }), none)).toEqual([]);
  });
  it("catégories et marques (OU dans un groupe, ET entre groupes)", () => {
    expect(ids(filterCatalog(all, q({ categorie: ["Casual", "Classic"] }), none))).toEqual(["c", "b"]);
    expect(ids(filterCatalog(all, q({ categorie: "Casual", marque: "Nike" }), none))).toEqual([]);
  });
  it("fourchette de prix, bornes incluses", () => {
    expect(ids(filterCatalog(all, q({ min: "55000", max: "65000" }), none))).toEqual(["b", "a"]);
  });
  it("pointure : doit être proposée ; disponible : au moins une paire libre", () => {
    expect(ids(filterCatalog(all, q({ pointure: "44" }), none))).toEqual(["c"]);
    const reserved = new Map([["c-44", 1]]);
    expect(ids(filterCatalog(all, q({ pointure: "44" }), reserved))).toEqual(["c"]);
    expect(ids(filterCatalog(all, q({ pointure: "44", dispo: "1" }), reserved))).toEqual([]);
    expect(ids(filterCatalog(all, q({ dispo: "1" }), reserved))).toEqual(["b", "a"]);
  });
  it("ne modifie pas le tableau d'origine", () => {
    const copy = [...all];
    filterCatalog(all, q({ tri: "prix-croissant" }), none);
    expect(all).toEqual(copy);
  });
});

describe("facettes", () => {
  const ps = [
    product({ id: "a", brand: "Nike", category: "Streetwear" }),
    product({ id: "b", brand: "Nike", category: "Casual", sizes: [{ id: "x", sizeX10: 440, stock: 1, sold: 0 }] }),
  ];
  it("compte par valeur", () => {
    expect(facet(ps, (p) => p.brand)).toEqual([{ value: "Nike", count: 2 }]);
    expect(facet(ps, (p) => p.category).map((f) => f.value)).toEqual(["Casual", "Streetwear"]);
  });
  it("pointures proposées, triées", () => {
    expect(offeredSizes(ps)).toEqual([420, 425, 440]);
  });
});

describe("divers", () => {
  it("thumbnailUrl ne touche que Cloudinary", () => {
    expect(thumbnailUrl("https://res.cloudinary.com/demo/image/upload/v1/a.jpg", 400)).toBe(
      "https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_400/v1/a.jpg",
    );
    expect(thumbnailUrl("https://example.com/a.jpg", 400)).toBe("https://example.com/a.jpg");
  });
  it("pairsLabel", () => {
    expect(pairsLabel(1)).toBe("1 paire");
    expect(pairsLabel(5)).toBe("5 paires");
    expect(pairsLabel(0)).toBe("0 paire");
  });
});
