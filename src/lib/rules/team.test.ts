import { describe, expect, it } from "vitest";

import { activityLabel, initials, memberStatus, nameFromEmail, teamChangeError } from "./team";

describe("équipe", () => {
  it("statut : désactivé, invité (jamais connecté) ou actif", () => {
    expect(memberStatus({ banned: true, lastActivity: new Date() })).toBe("disabled");
    expect(memberStatus({ banned: false, lastActivity: null })).toBe("invited");
    expect(memberStatus({ banned: false, lastActivity: new Date() })).toBe("active");
  });
  it("nom tiré de l'e-mail", () => {
    expect(nameFromEmail("ruth.akpo@mybasketzone.com")).toBe("Ruth Akpo");
    expect(nameFromEmail("carine_HOUENOU@x.co")).toBe("Carine Houenou");
    expect(nameFromEmail("1234@x.co")).toBe("Membre");
    expect(initials("Ruth Akpo")).toBe("RA");
    expect(initials("Wesley")).toBe("W");
  });
  it("pas de changement sur soi-même, et toujours un administrateur actif", () => {
    const base = { actorId: "a", targetId: "b", targetRole: "admin" as const, targetActive: true };
    expect(teamChangeError({ kind: "role", ...base, targetId: "a", newRole: "flow", activeAdmins: 2 })).toMatch(/propre rôle/);
    expect(teamChangeError({ kind: "deactivate", ...base, targetId: "a", activeAdmins: 2 })).toMatch(/propre compte/);
    expect(teamChangeError({ kind: "role", ...base, newRole: "flow", activeAdmins: 1 })).toMatch(/au moins un Administrateur/);
    expect(teamChangeError({ kind: "deactivate", ...base, activeAdmins: 1 })).toMatch(/au moins un Administrateur/);
    expect(teamChangeError({ kind: "role", ...base, newRole: "flow", activeAdmins: 2 })).toBeNull();
    expect(teamChangeError({ kind: "role", ...base, targetRole: "flow", newRole: "accounting", activeAdmins: 1 })).toBeNull();
    expect(teamChangeError({ kind: "role", ...base, targetActive: false, newRole: "flow", activeAdmins: 1 })).toBeNull();
  });
  it("dernière activité", () => {
    const now = new Date("2026-12-22T12:00:00Z");
    expect(activityLabel(null, now)).toBe("Jamais connecté");
    expect(activityLabel(new Date("2026-12-22T11:59:30Z"), now)).toBe("À l’instant");
    expect(activityLabel(new Date("2026-12-22T11:56:00Z"), now)).toBe("Il y a 4 min");
    expect(activityLabel(new Date("2026-12-22T08:00:00Z"), now)).toMatch(/^Aujourd’hui, 09:00/);
    expect(activityLabel(new Date("2026-12-21T17:20:00Z"), now)).toMatch(/^Hier, 18:20/);
    expect(activityLabel(new Date("2026-11-02T10:00:00Z"), now)).toBe("2 nov.");
  });
});
