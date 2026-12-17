/**
 * Client IP from X-Forwarded-For when running behind `trustedHops` proxies you control.
 * Each proxy (for example the ALB) appends the peer address it saw, so the entry that the
 * outermost trusted proxy appended is `trustedHops` from the right. Anything further left
 * is client controlled and ignored. Returns undefined when the header has fewer entries
 * than trusted hops, or when trustedHops is below 1.
 */
export function clientIpFromForwarded(
  header: string | null | undefined,
  trustedHops = 1,
): string | undefined {
  if (!header || !Number.isInteger(trustedHops) || trustedHops < 1) return undefined;
  const parts = header
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length < trustedHops) return undefined;
  return parts[parts.length - trustedHops];
}

/** Parse TRUSTED_PROXY_HOPS. Defaults to 1 (a single ALB). */
export function trustedHopsFromEnv(value: string | undefined): number {
  const n = Number(value);
  return value !== undefined && Number.isInteger(n) && n >= 1 ? n : 1;
}
