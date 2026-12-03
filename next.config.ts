import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Adresses de CE déploiement, fournies par Netlify pendant le build (vides ailleurs). Elles sont publiques ;
  // Better Auth les accepte comme origines de connexion, pour que les aperçus fonctionnent.
  env: {
    NETLIFY_SITE_URL: process.env.URL ?? "",
    NETLIFY_DEPLOY_URL: process.env.DEPLOY_URL ?? "",
    NETLIFY_DEPLOY_PRIME_URL: process.env.DEPLOY_PRIME_URL ?? "",
  },
  // Tester depuis un téléphone du même Wi-Fi : sans cela, le mode développement bloque les scripts
  // (donc les boutons) venant d'une adresse autre que localhost. Sans effet en production.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.16.*.*"],
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
