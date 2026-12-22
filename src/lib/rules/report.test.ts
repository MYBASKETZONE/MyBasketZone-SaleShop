import { describe, expect, it } from "vitest";

import { buildReport, reportCsv, shortAmount } from "./report";
import { resolveWeek } from "./stats";

const week = resolveWeek("2026-12-14", new Date("2026-12-21T13:32:00Z"));
if (!week.ok) throw new Error("semaine");
const at = (iso: string) => new Date(iso);
const rows = [
  { at: at("2026-12-14T10:00:00Z"), kind: "sale", revenueFcfa: 128_000, profitFcfa: 34_000 },
  { at: at("2026-12-15T10:00:00Z"), kind: "sale", revenueFcfa: 210_000, profitFcfa: 58_000 },
  { at: at("2026-12-15T11:00:00Z"), kind: "correction", revenueFcfa: 0, profitFcfa: -1_000 },
  { at: at("2026-12-16T10:00:00Z"), kind: "refund", revenueFcfa: -65_000, profitFcfa: -22_500, ref: "MBZ-3390" },
  { at: at("2026-12-10T10:00:00Z"), kind: "sale", revenueFcfa: 999_999, profitFcfa: 1 }, // semaine d'avant
];
const report = buildReport(rows, [{ day: "2026-12-14", pairs: 2 }, { day: "2026-12-15", pairs: 3 }], week.period);

describe("buildReport", () => {
  it("une ligne par jour avec revient et marge ; les corrections comptent le jour où elles sont saisies", () => {
    expect(report.days).toHaveLength(7);
    expect(report.days[0]).toMatchObject({ pairs: 2, revenueFcfa: 128_000, costFcfa: 94_000, profitFcfa: 34_000, margin: 27 });
    expect(report.days[1]).toMatchObject({ pairs: 3, revenueFcfa: 210_000, costFcfa: 153_000, profitFcfa: 57_000, isBest: true });
    expect(report.days[2]).toMatchObject({ revenueFcfa: 0, margin: null, isBest: false });
  });
  it("les remboursements sont une ligne à part, déduits du total net", () => {
    expect(report.returns).toEqual([{ at: at("2026-12-16T10:00:00Z"), kind: "refund", ref: "MBZ-3390", revenueFcfa: -65_000, profitFcfa: -22_500 }]);
    expect(report.totals).toMatchObject({ pairs: 5, revenueFcfa: 273_000, profitFcfa: 68_500, costFcfa: 204_500, margin: 25 });
    expect(report.maxRevenueFcfa).toBe(210_000);
  });
  it("étiquettes courtes", () => {
    expect(shortAmount(128_000)).toBe("128 k");
    expect(shortAmount(1_250_000)).toBe("1,25 M");
    expect(shortAmount(500)).toBe("500");
  });
  it("CSV pour Excel : BOM, point-virgule, nombres entiers", () => {
    const csv = reportCsv("Semaine du 14 au 20 déc.", report, (r) => `Remboursement ${r.ref}`);
    expect(csv.startsWith("\uFEFFSemaine")).toBe(true);
    const lines = csv.split("\r\n");
    expect(lines[2]).toBe("Jour;Paires;Ventes (FCFA);Prix de revient (FCFA);Bénéfice (FCFA);Marge (%)");
    expect(lines[3]).toBe("Lun 14;2;128000;94000;34000;27");
    expect(csv).toContain("Remboursement MBZ-3390;;-65000;;-22500;");
    expect(csv).toContain("Total net;5;273000;204500;68500;25");
  });
});
