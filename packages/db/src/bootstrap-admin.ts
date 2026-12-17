import { eq, sql } from "drizzle-orm";
import type { AnyDatabase } from "./client";
import { auditLog, user } from "./schema";

export interface BootstrapResult {
  userId: string;
  email: string;
  alreadyVerified: boolean;
  /** True when the email appears in the supplied ADMIN_EMAILS list. */
  allowlisted: boolean;
}

/**
 * Marks an existing user's email as verified so they can pass the admin guard. The user must
 * already exist (admin sign-up is disabled, so create the account on the web app first).
 * Does not grant access by itself: the email must also be in ADMIN_EMAILS.
 */
export async function bootstrapAdmin(
  db: AnyDatabase,
  email: string,
  adminEmails: string[] = [],
): Promise<BootstrapResult> {
  const normalized = email.trim().toLowerCase();
  if (!normalized.includes("@")) throw new Error("A valid email is required");
  const [found] = await db
    .select()
    .from(user)
    .where(eq(sql`lower(${user.email})`, normalized));
  if (!found) throw new Error(`No user with email ${normalized}. Sign up on the web app first.`);
  if (!found.emailVerified) {
    await db.update(user).set({ emailVerified: true }).where(eq(user.id, found.id));
  }
  await db.insert(auditLog).values({
    actorId: found.id,
    action: "admin.bootstrap",
    resource: "user",
    resourceId: found.id,
    metadata: { alreadyVerified: found.emailVerified },
  });
  return {
    userId: found.id,
    email: normalized,
    alreadyVerified: found.emailVerified,
    allowlisted: adminEmails.map((e) => e.trim().toLowerCase()).includes(normalized),
  };
}
