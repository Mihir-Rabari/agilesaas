import { authConfigFromEnv, createAuth, type Auth } from "@agilesaas/auth";
import { getEnv } from "@agilesaas/config";
import { createDb, DrizzleAuditSink, type DbHandle } from "@agilesaas/db";
import { createIntegrationProvider } from "@agilesaas/integrations";
import { createPaymentProvider } from "@agilesaas/payments";
import { AuditLogger } from "@agilesaas/security";
import { clientIpFromForwarded, trustedHopsFromEnv } from "@agilesaas/security/client-ip";

/**
 * Lazily created server singletons. Nothing here runs at import time, so `next build`
 * works without a database or secrets. Env is validated on first use.
 */
let dbHandle: DbHandle | undefined;
let authInstance: Auth | undefined;

export function getDb(): DbHandle {
  dbHandle ??= createDb(getEnv().DATABASE_URL);
  return dbHandle;
}

export function getAuth(): Auth {
  authInstance ??= createAuth(authConfigFromEnv(getEnv()), getDb().db);
  return authInstance;
}

export function getPayments() {
  return createPaymentProvider(getEnv());
}

export function getIntegrations() {
  return createIntegrationProvider(getEnv());
}

export async function getSession(headers: Headers) {
  return getAuth().api.getSession({ headers });
}

let auditLogger: AuditLogger | undefined;
export function getAudit(): AuditLogger {
  auditLogger ??= new AuditLogger(new DrizzleAuditSink(getDb().db));
  return auditLogger;
}

export function clientIp(req: Request): string | undefined {
  return clientIpFromForwarded(
    req.headers.get("x-forwarded-for"),
    trustedHopsFromEnv(process.env.TRUSTED_PROXY_HOPS),
  );
}
