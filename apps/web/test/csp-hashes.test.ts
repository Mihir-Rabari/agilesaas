import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildRules, inlineScriptHashes } from "../scripts/csp-hashes.mjs";
import { DYNAMIC_PREFIXES, isDynamicRoute, webStaticCsp } from "@/lib/security";

const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("base64");

describe("inlineScriptHashes", () => {
  it("hashes executable inline scripts and skips JSON-LD, external and empty scripts", () => {
    const html = [
      '<script src="/a.js" async></script>',
      '<script type="application/ld+json">{"@type":"Organization"}</script>',
      "<script>self.__next_f.push([0])</script>",
      '<script id="_R_">window.x=1</script>',
      "<script></script>",
      "<script>self.__next_f.push([0])</script>",
    ].join("");
    expect(inlineScriptHashes(html)).toEqual(
      [sha("self.__next_f.push([0])"), sha("window.x=1")].sort(),
    );
  });
});

describe("buildRules", () => {
  const pages = [
    { route: "/_not-found", hashes: ["nf"] },
    { route: "/", hashes: ["root"] },
    { route: "/about", hashes: ["about"] },
  ];
  it("puts the catch-all first and maps routes to anchored regexes", () => {
    const rules = buildRules(pages, webStaticCsp);
    expect(rules.map((r: { source: string }) => r.source)).toEqual(["/:path*", "/", "/about"]);
    expect(rules[1].regex).toBe("^/$");
    expect(rules[2].regex).toBe("^/about(?:/)?$");
    expect(rules[2].headers[0].value).toContain("'sha256-about'");
    expect(rules[2].headers[0].value).toContain("script-src 'self' 'sha256-about' https://");
  });
  it("fails when a page has nothing to hash", () => {
    expect(() => buildRules([...pages, { route: "/x", hashes: [] }], webStaticCsp)).toThrow(/\/x/);
  });
});

describe("routes", () => {
  it("matches prefixes on path boundaries", () => {
    expect(isDynamicRoute("/dashboard/crm")).toBe(true);
    expect(isDynamicRoute("/sign-in")).toBe(true);
    expect(isDynamicRoute("/dashboards")).toBe(false);
    expect(isDynamicRoute("/blog")).toBe(false);
    expect(DYNAMIC_PREFIXES.length).toBeGreaterThan(0);
  });
});

// Needs a prior `pnpm build`. Skipped when the build output is absent.
const built = path.resolve(__dirname, "../.next/server/app/about.html");
const manifest = path.resolve(__dirname, "../.next/routes-manifest.json");
describe.skipIf(!existsSync(built) || !existsSync(manifest))("built output", () => {
  it("lists every inline script hash of /about in its CSP rule", () => {
    const hashes = inlineScriptHashes(readFileSync(built, "utf8"));
    const rules = JSON.parse(readFileSync(manifest, "utf8")).headers as {
      source: string;
      headers: { value: string }[];
    }[];
    const csp = rules.find((r) => r.source === "/about")?.headers[0]?.value ?? "";
    expect(hashes.length).toBeGreaterThan(0);
    for (const h of hashes) expect(csp).toContain(`'sha256-${h}'`);
    const scriptSrc = csp.split("; ").find((d) => d.startsWith("script-src")) ?? "";
    expect(scriptSrc).not.toContain("'unsafe-inline'");
  });
});

describe("dynamic route coverage", () => {
  const appDir = path.resolve(__dirname, "../src/app");
  // Route files that are prerendered or static and get build-time hashes (or no HTML at all).
  const STATIC_ENTRIES = new Set([
    "(marketing)",
    "llms.txt",
    "llms-full.txt",
    "feed.xml",
    "robots.ts",
    "sitemap.ts",
    "layout.tsx",
  ]);
  const DYNAMIC_API = /\b(cookies|headers|connection)\(\)|force-dynamic/;

  function files(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)],
    );
  }

  it("lists every top-level app entry as either a dynamic prefix or a known static entry", () => {
    const dynamic = new Set(DYNAMIC_PREFIXES.map((p) => p.slice(1)));
    const unknown = readdirSync(appDir).filter((n) => !dynamic.has(n) && !STATIC_ENTRIES.has(n));
    expect(unknown).toEqual([]);
  });

  it("keeps request-time APIs out of the static (marketing) pages", () => {
    const offenders = files(path.join(appDir, "(marketing)")).filter(
      (f) => /\.(tsx?|mjs)$/.test(f) && DYNAMIC_API.test(readFileSync(f, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
