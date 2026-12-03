import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { admin } from "better-auth/plugins";

import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { extraTrustedOrigins } from "@/lib/rules/trusted-origins";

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
  // Origines en plus de BETTER_AUTH_URL : réseau local en développement, adresses propres au déploiement sur
  // Netlify (injectées au build par next.config.ts). Voir lib/rules/trusted-origins.
  trustedOrigins: extraTrustedOrigins({
    production: process.env.NODE_ENV === "production",
    deployUrls: [process.env.NETLIFY_SITE_URL, process.env.NETLIFY_DEPLOY_URL, process.env.NETLIFY_DEPLOY_PRIME_URL],
  }),
  plugins: [
    admin({ defaultRole: "flow", adminRoles: ["admin"] }),
    nextCookies(), // doit rester en dernier
  ],
});
