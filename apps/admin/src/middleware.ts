import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_SESSION_COOKIES } from "@/lib/cookies";
import { clientIpFrom, ipAllowed, splitList } from "@/lib/ip";
import { adminSecurityHeaders } from "@/lib/security";

const PUBLIC_PATHS = ["/sign-in", "/api/auth", "/api/health", "/access-denied"];

function finish(res: NextResponse): NextResponse {
  for (const [k, v] of Object.entries(adminSecurityHeaders())) res.headers.set(k, v);
  return res;
}

export function middleware(req: NextRequest): NextResponse {
  // Read directly from process.env: the edge runtime cannot load the full env schema.
  const allowlist = splitList(process.env.ADMIN_IP_ALLOWLIST ?? "");
  if (!ipAllowed(clientIpFrom(req.headers), allowlist)) {
    return finish(new NextResponse("Forbidden", { status: 403 }));
  }

  const { pathname } = req.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (!isPublic && !ADMIN_SESSION_COOKIES.some((n) => req.cookies.has(n))) {
    const url = req.nextUrl.clone();
    url.pathname = "/sign-in";
    url.search = "";
    return finish(NextResponse.redirect(url));
  }
  return finish(NextResponse.next());
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
