import { member, organization, payments, subscriptions, user } from "@agilesaas/db";
import { createTestDb } from "@agilesaas/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { signRazorpayWebhookForTest } from "./helpers";

const SECRET = "whsec_test";
let t: Awaited<ReturnType<typeof createTestDb>>;
let sessionUser: { id: string; name: string } | null;
let orderSeq = 0;
let activeOrg: string | null = null;

vi.mock("@agilesaas/config", async (orig) => ({
  ...(await orig<typeof import("@agilesaas/config")>()),
  getEnv: () => ({ AI_PROVIDER: "bedrock", RAZORPAY_KEY_ID: "k" }),
  featureFlags: () => ({ ai: true, payments: true }),
}));

vi.mock("@/lib/server", async () => {
  const { createPaymentProvider } = await import("@agilesaas/payments");
  const provider = createPaymentProvider({
    RAZORPAY_KEY_ID: "k",
    RAZORPAY_KEY_SECRET: "s",
    RAZORPAY_WEBHOOK_SECRET: SECRET,
  } as never);
  return {
    getPayments: () => ({
      ...provider,
      createOrder: async (i: { amountMinor: number; currency: string }) => ({
        id: `order_${++orderSeq}`,
        amountMinor: i.amountMinor,
        currency: i.currency,
      }),
      parseWebhook: provider!.parseWebhook.bind(provider),
    }),
    getDb: () => ({ db: t.db }),
    getAudit: () => ({ log: async () => {} }),
    getSession: async () =>
      sessionUser ? { user: sessionUser, session: { activeOrganizationId: activeOrg } } : null,
    rateLimit: async () => null,
    clientIp: () => undefined,
  };
});

beforeAll(async () => {
  t = await createTestDb();
  await t.db.insert(user).values([
    { id: "noorg", name: "No Org", email: "noorg@example.com" },
    { id: "quota", name: "Quota", email: "quota@example.com" },
    { id: "multi", name: "Multi", email: "multi@example.com" },
  ]);
}, 60_000);
afterAll(async () => {
  await t?.close();
});

describe("payment for a user without an organization", () => {
  it("creates a personal org at order time and the capture yields a subscription", async () => {
    sessionUser = { id: "noorg", name: "No Org" };
    const { POST: order } = await import("../src/app/api/payments/order/route");
    const res = await order(
      new Request("http://t/api/payments/order", {
        method: "POST",
        body: JSON.stringify({ planId: "starter" }),
      }),
    );
    expect(res.status).toBe(200);
    expect(await t.db.select().from(member).where(eq(member.userId, "noorg"))).toHaveLength(1);

    const raw = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_1",
            order_id: "order_1",
            amount: 100,
            currency: "INR",
            notes: { userId: "noorg", planId: "starter" },
          },
        },
      },
    });
    const { POST: hook } = await import("../src/app/api/payments/webhook/route");
    const wh = await hook(
      new Request("http://t/api/payments/webhook", {
        method: "POST",
        body: raw,
        headers: { "x-razorpay-signature": signRazorpayWebhookForTest(raw, SECRET) },
      }),
    );
    expect(wh.status).toBe(200);
    const [p] = await t.db.select().from(payments);
    expect(p).toMatchObject({ status: "captured", userId: "noorg" });
    expect(p?.organizationId).toBeTruthy();
    const subs = await t.db.select().from(subscriptions);
    expect(subs).toHaveLength(1);
    expect(subs[0]).toMatchObject({ planId: "starter", status: "active" });
  });
});

describe("POST /api/chat quota", () => {
  it("returns 429 once the plan quota is used up", async () => {
    sessionUser = { id: "quota", name: "Quota" };
    const { CHAT_DAILY_LIMITS } = await import("@agilesaas/db");
    const { sql } = await import("drizzle-orm");
    const day = new Date().toISOString().slice(0, 10);
    await t.db.execute(
      sql`insert into chat_usage (user_id, day, count) values ('quota', ${day}, ${CHAT_DAILY_LIMITS.free})`,
    );
    const { POST } = await import("../src/app/api/chat/route");
    const res = await POST(new Request("http://t/api/chat", { method: "POST", body: "{}" }));
    expect(res.status).toBe(429);
    expect(((await res.json()) as { error: string }).error).toMatch(/Daily chat limit/);
  });

  it("rejects unauthenticated callers", async () => {
    sessionUser = null;
    const { POST } = await import("../src/app/api/chat/route");
    const res = await POST(new Request("http://t/api/chat", { method: "POST", body: "{}" }));
    expect(res.status).toBe(401);
  });
});

describe("payment for a user in several organizations", () => {
  it("activates the active organization, not the oldest", async () => {
    const oldest = crypto.randomUUID();
    const active = crypto.randomUUID();
    await t.db.insert(organization).values([
      { id: oldest, name: "Oldest", slug: oldest },
      { id: active, name: "Active", slug: active },
    ]);
    await t.db.insert(member).values([
      {
        id: "mm1",
        organizationId: oldest,
        userId: "multi",
        role: "owner",
        createdAt: new Date(1000),
      },
      {
        id: "mm2",
        organizationId: active,
        userId: "multi",
        role: "owner",
        createdAt: new Date(2000),
      },
    ]);
    sessionUser = { id: "multi", name: "Multi" };
    activeOrg = active;
    const { POST: order } = await import("../src/app/api/payments/order/route");
    const res = await order(
      new Request("http://t/api/payments/order", {
        method: "POST",
        body: JSON.stringify({ planId: "starter" }),
      }),
    );
    expect(res.status).toBe(200);
    const [row] = await t.db.select().from(payments).where(eq(payments.userId, "multi"));
    expect(row?.organizationId).toBe(active);

    const raw = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_2",
            order_id: "order_2",
            amount: 100,
            currency: "INR",
            notes: { userId: "multi", organizationId: active, planId: "starter" },
          },
        },
      },
    });
    const { POST: hook } = await import("../src/app/api/payments/webhook/route");
    const wh = await hook(
      new Request("http://t/api/payments/webhook", {
        method: "POST",
        body: raw,
        headers: { "x-razorpay-signature": signRazorpayWebhookForTest(raw, SECRET) },
      }),
    );
    expect(wh.status).toBe(200);
    const subs = await t.db.select().from(subscriptions);
    expect(subs.filter((x) => x.organizationId === active)).toHaveLength(1);
    expect(subs.filter((x) => x.organizationId === oldest)).toHaveLength(0);
  });

  it("rejects an organization the user cannot buy for", async () => {
    sessionUser = { id: "multi", name: "Multi" };
    activeOrg = t.orgId;
    const { POST: order } = await import("../src/app/api/payments/order/route");
    const res = await order(
      new Request("http://t/api/payments/order", {
        method: "POST",
        body: JSON.stringify({ planId: "starter" }),
      }),
    );
    expect(res.status).toBe(403);
  });
});
