import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { ToolContext, ToolRegistry } from "@agilesaas/ai";
import {
  getRequestId,
  getTraceContext,
  liveness,
  readiness,
  REQUEST_ID_HEADER,
  traceHttp,
  type HealthCheck,
} from "@agilesaas/observability";
import {
  clientIpFromForwarded,
  rateLimitHeaders,
  rateLimitIdentity,
  trustedHopsFromEnv,
  warnShortForwardedChain,
  type RateLimiter,
} from "@agilesaas/security";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { buildMcpServer } from "./mcp";

export interface McpAppOptions {
  registry: ToolRegistry;
  /** Public base URL of this server, used in the WWW-Authenticate challenge. */
  baseUrl: string;
  /** Resolve a bearer token to a caller. Return null to reject with 401. */
  authenticate: (req: Request) => Promise<ToolContext | null>;
  /** Extra handlers, for example Better Auth routes and OAuth discovery documents. */
  routes?: (req: IncomingMessage, res: ServerResponse) => Promise<boolean> | boolean;
  healthChecks?: Record<string, HealthCheck>;
  /**
   * Browser origins allowed to call /mcp. Requests with an Origin header outside this list get
   * 403. Requests without Origin (non-browser MCP clients) are not affected.
   */
  allowedOrigins?: string[];
  /** Limiter keyed by client IP before auth and by user id after auth. */
  rateLimiter?: RateLimiter;
  /** Requests per window, used only for the X-RateLimit-Limit header. */
  rateLimit?: number;
  /** Trusted proxy hops for X-Forwarded-For. Defaults to TRUSTED_PROXY_HOPS. */
  trustedProxyHops?: number;
  /** Max JSON body size in bytes. */
  maxBodyBytes?: number;
}

function headerString(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v.join(", ") : v;
}

function toWebRequest(req: IncomingMessage, baseUrl: string): Request {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (typeof v === "string") headers.set(k, v);
    else if (Array.isArray(v)) headers.set(k, v.join(", "));
  }
  return new Request(new URL(req.url ?? "/", baseUrl), { method: req.method, headers });
}

async function sendWeb(res: ServerResponse, r: Response, requestId: string) {
  res.writeHead(r.status, {
    "content-type": r.headers.get("content-type") ?? "text/plain",
    [REQUEST_ID_HEADER]: requestId,
  });
  res.end(await r.text());
}

function readBody(req: IncomingMessage, max: number): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > max) {
        reject(Object.assign(new Error("payload too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      if (chunks.length === 0) return resolve(undefined);
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(Object.assign(new Error("invalid json"), { status: 400 }));
      }
    });
    req.on("error", reject);
  });
}

export function createMcpHttpServer(opts: McpAppOptions): Server {
  // Fail at startup, not on the first request, when a tool has no requiredScope.
  opts.registry.assertAllScoped();
  const maxBody = opts.maxBodyBytes ?? 1_000_000;
  const resourceMetadata = `${opts.baseUrl.replace(/\/$/, "")}/.well-known/oauth-protected-resource`;

  const allowedOrigins = new Set((opts.allowedOrigins ?? []).map((o) => o.replace(/\/$/, "")));
  const hops = opts.trustedProxyHops ?? trustedHopsFromEnv(process.env.TRUSTED_PROXY_HOPS);
  const limitValue = opts.rateLimit ?? 0;

  async function limited(res: ServerResponse, key: string): Promise<boolean> {
    if (!opts.rateLimiter) return false;
    const r = await opts.rateLimiter.consume(key);
    if (r.allowed) return false;
    res
      .writeHead(429, {
        "content-type": "application/json",
        ...rateLimitHeaders(r, limitValue),
      })
      .end('{"error":"rate limited"}');
    return true;
  }

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const requestId = getRequestId(req.headers as Record<string, string | undefined>);
    res.setHeader(REQUEST_ID_HEADER, requestId);
    res.setHeader("x-content-type-options", "nosniff");
    try {
      const path = new URL(req.url ?? "/", "http://x").pathname;

      if (path === "/healthz") return await sendWeb(res, liveness(), requestId);
      if (path === "/readyz")
        return await sendWeb(res, await readiness(opts.healthChecks), requestId);
      if (opts.routes && (await opts.routes(req, res))) return;

      if (path !== "/mcp") {
        res.writeHead(404, { "content-type": "application/json" }).end('{"error":"not found"}');
        return;
      }

      const origin = req.headers.origin;
      if (origin !== undefined && !allowedOrigins.has(origin.replace(/\/$/, ""))) {
        res
          .writeHead(403, { "content-type": "application/json" })
          .end('{"error":"origin not allowed"}');
        return;
      }

      const forwarded = headerString(req.headers["x-forwarded-for"]);
      warnShortForwardedChain(forwarded, hops);
      const ipKey = rateLimitIdentity(
        clientIpFromForwarded(forwarded, hops),
        { get: (n) => headerString(req.headers[n.toLowerCase()]) ?? null },
        req.socket.remoteAddress,
      );
      if (await limited(res, ipKey)) return;

      const ctx = await opts.authenticate(toWebRequest(req, opts.baseUrl));
      if (!ctx) {
        res
          .writeHead(401, {
            "content-type": "application/json",
            "www-authenticate": `Bearer resource_metadata="${resourceMetadata}"`,
          })
          .end('{"error":"unauthorized"}');
        return;
      }

      if (await limited(res, `user:${ctx.userId}`)) return;

      // Stateless mode: a fresh server and transport per request.
      const body = req.method === "POST" ? await readBody(req, maxBody) : undefined;
      const server = buildMcpServer(opts.registry, ctx);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on("close", () => {
        void transport.close();
        void server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (e) {
      const status = (e as { status?: number }).status ?? 500;
      if (!res.headersSent) {
        res
          .writeHead(status, { "content-type": "application/json" })
          .end(JSON.stringify({ error: status === 500 ? "internal error" : (e as Error).message }));
      }
      if (status === 500) {
        // One JSON line with level "error" and the trace id, matched by the log metric filter.
        console.error(
          JSON.stringify({ level: "error", requestId, ...getTraceContext(), msg: String(e) }),
        );
      }
    }
  };

  return createServer((req, res) => {
    const path = (req.url ?? "/").split("?")[0] || "/";
    return traceHttp({ method: req.method ?? "GET", path }, res, () => handle(req, res));
  });
}
