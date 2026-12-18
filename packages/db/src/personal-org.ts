import { asc, eq } from "drizzle-orm";
import type { AnyDatabase } from "./client";
import { member, organization } from "./schema";

/**
 * Return the user's first organization, creating a personal one when they have none.
 * Safe to call repeatedly and concurrently: the slug is derived from the user id, so a racing
 * insert conflicts and the loser reads the winner's row.
 */
export async function ensurePersonalOrg(
  db: AnyDatabase,
  user: { id: string; name?: string | null },
): Promise<string> {
  const find = async () =>
    (
      await db
        .select({ organizationId: member.organizationId })
        .from(member)
        .where(eq(member.userId, user.id))
        .orderBy(asc(member.createdAt))
        .limit(1)
    )[0]?.organizationId;

  const existing = await find();
  if (existing) return existing;

  const orgId = crypto.randomUUID();
  await db.transaction(async (tx) => {
    const created = await tx
      .insert(organization)
      .values({
        id: orgId,
        name: `${user.name?.trim() || "Personal"} workspace`.slice(0, 100),
        slug: `personal-${user.id}`,
      })
      .onConflictDoNothing()
      .returning({ id: organization.id });
    if (created.length === 0) return;
    await tx
      .insert(member)
      .values({ id: crypto.randomUUID(), organizationId: orgId, userId: user.id, role: "owner" })
      .onConflictDoNothing();
  });
  const found = await find();
  if (!found) throw new Error("could not create a personal organization");
  return found;
}
