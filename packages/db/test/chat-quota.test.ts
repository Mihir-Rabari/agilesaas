import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CHAT_DAILY_LIMITS, consumeChatQuota, refundChatQuota } from "../src/chat-quota";
import { ensurePersonalOrg } from "../src/personal-org";
import { member, subscriptions, user } from "../src/schema";
import { createTestDb } from "../src/testing";

let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
  for (const id of ["free1", "pro1", "new1"]) {
    await t.db.insert(user).values({ id, name: id, email: `${id}@example.com` });
  }
  await t.db.insert(member).values({ id: "m-pro", organizationId: t.orgId, userId: "pro1" });
  await t.db
    .insert(subscriptions)
    .values({ organizationId: t.orgId, planId: "growth", status: "active" });
}, 60_000);
afterAll(async () => {
  await t?.close();
});

describe("consumeChatQuota", () => {
  it("gives a message back on refund and never goes below zero", async () => {
    const { day } = await consumeChatQuota(t.db, "new1");
    expect((await consumeChatQuota(t.db, "new1")).used).toBe(2);
    await refundChatQuota(t.db, "new1", day);
    expect((await consumeChatQuota(t.db, "new1")).used).toBe(2);
    for (let i = 0; i < 4; i++) await refundChatQuota(t.db, "new1", day);
    expect((await consumeChatQuota(t.db, "new1")).used).toBe(1);
  });

  it("blocks the free plan after its daily limit", async () => {
    const free = CHAT_DAILY_LIMITS.free!;
    for (let i = 0; i < free; i++) {
      expect((await consumeChatQuota(t.db, "free1")).allowed).toBe(true);
    }
    const blocked = await consumeChatQuota(t.db, "free1");
    expect(blocked).toMatchObject({ allowed: false, limit: free, planId: "free" });
  });

  it("gives a paid plan a higher limit than free", async () => {
    const r = await consumeChatQuota(t.db, "pro1");
    expect(r).toMatchObject({ allowed: true, planId: "growth", limit: CHAT_DAILY_LIMITS.growth });
    expect(CHAT_DAILY_LIMITS.growth).toBeGreaterThan(CHAT_DAILY_LIMITS.free!);
  });

  it("resets on the next UTC day", async () => {
    const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
    expect((await consumeChatQuota(t.db, "free1", tomorrow)).allowed).toBe(true);
  });
});

describe("refund across UTC midnight", () => {
  it("refunds the day the message was counted, not the current day", async () => {
    await t.db.insert(user).values({ id: "mid1", name: "m", email: "mid1@example.com" });
    const before = new Date("2030-01-01T23:59:59.000Z");
    const after = new Date("2030-01-02T00:00:01.000Z");
    const counted = await consumeChatQuota(t.db, "mid1", before);
    expect(counted.day).toBe("2030-01-01");
    await consumeChatQuota(t.db, "mid1", after);
    await refundChatQuota(t.db, "mid1", counted.day);
    expect((await consumeChatQuota(t.db, "mid1", after)).used).toBe(2);
    expect((await consumeChatQuota(t.db, "mid1", before)).used).toBe(1);
  });
});

describe("ensurePersonalOrg", () => {
  it("creates one owner membership and is idempotent", async () => {
    const a = await ensurePersonalOrg(t.db, { id: "new1", name: "New" });
    const b = await ensurePersonalOrg(t.db, { id: "new1", name: "New" });
    expect(b).toBe(a);
    const [m] = await t.db.select().from(member).where(eqUser("new1"));
    expect(m).toMatchObject({ organizationId: a, role: "owner" });
  });

  it("returns an existing organization instead of creating another", async () => {
    expect(await ensurePersonalOrg(t.db, { id: "pro1", name: "Pro" })).toBe(t.orgId);
  });
});

function eqUser(id: string) {
  return eq(member.userId, id);
}
