import { ToolRegistry, registerExampleTools } from "@agilesaas/ai";
import { authConfigFromEnv, createAuth } from "@agilesaas/auth";
import { getEnv } from "@agilesaas/config";
import { createDb, pingDb } from "@agilesaas/db";
import { createLogger, initTelemetry } from "@agilesaas/observability";
import { createRateLimiter } from "@agilesaas/security/redis";
import { toNodeHandler } from "better-auth/node";
import { createMcpHttpServer } from "./http";

const env = getEnv();
const logger = createLogger({ service: `${env.SERVICE_NAME}-mcp`, level: env.LOG_LEVEL });
const shutdownTelemetry = initTelemetry({
  serviceName: `${env.SERVICE_NAME}-mcp`,
  endpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT,
});

const handle = createDb(env.DATABASE_URL);
const auth = createAuth(
  authConfigFromEnv(env, { mcp: { loginPage: `${env.APP_URL}/sign-in` } }),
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
    const session = await auth.api.getMcpSession({ headers: req.headers });
    return session
      ? { userId: session.userId, extra: { clientId: session.clientId, scopes: session.scopes } }
      : null;
  },
  async routes(req, res) {
    const path = new URL(req.url ?? "/", "http://x").pathname;
    if (path.startsWith("/api/auth/")) {
      await authNode(req, res);
      return true;
    }
    if (path === "/.well-known/oauth-authorization-server") {
      const body = await auth.api.getMcpOAuthConfig();
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
      return true;
    }
    if (path === "/.well-known/oauth-protected-resource") {
      const body = await auth.api.getMCPProtectedResource();
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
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
