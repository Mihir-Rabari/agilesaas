// Boots the built bundle exactly as the Docker image does and checks the health route.
// Guards against bundling regressions such as "Dynamic require of ... is not supported".
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = "3197";
const child = spawn(process.execPath, ["--import", "./dist/instrument.js", "dist/main.js"], {
  cwd: root,
  env: {
    PATH: process.env.PATH,
    NODE_ENV: "production",
    LOG_LEVEL: "info",
    MCP_PORT: port,
    DATABASE_URL: "postgres://smoke:smoke@127.0.0.1:1/smoke",
    BETTER_AUTH_SECRET: "smoke-test-secret-smoke-test-secret-0000",
  },
  stdio: ["ignore", "pipe", "pipe"],
});

let output = "";
child.stdout.on("data", (d) => (output += d));
child.stderr.on("data", (d) => (output += d));
let exited = false;
child.on("exit", () => (exited = true));

const deadline = Date.now() + 30_000;
let ok = false;
while (Date.now() < deadline && !exited) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/healthz`);
    if (res.ok) {
      ok = true;
      break;
    }
  } catch {
    // not listening yet
  }
  await new Promise((r) => setTimeout(r, 250));
}
child.kill("SIGTERM");
if (!ok) {
  console.error(exited ? "mcp-server exited before becoming healthy" : "health check timed out");
  console.error(output.slice(0, 4000));
  process.exit(1);
}
console.log("mcp-server dist booted and /healthz answered 200");
