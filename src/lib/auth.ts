import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { admin } from "better-auth/plugins";

import { getDb } from "@/db/client";
import * as schema from "@/db/schema";

/**
 * Personnel uniquement : pas d'inscription publique.
 * Les comptes sont créés par un Administrateur (plugin admin).
 * Rôles : "admin" | "flow" | "accounting" (voir src/lib/rules/permissions).
 */
export const auth = betterAuth({
  database: drizzleAdapter(getDb(), { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 10,
  },
  // Test depuis un téléphone du même Wi-Fi (développement seulement) : Better Auth refuse toute
  // origine autre que BETTER_AUTH_URL (« INVALID_ORIGIN »). En production, seule BETTER_AUTH_URL compte.
  trustedOrigins:
    process.env.NODE_ENV === "production"
      ? []
      : ["http://192.168.*.*:*", "http://10.*.*.*:*", "http://172.16.*.*:*"],
  plugins: [
    admin({ defaultRole: "flow", adminRoles: ["admin"] }),
    nextCookies(), // doit rester en dernier
  ],
});
