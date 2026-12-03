import { describe, expect, it } from "vitest";

import { validateLogin } from "./login-validation";

describe("validateLogin (messages de la maquette)", () => {
  it("champs vides", () => {
    expect(validateLogin("", "")).toEqual({ mail: "Saisissez votre e-mail.", password: "Saisissez votre mot de passe." });
    expect(validateLogin("   ", "x")).toMatchObject({ mail: "Saisissez votre e-mail." });
  });
  it("e-mail invalide", () => {
    for (const bad of ["prenom", "a@b", "a b@c.com", "@x.fr"]) {
      expect(validateLogin(bad, "x").mail).toBe("Cet e-mail n’est pas valide.");
    }
  });
  it("valide", () => {
    expect(validateLogin(" ruth@mybasketzone.com ", "secret")).toEqual({ mail: "", password: "" });
  });
});
