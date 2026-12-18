import { and, asc, eq, isNull } from "drizzle-orm";
import type { AnyDatabase } from "./client";
import { member, payments, subscriptions, webhookEvents } from "./schema";

/** Provider-neutral webhook event. Structurally compatible with `PaymentEvent` from payments. */
export interface BillingEvent {
  type: string;
  rawType: string;
  paymentId?: string;
  orderId?: string;
  subscriptionId?: string;
  providerPlanId?: string;
  amountMinor?: number;
  currency?: string;
  notes?: Record<string, string>;
  currentPeriodEnd?: Date;
  /** Provider time of the event. Used to ignore events older than the last one applied. */
  occurredAt?: Date;
}

export interface ApplyResult {
  /** True when the event id was already processed, so nothing changed. */
  duplicate: boolean;
}

const PROVIDER = "razorpay";

const SUBSCRIPTION_STATUS: Record<string, string> = {
  "subscription.activated": "active",
  "subscription.charged": "active",
  "subscription.cancelled": "cancelled",
  "subscription.halted": "halted",
};

async function orgForUser(db: AnyDatabase, userId: string | undefined) {
  if (!userId) return undefined;
  const rows = await db
    .select({ organizationId: member.organizationId })
    .from(member)
    .where(eq(member.userId, userId))
    .orderBy(asc(member.createdAt))
    .limit(1);
  return rows[0]?.organizationId;
}

/** Record a freshly created order so later events and verification can find it. */
export async function recordOrder(
  db: AnyDatabase,
  input: {
    orderId: string;
    userId: string;
    /** Organization the plan is bought for. Falls back to the user's oldest organization. */
    organizationId?: string;
    planId: string;
    amountMinor: number;
    currency: string;
  },
): Promise<void> {
  await db
    .insert(payments)
    .values({
      provider: PROVIDER,
      providerOrderId: input.orderId,
      userId: input.userId,
      organizationId: input.organizationId ?? (await orgForUser(db, input.userId)),
      planId: input.planId,
      amountMinor: input.amountMinor,
      currency: input.currency,
      status: "created",
    })
    .onConflictDoNothing();
}

/** Mark an order as verified by the checkout signature. Only the order owner can do this. */
export async function markOrderVerified(
  db: AnyDatabase,
  input: { orderId: string; paymentId: string; userId: string },
): Promise<boolean> {
  const rows = await db
    .update(payments)
    .set({ providerPaymentId: input.paymentId, status: "verified" })
    .where(
      and(
        eq(payments.provider, PROVIDER),
        eq(payments.providerOrderId, input.orderId),
        eq(payments.userId, input.userId),
        eq(payments.status, "created"),
      ),
    )
    .returning({ id: payments.id });
  return rows.length > 0;
}

/**
 * Apply a verified webhook event. The event id is claimed first inside the same transaction,
 * so a replay is a no-op and a failure rolls the claim back so the provider can retry.
 */
export async function applyBillingEvent(
  db: AnyDatabase,
  eventId: string,
  event: BillingEvent,
): Promise<ApplyResult> {
  return db.transaction(async (tx) => {
    const claimed = await tx
      .insert(webhookEvents)
      .values({ id: eventId, provider: PROVIDER, type: event.rawType, eventAt: event.occurredAt })
      .onConflictDoNothing()
      .returning({ id: webhookEvents.id });
    if (claimed.length === 0) return { duplicate: true };

    if (event.type === "payment.captured" || event.type === "payment.failed") {
      await applyPayment(tx as unknown as AnyDatabase, event);
    } else if (event.type in SUBSCRIPTION_STATUS) {
      await applySubscription(tx as unknown as AnyDatabase, event);
    }
    return { duplicate: false };
  });
}

async function applyPayment(db: AnyDatabase, event: BillingEvent): Promise<void> {
  const captured = event.type === "payment.captured";
  const status = captured ? "captured" : "failed";
  const userId = event.notes?.userId;
  let orgId: string | undefined;

  const existing = event.orderId
    ? (
        await db
          .select()
          .from(payments)
          .where(and(eq(payments.provider, PROVIDER), eq(payments.providerOrderId, event.orderId)))
          .limit(1)
      )[0]
    : undefined;

  if (existing) {
    orgId = existing.organizationId ?? (await orgForUser(db, existing.userId ?? userId));
    // A failed attempt never overrides a captured payment.
    if (existing.status !== "captured") {
      await db
        .update(payments)
        .set({
          status,
          providerPaymentId: event.paymentId ?? existing.providerPaymentId,
          organizationId: orgId ?? null,
        })
        .where(eq(payments.id, existing.id));
    }
  } else if (event.amountMinor !== undefined) {
    orgId = event.notes?.organizationId ?? (await orgForUser(db, userId));
    await db
      .insert(payments)
      .values({
        provider: PROVIDER,
        providerOrderId: event.orderId,
        providerPaymentId: event.paymentId,
        userId: userId ?? null,
        organizationId: orgId ?? null,
        planId: event.notes?.planId,
        amountMinor: event.amountMinor,
        currency: event.currency ?? "INR",
        status,
      })
      .onConflictDoNothing();
  }

  const planId = existing?.planId ?? event.notes?.planId;
  if (!captured || !orgId || !planId) return;

  const current = (
    await db
      .select()
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.organizationId, orgId),
          eq(subscriptions.provider, PROVIDER),
          isNull(subscriptions.providerSubscriptionId),
        ),
      )
      .limit(1)
  )[0];
  if (current) {
    await db
      .update(subscriptions)
      .set({ planId, status: "active" })
      .where(eq(subscriptions.id, current.id));
  } else {
    await db
      .insert(subscriptions)
      .values({ organizationId: orgId, provider: PROVIDER, planId, status: "active" });
  }
}

async function applySubscription(db: AnyDatabase, event: BillingEvent): Promise<void> {
  const status = SUBSCRIPTION_STATUS[event.type];
  if (!status || !event.subscriptionId) return;

  const current = (
    await db
      .select()
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.provider, PROVIDER),
          eq(subscriptions.providerSubscriptionId, event.subscriptionId),
        ),
      )
      .limit(1)
  )[0];

  if (current) {
    // Cancelled is terminal, so a late or out-of-order event cannot reactivate it.
    if (current.status === "cancelled") return;
    // An event older than the last applied one is stale. A new charge after a halt has a newer
    // time, so it still reactivates. Events without a time are applied in arrival order.
    if (event.occurredAt && current.lastEventAt && event.occurredAt < current.lastEventAt) return;
    await db
      .update(subscriptions)
      .set({
        status,
        currentPeriodEnd: event.currentPeriodEnd ?? current.currentPeriodEnd,
        lastEventAt: event.occurredAt ?? current.lastEventAt,
      })
      .where(eq(subscriptions.id, current.id));
    return;
  }

  if (status !== "active") return;
  const orgId = event.notes?.organizationId ?? (await orgForUser(db, event.notes?.userId));
  const planId = event.notes?.planId ?? event.providerPlanId;
  if (!orgId || !planId) return;
  await db.insert(subscriptions).values({
    organizationId: orgId,
    provider: PROVIDER,
    providerSubscriptionId: event.subscriptionId,
    planId,
    status,
    currentPeriodEnd: event.currentPeriodEnd,
    lastEventAt: event.occurredAt,
  });
}
