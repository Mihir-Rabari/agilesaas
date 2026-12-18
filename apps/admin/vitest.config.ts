import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    // Route modules compile on first import and PGlite boots slowly on small CI runners.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
