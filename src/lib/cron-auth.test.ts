import { describe, expect, it } from "vitest";

import { isAuthorizedCron } from "./cron-auth";

const SECRET = "a-long-enough-secret-value";

describe("isAuthorizedCron", () => {
  it("accepte la clé exacte en Bearer", () => {
    expect(isAuthorizedCron(`Bearer ${SECRET}`, SECRET)).toBe(true);
  });
  it("refuse une clé fausse, absente ou mal formée", () => {
    expect(isAuthorizedCron(`Bearer ${SECRET}x`, SECRET)).toBe(false);
    expect(isAuthorizedCron("Bearer wrong-wrong-wrong-wrong", SECRET)).toBe(false);
    expect(isAuthorizedCron(SECRET, SECRET)).toBe(false);
    expect(isAuthorizedCron(null, SECRET)).toBe(false);
  });
  it("refuse tout si la clé du serveur manque ou est trop courte", () => {
    expect(isAuthorizedCron("Bearer ", undefined)).toBe(false);
    expect(isAuthorizedCron("Bearer short", "short")).toBe(false);
  });
});
