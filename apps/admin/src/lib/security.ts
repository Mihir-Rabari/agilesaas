import { securityHeaders } from "@agilesaas/security/headers";

/**
 * Admin never loads third-party scripts and renders every page per request, so Next.js inline
 * bootstrap scripts are allowed by a per-request nonce instead of 'unsafe-inline'.
 */
export function adminSecurityHeaders(
  dev = process.env.NODE_ENV !== "production",
  nonce?: string,
): Record<string, string> {
  return {
    ...securityHeaders({ dev, nonce: dev ? undefined : nonce }),
    "X-Robots-Tag": "noindex, nofollow",
    "Cache-Control": "no-store",
  };
}
