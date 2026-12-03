import { describe, expect, it } from "vitest";

import { formatFcfa } from "./money";
import { describeEvent } from "./order-events";

describe("describeEvent", () => {
  it("commande créée par le client", () => {
    expect(describeEvent({ type: "created", actorName: null, data: { pairs: 2 } }, "Afi K.")).toEqual({
      who: "Afi K. · client",
      text: "Commande validée sur le site · 2 paires réservées",
      tone: "sig",
    });
  });
  it("paiement et annulation gardent l'auteur et les montants", () => {
    expect(describeEvent({ type: "paid", actorName: "Ruth A.", data: {} }, "x")).toMatchObject({ who: "Ruth A.", tone: "acid" });
    const c = describeEvent({ type: "cancelled", actorName: "Ruth A.", data: { reason: "exchange_impossible", refundFcfa: 65_000 } }, "x");
    expect(c.text).toBe(`Commande annulée · Échange impossible · remboursement ${formatFcfa(65_000)}`);
  });
  it("échange : pièces, pointures et écart", () => {
    const e = describeEvent({ type: "exchanged", actorName: "Ruth A.", data: { fromName: "Samba", fromSizeX10: 425, toName: "Campus", toSizeX10: 430, diffFcfa: 5_000 } }, "x");
    expect(e).toMatchObject({ who: "Ruth A.", tone: "acid" });
    expect(e.text).toBe(`Échange · Samba EU 42,5 → Campus EU 43 · écart + ${formatFcfa(5_000)}`);
    expect(describeEvent({ type: "exchanged", actorName: null, data: { fromName: "A", fromSizeX10: 420, toName: "B", toSizeX10: 420, diffFcfa: -3_000 } }, "x").text).toContain(`écart ${formatFcfa(-3_000)}`);
    expect(describeEvent({ type: "exchanged", actorName: null, data: { fromName: "A", fromSizeX10: 420, toName: "A", toSizeX10: 425, diffFcfa: 0 } }, "x").text).toBe("Échange · A EU 42 → A EU 42,5");
  });
  it("réception par le client", () => {
    expect(describeEvent({ type: "delivered", actorName: null, data: { by: "customer" } }, "Afi K.").who).toBe("Afi K. · client");
  });
  it("type inconnu : affiché tel quel, jamais d'erreur", () => {
    expect(describeEvent({ type: "autre", actorName: null, data: null }, "x")).toMatchObject({ text: "autre" });
  });
});
