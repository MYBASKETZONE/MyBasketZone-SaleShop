import { describe, expect, it } from "vitest";

import { formatNational, maskPhone, parseBeninPhone } from "./phone";

describe("parseBeninPhone", () => {
  it("accepte 10 chiffres commençant par 01, avec espaces ou tirets", () => {
    expect(parseBeninPhone("01 23 45 67 47")).toEqual({ ok: true, e164: "+2290123456747", national: "0123456747" });
    expect(parseBeninPhone("01-23-45-67-47")).toMatchObject({ ok: true, e164: "+2290123456747" });
  });
  it("accepte l'indicatif saisi par le client", () => {
    expect(parseBeninPhone("+229 01 23 45 67 47")).toMatchObject({ e164: "+2290123456747" });
    expect(parseBeninPhone("00229 0123456747")).toMatchObject({ e164: "+2290123456747" });
    expect(parseBeninPhone("2290123456747")).toMatchObject({ e164: "+2290123456747" });
  });
  it("refuse les formats invalides avec un message", () => {
    expect(parseBeninPhone("")).toMatchObject({ ok: false, message: "Saisissez votre numéro WhatsApp." });
    expect(parseBeninPhone("12345678")).toMatchObject({ ok: false });
    expect(parseBeninPhone("0223456747")).toMatchObject({ ok: false });
    expect(parseBeninPhone("01 23 45 67 4x")).toMatchObject({ ok: false });
    expect(parseBeninPhone("+33 6 12 34 56 78")).toMatchObject({ ok: false });
  });
});

describe("affichage", () => {
  it("formate et masque", () => {
    expect(formatNational("0123456747")).toBe("01 23 45 67 47");
    expect(maskPhone("+2290123456747")).toBe("+229 01 •• •• •• 47");
    expect(maskPhone("n'importe quoi")).toBe("••••");
  });
});
