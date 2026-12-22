import { describe, expect, it } from "vitest";

import { validateBlock, validateReason } from "./blocked-numbers";

describe("numéros bloqués", () => {
  it("numéro béninois valide et motif obligatoire", () => {
    expect(validateBlock("+229 01 61 00 00 07", "  Faux numéro  répété ")).toEqual({ ok: true, e164: "+2290161000007", reason: "Faux numéro répété" });
    expect(validateBlock("0161", "x").ok).toBe(false);
    expect(validateBlock("01 61 00 00 07", "   ")).toEqual({ ok: false, message: "Le motif est obligatoire." });
    expect(validateReason("x".repeat(201)).ok).toBe(false);
  });
});
