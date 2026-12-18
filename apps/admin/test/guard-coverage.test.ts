import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const appDir = path.resolve(__dirname, "../src/app");

/**
 * Routes that are public on purpose, or that run their own session check. Everything else under
 * src/app must call requireAdmin. Adding a route here needs a reason.
 */
const ALLOWLIST: Record<string, string> = {
  "sign-in/page.tsx": "login form",
  "access-denied/page.tsx": "message page shown after a denied check",
  "mfa-required/page.tsx": "message page shown after a denied check",
  "security/mfa/page.tsx":
    "enrollment page, checks the session itself so admins can reach it before MFA",
  "api/auth/[...all]/route.ts": "Better Auth handler",
  "api/health/route.ts": "load balancer health check",
};

function entries(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return entries(p);
    return /^(page|route)\.tsx?$/.test(e.name) ? [p] : [];
  });
}

describe("admin guard coverage", () => {
  const files = entries(appDir).map((f) => path.relative(appDir, f).split(path.sep).join("/"));

  it("finds the console pages", () => {
    expect(files.filter((f) => f.startsWith("(console)/")).length).toBeGreaterThanOrEqual(7);
  });

  it("calls requireAdmin in every page and route outside the allowlist", () => {
    const missing = files.filter(
      (f) =>
        !(f in ALLOWLIST) &&
        !/\brequireAdmin\(/.test(fs.readFileSync(path.join(appDir, f), "utf8")),
    );
    expect(missing).toEqual([]);
  });

  it("keeps the allowlist free of stale entries", () => {
    expect(Object.keys(ALLOWLIST).filter((f) => !files.includes(f))).toEqual([]);
  });
});
