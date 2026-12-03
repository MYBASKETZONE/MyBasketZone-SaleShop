import { describe, expect, it } from "vitest";

import {
  type ImportContext,
  type RawTable,
  buildEntries,
  findDuplicates,
  fixKey,
  guessMapping,
  missingRequiredFields,
  parseFcfaCell,
  parseQuantityCell,
  resolveImport,
  summarizeImport,
} from "./import";
import { duplicateKey } from "./product";

const ctx: ImportContext = { brands: ["Nike", "Adidas"], categories: ["Streetwear", "Casual", "Classic"] };
const noFixes = { values: {}, skipped: [] as number[] };

const longTable: RawTable = {
  headers: ["Nom", "Marque", "Type", "Prix vente", "Prix achat (FCFA)", "Taille", "Qté"],
  rows: [
    ["Dunk Low Panda", "Nike", "Streetwear", "65 000", "38000", "40", "4"],
    ["Dunk Low Panda", "Nike", "Streetwear", "65000", "38000", "40,5", "2"],
    ["Samba OG", "adidas", "Classic", "70000", "42500", "41", "3"],
  ],
};

describe("lecture des montants et quantités", () => {
  it.each([["65 000", 65000], ["65000 FCFA", 65000], ["65 000 F", 65000], ["0", 0]])("montant %s", (v, n) =>
    expect(parseFcfaCell(v)).toBe(n));
  it.each(["", "12,5", "abc", "-5", "65.000"])("montant invalide %s", (v) => expect(parseFcfaCell(v)).toBeNull());
  it("quantité", () => {
    expect(parseQuantityCell(" 5 ")).toBe(5);
    expect(parseQuantityCell("2,5")).toBeNull();
    expect(parseQuantityCell("")).toBeNull();
  });
});

describe("correspondance des colonnes", () => {
  it("devine les colonnes de la maquette", () =>
    expect(guessMapping(longTable.headers)).toEqual(["name", "brand", "category", "sale", "buy", "size", "qty"]));
  it("reconnaît les colonnes de pointures (format large)", () =>
    expect(guessMapping(["Produit", "Marque", "Catégorie", "PV", "Achat", "40", "40,5", "41"])).toEqual([
      "name", "brand", "category", "sale", "buy", "size_col", "size_col", "size_col",
    ]));
  it("signale les champs obligatoires manquants", () => {
    expect(missingRequiredFields(guessMapping(longTable.headers))).toEqual([]);
    expect(missingRequiredFields(["name", "brand", "category", "sale", "none", "size", "qty"])).toEqual(["buy"]);
    expect(missingRequiredFields(["name", "brand", "category", "sale", "buy", "none", "none"])).toEqual(["size", "qty"]);
  });
});

describe("construction des lignes", () => {
  it("format long : une entrée par ligne, numérotée comme dans le fichier", () => {
    const entries = buildEntries(longTable, guessMapping(longTable.headers));
    expect(entries.map((e) => [e.line, e.size, e.qty])).toEqual([[2, "40", "4"], [3, "40,5", "2"], [4, "41", "3"]]);
  });
  it("format large : une entrée par pointure renseignée", () => {
    const table: RawTable = {
      headers: ["Produit", "Marque", "Catégorie", "PV", "Achat", "40", "40,5", "41"],
      rows: [["Dunk", "Nike", "Casual", "65000", "38000", "4", "", "2"]],
    };
    const entries = buildEntries(table, guessMapping(table.headers));
    expect(entries.map((e) => [e.size, e.qty])).toEqual([["40", "4"], ["41", "2"]]);
  });
  it("une ligne sans nom prolonge le produit précédent", () => {
    const table: RawTable = {
      headers: longTable.headers,
      rows: [["Dunk", "Nike", "Casual", "65000", "38000", "40", "4"], ["", "", "", "", "", "41", "2"]],
    };
    const entries = buildEntries(table, guessMapping(table.headers));
    expect(entries[1]).toMatchObject({ name: "Dunk", brand: "Nike", sale: "65000", size: "41" });
  });
});

describe("validation et regroupement", () => {
  it("regroupe les pointures par produit, normalise la marque", () => {
    const r = resolveImport(buildEntries(longTable, guessMapping(longTable.headers)), ctx, noFixes);
    expect(r.errors).toEqual([]);
    expect(r.products.map((p) => [p.name, p.brand, p.sizes])).toEqual([
      ["Dunk Low Panda", "Nike", [{ sizeX10: 400, quantity: 4 }, { sizeX10: 405, quantity: 2 }]],
      ["Samba OG", "Adidas", [{ sizeX10: 410, quantity: 3 }]],
    ]);
    expect(r.lineCount).toBe(3);
  });
  it("accepte les demi-pointures (décision du 22 nov.) et refuse « XL »", () => {
    const table: RawTable = { headers: longTable.headers, rows: [["A", "Nike", "Casual", "100", "50", "42,5", "1"], ["B", "Nike", "Casual", "100", "50", "XL", "1"]] };
    const r = resolveImport(buildEntries(table, guessMapping(table.headers)), ctx, noFixes);
    expect(r.products).toHaveLength(1);
    expect(r.errors).toEqual([expect.objectContaining({ line: 3, field: "size", value: "XL" })]);
  });
  it("signale prix manquant, catégorie inconnue, quantité invalide", () => {
    const table: RawTable = {
      headers: longTable.headers,
      rows: [["A", "Nike", "Casual", "100", "", "40", "1"], ["B", "Nike", "Basket basse", "100", "50", "40", "1"], ["C", "Nike", "Casual", "100", "50", "40", "x"]],
    };
    const r = resolveImport(buildEntries(table, guessMapping(table.headers)), ctx, noFixes);
    expect(r.errors.map((e) => [e.line, e.field])).toEqual([[2, "buy"], [3, "category"], [4, "qty"]]);
    expect(r.products).toEqual([]);
  });
  it("applique les corrections et les lignes ignorées", () => {
    const table: RawTable = { headers: longTable.headers, rows: [["A", "Nike", "Casual", "100", "", "40", "1"], ["B", "Nike", "Casual", "100", "50", "XL", "1"]] };
    const entries = buildEntries(table, guessMapping(table.headers));
    const r = resolveImport(entries, ctx, { values: { [fixKey(2, "buy")]: "30" }, skipped: [3] });
    expect(r.errors).toEqual([]);
    expect(r.products.map((p) => [p.name, p.purchasePriceFcfa])).toEqual([["A", 30]]);
    expect(r.lineCount).toBe(1);
  });
  it("prix différents ou pointure répétée pour un même produit = erreur", () => {
    const table: RawTable = {
      headers: longTable.headers,
      rows: [["A", "Nike", "Casual", "100", "50", "40", "1"], ["A", "Nike", "Casual", "120", "50", "41", "1"], ["A", "Nike", "Casual", "100", "50", "40", "2"]],
    };
    const r = resolveImport(buildEntries(table, guessMapping(table.headers)), ctx, noFixes);
    expect(r.errors.map((e) => [e.line, e.field])).toEqual([[3, "sale"], [4, "size"]]);
    expect(r.products[0].sizes).toEqual([{ sizeX10: 400, quantity: 1 }]);
  });
  it("liste les marques à créer", () => {
    const table: RawTable = { headers: longTable.headers, rows: [["A", "Reebok", "Casual", "100", "50", "40", "1"]] };
    const r = resolveImport(buildEntries(table, guessMapping(table.headers)), ctx, noFixes);
    expect(r.newBrands).toEqual(["Reebok"]);
    expect(r.errors).toEqual([]);
  });
});

describe("doublons et bilan", () => {
  const resolved = resolveImport(buildEntries(longTable, guessMapping(longTable.headers)), ctx, noFixes);
  const existing = [{ key: duplicateKey("Nike", "Dunk Low Panda"), name: "Dunk Low Panda", brand: "Nike", salePriceFcfa: 60000, purchasePriceFcfa: 36000, pairs: 21 }];
  it("repère un produit déjà au catalogue", () => {
    const dups = findDuplicates(resolved.products, existing);
    expect(dups).toHaveLength(1);
    expect(dups[0].product.name).toBe("Dunk Low Panda");
  });
  const keys = new Set(existing.map((e) => e.key));
  it.each([
    ["skip", { created: 1, updated: 0, skipped: 1, pairs: 3 }],
    ["price", { created: 1, updated: 1, skipped: 0, pairs: 3 }],
    ["create", { created: 2, updated: 0, skipped: 0, pairs: 9 }],
  ] as const)("bilan avec « %s »", (decision, expected) =>
    expect(summarizeImport(resolved.products, { [existing[0].key]: decision }, keys, 0)).toEqual(expected));
  it("compte les lignes ignorées", () =>
    expect(summarizeImport(resolved.products, { [existing[0].key]: "skip" }, keys, 2).skipped).toBe(3));
});

import { parseImportPayload } from "./import-payload";
import { validateFixValue } from "./import";

describe("correction saisie", () => {
  it("valide selon le champ", () => {
    expect(validateFixValue("buy", "38 000", ctx)).toBeNull();
    expect(validateFixValue("buy", "", ctx)).not.toBeNull();
    expect(validateFixValue("size", "42,5", ctx)).toBeNull();
    expect(validateFixValue("size", "XL", ctx)).not.toBeNull();
    expect(validateFixValue("category", "casual", ctx)).toBeNull();
    expect(validateFixValue("category", "Basket basse", ctx)).not.toBeNull();
    expect(validateFixValue("qty", "3", ctx)).toBeNull();
  });
});

describe("lecture des données de l'import", () => {
  const product = { key: "k", name: "A", brand: "Nike", category: "Casual", salePriceFcfa: 1, purchasePriceFcfa: 1, sizes: [{ sizeX10: 400, quantity: 1 }], lines: [2] };
  const ok = { fileName: "f.xlsx", products: [product], decisions: { k: "skip" }, skippedLines: 0 };
  it("accepte une charge bien formée", () => expect(parseImportPayload(ok)).toEqual(ok));
  it.each([
    ["sans produit", { ...ok, products: [] }],
    ["prix texte", { ...ok, products: [{ ...product, salePriceFcfa: "1" }] }],
    ["décision inconnue", { ...ok, decisions: { k: "delete" } }],
    ["lignes ignorées négatives", { ...ok, skippedLines: -1 }],
    ["null", null],
  ])("refuse : %s", (_n, input) => expect(parseImportPayload(input)).toBeNull());
});
