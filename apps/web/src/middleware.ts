import { NextResponse, type NextRequest } from "next/server";
import { MemoryRateLimiter, rateLimitHeaders } from "@agilesaas/security/rate-limit";
import { rateLimitIdentity } from "@agilesaas/security/identity";
import {
  clientIpFromForwarded,
  trustedHopsFromEnv,
  warnShortForwardedChain,
} from "@agilesaas/security/client-ip";
import { hasSessionCookie } from "@/lib/cookies";
import { webSecurityHeaders } from "@/lib/security";

const API_LIMIT = 120;
// Edge runtime cannot use Redis, so this coarse limit is per instance. Node route handlers
// (chat, contact) apply a Redis-backed limit through `rateLimit` in lib/server.ts.
const limiter = new MemoryRateLimiter({ limit: API_LIMIT, windowMs: 60_000 });

function withHeaders(res: NextResponse, requestId: string): NextResponse {
  for (const [k, v] of Object.entries(webSecurityHeaders())) res.headers.set(k, v);
  res.headers.set("x-request-id", requestId);
  return res;
}

export async function middleware(req: NextRequest): Promise<NextResponse> {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/dashboard") && !hasSessionCookie((n) => req.cookies.has(n))) {
    const url = req.nextUrl.clone();
    url.pathname = "/sign-in";
    url.search = `?next=${encodeURIComponent(pathname)}`;
    return withHeaders(NextResponse.redirect(url), requestId);
  }

  // The webhook is signature-verified and deduplicated in its handler. Keep Razorpay
  // deliveries out of the shared per-IP bucket so they cannot be starved by other traffic.
  if (
    pathname.startsWith("/api/") &&
    pathname !== "/api/health" &&
    pathname !== "/api/payments/webhook"
  ) {
    const forwarded = req.headers.get("x-forwarded-for");
    const hops = trustedHopsFromEnv(process.env.TRUSTED_PROXY_HOPS);
    warnShortForwardedChain(forwarded, hops);
    const ip = rateLimitIdentity(clientIpFromForwarded(forwarded, hops), req.headers);
    const result = await limiter.consume(ip);
    if (!result.allowed) {
      const res = NextResponse.json({ error: "rate limited" }, { status: 429 });
      for (const [k, v] of Object.entries(rateLimitHeaders(result, API_LIMIT)))
        res.headers.set(k, v);
      return withHeaders(res, requestId);
    }
  }

  const headers = new Headers(req.headers);
  headers.set("x-request-id", requestId);
  return withHeaders(NextResponse.next({ request: { headers } }), requestId);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
