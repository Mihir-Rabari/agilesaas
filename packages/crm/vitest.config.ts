import { defineConfig } from "vitest/config";

// PGlite boots and runs migrations slowly on small CI runners.
export default defineConfig({ test: { testTimeout: 30_000, hookTimeout: 60_000 } });
