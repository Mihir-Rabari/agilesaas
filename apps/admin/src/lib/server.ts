import { authConfigFromEnv, createAuth, type Auth } from "@agilesaas/auth";
import { createDb, DrizzleAuditSink, type DbHandle } from "@agilesaas/db";
import { AuditLogger } from "@agilesaas/security";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE_PREFIX } from "./cookies";
import { getAdminEnv } from "./env";
import { decideAccess, type AccessDecision } from "./guard";
import { loadFreshAdminUser } from "./fresh-user";
import { clientIpFrom } from "./ip";

let dbHandle: DbHandle | undefined;
let authInstance: Auth | undefined;
let audit: AuditLogger | undefined;

export function getDb(): DbHandle {
  dbHandle ??= createDb(getAdminEnv().base.DATABASE_URL, { max: 5 });
  return dbHandle;
}

/** Admin's own Better Auth instance: separate secret, cookie prefix, and no self-service sign-up. */
export function getAuth(): Auth {
  if (!authInstance) {
    const { base, url } = getAdminEnv();
    authInstance = createAuth(
      authConfigFromEnv(base, {
        appName: "AgileSaaS Admin",
        trustedOrigins: [url],
        cookiePrefix: ADMIN_COOKIE_PREFIX,
        emailPassword: { enabled: true, requireEmailVerification: true, disableSignUp: true },
        socialProviders: {},
        organizations: false,
        // Always load the twoFactor plugin so admins can enroll; ADMIN_REQUIRE_MFA controls enforcement.
        mfa: true,
        passkey: false,
        mcp: false,
      }),
      getDb().db,
    );
  }
  return authInstance;
}

export function getAudit(): AuditLogger {
  audit ??= new AuditLogger(new DrizzleAuditSink(getDb().db));
  return audit;
}

/** Access decision from the database state of the user, not the session payload. */
export async function decideFreshAccess(
  sessionUser: { id: string; email: string },
  overrides: { requireMfa?: boolean } = {},
): Promise<AccessDecision> {
  const fresh = await loadFreshAdminUser(getDb().db, sessionUser);
  return decideAccess(fresh, { ...getAdminEnv().policy, ...overrides });
}

/**
 * Guard for every console page. Redirects anonymous users to sign-in, denies non-admins,
 * enforces MFA when configured, and records the access in the audit log.
 */
export async function requireAdmin(page: string) {
  const h = await headers();
  const session = await getAuth().api.getSession({ headers: h });
  if (!session) redirect("/sign-in");
  const user = session.user;
  const decision = await decideFreshAccess(user);
  const ip = clientIpFrom(h);
  if (decision !== "ok") {
    await getAudit().log({
      actorId: user.id,
      action: `admin.${decision}`,
      resource: "admin_page",
      resourceId: page,
      ip,
    });
    redirect(decision === "mfa_required" ? "/mfa-required" : "/access-denied");
  }
  await getAudit().log({
    actorId: user.id,
    action: "admin.view",
    resource: "admin_page",
    resourceId: page,
    ip,
  });
  return session;
}
