import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const coreEntry = fileURLToPath(new URL("./packages/core/src/index.ts", import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@secret-santa/core": coreEntry,
    },
  },
  test: {
    include: ["packages/core/tests/**/*.test.ts", "apps/api/tests/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
