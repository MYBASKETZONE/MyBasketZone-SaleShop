import { describe, expect, it } from "vitest";

import { arrivalMessage, confirmationMessage, isE164, lateHandoverMessage, whatsappLink } from "./whatsapp";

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

describe("messages de précommande", () => {
  const preorder = { campaignName: "Drop janvier", endsLabel: "14 déc. 2026", pairs: ["530 · EU 42", "Campus · EU 43"] };
  it("la confirmation rappelle campagne, paires et arrivage, sans montant", () => {
    const m = confirmationMessage("MBZ-AB12", preorder);
    expect(m).toContain("précommande MBZ-AB12 (Drop janvier)");
    expect(m).toContain("• 530 · EU 42\n• Campus · EU 43");
    expect(m).toContain("14 déc. 2026");
    expect(m).not.toContain("FCFA");
    expect(confirmationMessage("MBZ-AB12", null)).toBe("Bonjour, je confirme ma commande MBZ-AB12");
  });
  it("le message d'arrivée liste les paires et donne le lien de suivi", () => {
    const m = arrivalMessage({ firstName: "Afi", reference: "MBZ-AB12", pairs: ["530 · EU 42"], trackingUrl: "https://x.test/suivi/abc" });
    expect(m).toContain("Bonne nouvelle Afi");
    expect(m).toContain("Suivi : https://x.test/suivi/abc");
  });
});

describe("lateHandoverMessage", () => {
  it("salue par le prénom, cite la référence, ne parle jamais d'argent", () => {
    const m = lateHandoverMessage("Fifamè", "MBZ-7Z3WE8");
    expect(m).toContain("Bonjour Fifamè");
    expect(m).toContain("MBZ-7Z3WE8");
    expect(m).not.toMatch(/FCFA|payer|paiement/i);
  });
});
