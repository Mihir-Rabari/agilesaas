import { clientIp, getAudit, getPayments } from "@/lib/server";

export const dynamic = "force-dynamic";

/**
 * Razorpay webhook. Verifies the signature over the raw body, then records the event.
 * Mapping events onto the subscriptions table is left to the product (SCAFFOLD).
 */
export async function POST(req: Request): Promise<Response> {
  const payments = getPayments();
  if (!payments) return Response.json({ error: "Payments are not enabled" }, { status: 503 });

  const raw = await req.text();
  const event = payments.parseWebhook(raw, req.headers.get("x-razorpay-signature"));
  if (!event) return Response.json({ error: "invalid signature" }, { status: 400 });

  await getAudit().log({
    action: `payment.webhook.${event.rawType}`,
    resource: "payment",
    resourceId: event.paymentId ?? event.subscriptionId ?? event.orderId,
    ip: clientIp(req),
  });
  return Response.json({ received: true });
}
