import { describe, expect, it } from "vitest";

import { parseCheckout } from "./checkout";
import { failureMessage } from "./checkout-errors";

describe("parseCheckout", () => {
  it("normalise les noms et le numéro", () => {
    expect(parseCheckout({ firstName: "  Afi ", lastName: "Kpodo  Agbo", phone: "01 23 45 67 47" })).toEqual({
      ok: true,
      firstName: "Afi",
      lastName: "Kpodo Agbo",
      phoneE164: "+2290123456747",
    });
  });
  it("signale chaque champ fautif", () => {
    const r = parseCheckout({ firstName: "", lastName: "x".repeat(61), phone: "123" });
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) {
      expect(Object.keys(r.errors).sort()).toEqual(["firstName", "lastName", "phone"]);
      expect(r.errors.firstName).toBe("Saisissez votre prénom.");
    }
  });
});

describe("failureMessage", () => {
  it("limite par numéro : annonce les paires restantes", () => {
    expect(failureMessage({ reason: "phone_limit", remainingPairsForPhone: 1 }, 12)).toMatchObject({ field: "phone" });
    expect(failureMessage({ reason: "phone_limit", remainingPairsForPhone: 1 }, 12).message).toContain("1 paire");
    expect(failureMessage({ reason: "phone_limit", remainingPairsForPhone: 0 }, 12).message).toContain("maximum");
  });
  it("pointure prise : renvoie les identifiants et la durée", () => {
    const m = failureMessage({ reason: "unavailable", unavailableSizeIds: ["a"] }, 12);
    expect(m.unavailableSizeIds).toEqual(["a"]);
    expect(m.message).toContain("12 h");
  });
  it("tous les cas ont un message", () => {
    for (const reason of ["phone_blocked", "empty_order", "order_too_large", "device_limit", "invalid_phone", "invalid_name", "unknown_size"] as const) {
      expect(failureMessage({ reason }, 12).message.length).toBeGreaterThan(5);
    }
  });
});
