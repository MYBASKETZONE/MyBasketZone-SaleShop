import { describe, expect, it } from "vitest";

import { filterCounts, headline, KANBAN_COLUMNS, kanbanColumnOf, type ListOrder, matchesFilter, matchesSearch, shownStatus } from "./orders-list";

const now = new Date("2026-12-01T12:00:00Z");
const base: ListOrder = {
  reference: "MBZ-4821",
  customerName: "Fifamè Dossou",
  status: "pending_payment",
  expiresAt: "2026-12-01T20:00:00Z",
  handedAt: null,
  contactVerified: false,
  isPreorder: false,
};
const o = (over: Partial<ListOrder>): ListOrder => ({ ...base, ...over });

describe("statut affiché", () => {
  it("une réservation expirée est interrompue sans attendre le cron", () => {
    expect(shownStatus(o({ expiresAt: "2026-12-01T11:00:00Z" }), now)).toBe("interrupted");
    expect(shownStatus(o({}), now)).toBe("pending_payment");
  });
});

describe("filtres", () => {
  const list = [
    o({ reference: "A" }),
    o({ reference: "B", contactVerified: true }),
    o({ reference: "C", status: "paid" }),
    o({ reference: "D", status: "handed_to_courier", handedAt: "2026-11-27T12:00:00Z" }),
    o({ reference: "E", status: "handed_to_courier", handedAt: "2026-11-30T12:00:00Z" }),
    o({ reference: "F", status: "delivered" }),
    o({ reference: "G", expiresAt: "2026-12-01T10:00:00Z" }),
  ];
  it("compte chaque filtre", () => {
    expect(filterCounts(list, now)).toEqual({ all: 7, pending: 2, toVerify: 1, paid: 3, preorder: 0, courier3d: 1, closed: 2 });
  });
  it("« contact à vérifier » ignore les commandes déjà vérifiées ou expirées", () => {
    expect(list.filter((x) => matchesFilter(x, "toVerify", now)).map((x) => x.reference)).toEqual(["A"]);
  });
  it("résumé", () => {
    expect(headline(list, now)).toBe("2 en attente · 1 contact à vérifier · 1 livraison à relancer");
    expect(headline([], now)).toBe("Aucune commande à traiter");
  });
});

describe("recherche", () => {
  it("référence, nom sans accents, 4 derniers chiffres", () => {
    const x = { ...base, phoneE164: "+2290197124580" };
    expect(matchesSearch(x, "mbz-4821")).toBe(true);
    expect(matchesSearch(x, "fifame")).toBe(true);
    expect(matchesSearch(x, "4580")).toBe(true);
    expect(matchesSearch(x, "9999")).toBe(false);
    expect(matchesSearch(x, "")).toBe(true);
    expect(matchesSearch(x, "12")).toBe(false);
  });
});

describe("précommandes et Kanban", () => {
  it("le filtre Précommande garde les précommandes encore en cours", () => {
    const list = [
      o({ reference: "A", isPreorder: true }),
      o({ reference: "B", isPreorder: true, status: "paid" }),
      o({ reference: "B2", isPreorder: true, status: "arrived" }),
      o({ reference: "C", isPreorder: true, status: "delivered" }),
      o({ reference: "D", isPreorder: true, status: "cancelled" }),
      o({ reference: "E", isPreorder: true, expiresAt: "2026-12-01T10:00:00Z" }),
      o({ reference: "F" }),
    ];
    expect(list.filter((x) => matchesFilter(x, "preorder", now)).map((x) => x.reference)).toEqual(["A", "B", "B2"]);
  });
  it("place chaque commande dans sa colonne ; les commandes closes sans livraison n'y sont pas", () => {
    expect(KANBAN_COLUMNS.map((c) => c.id)).toEqual(["pending", "paid", "preorder", "courier", "delivered"]);
    expect(kanbanColumnOf(o({}), now)).toBe("pending");
    expect(kanbanColumnOf(o({ status: "paid" }), now)).toBe("paid");
    expect(kanbanColumnOf(o({ status: "paid", isPreorder: true }), now)).toBe("preorder");
    expect(kanbanColumnOf(o({ status: "ordered_from_supplier", isPreorder: true }), now)).toBe("preorder");
    expect(kanbanColumnOf(o({ status: "arrived", isPreorder: true }), now)).toBe("preorder");
    expect(kanbanColumnOf(o({ status: "handed_to_courier", isPreorder: true }), now)).toBe("courier");
    expect(kanbanColumnOf(o({ status: "delivered" }), now)).toBe("delivered");
    expect(kanbanColumnOf(o({ status: "cancelled" }), now)).toBeNull();
    expect(kanbanColumnOf(o({ expiresAt: "2026-12-01T10:00:00Z" }), now)).toBeNull();
  });
});
