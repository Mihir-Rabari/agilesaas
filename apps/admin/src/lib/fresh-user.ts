import { user as userTable, type AnyDatabase } from "@agilesaas/db";
import { eq } from "drizzle-orm";
import type { AdminUser } from "./guard";

/**
 * Re-reads the fields `decideAccess` depends on (email, verification, MFA, role) from the
 * database instead of trusting the session payload. A cached or tampered session must not be
 * the only evidence that MFA is enabled, the email is verified or the user is an admin (see
 * GHSA-xg6x-h9c9-2m83 for the two-factor session cache bypass). A user that no longer exists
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
      role: userTable.role,
    })
    .from(userTable)
    .where(eq(userTable.id, sessionUser.id))
    .limit(1);
  if (!row)
    return {
      email: sessionUser.email,
      emailVerified: false,
      twoFactorEnabled: false,
      role: "user",
    };
  return {
    email: row.email,
    emailVerified: row.emailVerified,
    twoFactorEnabled: row.twoFactorEnabled,
    role: row.role,
  };
}
