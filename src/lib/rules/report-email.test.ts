import { describe, expect, it } from "vitest";

import { buildReport } from "./report";
import { buildWeeklyEmail, weeklyFigures } from "./report-email";
import { resolveWeek } from "./stats";

const week = resolveWeek("2026-12-14", new Date("2026-12-21T19:00:00Z"));
if (!week.ok) throw new Error("semaine");
const at = (iso: string) => new Date(iso);
const report = buildReport(
  [
    { at: at("2026-12-14T10:00:00Z"), kind: "sale", revenueFcfa: 128_000, profitFcfa: 34_000 },
    { at: at("2026-12-15T10:00:00Z"), kind: "sale", revenueFcfa: 210_000, profitFcfa: 58_000 },
    { at: at("2026-12-16T10:00:00Z"), kind: "refund", revenueFcfa: -65_000, profitFcfa: -22_500, ref: "MBZ-3390" },
  ],
  [{ day: "2026-12-14", pairs: 2 }, { day: "2026-12-15", pairs: 3 }],
  week.period,
);
const figures = weeklyFigures(report, { interrupted: 4, cancelled: 1 });
const input = { label: week.period.label, report, figures, prevRevenueFcfa: 200_000, prevProfitFcfa: null, prevPairs: 3, reportsUrl: "https://exemple.test/admin/reports?w=2026-12-14", test: false };

describe("weeklyFigures", () => {
  it("net des remboursements, remboursé en positif", () => {
    expect(figures).toEqual({ revenueFcfa: 273_000, profitFcfa: 69_500, pairs: 5, interrupted: 4, cancelled: 1, refundedFcfa: 65_000 });
  });
});

describe("buildWeeklyEmail", () => {
  const mail = buildWeeklyEmail(input);
  it("objet avec la semaine ; marqué [Test] pour un test", () => {
    expect(mail.subject).toBe("Rapport de la semaine · du 14 au 20 déc.");
    expect(buildWeeklyEmail({ ...input, test: true }).subject.startsWith("[Test] ")).toBe(true);
  });
  it("texte : chiffres, tendance, remboursement, lien", () => {
    const text = mail.text.replace(/[\u00a0\u202f]/g, " ");
    expect(text).toContain("Paires vendues : 5 (+ 2 vs semaine précédente)");
    expect(text).toContain("CA net : 273 000 FCFA (+ 37 % vs semaine précédente)");
    expect(text).toContain("Bénéfice net : 69 500 FCFA (pas de semaine précédente comparable)");
    expect(text).toContain("Interrompues · annulées : 4 · 1 (Remboursé : 65 000 FCFA)");
    expect(text).toContain("Remboursement (MBZ-3390)");
    expect(text).toContain("https://exemple.test/admin/reports?w=2026-12-14");
  });
  it("HTML : échappe le texte, 7 jours, pas de lien sans adresse", () => {
    expect(buildWeeklyEmail({ ...input, label: "<b>x</b>" }).html).not.toContain("<b>x</b>");
    expect((mail.html.match(/height:14px;width:\d+%/g) ?? []).length).toBe(7);
    expect(buildWeeklyEmail({ ...input, reportsUrl: "" }).html).not.toContain("<a href");
  });
});
