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

let lastChainWarning = 0;

/**
 * Logs (at most once a minute) when X-Forwarded-For is present but shorter than `trustedHops`.
 * That means TRUSTED_PROXY_HOPS is larger than the real proxy chain, so every request loses its
 * client IP and falls into the shared fallback rate limit bucket. Returns true when it fired a
 * warning. Does nothing for a missing header (direct or health check traffic).
 */
export function warnShortForwardedChain(
  header: string | null | undefined,
  trustedHops: number,
  warn: (msg: string) => void = (m) => console.warn(m),
  now: number = Date.now(),
): boolean {
  if (!header || clientIpFromForwarded(header, trustedHops) !== undefined) return false;
  if (now - lastChainWarning < 60_000) return false;
  lastChainWarning = now;
  warn(
    `X-Forwarded-For has fewer entries than TRUSTED_PROXY_HOPS (${trustedHops}). Requests share one fallback rate limit bucket. Check TRUSTED_PROXY_HOPS against the real proxy chain.`,
  );
  return true;
}
