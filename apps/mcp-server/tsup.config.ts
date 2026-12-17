import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/main.ts"],
  format: ["esm"],
  platform: "node",
  target: "node22",
  clean: true,
  // Workspace packages ship TypeScript source, so bundle them. Third-party deps stay external.
  noExternal: [/^@agilesaas\//],
});
