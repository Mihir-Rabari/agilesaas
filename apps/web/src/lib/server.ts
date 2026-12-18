import { authConfigFromEnv, createAuth, type Auth } from "@agilesaas/auth";
import { getEnv } from "@agilesaas/config";
import { createDb, DrizzleAuditSink, type DbHandle } from "@agilesaas/db";
import { createIntegrationProvider } from "@agilesaas/integrations";
import { createMailProvider, verificationSender } from "./mail";
import { createPaymentProvider } from "@agilesaas/payments";
import { AuditLogger } from "@agilesaas/security";
import { createRateLimiter } from "@agilesaas/security/redis";
import { rateLimitHeaders, type RateLimiter } from "@agilesaas/security/rate-limit";
import { rateLimitIdentity } from "@agilesaas/security/identity";
import {
  clientIpFromForwarded,
  trustedHopsFromEnv,
  warnShortForwardedChain,
} from "@agilesaas/security/client-ip";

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
  if (!authInstance) {
    const env = getEnv();
    // With a real mail provider, password sign-in waits for the verification link. With the
    // console provider (local development) nobody can receive the link, so it stays optional.
    // The dashboard holds billing and org data, and MCP consent lets agents act for the user,
    // so production should run smtp or ses.
    const mailConfigured = env.MAIL_PROVIDER !== "console";
    authInstance = createAuth(
      authConfigFromEnv(env, {
        emailPassword: {
          enabled: true,
          requireEmailVerification: mailConfigured,
        },
        sendVerificationEmail: verificationSender(
          createMailProvider(env),
          env.MAIL_FROM ?? "noreply@localhost",
        ),
      }),
      getDb().db,
    );
  }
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
  const header = req.headers.get("x-forwarded-for");
  const hops = trustedHopsFromEnv(process.env.TRUSTED_PROXY_HOPS);
  warnShortForwardedChain(header, hops);
  return clientIpFromForwarded(header, hops);
}

const limiters = new Map<string, RateLimiter>();

/**
 * Per-route rate limit for node runtime handlers. Uses Redis when RATE_LIMIT_STORE=redis, so
 * limits hold across replicas (the edge middleware cannot use Redis). Returns a 429 response
 * when the caller is over the limit, otherwise null.
 */
export async function rateLimit(
  req: Request,
  name: string,
  opts: { limit: number; windowMs: number },
  subject?: string,
): Promise<Response | null> {
  let limiter = limiters.get(name);
  if (!limiter) {
    const env = getEnv();
    limiter = createRateLimiter(env, opts, name);
    limiters.set(name, limiter);
  }
  const id = subject ?? rateLimitIdentity(clientIp(req), req.headers);
  const result = await limiter.consume(id);
  if (result.allowed) return null;
  return Response.json(
    { error: "rate limited" },
    { status: 429, headers: rateLimitHeaders(result, opts.limit) },
  );
}
