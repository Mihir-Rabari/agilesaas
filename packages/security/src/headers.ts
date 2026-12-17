export interface CspOptions {
  /** Extra origins per directive, merged with safe defaults. */
  directives?: Record<string, string[]>;
  /** Nonce for inline scripts, if used. */
  nonce?: string;
  /** Allow 'unsafe-eval' (Next.js dev only). */
  dev?: boolean;
  reportUri?: string;
}

export function buildCsp(opts: CspOptions = {}): string {
  const scriptSrc = ["'self'", ...(opts.nonce ? [`'nonce-${opts.nonce}'`] : [])];
  if (opts.dev) scriptSrc.push("'unsafe-eval'", "'unsafe-inline'");
  const defaults: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": scriptSrc,
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "https:"],
    "font-src": ["'self'", "data:"],
    "connect-src": ["'self'"],
    "frame-ancestors": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "object-src": ["'none'"],
  };
  const merged: Record<string, string[]> = { ...defaults };
  for (const [name, values] of Object.entries(opts.directives ?? {})) {
    merged[name] = Array.from(new Set([...(merged[name] ?? []), ...values]));
  }
  const parts = Object.entries(merged).map(([k, v]) => `${k} ${v.join(" ")}`);
  if (!opts.dev) parts.push("upgrade-insecure-requests");
  if (opts.reportUri) parts.push(`report-uri ${opts.reportUri}`);
  return parts.join("; ");
}

export function securityHeaders(opts: CspOptions = {}): Record<string, string> {
  return {
    "Content-Security-Policy": buildCsp(opts),
    "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Cross-Origin-Opener-Policy": "same-origin",
  };
}

/** Shape expected by Next.js `headers()` in next.config. */
export function nextHeaders(opts: CspOptions = {}) {
  return [
    {
      source: "/:path*",
      headers: Object.entries(securityHeaders(opts)).map(([key, value]) => ({ key, value })),
    },
  ];
}
