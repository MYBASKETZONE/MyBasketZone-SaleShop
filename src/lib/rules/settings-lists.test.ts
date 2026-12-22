import { describe, expect, it } from "vitest";

import { addForbiddenWord, addReportEmail, isEmail, removeForbiddenWord, removeReportEmail } from "./settings-lists";

describe("mots interdits", () => {
  it("minuscules, espaces nettoyés, sans doublon", () => {
    expect(addForbiddenWord(["faux"], "  Arnaque ")).toEqual({ ok: true, value: ["faux", "arnaque"] });
    expect(addForbiddenWord(["faux"], "FAUX")).toEqual({ ok: false, message: "Ce mot est déjà dans la liste." });
  });
  it("trop court ou trop long refusé", () => {
    expect(addForbiddenWord([], "a").ok).toBe(false);
    expect(addForbiddenWord([], "x".repeat(31)).ok).toBe(false);
  });
  it("retirer", () => {
    expect(removeForbiddenWord(["a1", "b2"], "a1")).toEqual({ ok: true, value: ["b2"] });
    expect(removeForbiddenWord(["a1"], "zz").ok).toBe(false);
  });
});

describe("e-mails du rapport", () => {
  it("valide et normalise", () => {
    expect(isEmail("wesley@mybasketzone.com")).toBe(true);
    expect(isEmail("pas un mail")).toBe(false);
    expect(isEmail("a@b")).toBe(false);
    expect(addReportEmail([], " Ruth@MyBasketZone.com ")).toEqual({ ok: true, value: ["ruth@mybasketzone.com"] });
    expect(addReportEmail(["ruth@mybasketzone.com"], "ruth@mybasketzone.com").ok).toBe(false);
  });
  it("garde au moins un destinataire", () => {
    expect(removeReportEmail(["a@b.co"], "a@b.co").ok).toBe(false);
    expect(removeReportEmail(["a@b.co", "c@d.co"], "a@b.co")).toEqual({ ok: true, value: ["c@d.co"] });
  });
});
