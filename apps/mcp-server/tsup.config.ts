import { defineConfig } from "tsup";

export default defineConfig({
  // instrument.js is preloaded with --import so tracing starts before external deps load.
  entry: ["src/main.ts", "src/instrument.ts"],
  format: ["esm"],
  platform: "node",
  target: "node22",
  clean: true,
  // Workspace packages ship TypeScript source, so bundle them. Third-party deps stay external.
  noExternal: [/^@agilesaas\//],
});
