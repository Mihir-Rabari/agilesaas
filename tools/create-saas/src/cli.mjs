#!/usr/bin/env node
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createSaas } from "./create.mjs";

const [name, ...rest] = process.argv.slice(2);
if (!name || name.startsWith("-")) {
  console.error("usage: pnpm new-saas <name> [--port 3200]");
  process.exit(1);
}
const portIndex = rest.indexOf("--port");
const port = portIndex >= 0 ? Number(rest[portIndex + 1]) : undefined;
if (port !== undefined && (!Number.isInteger(port) || port < 1024 || port > 65535)) {
  console.error("--port must be an integer between 1024 and 65535");
  process.exit(1);
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
try {
  const result = createSaas({ root, name, port });
  console.log(`Created apps/${name} on port ${result.port}`);
  console.log(`Created products/${name}.env.example`);
  console.log(`\nNext steps:\n  pnpm install\n  pnpm --filter @agilesaas/${name} dev\n`);
  console.log(`To deploy it, make these edits:\n${result.terraform}`);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
