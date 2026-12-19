import { createHash } from "node:crypto";
import { applyBillingEvent } from "@agilesaas/db";
import { clientIp, getAudit, getDb, getPayments, rateLimit } from "@/lib/server";

export const dynamic = "force-dynamic";

/** Razorpay events are a few KB. The route skips the per-IP limit, so cap the body before the HMAC. */
const MAX_BODY_BYTES = 256 * 1024;

/** Generous per-IP cap so Razorpay retries pass. It stops floods before the HMAC is computed. */
const WEBHOOK_LIMIT = { limit: 300, windowMs: 60_000 };

/**
 * Razorpay webhook. Verifies the signature over the raw body, then applies the event to
 * payments and subscriptions once. Replays of the same event id are acknowledged and ignored.
 * A processing failure returns 500 so Razorpay retries delivery.
 */
export async function POST(req: Request): Promise<Response> {
  const payments = getPayments();
  if (!payments) return Response.json({ error: "Payments are not enabled" }, { status: 503 });

  const limited = await rateLimit(req, "payments-webhook", WEBHOOK_LIMIT);
  if (limited) return limited;

  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) {
    return Response.json({ error: "payload too large" }, { status: 413 });
  }
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) {
    return Response.json({ error: "payload too large" }, { status: 413 });
  }
  const event = payments.parseWebhook(raw, req.headers.get("x-razorpay-signature"));
  if (!event) return Response.json({ error: "invalid signature" }, { status: 400 });

  // Dedupe on the signed body only. `x-razorpay-event-id` is not covered by the signature, so
  // a replayed body with a fresh header value must not get a fresh claim. Razorpay re-deliveries
  // carry identical bodies, so legitimate retries still collapse into one event.
  const eventId = `sha256:${createHash("sha256").update(raw).digest("hex")}`;

  let duplicate: boolean;
  try {
    ({ duplicate } = await applyBillingEvent(getDb().db, eventId, event));
  } catch (err) {
    console.error("webhook processing failed", err instanceof Error ? err.message : err);
    return Response.json({ error: "processing failed" }, { status: 500 });
  }

  if (!duplicate) {
    await getAudit().log({
      action: `payment.webhook.${event.rawType}`,
      resource: "payment",
      resourceId: event.paymentId ?? event.subscriptionId ?? event.orderId,
      ip: clientIp(req),
    });
  }
  return Response.json({ received: true, duplicate });
}
