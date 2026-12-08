// Copied from rota: app/vitest.config.mts (9eb0544). Changes: none.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "expo-constants": fileURLToPath(
        new URL("./src/test/expoConstantsStub.ts", import.meta.url),
      ),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
