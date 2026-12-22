import { describe, expect, it } from "vitest";

import { stockPayload } from "./push";
import { stockAlerts, type StockDrop } from "./stock-alerts";

const drop = (before: number, after: number, sizeId = "a"): StockDrop => ({ sizeId, productName: "Campus", sizeX10: 380, before, after });
const alerted = (before: number, after: number, threshold = 2) => stockAlerts([drop(before, after)], threshold).length === 1;

describe("stockAlerts", () => {
  it("au passage sous le seuil, puis à la rupture", () => {
    expect(alerted(3, 2)).toBe(true);
    expect(alerted(5, 1)).toBe(true);
    expect(alerted(1, 0)).toBe(true);
    expect(alerted(3, 0)).toBe(true);
  });
  it("pas à chaque paire déjà sous le seuil, ni au-dessus, ni quand le stock remonte", () => {
    expect(alerted(2, 1)).toBe(false);
    expect(alerted(6, 4)).toBe(false);
    expect(alerted(1, 3)).toBe(false);
    expect(alerted(0, 0)).toBe(false);
  });
  it("suit le seuil des Paramètres (0 = seulement les ruptures)", () => {
    expect(alerted(6, 4, 5)).toBe(true);
    expect(alerted(3, 2, 0)).toBe(false);
    expect(alerted(1, 0, 0)).toBe(true);
  });
});

describe("stockPayload", () => {
  it("une ligne par pointure, trois au plus, et le titre selon la gravité", () => {
    expect(stockPayload([drop(3, 2)])).toMatchObject({ title: "Stock bas", body: "Campus · EU 38 : plus que 2", url: "/admin/stock" });
    expect(stockPayload([drop(1, 0)])).toMatchObject({ title: "Rupture de stock", body: "Campus · EU 38 : épuisée" });
    const many = stockPayload([drop(1, 0, "a"), drop(3, 2, "b"), drop(3, 1, "c"), drop(3, 1, "d"), drop(3, 1, "e")]);
    expect(many.title).toBe("Stock bas");
    expect(many.body.split("\n")).toHaveLength(4);
    expect(many.body).toContain("et 2 autres pointures");
  });
});
