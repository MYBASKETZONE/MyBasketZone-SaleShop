import { describe, expect, it } from "vitest";

import { addDays, dayKey, deltaPercent, marginPercent, orderBucket, resolvePeriod, resolveWeek, sparkPoints, startOfDay, summarize, weekLabel, weekStart } from "./stats";

// 21 déc. 2026, 14:32 au Bénin = 13:32 UTC.
const NOW = new Date("2026-12-21T13:32:00Z");
const ok = (input: Parameters<typeof resolvePeriod>[0]) => {
  const r = resolvePeriod(input, NOW);
  if (!r.ok) throw new Error(r.message);
  return r.period;
};

describe("jours du Bénin", () => {
  it("minuit béninois = 23 h UTC la veille", () => {
    expect(startOfDay("2026-12-21")?.toISOString()).toBe("2026-12-20T23:00:00.000Z");
    expect(startOfDay("2026-02-30")).toBeNull();
    expect(startOfDay("n'importe quoi")).toBeNull();
  });
  it("un instant à 00 h 30 au Bénin appartient au jour béninois", () => {
    expect(dayKey(new Date("2026-12-20T23:30:00Z"))).toBe("2026-12-21");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-12-21", -29)).toBe("2026-11-22");
  });
});

describe("resolvePeriod", () => {
  it("aujourd'hui : tranches de 2 h jusqu'à maintenant, comparée à la semaine dernière à la même heure", () => {
    const p = ok({ id: "today" });
    expect(p.from.toISOString()).toBe("2026-12-20T23:00:00.000Z");
    expect(p.buckets).toHaveLength(8); // 00 h … 14 h
    expect(p.buckets[7].label).toBe("14 h");
    expect(p.prevFrom.toISOString()).toBe("2026-12-13T23:00:00.000Z");
    expect(p.prevTo.toISOString()).toBe("2026-12-14T13:32:00.000Z");
  });
  it("7 jours : 7 jours calendaires dont aujourd'hui, comparés aux 7 précédents", () => {
    const p = ok({ id: "7d" });
    expect(p.fromKey).toBe("2026-12-15");
    expect(p.buckets).toHaveLength(7);
    expect(p.buckets[0].label).toBe("Mar 15");
    expect(p.buckets[6].label).toBe("Lun 21");
    expect(p.prevTo.getTime()).toBe(p.from.getTime());
    expect(p.prevFrom.toISOString()).toBe("2026-12-07T23:00:00.000Z");
  });
  it("30 jours : par semaine, la dernière peut être partielle", () => {
    const p = ok({ id: "30d" });
    expect(p.days).toBe(30);
    expect(p.buckets.map((b) => b.label)).toEqual(["Sem. du 22", "Sem. du 29", "Sem. du 6", "Sem. du 13", "Sem. du 20"]);
    expect(p.buckets[4].to.getTime()).toBe(p.to.getTime());
  });
  it("personnalisée : par jour jusqu'à 14 jours, par semaine au-delà", () => {
    expect(ok({ id: "custom", from: "2026-12-12", to: "2026-12-18" }).granularity).toBe("day");
    expect(ok({ id: "custom", from: "2026-12-12", to: "2026-12-18" }).label).toBe("12 – 18 déc.");
    expect(ok({ id: "custom", from: "2026-11-01", to: "2026-11-30" }).granularity).toBe("week");
    expect(ok({ id: "custom", from: "2026-12-18", to: "2026-12-18" }).label).toBe("18 déc.");
  });
  it("refuse les dates incohérentes", () => {
    expect(resolvePeriod({ id: "custom" }, NOW).ok).toBe(false);
    expect(resolvePeriod({ id: "custom", from: "2026-12-18", to: "2026-12-12" }, NOW).ok).toBe(false);
    expect(resolvePeriod({ id: "custom", from: "2026-12-18", to: "2026-12-30" }, NOW).ok).toBe(false);
    expect(resolvePeriod({ id: "custom", from: "2025-01-01", to: "2026-12-21" }, NOW).ok).toBe(false);
    expect(resolvePeriod({ id: "custom", from: "2026-02-31", to: "2026-12-21" }, NOW).ok).toBe(false);
  });
});

describe("summarize", () => {
  const p = ok({ id: "7d" });
  const at = (iso: string) => new Date(iso);
  const rows = [
    { at: at("2026-12-16T10:00:00Z"), kind: "sale", revenueFcfa: 100_000, profitFcfa: 30_000 },
    { at: at("2026-12-18T10:00:00Z"), kind: "offplatform_sale", revenueFcfa: 65_000, profitFcfa: 22_500 },
    { at: at("2026-12-18T12:00:00Z"), kind: "refund", revenueFcfa: -65_000, profitFcfa: -22_500 },
    { at: at("2026-12-19T10:00:00Z"), kind: "correction", revenueFcfa: 0, profitFcfa: -12_000 },
    { at: at("2026-12-10T10:00:00Z"), kind: "sale", revenueFcfa: 80_000, profitFcfa: 20_000 }, // période précédente
    { at: at("2026-11-01T10:00:00Z"), kind: "sale", revenueFcfa: 999, profitFcfa: 999 }, // hors champ
  ];
  const s = summarize(rows, p);
  it("CA et bénéfice nets des remboursements et corrections", () => {
    expect(s.revenueFcfa).toBe(100_000);
    expect(s.profitFcfa).toBe(18_000);
    expect(s.refundsFcfa).toBe(-65_000);
    expect(s.refundCount).toBe(1);
  });
  it("compare à la période précédente et trouve le meilleur jour", () => {
    expect(s.prevRevenueFcfa).toBe(80_000);
    expect(deltaPercent(s.revenueFcfa, s.prevRevenueFcfa)).toEqual({ text: "+ 25 %", up: true });
    expect(s.best).toEqual({ label: "Mer 16", revenueFcfa: 100_000 });
    expect(s.series).toHaveLength(7);
    expect(s.series.reduce((n, x) => n + x.revenueFcfa, 0)).toBe(s.revenueFcfa);
  });
  it("sans écriture précédente : pas de variation", () => {
    expect(summarize(rows.slice(0, 4), p).prevRevenueFcfa).toBeNull();
    expect(deltaPercent(10, null)).toBeNull();
    expect(deltaPercent(80, 100)).toEqual({ text: "− 20 %", up: false });
  });
});

describe("petits calculs", () => {
  it("marge", () => {
    expect(marginPercent(1_245_000, 342_600)).toBe(28);
    expect(marginPercent(0, 0)).toBeNull();
  });
  it("courbe : le maximum en haut, le dernier point est renvoyé", () => {
    const s = sparkPoints([0, 50, 100]);
    expect(s.points.split(" ")).toHaveLength(3);
    expect(s.end.x).toBe(300);
    expect(s.end.y).toBeLessThan(10);
    expect(sparkPoints([5]).points).not.toBe("");
  });
  it("statuts des commandes, réservation échue = interrompue", () => {
    expect(orderBucket("delivered", false)).toBe("finalized");
    expect(orderBucket("pending_payment", true)).toBe("interrupted");
    expect(orderBucket("pending_payment", false)).toBe("inProgress");
    expect(orderBucket("handed_to_courier", false)).toBe("inProgress");
    expect(orderBucket("cancelled", false)).toBe("cancelled");
    expect(orderBucket("interrupted", false)).toBe("interrupted");
  });
});

describe("semaines des rapports", () => {
  it("la semaine va du lundi au dimanche", () => {
    expect(weekStart("2026-12-21")).toBe("2026-12-21"); // un lundi
    expect(weekStart("2026-12-27")).toBe("2026-12-21"); // le dimanche d'après
    expect(weekStart("2026-12-20")).toBe("2026-12-14"); // un dimanche
    expect(weekLabel("2026-12-14")).toBe("Semaine du 14 au 20 déc.");
    expect(weekLabel("2026-11-30")).toBe("Semaine du 30 nov. au 6 déc.");
  });
  it("sept jours affichés, comparés à la semaine précédente ; pas de semaine future", () => {
    const r = resolveWeek(undefined, NOW);
    if (!r.ok) throw new Error(r.message);
    expect(r.startKey).toBe("2026-12-21");
    expect(r.period.buckets).toHaveLength(7);
    expect(r.period.buckets[0].label).toBe("Lun 21");
    expect(r.prevKey).toBe("2026-12-14");
    expect(r.nextKey).toBeNull();
    const past = resolveWeek("2026-12-16", NOW);
    if (!past.ok) throw new Error(past.message);
    expect(past.startKey).toBe("2026-12-14");
    expect(past.nextKey).toBe("2026-12-21");
    const future = resolveWeek("2027-03-01", NOW);
    expect(future.ok && future.startKey).toBe("2026-12-21");
    expect(resolveWeek("nimporte", NOW).ok).toBe(false);
  });
});
