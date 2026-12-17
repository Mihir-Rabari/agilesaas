import { user as userTable, type AnyDatabase } from "@agilesaas/db";
import { eq } from "drizzle-orm";
import type { AdminUser } from "./guard";

/**
 * Re-reads the fields `decideAccess` depends on from the database instead of trusting the
 * session payload. Better Auth ~1.3.34 is pinned with an ignored advisory about a two-factor
 * session cache bypass (GHSA-xg6x-h9c9-2m83), so a cached or tampered session must not be the
 * only evidence that MFA is enabled or the email is verified. A user that no longer exists
 * gets `emailVerified: false`, which `decideAccess` denies.
 */
export async function loadFreshAdminUser(
  db: AnyDatabase,
  sessionUser: { id: string; email: string },
): Promise<AdminUser> {
  const [row] = await db
    .select({
      email: userTable.email,
      emailVerified: userTable.emailVerified,
      twoFactorEnabled: userTable.twoFactorEnabled,
    })
    .from(userTable)
    .where(eq(userTable.id, sessionUser.id))
    .limit(1);
  if (!row) return { email: sessionUser.email, emailVerified: false, twoFactorEnabled: false };
  return {
    email: row.email,
    emailVerified: row.emailVerified,
    twoFactorEnabled: row.twoFactorEnabled,
  };
}
