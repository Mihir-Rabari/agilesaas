import { featureFlags, getEnv } from "@agilesaas/config";
import { ensurePersonalOrg, recordOrder } from "@agilesaas/db";
import { z } from "zod";
import { plans } from "@/lib/marketing";
import { getAudit, getDb, getPayments, getSession, clientIp } from "@/lib/server";

export const dynamic = "force-dynamic";

const body = z.object({ planId: z.string().min(1).max(50) });

export async function POST(req: Request): Promise<Response> {
  const env = getEnv();
  const payments = featureFlags(env).payments ? getPayments() : undefined;
  if (!payments) return Response.json({ error: "Payments are not enabled" }, { status: 503 });

  const session = await getSession(req.headers);
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid body" }, { status: 400 });

  // The amount always comes from the server-side plan list, never from the client.
  const plan = plans.find((p) => p.id === parsed.data.planId);
  if (!plan) return Response.json({ error: "unknown plan" }, { status: 400 });

  // Users created before personal orgs existed may have none. Capture needs one to activate.
  await ensurePersonalOrg(getDb().db, session.user);

  const order = await payments.createOrder({
    amountMinor: plan.amountMinor,
    currency: plan.currency,
    receipt: `${plan.id}-${Date.now()}`,
    notes: { userId: session.user.id, planId: plan.id },
  });
  await recordOrder(getDb().db, {
    orderId: order.id,
    userId: session.user.id,
    planId: plan.id,
    amountMinor: order.amountMinor,
    currency: order.currency,
  });
  await getAudit().log({
    actorId: session.user.id,
    action: "payment.order_created",
    resource: "order",
    resourceId: order.id,
    metadata: { planId: plan.id },
    ip: clientIp(req),
  });
  return Response.json({
    orderId: order.id,
    amountMinor: order.amountMinor,
    currency: order.currency,
    keyId: env.RAZORPAY_KEY_ID,
    planName: plan.name,
  });
}
