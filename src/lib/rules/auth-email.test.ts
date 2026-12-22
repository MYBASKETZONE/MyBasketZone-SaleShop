import { describe, expect, it } from "vitest";

import { buildAccessEmail, isInvitation } from "./auth-email";

const reset = (cb: string) => `https://site.test/api/auth/reset-password/tok123?callbackURL=${encodeURIComponent(cb)}`;

describe("e-mail d'accès", () => {
  it("reconnaît une invitation à son paramètre", () => {
    expect(isInvitation(reset("https://site.test/admin/reset-password?invited=1"))).toBe(true);
    expect(isInvitation(reset("https://site.test/admin/reset-password"))).toBe(false);
    expect(isInvitation("pas une adresse")).toBe(false);
  });
  it("texte différent pour une invitation et un oubli, lien présent, HTML échappé", () => {
    const inv = buildAccessEmail({ name: "Ruth Akpo", url: "https://site.test/x?a=1&b=2", invited: true });
    expect(inv.subject).toContain("Votre accès");
    expect(inv.text).toContain("Bonjour Ruth,");
    expect(inv.text).toContain("https://site.test/x?a=1&b=2");
    expect(inv.html).toContain("a=1&amp;b=2");
    const lost = buildAccessEmail({ name: "<b>Ruth</b>", url: "https://site.test/x", invited: false });
    expect(lost.subject).toContain("nouveau mot de passe");
    expect(lost.html).not.toContain("<b>Ruth</b>");
  });
});
