import { createTestDb } from "@agilesaas/db/testing";
import { user } from "@agilesaas/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadFreshAdminUser } from "@/lib/fresh-user";
import { decideAccess } from "@/lib/guard";

let t: Awaited<ReturnType<typeof createTestDb>>;
const policy = { adminEmails: ["boss@example.com"], ipAllowlist: [], requireMfa: true };

beforeAll(async () => {
  t = await createTestDb();
}, 60_000);
afterAll(() => t.close());

beforeEach(async () => {
  await t.reset();
  await t.db.insert(user).values({
    id: "u1",
    name: "Boss",
    email: "boss@example.com",
    emailVerified: true,
    role: "admin",
    twoFactorEnabled: false,
  });
});

describe("loadFreshAdminUser", () => {
  it("ignores what the session claims and reads MFA state from the database", async () => {
    // The session payload would say twoFactorEnabled: true, the database says otherwise.
    const fresh = await loadFreshAdminUser(t.db, { id: "u1", email: "boss@example.com" });
    expect(fresh.twoFactorEnabled).toBe(false);
    expect(decideAccess(fresh, policy)).toBe("mfa_required");
  });

  it("picks up enrollment and later revocation", async () => {
    await t.db.update(user).set({ twoFactorEnabled: true }).where(eq(user.id, "u1"));
    const on = await loadFreshAdminUser(t.db, { id: "u1", email: "boss@example.com" });
    expect(decideAccess(on, policy)).toBe("ok");
    await t.db.update(user).set({ emailVerified: false }).where(eq(user.id, "u1"));
    const off = await loadFreshAdminUser(t.db, { id: "u1", email: "boss@example.com" });
    expect(decideAccess(off, policy)).toBe("forbidden");
  });

  it("reads the role from the database and denies a demoted admin", async () => {
    await t.db.update(user).set({ twoFactorEnabled: true }).where(eq(user.id, "u1"));
    await t.db.update(user).set({ role: "user" }).where(eq(user.id, "u1"));
    const fresh = await loadFreshAdminUser(t.db, { id: "u1", email: "boss@example.com" });
    expect(fresh.role).toBe("user");
    expect(decideAccess(fresh, policy)).toBe("forbidden");
  });

  it("denies a session whose user row is gone", async () => {
    const fresh = await loadFreshAdminUser(t.db, { id: "missing", email: "boss@example.com" });
    expect(decideAccess(fresh, policy)).toBe("forbidden");
  });
});
