import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_SESSION_COOKIES } from "@/lib/cookies";
import { clientIpFrom, ipAllowed, splitList } from "@/lib/ip";
import { adminSecurityHeaders } from "@/lib/security";

const PUBLIC_PATHS = ["/sign-in", "/api/auth", "/api/health", "/access-denied"];

function finish(res: NextResponse, nonce?: string): NextResponse {
  for (const [k, v] of Object.entries(adminSecurityHeaders(undefined, nonce)))
    res.headers.set(k, v);
  return res;
}

export function middleware(req: NextRequest): NextResponse {
  // Read directly from process.env: the edge runtime cannot load the full env schema.
  const nonce = btoa(crypto.randomUUID());
  const allowlist = splitList(process.env.ADMIN_IP_ALLOWLIST ?? "");
  if (!ipAllowed(clientIpFrom(req.headers), allowlist)) {
    return finish(new NextResponse("Forbidden", { status: 403 }), nonce);
  }

  const { pathname } = req.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (!isPublic && !ADMIN_SESSION_COOKIES.some((n) => req.cookies.has(n))) {
    const url = req.nextUrl.clone();
    url.pathname = "/sign-in";
    url.search = "";
    return finish(NextResponse.redirect(url), nonce);
  }
  // Next.js reads the nonce from the request CSP and stamps it on its inline scripts.
  const headers = new Headers(req.headers);
  headers.set(
    "Content-Security-Policy",
    adminSecurityHeaders(undefined, nonce)["Content-Security-Policy"] ?? "",
  );
  return finish(NextResponse.next({ request: { headers } }), nonce);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
