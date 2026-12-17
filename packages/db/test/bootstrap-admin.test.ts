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
    const r = await bootstrapAdmin(t.db, " ada@example.com ", ["ADA@example.com"]);
    expect(r).toMatchObject({ userId: "u1", alreadyVerified: false, allowlisted: true });
    const [u] = await t.db.select().from(user).where(eq(user.id, "u1"));
    expect(u?.emailVerified).toBe(true);
    const logs = await t.db.select().from(auditLog);
    expect(logs.map((l) => l.action)).toEqual(["admin.bootstrap"]);
  });

  it("is idempotent and reports a missing allowlist entry", async () => {
    await bootstrapAdmin(t.db, "ada@example.com");
    const r = await bootstrapAdmin(t.db, "ada@example.com", ["other@example.com"]);
    expect(r).toMatchObject({ alreadyVerified: true, allowlisted: false });
  });

  it("fails for unknown users and invalid emails", async () => {
    await expect(bootstrapAdmin(t.db, "nobody@example.com")).rejects.toThrow(/No user/);
    await expect(bootstrapAdmin(t.db, "nope")).rejects.toThrow(/valid email/);
  });
});
