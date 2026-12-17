import assert from "node:assert/strict";
import { test } from "node:test";
import { checkAuditIgnores, documentedIds, ignoredIds } from "../src/check.mjs";

const yaml = `packages:\n  - "apps/*"\naudit:\n  ignore:\n    - GHSA-aaaa-bbbb-cccc\n    - GHSA-dddd-eeee-ffff\n`;
const doc = (rows, date = "2027-01-01") =>
  `${rows.map((r) => `| ${r} | plugin | no |`).join("\n")}\n\nIgnore review by: ${date}\n`;
const today = new Date("2026-12-17T00:00:00Z");

test("reads ids from both files", () => {
  assert.deepEqual(ignoredIds(yaml), ["GHSA-aaaa-bbbb-cccc", "GHSA-dddd-eeee-ffff"]);
  assert.deepEqual(documentedIds(doc(["GHSA-aaaa-bbbb-cccc"])), ["GHSA-aaaa-bbbb-cccc"]);
});

test("passes when the lists match and the date is in the future", () => {
  const rows = ["GHSA-aaaa-bbbb-cccc", "GHSA-dddd-eeee-ffff"];
  assert.deepEqual(checkAuditIgnores({ workspaceYaml: yaml, statusMd: doc(rows), today }), []);
});

test("flags an ignore that is not documented, and a documented one that is not ignored", () => {
  const problems = checkAuditIgnores({
    workspaceYaml: yaml,
    statusMd: doc(["GHSA-aaaa-bbbb-cccc", "GHSA-gggg-hhhh-iiii"]),
    today,
  });
  assert.equal(problems.length, 2);
  assert.match(problems.join("\n"), /GHSA-dddd-eeee-ffff is ignored/);
  assert.match(problems.join("\n"), /GHSA-gggg-hhhh-iiii is documented/);
});

test("flags an expired or missing review date", () => {
  const rows = ["GHSA-aaaa-bbbb-cccc", "GHSA-dddd-eeee-ffff"];
  const expired = checkAuditIgnores({
    workspaceYaml: yaml,
    statusMd: doc(rows, "2026-12-01"),
    today,
  });
  assert.match(expired.join("\n"), /expired/);
  const missing = checkAuditIgnores({
    workspaceYaml: yaml,
    statusMd: doc(rows).replace(/Ignore review by.*/, ""),
    today,
  });
  assert.match(missing.join("\n"), /Ignore review by/);
});
