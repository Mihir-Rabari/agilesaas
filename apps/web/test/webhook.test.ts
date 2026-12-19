import { signRazorpayWebhookForTest } from "./helpers";
import { createTestDb } from "@agilesaas/db/testing";
import { member, payments, subscriptions, user } from "@agilesaas/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const SECRET = "whsec_test";
let t: Awaited<ReturnType<typeof createTestDb>>;
let rateCalls = 0;
let rateCap: number | undefined;

vi.mock("@/lib/server", async () => {
  const { createPaymentProvider } = await import("@agilesaas/payments");
  const provider = createPaymentProvider({
    RAZORPAY_KEY_ID: "k",
    RAZORPAY_KEY_SECRET: "s",
    RAZORPAY_WEBHOOK_SECRET: SECRET,
  } as never);
  return {
    getPayments: () => provider,
    getDb: () => ({ db: t.db }),
    getAudit: () => ({ log: async () => {} }),
    clientIp: () => undefined,
    rateLimit: async (_req: Request, _name: string, opts: { limit: number }) => {
      rateCalls += 1;
      return rateCalls > (rateCap ?? opts.limit)
        ? Response.json({ error: "rate limited" }, { status: 429 })
        : null;
    },
  };
});

beforeAll(async () => {
  t = await createTestDb();
}, 60_000);
afterAll(() => t.close());

beforeEach(async () => {
  rateCalls = 0;
  rateCap = undefined;
  await t.reset();
  await t.db.insert(user).values({ id: "u1", name: "U", email: "u@example.com" });
  await t.db.insert(member).values({ id: "m1", organizationId: t.orgId, userId: "u1" });
});

const body = JSON.stringify({
  event: "payment.captured",
  payload: {
    payment: {
      entity: {
        id: "pay_1",
        order_id: "order_1",
        amount: 1000,
        currency: "INR",
        notes: { userId: "u1", planId: "pro" },
      },
    },
  },
});

async function post(raw: string, signature: string, eventId = "evt_1") {
  const { POST } = await import("../src/app/api/payments/webhook/route");
  return POST(
    new Request("http://t/api/payments/webhook", {
      method: "POST",
      body: raw,
      headers: { "x-razorpay-signature": signature, "x-razorpay-event-id": eventId },
    }),
  );
}

describe("POST /api/payments/webhook", () => {
  it("rejects a bad signature and changes nothing", async () => {
    const res = await post(body, "deadbeef");
    expect(res.status).toBe(400);
    expect(await t.db.select().from(payments)).toHaveLength(0);
  });

  it("returns 429 over the limit before verifying the signature", async () => {
    rateCap = 0;
    // A bad signature would give 400, so 429 proves the limit runs first.
    const res = await post(body, "deadbeef");
    expect(res.status).toBe(429);
    expect(await t.db.select().from(payments)).toHaveLength(0);
  });

  it("rejects an oversized body before verifying the signature", async () => {
    const big = "x".repeat(300 * 1024);
    const res = await post(big, signRazorpayWebhookForTest(big, SECRET));
    expect(res.status).toBe(413);
  });

  it("activates the subscription and ignores a replay", async () => {
    const sig = signRazorpayWebhookForTest(body, SECRET);
    const first = await post(body, sig);
    expect(await first.json()).toMatchObject({ received: true, duplicate: false });
    const second = await post(body, sig);
    expect(await second.json()).toMatchObject({ received: true, duplicate: true });
    expect(await t.db.select().from(payments)).toHaveLength(1);
    const subs = await t.db.select().from(subscriptions);
    expect(subs).toHaveLength(1);
    expect(subs[0]?.status).toBe("active");
  });

  it("ignores a replay that carries a different event id header", async () => {
    const sig = signRazorpayWebhookForTest(body, SECRET);
    await post(body, sig, "evt_1");
    const replay = await post(body, sig, "evt_forged");
    expect(await replay.json()).toMatchObject({ received: true, duplicate: true });
    expect(await t.db.select().from(payments)).toHaveLength(1);
  });

  it("does not reactivate a halted subscription when a charged body is replayed", async () => {
    const sub = (event: string, periodEnd: number) =>
      JSON.stringify({
        event,
        payload: {
          subscription: {
            entity: {
              id: "sub_1",
              plan_id: "plan_x",
              current_end: periodEnd,
              notes: { userId: "u1", planId: "pro" },
            },
          },
        },
      });
    const send = async (raw: string, id: string) =>
      post(raw, signRazorpayWebhookForTest(raw, SECRET), id);
    const charged = sub("subscription.charged", 1_700_000_000);
    await send(charged, "e1");
    await send(sub("subscription.halted", 1_700_000_000), "e2");
    await send(charged, "forged");
    const [row] = await t.db.select().from(subscriptions);
    expect(row?.status).toBe("halted");
  });

  it("reactivates a halted subscription on a genuinely new charged event", async () => {
    const sub = (event: string, periodEnd: number) =>
      JSON.stringify({
        event,
        payload: {
          subscription: {
            entity: {
              id: "sub_1",
              plan_id: "plan_x",
              current_end: periodEnd,
              notes: { userId: "u1", planId: "pro" },
            },
          },
        },
      });
    const send = async (raw: string, id: string) =>
      post(raw, signRazorpayWebhookForTest(raw, SECRET), id);
    await send(sub("subscription.charged", 1_700_000_000), "e1");
    await send(sub("subscription.halted", 1_700_000_000), "e2");
    await send(sub("subscription.charged", 1_702_592_000), "e3");
    const [row] = await t.db.select().from(subscriptions);
    expect(row?.status).toBe("active");
  });
});
