import { createHash } from "node:crypto";
import { applyBillingEvent } from "@agilesaas/db";
import { clientIp, getAudit, getDb, getPayments } from "@/lib/server";

export const dynamic = "force-dynamic";

/**
 * Razorpay webhook. Verifies the signature over the raw body, then applies the event to
 * payments and subscriptions once. Replays of the same event id are acknowledged and ignored.
 * A processing failure returns 500 so Razorpay retries delivery.
 */
export async function POST(req: Request): Promise<Response> {
  const payments = getPayments();
  if (!payments) return Response.json({ error: "Payments are not enabled" }, { status: 503 });

  const raw = await req.text();
  const event = payments.parseWebhook(raw, req.headers.get("x-razorpay-signature"));
  if (!event) return Response.json({ error: "invalid signature" }, { status: 400 });

  // Razorpay sends a unique id per event. Fall back to a body hash if the header is missing.
  const eventId =
    req.headers.get("x-razorpay-event-id")?.trim() ||
    `sha256:${createHash("sha256").update(raw).digest("hex")}`;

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
