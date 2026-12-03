import { describe, expect, it } from "vitest";

import {
  generateOrderReference,
  generateTrackingToken,
  REFERENCE_ALPHABET,
} from "./order-reference";

describe("generateOrderReference", () => {
  it("a le format MBZ- + 6 caractères sans ambiguïté", () => {
    for (let i = 0; i < 200; i++) {
      expect(generateOrderReference()).toMatch(/^MBZ-[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/);
    }
  });

  it("n'utilise jamais 0, O, 1, I ni L", () => {
    expect(REFERENCE_ALPHABET).not.toMatch(/[01OIL]/);
  });

  it("n'est pas séquentielle : 5 000 références, aucun doublon", () => {
    const seen = new Set(Array.from({ length: 5000 }, () => generateOrderReference()));
    expect(seen.size).toBe(5000);
  });

  it("rejette les octets qui biaiseraient la répartition (≥ 248)", () => {
    // 255 et 248 sont rejetés ; seuls 0, 1, 2… sont retenus → « AB C… »
    const feed = [255, 248, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const ref = generateOrderReference(() => Uint8Array.from(feed), 6);
    expect(ref).toBe("MBZ-ABCDEF");
  });

  it("est déterministe avec un hasard injecté", () => {
    const fixed = () => Uint8Array.from({ length: 12 }, (_, i) => i);
    expect(generateOrderReference(fixed)).toBe(generateOrderReference(fixed));
  });
});

describe("generateTrackingToken", () => {
  it("fait 43 caractères base64url", () => {
    const t = generateTrackingToken();
    expect(t).toHaveLength(43);
    expect(t).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("est unique d'un appel à l'autre", () => {
    const seen = new Set(Array.from({ length: 2000 }, () => generateTrackingToken()));
    expect(seen.size).toBe(2000);
  });
});
