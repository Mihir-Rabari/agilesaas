import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bootstrapAdmin } from "../src/bootstrap-admin";
import { auditLog, user } from "../src/schema";
import { createTestDb } from "../src/testing";

let t: Awaited<ReturnType<typeof createTestDb>>;
beforeEach(async () => {
  t = await createTestDb();
  await t.db.insert(user).values({ id: "u1", name: "Ada", email: "Ada@Example.com" });
});
afterEach(() => t.close());

describe("bootstrapAdmin", () => {
  it("verifies the email case-insensitively and audits", async () => {
    const r = await bootstrapAdmin(t.db, " ada@example.com ", ["ADA@example.com"], {
      operator: "ops-1",
    });
    expect(r).toMatchObject({ userId: "u1", alreadyVerified: false, allowlisted: true });
    const [u] = await t.db.select().from(user).where(eq(user.id, "u1"));
    expect(u?.emailVerified).toBe(true);
    const logs = await t.db.select().from(auditLog);
    expect(logs.map((l) => l.action)).toEqual(["admin.bootstrap"]);
    expect(logs[0]?.actorId).toBe("operator:ops-1");
    expect(logs[0]?.resourceId).toBe("u1");
  });

  it("changes nothing on a dry run and reports the account", async () => {
    const r = await bootstrapAdmin(t.db, "ada@example.com", [], { dryRun: true });
    expect(r).toMatchObject({ userId: "u1", name: "Ada", dryRun: true });
    const [u] = await t.db.select().from(user).where(eq(user.id, "u1"));
    expect(u?.emailVerified).toBe(false);
    expect(await t.db.select().from(auditLog)).toHaveLength(0);
  });

  it("refuses to write without an operator", async () => {
    await expect(bootstrapAdmin(t.db, "ada@example.com")).rejects.toThrow(/operator/);
  });

  it("rolls back the verification if the audit insert fails", async () => {
    await t.client.exec(
      "alter table audit_log add constraint no_boot check (action <> 'admin.bootstrap')",
    );
    await expect(bootstrapAdmin(t.db, "ada@example.com", [], { operator: "o" })).rejects.toThrow();
    const [u] = await t.db.select().from(user).where(eq(user.id, "u1"));
    expect(u?.emailVerified).toBe(false);
  });

  it("is idempotent and reports a missing allowlist entry", async () => {
    await bootstrapAdmin(t.db, "ada@example.com", [], { operator: "o" });
    const r = await bootstrapAdmin(t.db, "ada@example.com", ["other@example.com"], {
      operator: "o",
    });
    expect(r).toMatchObject({ alreadyVerified: true, allowlisted: false });
    expect(await t.db.select().from(auditLog)).toHaveLength(1);
  });

  it("fails for unknown users and invalid emails", async () => {
    await expect(bootstrapAdmin(t.db, "nobody@example.com", [], { operator: "o" })).rejects.toThrow(
      /No user/,
    );
    await expect(bootstrapAdmin(t.db, "nope", [], { operator: "o" })).rejects.toThrow(
      /valid email/,
    );
  });
});
