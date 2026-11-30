import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(
        new URL("./tests/server-only.ts", import.meta.url),
      ),
    },
  },
  test: {
    testTimeout: 30000,
    hookTimeout: 30000,
    // Existing regression cases exercise normal access rules; review mode has
    // explicit opt-in/default-on coverage in its own tests.
    env: { LEARNING_REVIEW_MODE: "false" },
  },
});
