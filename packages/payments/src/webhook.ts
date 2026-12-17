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

interface RazorpayWebhookBody {
  event?: string;
  payload?: {
    payment?: { entity?: { id?: string; order_id?: string } };
    subscription?: { entity?: { id?: string } };
  };
}

export function parseRazorpayEvent(rawBody: string): PaymentEvent | null {
  let body: RazorpayWebhookBody;
  try {
    body = JSON.parse(rawBody) as RazorpayWebhookBody;
  } catch {
    return null;
  }
  if (!body || typeof body.event !== "string") return null;
  return {
    type: KNOWN[body.event] ?? "unknown",
    rawType: body.event,
    paymentId: body.payload?.payment?.entity?.id,
    orderId: body.payload?.payment?.entity?.order_id,
    subscriptionId: body.payload?.subscription?.entity?.id,
    raw: body,
  };
}
