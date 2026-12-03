import { describe, expect, it } from "vitest";

import { displayStatus, timeline } from "./order-status";

const future = new Date("2026-11-19T00:00:00Z");
const past = new Date("2026-11-17T00:00:00Z");
const now = new Date("2026-11-18T00:00:00Z");

describe("displayStatus", () => {
  it("une réservation expirée est interrompue sans attendre le cron", () => {
    expect(displayStatus("pending_payment", past, now)).toBe("interrupted");
    expect(displayStatus("pending_payment", now, now)).toBe("interrupted");
    expect(displayStatus("pending_payment", future, now)).toBe("pending_payment");
  });
  it("les autres statuts ne dépendent pas de l'expiration", () => {
    expect(displayStatus("paid", past, now)).toBe("paid");
    expect(displayStatus("cancelled", past, now)).toBe("cancelled");
  });
});

describe("timeline", () => {
  const states = (s: Parameters<typeof timeline>[0]) => timeline(s).map((x) => x.state);
  it("en attente : validée faite, paiement en cours", () => {
    expect(states("pending_payment")).toEqual(["done", "current", "todo", "todo"]);
  });
  it("payée, remise, livrée avancent la frise", () => {
    expect(states("paid")).toEqual(["done", "done", "current", "todo"]);
    expect(states("handed_to_courier")).toEqual(["done", "done", "done", "current"]);
    expect(states("delivered")).toEqual(["done", "done", "done", "done"]);
  });
});

describe("timeline d'une précommande", () => {
  const states = (s: Parameters<typeof timeline>[0]) => timeline(s, true).map((x) => x.state);
  it("ajoute fournisseur et arrivée après le paiement", () => {
    expect(timeline("paid", true).map((s) => s.key)).toEqual(["validated", "payment", "supplier", "arrival", "courier", "delivered"]);
    expect(timeline("paid").map((s) => s.key)).toEqual(["validated", "payment", "courier", "delivered"]);
  });
  it("avance étape par étape", () => {
    expect(states("paid")).toEqual(["done", "done", "current", "todo", "todo", "todo"]);
    expect(states("ordered_from_supplier")).toEqual(["done", "done", "done", "current", "todo", "todo"]);
    expect(states("arrived")).toEqual(["done", "done", "done", "done", "current", "todo"]);
    expect(states("handed_to_courier")).toEqual(["done", "done", "done", "done", "done", "current"]);
    expect(states("delivered")).toEqual(["done", "done", "done", "done", "done", "done"]);
  });
});
