/**
 * Post-build step. Hashes the inline scripts in every prerendered page and writes one
 * Content-Security-Policy header rule per page into `.next/routes-manifest.json` (and the
 * standalone copy). This keeps the marketing and blog pages static without 'unsafe-inline'.
 *
 * Run by `pnpm build` after `next build`. Fails the build if a page has no hashes it can use.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const SCRIPT_RE = /<script\b([^>]*)>([\s\S]*?)<\/script>/g;
/** Script types the browser never executes, so CSP does not apply to them (JSON-LD, data blocks). */
const DATA_TYPE_RE = /\btype\s*=\s*["']?(application\/(ld\+)?json|importmap|speculationrules)/i;
const GENERIC_SOURCE = "/:path*";
const GENERIC_REGEX = "^(?:/((?:[^/]+?)(?:/(?:[^/]+?))*))?(?:/)?$";
const CSP_KEY = "Content-Security-Policy";

/** Base64 SHA-256 digests of the executable inline scripts in an HTML document, deduplicated. */
export function inlineScriptHashes(html) {
  const hashes = new Set();
  for (const [, attrs, body] of html.matchAll(SCRIPT_RE)) {
    if (/\bsrc\s*=/i.test(attrs) || DATA_TYPE_RE.test(attrs) || body.trim() === "") continue;
    hashes.add(createHash("sha256").update(body, "utf8").digest("base64"));
  }
  return [...hashes].sort();
}

function htmlFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...htmlFiles(full));
    else if (entry.name.endsWith(".html")) out.push(full);
  }
  return out;
}

/** `index.html` is `/`, `blog/x.html` is `/blog/x`. Error pages map to the catch-all rule. */
function routeFor(appDir, file) {
  const rel = path
    .relative(appDir, file)
    .split(path.sep)
    .join("/")
    .replace(/\.html$/, "");
  if (rel === "index") return "/";
  return `/${rel}`;
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Builds the manifest header rules. Exported for tests. */
export function buildRules(pages, buildCsp) {
  const rules = [];
  const fallback = pages.find((p) => p.route === "/_not-found");
  if (!fallback || fallback.hashes.length === 0) {
    throw new Error("csp-hashes: /_not-found has no inline scripts to hash");
  }
  // The catch-all comes first so exact routes below override it. It covers 404 responses.
  rules.push({
    source: GENERIC_SOURCE,
    regex: GENERIC_REGEX,
    headers: [{ key: CSP_KEY, value: buildCsp(fallback.hashes) }],
  });
  for (const { route, hashes } of pages) {
    if (route === "/_not-found" || route === "/_global-error") continue;
    if (hashes.length === 0) throw new Error(`csp-hashes: ${route} has no inline scripts to hash`);
    rules.push({
      source: route,
      regex: route === "/" ? "^/$" : `^${escapeRegex(route)}(?:/)?$`,
      headers: [{ key: CSP_KEY, value: buildCsp(hashes) }],
    });
  }
  return rules;
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const appDir = path.join(root, ".next", "server", "app");
  if (!existsSync(appDir)) throw new Error("csp-hashes: run `next build` first");
  const { webStaticCsp } = await import("../src/lib/security.ts");

  const pages = htmlFiles(appDir).map((file) => ({
    route: routeFor(appDir, file),
    hashes: inlineScriptHashes(readFileSync(file, "utf8")),
  }));
  const rules = buildRules(pages, webStaticCsp);

  const manifests = [
    path.join(root, ".next", "routes-manifest.json"),
    path.join(root, ".next", "standalone", "apps", "web", ".next", "routes-manifest.json"),
  ].filter((f) => existsSync(f));
  if (manifests.length === 0) throw new Error("csp-hashes: routes-manifest.json not found");
  for (const file of manifests) {
    const manifest = JSON.parse(readFileSync(file, "utf8"));
    manifest.headers = [
      ...manifest.headers.filter((h) => !h.headers.some((x) => x.key === CSP_KEY)),
      ...rules,
    ];
    writeFileSync(file, `${JSON.stringify(manifest)}\n`);
  }
  process.stdout.write(
    `csp-hashes: wrote ${rules.length} CSP rules to ${manifests.length} manifests\n`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
