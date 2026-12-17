import Razorpay from "razorpay";
import type {
  CreateOrderInput,
  CreateSubscriptionInput,
  Order,
  PaymentEvent,
  PaymentProvider,
  Subscription,
} from "./types";
import { parseRazorpayEvent, verifyRazorpayPayment, verifyRazorpayWebhook } from "./webhook";

export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
  webhookSecret?: string;
}

/** The subset of the Razorpay SDK that we use. Lets tests pass a fake. */
export interface RazorpayClientLike {
  orders: { create(params: Record<string, unknown>): Promise<Record<string, unknown>> };
  subscriptions: { create(params: Record<string, unknown>): Promise<Record<string, unknown>> };
}

export class RazorpayProvider implements PaymentProvider {
  private client: RazorpayClientLike;

  constructor(
    private config: RazorpayConfig,
    client?: RazorpayClientLike,
  ) {
    this.client =
      client ??
      (new Razorpay({
        key_id: config.keyId,
        key_secret: config.keySecret,
      }) as unknown as RazorpayClientLike);
  }

  async createOrder(input: CreateOrderInput): Promise<Order> {
    if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
      throw new Error("amountMinor must be a positive integer");
    }
    const o = await this.client.orders.create({
      amount: input.amountMinor,
      currency: input.currency ?? "INR",
      receipt: input.receipt,
      notes: input.notes,
    });
    return {
      id: String(o.id),
      amountMinor: Number(o.amount),
      currency: String(o.currency),
      status: String(o.status),
    };
  }

  async createSubscription(input: CreateSubscriptionInput): Promise<Subscription> {
    const s = await this.client.subscriptions.create({
      plan_id: input.planId,
      total_count: input.totalCount,
      notes: input.notes,
    });
    return { id: String(s.id), planId: String(s.plan_id), status: String(s.status) };
  }

  verifyPayment(orderId: string, paymentId: string, signature: string): boolean {
    return verifyRazorpayPayment(orderId, paymentId, signature, this.config.keySecret);
  }

  parseWebhook(rawBody: string, signature: string | null): PaymentEvent | null {
    if (!this.config.webhookSecret) throw new Error("RAZORPAY_WEBHOOK_SECRET is not configured");
    if (!verifyRazorpayWebhook(rawBody, signature, this.config.webhookSecret)) return null;
    return parseRazorpayEvent(rawBody);
  }
}

/** Env-driven selection. Returns undefined when payments are not configured. */
export function createPaymentProvider(env: {
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
}): PaymentProvider | undefined {
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return undefined;
  return new RazorpayProvider({
    keyId: env.RAZORPAY_KEY_ID,
    keySecret: env.RAZORPAY_KEY_SECRET,
    webhookSecret: env.RAZORPAY_WEBHOOK_SECRET,
  });
}
