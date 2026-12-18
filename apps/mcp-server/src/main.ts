import { ToolRegistry, registerExampleTools } from "@agilesaas/ai";
import { authConfigFromEnv, createAuth } from "@agilesaas/auth";
import { getEnv } from "@agilesaas/config";
import { createDb, pingDb } from "@agilesaas/db";
import { createLogger, initTelemetry } from "@agilesaas/observability";
import { createRateLimiter } from "@agilesaas/security/redis";
import { requireMcpAuth } from "@better-auth/mcp";
import { toNodeHandler } from "better-auth/node";
import { createMcpHttpServer } from "./http";

const env = getEnv();
const logger = createLogger({ service: `${env.SERVICE_NAME}-mcp`, level: env.LOG_LEVEL });
const shutdownTelemetry = initTelemetry({
  serviceName: `${env.SERVICE_NAME}-mcp`,
  endpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT,
});

const handle = createDb(env.DATABASE_URL);
// The protected resource identifier. Access tokens must carry it as their audience.
const resource = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/mcp`;
const auth = createAuth(
  authConfigFromEnv(env, {
    mcp: {
      loginPage: `${env.APP_URL}/sign-in`,
      consentPage: `${env.APP_URL}/consent`,
      resource,
    },
  }),
  handle.db,
);
const authNode = toNodeHandler(auth);

// Register your product tools here. The same registry can back the AI agent.
const registry = registerExampleTools(new ToolRegistry());

const MCP_RATE_LIMIT = 120;
const baseUrl = env.BETTER_AUTH_URL;
const server = createMcpHttpServer({
  registry,
  baseUrl,
  allowedOrigins: (env.MCP_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  rateLimiter: createRateLimiter(env, { limit: MCP_RATE_LIMIT, windowMs: 60_000 }, "mcp"),
  rateLimit: MCP_RATE_LIMIT,
  healthChecks: { db: () => pingDb(handle) },
  async authenticate(req) {
    // Verifies the JWT access token (signature, issuer, audience, expiry and DPoP proof when
    // bound) against this instance's signing keys. The scope check happens per tool.
    let claims: Parameters<Parameters<typeof requireMcpAuth>[1]>[1] | undefined;
    const verify = requireMcpAuth(
      auth,
      (_req, verified) => {
        claims = verified;
        return new Response(null, { status: 204 });
      },
      { resource },
    );
    const res = await verify(req);
    if (!claims?.sub || res.status !== 204) return null;
    return {
      userId: claims.sub,
      extra: { clientId: claims.azp, scopes: String(claims.scope ?? "").split(" ") },
    };
  },
  async routes(req, res) {
    const path = new URL(req.url ?? "/", "http://x").pathname;
    if (path.startsWith("/api/auth/")) {
      await authNode(req, res);
      return true;
    }
    // OAuth discovery documents (RFC 8414, RFC 9728, OpenID configuration) are served by the
    // Better Auth handler.
    if (path.startsWith("/.well-known/")) {
      await authNode(req, res);
      return true;
    }
    return false;
  },
});

server.listen(env.MCP_PORT, () => logger.info({ port: env.MCP_PORT }, "mcp server listening"));

async function shutdown(signal: string) {
  logger.info({ signal }, "shutting down");
  server.close();
  await shutdownTelemetry();
  await handle.close();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
