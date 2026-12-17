/** FNV-1a 32-bit hash. Not cryptographic. Used only to build a short bucket key. */
function fnv1a(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/**
 * Rate limit identity for a request. Uses the client IP when known. Without one (no
 * X-Forwarded-For, so the request did not come through the trusted proxy chain) it derives a
 * key from the User-Agent and Accept-Language headers, so unrelated clients do not all share
 * one "unknown" bucket. The fallback is best effort: a caller can vary those headers, but a
 * request that bypasses the proxy also bypasses the WAF, so the bucket is still per client
 * class rather than global. `socketAddress` (Node servers) is preferred over header hashing.
 */
export function rateLimitIdentity(
  ip: string | undefined,
  headers: { get(name: string): string | null },
  socketAddress?: string,
): string {
  if (ip) return `ip:${ip}`;
  if (socketAddress) return `sock:${socketAddress}`;
  const fp = `${headers.get("user-agent") ?? ""}|${headers.get("accept-language") ?? ""}`;
  return `anon:${fnv1a(fp)}`;
}
