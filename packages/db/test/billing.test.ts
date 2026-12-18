import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applyBillingEvent, markOrderVerified, recordOrder } from "../src/billing";
import { member, payments, subscriptions, user, webhookEvents } from "../src/schema";
import { createTestDb } from "../src/testing";

type T = Awaited<ReturnType<typeof createTestDb>>;
let t: T;

beforeAll(async () => {
  t = await createTestDb();
}, 60_000);
afterAll(() => t.close());

beforeEach(async () => {
  await t.reset();
  await t.db.insert(user).values({ id: "u1", name: "U", email: "u@example.com" });
  await t.db.insert(member).values({ id: "m1", organizationId: t.orgId, userId: "u1" });
});

const captured = {
  type: "payment.captured",
  rawType: "payment.captured",
  paymentId: "pay_1",
  orderId: "order_1",
  amountMinor: 49900,
  currency: "INR",
  notes: { userId: "u1", planId: "pro" },
};

describe("applyBillingEvent", () => {
  it("captures a payment and activates the subscription", async () => {
    await recordOrder(t.db, {
      orderId: "order_1",
      userId: "u1",
      planId: "pro",
      amountMinor: 49900,
      currency: "INR",
    });
    expect(await applyBillingEvent(t.db, "evt_1", captured)).toEqual({ duplicate: false });
    const [p] = await t.db.select().from(payments);
    expect(p).toMatchObject({ status: "captured", providerPaymentId: "pay_1" });
    const subs = await t.db.select().from(subscriptions);
    expect(subs).toHaveLength(1);
    expect(subs[0]).toMatchObject({ organizationId: t.orgId, planId: "pro", status: "active" });
  });

  it("treats a replayed event as a no-op", async () => {
    await applyBillingEvent(t.db, "evt_1", captured);
    expect(await applyBillingEvent(t.db, "evt_1", captured)).toEqual({ duplicate: true });
    expect(await t.db.select().from(payments)).toHaveLength(1);
    expect(await t.db.select().from(subscriptions)).toHaveLength(1);
    expect(await t.db.select().from(webhookEvents)).toHaveLength(1);
  });

  it("rolls back the event claim when processing fails", async () => {
    await expect(
      applyBillingEvent(t.db, "evt_bad", {
        ...captured,
        notes: { userId: "u1", planId: "pro" },
        amountMinor: 1.5,
      }),
    ).rejects.toThrow();
    expect(await t.db.select().from(webhookEvents)).toHaveLength(0);
  });

  it("does not let a failed payment override a captured one", async () => {
    await applyBillingEvent(t.db, "evt_1", captured);
    await applyBillingEvent(t.db, "evt_2", {
      ...captured,
      type: "payment.failed",
      rawType: "payment.failed",
    });
    const [p] = await t.db.select().from(payments);
    expect(p?.status).toBe("captured");
  });

  it("records a failed payment without a subscription", async () => {
    await applyBillingEvent(t.db, "evt_f", {
      ...captured,
      type: "payment.failed",
      rawType: "payment.failed",
    });
    const [p] = await t.db.select().from(payments);
    expect(p?.status).toBe("failed");
    expect(await t.db.select().from(subscriptions)).toHaveLength(0);
  });

  it("moves a subscription through activated, halted and cancelled", async () => {
    const base = { subscriptionId: "sub_1", notes: { userId: "u1", planId: "pro" } };
    const end = new Date("2030-01-01T00:00:00Z");
    await applyBillingEvent(t.db, "e1", {
      ...base,
      type: "subscription.activated",
      rawType: "subscription.activated",
      currentPeriodEnd: end,
    });
    const status = async () =>
      (
        await t.db
          .select()
          .from(subscriptions)
          .where(eq(subscriptions.providerSubscriptionId, "sub_1"))
      )[0];
    expect(await status()).toMatchObject({ status: "active", currentPeriodEnd: end });

    await applyBillingEvent(t.db, "e2", {
      subscriptionId: "sub_1",
      type: "subscription.halted",
      rawType: "subscription.halted",
    });
    expect((await status())?.status).toBe("halted");

    await applyBillingEvent(t.db, "e3", {
      subscriptionId: "sub_1",
      type: "subscription.charged",
      rawType: "subscription.charged",
    });
    expect((await status())?.status).toBe("active");

    await applyBillingEvent(t.db, "e4", {
      subscriptionId: "sub_1",
      type: "subscription.cancelled",
      rawType: "subscription.cancelled",
    });
    expect((await status())?.status).toBe("cancelled");

    await applyBillingEvent(t.db, "e5", {
      subscriptionId: "sub_1",
      type: "subscription.charged",
      rawType: "subscription.charged",
    });
    expect((await status())?.status).toBe("cancelled");
    expect(await t.db.select().from(subscriptions)).toHaveLength(1);
  });

  describe("event ordering", () => {
    const sub = (type: string, at: number, extra = {}) => ({
      subscriptionId: "sub_1",
      type: `subscription.${type}`,
      rawType: `subscription.${type}`,
      notes: { userId: "u1", planId: "pro" },
      occurredAt: new Date(at * 1000),
      ...extra,
    });
    const row = async () => (await t.db.select().from(subscriptions))[0];

    it("ignores a stale event delivered after a newer one", async () => {
      await applyBillingEvent(t.db, "e1", sub("activated", 1000));
      await applyBillingEvent(t.db, "e2", sub("charged", 3000));
      // Halted was sent at 2000 but arrives last.
      await applyBillingEvent(t.db, "e3", sub("halted", 2000));
      expect(await row()).toMatchObject({ status: "active", lastEventAt: new Date(3000_000) });
    });

    it("reactivates on a genuinely new charge after halted", async () => {
      await applyBillingEvent(t.db, "e1", sub("activated", 1000));
      await applyBillingEvent(t.db, "e2", sub("halted", 2000));
      expect((await row())?.status).toBe("halted");
      await applyBillingEvent(t.db, "e3", sub("charged", 3000));
      expect((await row())?.status).toBe("active");
    });

    it("keeps cancelled terminal even for a newer charge", async () => {
      await applyBillingEvent(t.db, "e1", sub("activated", 1000));
      await applyBillingEvent(t.db, "e2", sub("cancelled", 2000));
      await applyBillingEvent(t.db, "e3", sub("charged", 3000));
      expect((await row())?.status).toBe("cancelled");
    });

    it("stores the provider event time on the claim", async () => {
      await applyBillingEvent(t.db, "e1", sub("activated", 1000));
      const [e] = await t.db.select().from(webhookEvents);
      expect(e?.eventAt).toEqual(new Date(1000_000));
    });
  });

  it("records unknown events without changing anything", async () => {
    await applyBillingEvent(t.db, "e1", { type: "unknown", rawType: "refund.created" });
    expect(await t.db.select().from(webhookEvents)).toHaveLength(1);
    expect(await t.db.select().from(subscriptions)).toHaveLength(0);
  });
});

describe("markOrderVerified", () => {
  it("only lets the order owner verify", async () => {
    await recordOrder(t.db, {
      orderId: "o9",
      userId: "u1",
      planId: "pro",
      amountMinor: 100,
      currency: "INR",
    });
    expect(await markOrderVerified(t.db, { orderId: "o9", paymentId: "p9", userId: "other" })).toBe(
      false,
    );
    expect(await markOrderVerified(t.db, { orderId: "o9", paymentId: "p9", userId: "u1" })).toBe(
      true,
    );
    const [p] = await t.db.select().from(payments);
    expect(p).toMatchObject({ status: "verified", providerPaymentId: "p9" });
  });
});
