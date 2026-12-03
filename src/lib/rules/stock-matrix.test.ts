import { describe, expect, it } from "vitest";

import {
  type MatrixProduct,
  availablePairs,
  cellOf,
  exportRows,
  filterStock,
  formula,
  heatClass,
  matrixSizes,
  stockTiles,
  timeLeft,
} from "./stock-matrix";

const sz = (id: string, sizeX10: number, stock: number, sold = 0, reserved = 0, offered = true) => ({ id, sizeX10, stock, sold, reserved, offered });
const dunk: MatrixProduct = {
  id: "d", name: "Nike Dunk Low Panda", brand: "Nike",
  sizes: [sz("a", 380, 2, 2), sz("b", 390, 2), sz("c", 400, 5, 1), sz("d", 420, 4, 1, 1), sz("e", 440, 9, 0, 0, false)],
};
const samba: MatrixProduct = { id: "s", name: "Adidas Samba OG", brand: "Adidas", sizes: [sz("f", 390, 3), sz("g", 405, 8)] };

describe("carte de stock", () => {
  it("colonnes = pointures proposées, triées, sans doublon", () =>
    expect(matrixSizes([dunk, samba])).toEqual([380, 390, 400, 405, 420]));
  it("case : disponible = stock − vendues − réservées", () => {
    expect(cellOf(dunk, 420, 2)).toMatchObject({ stock: 4, sold: 1, reserved: 1, available: 2, level: "low" });
    expect(cellOf(dunk, 440, 2)).toBeNull(); // retirée de la vente
    expect(cellOf(dunk, 405, 2)).toBeNull(); // jamais proposée
  });
  it("couleurs", () => {
    const h = (p: MatrixProduct, s: number) => heatClass(cellOf(p, s, 2), 2);
    expect(h(dunk, 380)).toBe("hout");
    expect(h(dunk, 390)).toBe("hlow");
    expect(h(dunk, 400)).toBe("h1");
    expect(h(samba, 405)).toBe("h3c");
    expect(h(samba, 380)).toBe("none");
    expect(heatClass(cellOf({ ...dunk, sizes: [sz("x", 400, 3, 0, 3)] }, 400, 2), 2)).toBe("hlow"); // 0 dispo mais réservée
  });
  it("tuiles : ruptures et stock bas comptent des cases", () => {
    expect(stockTiles([dunk, samba], 2)).toEqual({
      products: 2, productsInStock: 2, available: 2 + 4 + 2 + 3 + 8, reserved: 1, sold: 4,
      outCells: 1, outProducts: 1, lowCells: 2 + 0, lowProducts: 1,
    });
  });
  it("une case à 0 avec réservation n'est pas une rupture", () => {
    const p = { ...dunk, sizes: [sz("x", 400, 3, 0, 3)] };
    expect(stockTiles([p], 2)).toMatchObject({ outCells: 0, lowCells: 0, available: 0, reserved: 3 });
  });
  it("le seuil est configurable", () => expect(stockTiles([dunk, samba], 4).lowCells).toBeGreaterThan(stockTiles([dunk, samba], 2).lowCells));
  it("filtres et recherche", () => {
    expect(filterStock([dunk, samba], "out", "", 2).map((p) => p.id)).toEqual(["d"]);
    expect(filterStock([dunk, samba], "low", "", 2).map((p) => p.id)).toEqual(["d"]);
    expect(filterStock([dunk, samba], "all", "ADIDAS", 2).map((p) => p.id)).toEqual(["s"]);
  });
  it("paires disponibles d'un produit", () => expect(availablePairs(dunk, 2)).toBe(8));
  it("formule et minuteur", () => {
    expect(formula({ stock: 4, reserved: 1, sold: 1, available: 2 })).toBe("4 en stock − 1 réservée(s) − 1 vendue(s) = 2 disponible(s)");
    expect(timeLeft(1000 + 11 * 3600_000 + 42 * 60_000 + 5000, 1000)).toBe("11 h 42");
    expect(timeLeft(1000, 2000)).toBe("Expirée");
  });
  it("export", () => {
    const rows = exportRows([dunk, samba], 2);
    expect(rows[0]).toEqual(["Produit", "Marque", "EU 38", "EU 39", "EU 40", "EU 40,5", "EU 42", "Total disponible"]);
    expect(rows[1]).toEqual(["Nike Dunk Low Panda", "Nike", 0, 2, 4, "", 2, 8]);
  });
});
