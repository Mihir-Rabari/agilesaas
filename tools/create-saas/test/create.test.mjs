import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createSaas, toTitle } from "../src/create.mjs";

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "create-saas-"));
  const web = join(root, "apps", "web");
  mkdirSync(join(web, "src", "lib"), { recursive: true });
  mkdirSync(join(web, "node_modules"), { recursive: true });
  writeFileSync(join(web, "node_modules", "skip.txt"), "x");
  writeFileSync(
    join(web, "package.json"),
    JSON.stringify({ name: "@agilesaas/web", scripts: { dev: "next dev --port 3000" } }),
  );
  writeFileSync(join(web, "Dockerfile"), "COPY apps/web apps/web\nENV PORT=3000\nEXPOSE 3000\n");
  writeFileSync(
    join(web, "src", "lib", "site.ts"),
    'export const site = { name: "AgileSaaS", twitter: "@agilesaas" };\n',
  );
  writeFileSync(
    join(root, ".env.example"),
    "APP_URL=http://localhost:3000\nSERVICE_NAME=agilesaas\nDATABASE_URL=postgres://u:p@localhost:5432/agilesaas\n",
  );
  return root;
}

describe("createSaas", () => {
  it("clones apps/web with renamed package, port and brand", () => {
    const root = fixture();
    const result = createSaas({ root, name: "acme-crm" });
    expect(result.port).toBe(3200);
    const pkg = JSON.parse(readFileSync(join(root, "apps/acme-crm/package.json"), "utf8"));
    expect(pkg.name).toBe("@agilesaas/acme-crm");
    expect(pkg.scripts.dev).toContain("--port 3200");
    expect(readFileSync(join(root, "apps/acme-crm/Dockerfile"), "utf8")).toContain("apps/acme-crm");
    expect(readFileSync(join(root, "apps/acme-crm/src/lib/site.ts"), "utf8")).toContain(
      'name: "Acme Crm"',
    );
    expect(existsSync(join(root, "apps/acme-crm/node_modules"))).toBe(false);
    const env = readFileSync(join(root, "products/acme-crm.env.example"), "utf8");
    expect(env).toContain("SERVICE_NAME=acme-crm");
    expect(env).toContain("localhost:3200");
    expect(env).toContain("/acme_crm");
    expect(result.terraform).toContain("svc_acme_crm");
  });

  it("picks the next free port when another product exists", () => {
    const root = fixture();
    createSaas({ root, name: "one" });
    expect(createSaas({ root, name: "two" }).port).toBe(3201);
  });

  it("rejects bad, reserved and duplicate names", () => {
    const root = fixture();
    expect(() => createSaas({ root, name: "../evil" })).toThrow();
    expect(() => createSaas({ root, name: "Admin" })).toThrow();
    expect(() => createSaas({ root, name: "web" })).toThrow(/reserved/);
    createSaas({ root, name: "dup" });
    expect(() => createSaas({ root, name: "dup" })).toThrow(/already exists/);
  });

  it("title-cases names", () => {
    expect(toTitle("my-cool-app")).toBe("My Cool App");
  });
});
