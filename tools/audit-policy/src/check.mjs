import { readFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";

/** Advisory ids listed under `audit.ignore` in pnpm-workspace.yaml. */
export function ignoredIds(workspaceYaml) {
  const start = workspaceYaml.search(/^\s*ignore:\s*$/m);
  if (start < 0) return [];
  const ids = [];
  for (const line of workspaceYaml.slice(start).split("\n").slice(1)) {
    if (line.trim() === "" || line.trim().startsWith("#")) continue;
    const m = line.match(/^\s+-\s+(GHSA(?:-[a-z0-9]{4}){3})\s*$/);
    if (!m) break;
    ids.push(m[1]);
  }
  return ids;
}

/** Advisory ids documented as table rows (`| GHSA-... |`) in docs/status.md. */
export function documentedIds(statusMd) {
  const ids = [];
  for (const line of statusMd.split("\n")) {
    const m = line.match(/^\|\s*(GHSA(?:-[a-z0-9]{4}){3})\s*\|/);
    if (m) ids.push(m[1]);
  }
  return ids;
}

/** Returns a list of problems. An empty list means the policy holds. */
export function checkAuditIgnores({ workspaceYaml, statusMd, today = new Date() }) {
  const problems = [];
  const ignored = ignoredIds(workspaceYaml);
  const documented = documentedIds(statusMd);
  const docSet = new Set(documented);
  const ignSet = new Set(ignored);
  for (const id of ignored) {
    if (!docSet.has(id))
      problems.push(`${id} is ignored in pnpm-workspace.yaml but not documented in docs/status.md`);
  }
  for (const id of documented) {
    if (!ignSet.has(id))
      problems.push(`${id} is documented in docs/status.md but not ignored in pnpm-workspace.yaml`);
  }
  if (new Set(ignored).size !== ignored.length) problems.push("Duplicate ids in the ignore list");
  const expiry = statusMd.match(/^Ignore review by:\s*(\d{4}-\d{2}-\d{2})\s*$/m);
  if (!expiry) {
    problems.push('docs/status.md needs a line "Ignore review by: YYYY-MM-DD"');
  } else if (new Date(`${expiry[1]}T23:59:59Z`) < today) {
    problems.push(`The audit ignore list expired on ${expiry[1]}. Re-triage it and set a new date`);
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = new URL("../../../", import.meta.url);
  const problems = checkAuditIgnores({
    workspaceYaml: readFileSync(new URL("pnpm-workspace.yaml", root), "utf8"),
    statusMd: readFileSync(new URL("docs/status.md", root), "utf8"),
  });
  if (problems.length > 0) {
    for (const p of problems) console.error(`audit-policy: ${p}`);
    process.exit(1);
  }
  console.log("audit-policy: ignore list matches docs/status.md and has not expired");
}
