import { securityHeaders } from "@agilesaas/security/headers";

/**
 * Security headers for every response. Next.js injects inline bootstrap scripts, so
 * script-src needs 'unsafe-inline' unless every page is rendered dynamically with a nonce.
 * We keep static rendering for SEO and accept this trade-off. Everything else stays strict.
 */
export function webSecurityHeaders(dev = process.env.NODE_ENV !== "production") {
  const posthog = process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com";
  return securityHeaders({
    dev,
    directives: {
      "script-src": ["'unsafe-inline'", "https://checkout.razorpay.com", posthog],
      "connect-src": [posthog, "https://lumberjack.razorpay.com"],
      "frame-src": ["https://api.razorpay.com", "https://checkout.razorpay.com"],
    },
  });
}
