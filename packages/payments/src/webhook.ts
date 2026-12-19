import { hmacHex, verifyHmacSignature } from "@agilesaas/security";
import type { PaymentEvent, PaymentEventType } from "./types";

const KNOWN: Record<string, PaymentEventType> = {
  "payment.captured": "payment.captured",
  "payment.failed": "payment.failed",
  "subscription.activated": "subscription.activated",
  "subscription.charged": "subscription.charged",
  "subscription.cancelled": "subscription.cancelled",
  "subscription.halted": "subscription.halted",
};

/** Razorpay webhook: HMAC-SHA256 of the raw body using the webhook secret (X-Razorpay-Signature). */
export function verifyRazorpayWebhook(
  rawBody: string,
  signature: string | null,
  secret: string,
): boolean {
  return verifyHmacSignature(rawBody, signature, secret, "sha256");
}

/**
 * Checkout callback signature. For orders the signed text is `${orderId}|${paymentId}`.
 * For subscriptions it is `${paymentId}|${subscriptionId}`. Signed with the API key secret.
 */
export function verifyRazorpayPayment(
  firstId: string,
  secondId: string,
  signature: string,
  keySecret: string,
): boolean {
  return verifyHmacSignature(`${firstId}|${secondId}`, signature, keySecret, "sha256");
}

export function signRazorpayPayment(firstId: string, secondId: string, keySecret: string): string {
  return hmacHex(`${firstId}|${secondId}`, keySecret, "sha256");
}

interface RazorpayEntityNotes {
  [key: string]: unknown;
}

interface RazorpayWebhookBody {
  event?: string;
  created_at?: number;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        notes?: RazorpayEntityNotes | unknown[];
      };
    };
    subscription?: {
      entity?: {
        id?: string;
        plan_id?: string;
        current_end?: number | null;
        notes?: RazorpayEntityNotes | unknown[];
      };
    };
  };
}

/** Razorpay sends `[]` when there are no notes. Keep string values only. */
function stringNotes(notes: unknown): Record<string, string> | undefined {
  if (!notes || typeof notes !== "object" || Array.isArray(notes)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(notes)) if (typeof v === "string") out[k] = v;
  return out;
}

export function parseRazorpayEvent(rawBody: string): PaymentEvent | null {
  let body: RazorpayWebhookBody;
  try {
    body = JSON.parse(rawBody) as RazorpayWebhookBody;
  } catch {
    return null;
  }
  if (!body || typeof body.event !== "string") return null;
  const payment = body.payload?.payment?.entity;
  const subscription = body.payload?.subscription?.entity;
  const periodEnd = subscription?.current_end;
  return {
    type: KNOWN[body.event] ?? "unknown",
    rawType: body.event,
    paymentId: payment?.id,
    orderId: payment?.order_id,
    subscriptionId: subscription?.id,
    providerPlanId: subscription?.plan_id,
    amountMinor: typeof payment?.amount === "number" ? payment.amount : undefined,
    currency: payment?.currency,
    notes: stringNotes(subscription?.notes) ?? stringNotes(payment?.notes),
    currentPeriodEnd: typeof periodEnd === "number" ? new Date(periodEnd * 1000) : undefined,
    occurredAt:
      typeof body.created_at === "number" && Number.isFinite(body.created_at)
        ? new Date(body.created_at * 1000)
        : undefined,
    raw: body,
  };
}
