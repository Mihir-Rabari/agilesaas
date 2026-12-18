import { and, eq, sql } from "drizzle-orm";
import type { AnyDatabase } from "./client";
import { chatUsage, member, subscriptions } from "./schema";

/** Chat messages per user per UTC day, by plan id. Unknown or missing plans use `free`. */
export const CHAT_DAILY_LIMITS: Record<string, number> = {
  free: 20,
  starter: 100,
  growth: 500,
  scale: 2000,
};

export interface ChatQuotaResult {
  allowed: boolean;
  limit: number;
  used: number;
  planId: string;
}

/** The plan with the highest limit among the user's organizations that have an active subscription. */
async function planForUser(db: AnyDatabase, userId: string): Promise<string> {
  const rows = await db
    .select({ planId: subscriptions.planId })
    .from(subscriptions)
    .innerJoin(member, eq(member.organizationId, subscriptions.organizationId))
    .where(and(eq(member.userId, userId), eq(subscriptions.status, "active")));
  let best = "free";
  for (const { planId } of rows) {
    const limit = CHAT_DAILY_LIMITS[planId];
    if (limit !== undefined && limit > CHAT_DAILY_LIMITS[best]!) best = planId;
  }
  return best;
}

/**
 * Count one chat message against the user's daily plan quota. The increment is a single
 * conditional upsert, so concurrent requests cannot go past the limit.
 */
export async function consumeChatQuota(
  db: AnyDatabase,
  userId: string,
  now: Date = new Date(),
): Promise<ChatQuotaResult> {
  const planId = await planForUser(db, userId);
  const limit = CHAT_DAILY_LIMITS[planId]!;
  const day = now.toISOString().slice(0, 10);
  const updated = await db
    .insert(chatUsage)
    .values({ userId, day, count: 1 })
    .onConflictDoUpdate({
      target: [chatUsage.userId, chatUsage.day],
      set: { count: sql`${chatUsage.count} + 1` },
      setWhere: sql`${chatUsage.count} < ${limit}`,
    })
    .returning({ count: chatUsage.count });
  if (updated.length > 0) return { allowed: true, limit, used: updated[0]!.count, planId };
  return { allowed: false, limit, used: limit, planId };
}

/** Give back one message, for a request that failed before it produced an answer. */
export async function refundChatQuota(
  db: AnyDatabase,
  userId: string,
  now: Date = new Date(),
): Promise<void> {
  const day = now.toISOString().slice(0, 10);
  await db
    .update(chatUsage)
    .set({ count: sql`${chatUsage.count} - 1` })
    .where(and(eq(chatUsage.userId, userId), eq(chatUsage.day, day), sql`${chatUsage.count} > 0`));
}
