import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  RazorpayProvider,
  createPaymentProvider,
  parseRazorpayEvent,
  signRazorpayPayment,
  verifyRazorpayPayment,
  verifyRazorpayWebhook,
} from "../src";

const body = JSON.stringify({
  event: "payment.captured",
  payload: { payment: { entity: { id: "pay_1", order_id: "order_1" } } },
});

describe("razorpay signatures", () => {
  it("matches the documented HMAC-SHA256 scheme for payments", () => {
    const expected = createHmac("sha256", "secret").update("order_1|pay_1").digest("hex");
    expect(signRazorpayPayment("order_1", "pay_1", "secret")).toBe(expected);
    expect(verifyRazorpayPayment("order_1", "pay_1", expected, "secret")).toBe(true);
    expect(verifyRazorpayPayment("order_1", "pay_2", expected, "secret")).toBe(false);
    expect(verifyRazorpayPayment("order_1", "pay_1", expected, "other")).toBe(false);
  });

  it("verifies webhooks over the raw body", () => {
    const sig = createHmac("sha256", "whsec").update(body).digest("hex");
    expect(verifyRazorpayWebhook(body, sig, "whsec")).toBe(true);
    expect(verifyRazorpayWebhook(body + "\n", sig, "whsec")).toBe(false);
    expect(verifyRazorpayWebhook(body, null, "whsec")).toBe(false);
    expect(verifyRazorpayWebhook(body, sig.toUpperCase(), "whsec")).toBe(false);
  });
});

describe("parseRazorpayEvent", () => {
  it("maps known events and ids", () => {
    expect(parseRazorpayEvent(body)).toMatchObject({
      type: "payment.captured",
      paymentId: "pay_1",
      orderId: "order_1",
    });
    expect(parseRazorpayEvent('{"event":"refund.created"}')?.type).toBe("unknown");
    expect(parseRazorpayEvent("not json")).toBeNull();
    expect(parseRazorpayEvent("{}")).toBeNull();
  });

  it("reads the event time from created_at", () => {
    const e = parseRazorpayEvent('{"event":"subscription.charged","created_at":1700000000}');
    expect(e?.occurredAt).toEqual(new Date(1_700_000_000_000));
    expect(parseRazorpayEvent('{"event":"subscription.charged"}')?.occurredAt).toBeUndefined();
    expect(
      parseRazorpayEvent('{"event":"subscription.charged","created_at":"x"}')?.occurredAt,
    ).toBeUndefined();
  });
});

describe("RazorpayProvider", () => {
  const client = {
    orders: {
      create: vi.fn(async (p: Record<string, unknown>) => ({
        id: "order_9",
        amount: p.amount,
        currency: p.currency,
        status: "created",
      })),
    },
    subscriptions: {
      create: vi.fn(async (p: Record<string, unknown>) => ({
        id: "sub_1",
        plan_id: p.plan_id,
        status: "created",
      })),
    },
  };
  const provider = new RazorpayProvider(
    { keyId: "k", keySecret: "secret", webhookSecret: "whsec" },
    client,
  );

  it("creates orders in minor units and rejects bad amounts", async () => {
    expect(await provider.createOrder({ amountMinor: 49900 })).toEqual({
      id: "order_9",
      amountMinor: 49900,
      currency: "INR",
      status: "created",
    });
    await expect(provider.createOrder({ amountMinor: 10.5 })).rejects.toThrow();
    await expect(provider.createOrder({ amountMinor: 0 })).rejects.toThrow();
  });

  it("creates subscriptions", async () => {
    expect(await provider.createSubscription({ planId: "plan_1", totalCount: 12 })).toEqual({
      id: "sub_1",
      planId: "plan_1",
      status: "created",
    });
  });

  it("rejects bad webhook signatures and accepts good ones", () => {
    expect(provider.parseWebhook(body, "deadbeef")).toBeNull();
    const sig = createHmac("sha256", "whsec").update(body).digest("hex");
    expect(provider.parseWebhook(body, sig)?.paymentId).toBe("pay_1");
    expect(
      provider.verifyPayment("order_1", "pay_1", signRazorpayPayment("order_1", "pay_1", "secret")),
    ).toBe(true);
  });

  it("factory returns undefined without keys", () => {
    expect(createPaymentProvider({})).toBeUndefined();
    expect(
      createPaymentProvider({ RAZORPAY_KEY_ID: "a", RAZORPAY_KEY_SECRET: "b" }),
    ).toBeInstanceOf(RazorpayProvider);
  });
});
