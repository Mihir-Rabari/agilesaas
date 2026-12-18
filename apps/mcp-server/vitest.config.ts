import { defineConfig } from "vitest/config";

// PGlite and the Better Auth init boot slowly on small CI runners.
export default defineConfig({
  test: { environment: "node", testTimeout: 30_000, hookTimeout: 60_000 },
});
