import { describe, expect, it } from "vitest";

import { confirmationMessage, isE164, whatsappLink } from "./whatsapp";

describe("whatsappLink", () => {
  it("construit un lien wa.me sans le « + » et encode le message", () => {
    expect(whatsappLink("+22901234567", "Bonjour, je confirme ma commande MBZ-4821")).toBe(
      "https://wa.me/22901234567?text=Bonjour%2C%20je%20confirme%20ma%20commande%20MBZ-4821",
    );
    expect(whatsappLink("+22901234567")).toBe("https://wa.me/22901234567");
  });
  it("refuse un numéro absent ou mal formé", () => {
    expect(whatsappLink(null)).toBeNull();
    expect(whatsappLink("0112345678")).toBeNull();
    expect(whatsappLink("+0123456789")).toBeNull();
    expect(isE164("+229 01 23")).toBe(false);
  });
  it("message de confirmation", () => {
    expect(confirmationMessage("MBZ-K7P4QX")).toBe("Bonjour, je confirme ma commande MBZ-K7P4QX");
  });
});
