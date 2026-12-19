import { markOrderVerified } from "@agilesaas/db";
import { z } from "zod";
import { clientIp, getAudit, getDb, getPayments, getSession } from "@/lib/server";

export const dynamic = "force-dynamic";

const body = z.object({
  orderId: z.string().min(1),
  paymentId: z.string().min(1),
  signature: z.string().min(1),
});

export async function POST(req: Request): Promise<Response> {
  const payments = getPayments();
  if (!payments) return Response.json({ error: "Payments are not enabled" }, { status: 503 });
  const session = await getSession(req.headers);
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid body" }, { status: 400 });

  const ok = payments.verifyPayment(
    parsed.data.orderId,
    parsed.data.paymentId,
    parsed.data.signature,
  );
  if (ok) {
    await markOrderVerified(getDb().db, {
      orderId: parsed.data.orderId,
      paymentId: parsed.data.paymentId,
      userId: session.user.id,
    });
  }
  await getAudit().log({
    actorId: session.user.id,
    action: ok ? "payment.verified" : "payment.verification_failed",
    resource: "order",
    resourceId: parsed.data.orderId,
    ip: clientIp(req),
  });
  return Response.json({ verified: ok }, { status: ok ? 200 : 400 });
}
