import { featureFlags, getEnv } from "@agilesaas/config";
import { recordOrder } from "@agilesaas/db";
import { z } from "zod";
import { plans } from "@/lib/marketing";
import { hasRole, resolveOrg, WRITE_ROLES } from "@/lib/org-auth";
import { getAudit, getDb, getPayments, clientIp } from "@/lib/server";

export const dynamic = "force-dynamic";

const body = z.object({ planId: z.string().min(1).max(50) });

export async function POST(req: Request): Promise<Response> {
  const env = getEnv();
  const payments = featureFlags(env).payments ? getPayments() : undefined;
  if (!payments) return Response.json({ error: "Payments are not enabled" }, { status: 503 });

  // The plan is bought for the dashboard's active organization, so capture activates that one.
  const ctx = await resolveOrg(req.headers);
  if (!ctx) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (ctx === "forbidden" || !hasRole(ctx.role, WRITE_ROLES)) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid body" }, { status: 400 });

  // The amount always comes from the server-side plan list, never from the client.
  const plan = plans.find((p) => p.id === parsed.data.planId);
  if (!plan) return Response.json({ error: "unknown plan" }, { status: 400 });

  const order = await payments.createOrder({
    amountMinor: plan.amountMinor,
    currency: plan.currency,
    receipt: `${plan.id}-${Date.now()}`,
    notes: { userId: ctx.userId, organizationId: ctx.orgId, planId: plan.id },
  });
  await recordOrder(getDb().db, {
    orderId: order.id,
    userId: ctx.userId,
    organizationId: ctx.orgId,
    planId: plan.id,
    amountMinor: order.amountMinor,
    currency: order.currency,
  });
  await getAudit().log({
    actorId: ctx.userId,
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
