import { eq, sql } from "drizzle-orm";
import type { AnyDatabase } from "./client";
import { auditLog, user } from "./schema";

export interface BootstrapResult {
  userId: string;
  email: string;
  name: string;
  createdAt: Date;
  alreadyVerified: boolean;
  /** True when the user already has the admin role. */
  alreadyAdmin: boolean;
  /** True when the email appears in the supplied ADMIN_EMAILS list. */
  allowlisted: boolean;
  /** True when nothing was written because `dryRun` was set. */
  dryRun: boolean;
}

export interface BootstrapOptions {
  /** Who is running the script. Recorded in the audit log as `operator:<name>`. Required to write. */
  operator?: string;
  /** Look up the target and report it without changing anything. */
  dryRun?: boolean;
}

/**
 * Grants the `admin` role to an existing user and marks their email as verified. The user must
 * already exist (admin sign-up is disabled, so create the account on the web app first).
 * Does not grant access by itself: the email must also be in ADMIN_EMAILS.
 *
 * This promotes whichever account holds the address, even if its owner never clicked the
 * verification link. The operator must confirm the account belongs to the intended person
 * (use a dry run first and compare the id, name and creation time). The update and the audit
 * row are written in one transaction, and the audit actor is the operator, not the target.
 */
export async function bootstrapAdmin(
  db: AnyDatabase,
  email: string,
  adminEmails: string[] = [],
  options: BootstrapOptions = {},
): Promise<BootstrapResult> {
  const normalized = email.trim().toLowerCase();
  if (!normalized.includes("@")) throw new Error("A valid email is required");
  const operator = options.operator?.trim();
  if (!options.dryRun && !operator) throw new Error("An operator name is required");
  const [found] = await db
    .select()
    .from(user)
    .where(eq(sql`lower(${user.email})`, normalized));
  if (!found) throw new Error(`No user with email ${normalized}. Sign up on the web app first.`);
  const result: BootstrapResult = {
    userId: found.id,
    email: normalized,
    name: found.name,
    createdAt: found.createdAt,
    alreadyVerified: found.emailVerified,
    alreadyAdmin: found.role === "admin",
    allowlisted: adminEmails.map((e) => e.trim().toLowerCase()).includes(normalized),
    dryRun: Boolean(options.dryRun),
  };
  if (options.dryRun || (found.emailVerified && result.alreadyAdmin)) return result;
  await db.transaction(async (tx) => {
    await tx.update(user).set({ emailVerified: true, role: "admin" }).where(eq(user.id, found.id));
    await tx.insert(auditLog).values({
      actorId: `operator:${operator}`,
      action: "admin.bootstrap",
      resource: "user",
      resourceId: found.id,
      metadata: {
        email: normalized,
        allowlisted: result.allowlisted,
        grantedRole: "admin",
        wasVerified: found.emailVerified,
        wasAdmin: result.alreadyAdmin,
      },
    });
  });
  return result;
}
