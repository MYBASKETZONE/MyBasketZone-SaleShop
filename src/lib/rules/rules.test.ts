import { describe, expect, it } from "vitest";

import { formatFcfa } from "./money";
import { can } from "./permissions";
import { allSizes, formatSize, isValidSizeX10, parseSize, sortSizes } from "./sizes";
import { availableStock, countLowCells, countOutCells, stockLevel } from "./stock";

describe("money", () => {
  it("formate avec espaces insécables", () => {
    expect(formatFcfa(65000)).toBe("65 000 FCFA");
    expect(formatFcfa(950)).toBe("950 FCFA");
    expect(formatFcfa(1250000)).toBe("1 250 000 FCFA");
    expect(formatFcfa(-20000)).toBe("-20 000 FCFA");
  });
  it("refuse les flottants", () => {
    expect(() => formatFcfa(65000.5)).toThrow(RangeError);
  });
});

describe("sizes", () => {
  it("formate avec virgule décimale", () => {
    expect(formatSize(405)).toBe("40,5");
    expect(formatSize(400)).toBe("40");
  });
  it("parse virgule ou point, refuse le reste", () => {
    expect(parseSize("40,5")).toBe(405);
    expect(parseSize("40.5")).toBe(405);
    expect(parseSize("41")).toBe(410);
    expect(parseSize("40,3")).toBeNull();
    expect(parseSize("35")).toBeNull();
    expect(parseSize("51")).toBeNull();
    expect(parseSize("51", 510)).toBe(510);
  });
  it("trie numériquement, pas alphabétiquement", () => {
    expect(sortSizes([410, 365, 405, 400])).toEqual([365, 400, 405, 410]);
  });
  it("valide la plage 36 → 50 par demi-pointure", () => {
    expect(isValidSizeX10(360)).toBe(true);
    expect(isValidSizeX10(500)).toBe(true);
    expect(isValidSizeX10(503)).toBe(false);
    expect(allSizes()).toHaveLength(29);
  });
});

describe("stock", () => {
  it("disponible = stock − réservations valides − vendues", () => {
    expect(availableStock({ stock: 5, sold: 2, reserved: 1 })).toBe(2);
  });
  it("niveaux de stock", () => {
    expect(stockLevel({ stock: 10, sold: 0, reserved: 0 }, 2)).toBe("ok");
    expect(stockLevel({ stock: 3, sold: 1, reserved: 0 }, 2)).toBe("low");
    expect(stockLevel({ stock: 2, sold: 0, reserved: 2 }, 2)).toBe("reserving");
    expect(stockLevel({ stock: 2, sold: 2, reserved: 0 }, 2)).toBe("out");
  });
  it("« stock bas » compte les cases, pas les paires", () => {
    const cells = [
      { stock: 2, sold: 0, reserved: 0 }, // 2 → bas
      { stock: 5, sold: 4, reserved: 0 }, // 1 → bas
      { stock: 9, sold: 0, reserved: 0 }, // ok
      { stock: 1, sold: 1, reserved: 0 }, // 0 → rupture
    ];
    expect(countLowCells(cells, 2)).toBe(2);
    expect(countOutCells(cells)).toBe(1);
  });
});

describe("permissions", () => {
  it("l'admin peut tout", () => {
    expect(can("admin", "settings.manage")).toBe(true);
  });
  it("le flow ne voit pas les rapports ni les paramètres", () => {
    expect(can("flow", "reports.view")).toBe(false);
    expect(can("flow", "settings.manage")).toBe(false);
    expect(can("flow", "orders.process")).toBe(true);
  });
  it("la comptabilité ne traite pas les commandes mais corrige la finance", () => {
    expect(can("accounting", "orders.process")).toBe(false);
    expect(can("accounting", "ledger.correction.create")).toBe(true);
  });
  it("annuler une vente hors plateforme : administrateur et comptabilité seulement", () => {
    expect(can("admin", "sales.offplatform.void")).toBe(true);
    expect(can("accounting", "sales.offplatform.void")).toBe(true);
    expect(can("flow", "sales.offplatform.void")).toBe(false);
    expect(can("flow", "sales.offplatform.create")).toBe(true);
  });
  it("rôle inconnu ou absent : tout refusé", () => {
    expect(can(null, "stock.view")).toBe(false);
    expect(can("client", "stock.view")).toBe(false);
  });
});
