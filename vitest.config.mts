import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tests unitaires (règles pures) : aucun accès base. Les tests base sont dans vitest.db.config.mts.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["src/**/*.test.ts"],
    exclude: ["**/*.integration.test.ts", "node_modules/**"],
  },
});
