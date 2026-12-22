import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { admin } from "better-auth/plugins";

import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { sendMail } from "@/lib/mail";
import { buildAccessEmail, isInvitation } from "@/lib/rules/auth-email";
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
    // Invitation d'un membre et « mot de passe oublié » : même lien à usage unique, valable 24 h, envoyé par SMTP.
    resetPasswordTokenExpiresIn: 60 * 60 * 24,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      const invited = isInvitation(url);
      const mail = buildAccessEmail({ name: user.name, url, invited });
      const result = await sendMail({ to: [user.email], ...mail });
      if (!result.ok) {
        console.error("Envoi du lien de mot de passe impossible :", result.message);
        // Une invitation qui ne part pas doit se voir (l'administrateur peut la renvoyer) ; un « mot de passe oublié » reste
        // muet pour ne pas révéler si l'adresse existe.
        if (invited) throw new Error("Envoi de l’invitation impossible.");
      }
    },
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
