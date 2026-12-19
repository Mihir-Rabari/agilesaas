import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const appsDir = path.resolve(__dirname, "../..");

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory())
      return e.name === "node_modules" || e.name === ".next" ? [] : sourceFiles(p);
    return /\.(tsx?|mjs)$/.test(e.name) ? [p] : [];
  });
}

function routes(app: string): string[] {
  const root = path.join(appsDir, app, "src/app");
  return sourceFiles(root)
    .filter((f) => /\/(page|route)\.tsx?$/.test(f))
    .map((f) =>
      path
        .relative(root, path.dirname(f))
        .split(path.sep)
        .filter((s) => !/^\(.*\)$/.test(s))
        .join("/"),
    )
    .map((r) => `/${r}`);
}

describe("admin and web isolation", () => {
  it("admin never imports web, and web never imports admin", () => {
    for (const [app, other] of [
      ["admin", "web"],
      ["web", "admin"],
    ] as const) {
      const pkg = JSON.parse(fs.readFileSync(path.join(appsDir, app, "package.json"), "utf8"));
      const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
      expect(deps).not.toContain(`@agilesaas/${other}`);
      for (const file of sourceFiles(path.join(appsDir, app, "src"))) {
        const text = fs.readFileSync(file, "utf8");
        expect(text, file).not.toMatch(new RegExp(`@agilesaas/${other}\\b`));
        expect(text, file).not.toMatch(new RegExp(`apps/${other}\\b`));
        expect(text, file).not.toMatch(/from "\.\.\/\.\.\/\.\.\/\.\.\/(web|admin)/);
      }
    }
  });

  it("uses a different session cookie prefix than the web app", () => {
    const webCookies = fs.readFileSync(path.join(appsDir, "web/src/lib/cookies.ts"), "utf8");
    expect(webCookies).toContain("better-auth.session_token");
    const adminCookies = fs.readFileSync(path.join(appsDir, "admin/src/lib/cookies.ts"), "utf8");
    expect(adminCookies).not.toContain('"better-auth.session_token"');
  });

  it("is a separate deployable: own port, own Dockerfile, own next config", () => {
    const port = (app: string) =>
      /--port (\d+)/.exec(
        JSON.parse(fs.readFileSync(path.join(appsDir, app, "package.json"), "utf8")).scripts.start,
      )?.[1];
    expect(port("admin")).toBeDefined();
    expect(port("admin")).not.toBe(port("web"));
    for (const app of ["admin", "web"]) {
      expect(fs.existsSync(path.join(appsDir, app, "Dockerfile"))).toBe(true);
      expect(fs.existsSync(path.join(appsDir, app, "next.config.mjs"))).toBe(true);
    }
  });

  it("admin pages and routes do not live under web's route tree", () => {
    const web = routes("web");
    expect(web.some((r) => r.startsWith("/users") || r.startsWith("/audit-log"))).toBe(false);
  });
});
