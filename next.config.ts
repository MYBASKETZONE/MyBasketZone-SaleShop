import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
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
