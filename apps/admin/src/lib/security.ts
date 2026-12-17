import { securityHeaders } from "@agilesaas/security/headers";

/** Admin never loads third-party scripts. 'unsafe-inline' is needed for Next.js bootstrap scripts. */
export function adminSecurityHeaders(dev = process.env.NODE_ENV !== "production") {
  return {
    ...securityHeaders({ dev, directives: { "script-src": ["'unsafe-inline'"] } }),
    "X-Robots-Tag": "noindex, nofollow",
    "Cache-Control": "no-store",
  };
}
