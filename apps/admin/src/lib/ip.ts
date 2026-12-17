import { clientIpFromForwarded, trustedHopsFromEnv } from "@agilesaas/security/client-ip";

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p) || Number(p) > 255) return null;
    n = n * 256 + Number(p);
  }
  return n;
}

function matches(ip: string, entry: string): boolean {
  if (!entry.includes("/")) return ip === entry;
  const [range, bitsRaw] = entry.split("/");
  const bits = Number(bitsRaw);
  const a = ipv4ToInt(ip);
  const b = ipv4ToInt(range ?? "");
  if (a === null || b === null || !Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  if (bits === 0) return true;
  const shift = 2 ** (32 - bits);
  return Math.floor(a / shift) === Math.floor(b / shift);
}

/** Empty allowlist means the check is disabled. IPv6 entries match exactly. */
export function ipAllowed(ip: string | undefined, allowlist: string[]): boolean {
  if (allowlist.length === 0) return true;
  if (!ip) return false;
  return allowlist.some((entry) => matches(ip, entry));
}

/**
 * Client IP as appended by the trusted proxy chain (right-most entries, see TRUSTED_PROXY_HOPS).
 * The left-most entry is client controlled and is never used.
 */
export function clientIpFrom(headers: Headers): string | undefined {
  return clientIpFromForwarded(
    headers.get("x-forwarded-for"),
    trustedHopsFromEnv(process.env.TRUSTED_PROXY_HOPS),
  );
}

export function splitList(value: string): string[] {
  return value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
