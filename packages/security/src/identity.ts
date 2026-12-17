/** Bucket shared by every request that has no usable client address. */
export const SHARED_ANON_BUCKET = "anon:shared";

/**
 * Rate limit identity for a request. Uses the client IP when known. Without one (no usable
 * X-Forwarded-For, so the request did not come through the trusted proxy chain) it uses the
 * socket address on Node servers, and otherwise one coarse shared bucket. The shared bucket
 * fails closed on purpose: headers such as User-Agent are attacker chosen, so keying on them
 * would let a caller mint unlimited buckets. The cost is that a proxy misconfiguration makes
 * all clients share one limit, which `warnShortForwardedChain` reports in the logs.
 */
export function rateLimitIdentity(
  ip: string | undefined,
  _headers?: { get(name: string): string | null },
  socketAddress?: string,
): string {
  if (ip) return `ip:${ip}`;
  if (socketAddress) return `sock:${socketAddress}`;
  return SHARED_ANON_BUCKET;
}
