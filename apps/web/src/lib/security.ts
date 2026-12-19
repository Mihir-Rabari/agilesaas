import { buildCsp, securityHeaders, type CspOptions } from "@agilesaas/security/headers";

/**
 * Routes rendered per request. Their inline scripts carry a per-request nonce from the
 * middleware. Every other route is prerendered, so its inline scripts are fixed at build time
 * and `scripts/csp-hashes.mjs` writes their SHA-256 digests into the route headers instead.
 * That keeps marketing and blog pages static while `script-src` has no 'unsafe-inline'.
 */
export const DYNAMIC_PREFIXES = [
  "/api",
  "/dashboard",
  "/sign-in",
  "/sign-up",
  "/consent",
  "/og",
] as const;

export function isDynamicRoute(pathname: string): boolean {
  return DYNAMIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function cspOptions(dev: boolean, extra: Pick<CspOptions, "nonce" | "scriptHashes"> = {}) {
  const posthog = process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com";
  return {
    dev,
    ...extra,
    directives: {
      "script-src": ["https://checkout.razorpay.com", posthog],
      "connect-src": [posthog, "https://lumberjack.razorpay.com"],
      "frame-src": ["https://api.razorpay.com", "https://checkout.razorpay.com"],
    },
  } satisfies CspOptions;
}

/** CSP for prerendered pages. Used by the post-build script to bake in script hashes. */
export function webStaticCsp(scriptHashes: string[]): string {
  return buildCsp(cspOptions(false, { scriptHashes }));
}

/**
 * Security headers for a response. In production `nonce` is set for dynamic routes. Prerendered
 * routes pass `omitCsp` because their CSP comes from the build-time route headers.
 */
export function webSecurityHeaders(
  dev = process.env.NODE_ENV !== "production",
  opts: { nonce?: string; omitCsp?: boolean } = {},
) {
  const headers = securityHeaders(cspOptions(dev, { nonce: dev ? undefined : opts.nonce }));
  if (opts.omitCsp && !dev) delete headers["Content-Security-Policy"];
  return headers;
}
