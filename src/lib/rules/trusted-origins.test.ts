import { describe, expect, it } from "vitest";

import { extraTrustedOrigins, LAN_ORIGINS } from "./trusted-origins";

describe("extraTrustedOrigins", () => {
  it("en production hors Netlify : rien de plus que BETTER_AUTH_URL", () => {
    expect(extraTrustedOrigins({ production: true, deployUrls: [undefined, ""] })).toEqual([]);
  });
  it("sur Netlify : les adresses exactes du déploiement, sans doublon ni chemin", () => {
    expect(
      extraTrustedOrigins({
        production: true,
        deployUrls: ["https://site.netlify.app", "https://abc123--site.netlify.app/", "https://site.netlify.app/admin"],
      }),
    ).toEqual(["https://site.netlify.app", "https://abc123--site.netlify.app"]);
  });
  it("ignore le HTTP et les valeurs illisibles", () => {
    expect(extraTrustedOrigins({ production: true, deployUrls: ["http://site.netlify.app", "n'importe quoi"] })).toEqual([]);
  });
  it("en développement : le réseau local en plus", () => {
    expect(extraTrustedOrigins({ production: false, deployUrls: [] })).toEqual(LAN_ORIGINS);
  });
});
