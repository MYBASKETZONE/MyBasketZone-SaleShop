import { describe, expect, it } from "vitest";

import { elapsedPercent, formatDateTime, formatTime, remaining, formatCampaignDate, formatCampaignShort, formatJournalWhen } from "./time";

describe("fuseau Africa/Porto-Novo (UTC+1)", () => {
  it("affiche l'heure locale", () => {
    expect(formatTime(new Date("2026-11-18T13:14:00Z"))).toBe("14:14");
    expect(formatTime(new Date("2026-11-18T23:30:00Z"))).toBe("00:30");
  });
  it("affiche date et heure", () => {
    expect(formatDateTime(new Date("2026-11-18T01:14:00Z"))).toBe("18 nov. 2026 à 02:14");
  });
});

describe("remaining", () => {
  const expires = new Date("2026-11-18T12:00:00Z");
  it("arrondit à la minute supérieure", () => {
    expect(remaining(expires, new Date("2026-11-18T00:00:01Z")).label).toBe("12 h 00");
    expect(remaining(expires, new Date("2026-11-18T00:00:00Z")).label).toBe("12 h 00");
    expect(remaining(expires, new Date("2026-11-18T03:19:10Z")).label).toBe("8 h 41");
  });
  it("jamais négatif : expirée dès l'heure d'expiration", () => {
    expect(remaining(expires, expires)).toMatchObject({ expired: true, label: "0 h 00" });
    expect(remaining(expires, new Date("2026-11-19T00:00:00Z")).expired).toBe(true);
  });
});

describe("elapsedPercent", () => {
  const reserved = new Date("2026-11-18T00:00:00Z");
  const expires = new Date("2026-11-18T12:00:00Z");
  it("borne entre 0 et 100", () => {
    expect(elapsedPercent(reserved, expires, new Date("2026-11-17T00:00:00Z"))).toBe(0);
    expect(elapsedPercent(reserved, expires, new Date("2026-11-18T06:00:00Z"))).toBe(50);
    expect(elapsedPercent(reserved, expires, new Date("2026-11-19T00:00:00Z"))).toBe(100);
  });
});

describe("dates de campagne", () => {
  it("heure du Bénin, minutes seulement si besoin", () => {
    expect(formatCampaignDate(new Date("2026-11-30T22:00:00Z"))).toBe("Lun. 30 nov. 2026 · 23 h");
    expect(formatCampaignShort(new Date("2026-11-30T22:00:00Z"))).toBe("lun. 30 nov. à 23 h");
    expect(formatCampaignDate(new Date("2026-12-09T15:19:00Z"))).toBe("Mer. 9 déc. 2026 · 16 h 19");
  });
});

describe("formatJournalWhen", () => {
  const now = new Date("2026-12-21T15:00:00Z"); // lundi 21 déc., 16:00 au Bénin
  it("aujourd'hui, cette semaine, plus ancien", () => {
    expect(formatJournalWhen(new Date("2026-12-21T09:12:00Z"), now)).toBe("Auj. 10:12");
    expect(formatJournalWhen(new Date("2026-12-18T17:40:00Z"), now)).toBe("Ven. 18:40");
    expect(formatJournalWhen(new Date("2026-12-02T09:12:00Z"), now)).toBe("2 déc. 10:12");
  });
});
