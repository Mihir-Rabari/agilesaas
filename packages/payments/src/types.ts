export interface CreateOrderInput {
  /** Amount in the smallest currency unit (paise for INR). */
  amountMinor: number;
  currency?: string;
  receipt?: string;
  notes?: Record<string, string>;
}

export interface Order {
  id: string;
  amountMinor: number;
  currency: string;
  status: string;
}

export interface CreateSubscriptionInput {
  planId: string;
  totalCount: number;
  notes?: Record<string, string>;
}

export interface Subscription {
  id: string;
  planId: string;
  status: string;
}

export type PaymentEventType =
  | "payment.captured"
  | "payment.failed"
  | "subscription.activated"
  | "subscription.charged"
  | "subscription.cancelled"
  | "subscription.halted"
  | "unknown";

export interface PaymentEvent {
  type: PaymentEventType;
  /** Raw provider event name, for example "payment.captured". */
  rawType: string;
  paymentId?: string;
  orderId?: string;
  subscriptionId?: string;
  /** Razorpay plan id, on subscription events. */
  providerPlanId?: string;
  amountMinor?: number;
  currency?: string;
  /** Notes set when the order or subscription was created (userId, planId). */
  notes?: Record<string, string>;
  /** End of the current billing period, on subscription events. */
  currentPeriodEnd?: Date;
  /** Provider event time (Razorpay `created_at`), when present. */
  occurredAt?: Date;
  raw: unknown;
}

/** Implement this to add Stripe or another gateway behind the same surface. */
export interface PaymentProvider {
  createOrder(input: CreateOrderInput): Promise<Order>;
  createSubscription(input: CreateSubscriptionInput): Promise<Subscription>;
  /** Verify the checkout callback signature for an order payment. */
  verifyPayment(orderId: string, paymentId: string, signature: string): boolean;
  /** Verify and parse a webhook. Returns null when the signature is invalid. */
  parseWebhook(rawBody: string, signature: string | null): PaymentEvent | null;
}
