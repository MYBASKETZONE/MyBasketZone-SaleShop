import { describe, expect, it } from "vitest";

import { checkReservationLimits, type ReservationLimitInput } from "./reservation-limits";

const base: ReservationLimitInput = {
  requestedPairs: 1,
  activeReservedPairsForPhone: 0,
  ordersFromDeviceLast24h: 0,
  maxReservedPairsPerPhone: 3,
  maxOrdersPerDevice24h: 3,
  phoneBlocked: false,
};
const check = (o: Partial<ReservationLimitInput>) => checkReservationLimits({ ...base, ...o });

describe("checkReservationLimits", () => {
  it("accepte une commande normale", () => {
    expect(check({})).toEqual({ ok: true });
    expect(check({ requestedPairs: 3 })).toEqual({ ok: true });
  });

  it("refuse plus de 3 paires dans une commande", () => {
    expect(check({ requestedPairs: 4 })).toMatchObject({ ok: false, reason: "order_too_large" });
  });

  it("refuse une commande vide ou non entière", () => {
    expect(check({ requestedPairs: 0 })).toMatchObject({ reason: "empty_order" });
    expect(check({ requestedPairs: 1.5 })).toMatchObject({ reason: "empty_order" });
  });

  it("limite à 3 paires réservées AU TOTAL par numéro, toutes commandes confondues", () => {
    expect(check({ activeReservedPairsForPhone: 2, requestedPairs: 1 })).toEqual({ ok: true });
    expect(check({ activeReservedPairsForPhone: 2, requestedPairs: 2 })).toEqual({
      ok: false,
      reason: "phone_limit",
      remainingPairsForPhone: 1,
    });
    expect(check({ activeReservedPairsForPhone: 3, requestedPairs: 1 })).toMatchObject({
      reason: "phone_limit",
      remainingPairsForPhone: 0,
    });
  });

  it("ne passe jamais en négatif si le paramètre est abaissé après coup", () => {
    expect(
      check({ maxReservedPairsPerPhone: 1, activeReservedPairsForPhone: 3 }),
    ).toMatchObject({ reason: "phone_limit", remainingPairsForPhone: 0 });
  });

  it("respecte le paramètre modifiable", () => {
    expect(check({ maxReservedPairsPerPhone: 5, activeReservedPairsForPhone: 3, requestedPairs: 2 })).toEqual({ ok: true });
  });

  it("limite à 3 commandes par appareil sur 24 h", () => {
    expect(check({ ordersFromDeviceLast24h: 2 })).toEqual({ ok: true });
    expect(check({ ordersFromDeviceLast24h: 3 })).toMatchObject({ reason: "device_limit" });
  });

  it("un numéro bloqué passe avant toute autre règle", () => {
    expect(check({ phoneBlocked: true, requestedPairs: 9 })).toMatchObject({ reason: "phone_blocked" });
  });
});
