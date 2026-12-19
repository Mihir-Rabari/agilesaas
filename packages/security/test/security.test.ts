import { describe, expect, it } from "vitest";
import {
  AuditLogger,
  MemoryAuditSink,
  MemoryRateLimiter,
  clientIpFromForwarded,
  warnShortForwardedChain,
  trustedHopsFromEnv,
  RedisRateLimiter,
  buildCsp,
  escapeHtml,
  hmacHex,
  nextHeaders,
  redact,
  safeUrl,
  sanitizeText,
  securityHeaders,
  verifyHmacSignature,
} from "../src";

describe("headers", () => {
  it("builds a restrictive CSP and merges extras", () => {
    const csp = buildCsp({ directives: { "connect-src": ["https://us.i.posthog.com"] } });
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("connect-src 'self' https://us.i.posthog.com");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("upgrade-insecure-requests");
  });
  it("adds nonce and dev relaxations", () => {
    expect(buildCsp({ nonce: "abc" })).toContain("'nonce-abc'");
    const dev = buildCsp({ dev: true });
    expect(dev).toContain("'unsafe-eval'");
    expect(dev).not.toContain("upgrade-insecure-requests");
  });
  it("keeps 'unsafe-inline' out of script-src outside development", () => {
    const scriptSrc = (csp: string) => csp.split("; ").find((d) => d.startsWith("script-src"))!;
    expect(scriptSrc(buildCsp())).toBe("script-src 'self'");
    expect(scriptSrc(buildCsp({ nonce: "abc", scriptHashes: ["h1=", "h2="] }))).toBe(
      "script-src 'self' 'nonce-abc' 'sha256-h1=' 'sha256-h2='",
    );
    expect(scriptSrc(buildCsp({ dev: true }))).toContain("'unsafe-inline'");
  });
  it("emits next headers", () => {
    expect(securityHeaders()["X-Content-Type-Options"]).toBe("nosniff");
    expect(nextHeaders()[0]?.headers.some((h) => h.key === "Strict-Transport-Security")).toBe(true);
  });
});

describe("rate limiting", () => {
  it("memory limiter blocks over limit and resets", async () => {
    let t = 0;
    const rl = new MemoryRateLimiter({ limit: 2, windowMs: 1000 }, () => t);
    expect((await rl.consume("a")).allowed).toBe(true);
    expect((await rl.consume("a")).allowed).toBe(true);
    expect((await rl.consume("a")).allowed).toBe(false);
    expect((await rl.consume("b")).allowed).toBe(true);
    t = 1001;
    expect((await rl.consume("a")).allowed).toBe(true);
  });
  it("redis limiter works against a fake client", async () => {
    const store = new Map<string, number>();
    const fake = {
      incr: async (k: string) => {
        store.set(k, (store.get(k) ?? 0) + 1);
        return store.get(k)!;
      },
      pexpire: async () => 1,
      pttl: async () => 500,
    };
    const rl = new RedisRateLimiter(fake, { limit: 1, windowMs: 1000 });
    expect((await rl.consume("x")).allowed).toBe(true);
    const second = await rl.consume("x");
    expect(second.allowed).toBe(false);
    expect(second.resetMs).toBe(500);
  });
});

describe("sanitize", () => {
  it("escapes html", () => {
    expect(escapeHtml(`<script>"x"&'</script>`)).toBe(
      "&lt;script&gt;&quot;x&quot;&amp;&#39;&lt;/script&gt;",
    );
  });
  it("strips control chars and truncates", () => {
    expect(sanitizeText("  a\u0000b\n ", 10)).toBe("ab");
    expect(sanitizeText("abcdef", 3)).toBe("abc");
  });
  it("filters dangerous urls", () => {
    expect(safeUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeUrl("//evil.com")).toBeUndefined();
    expect(safeUrl("/ok")).toBe("/ok");
    expect(safeUrl("https://example.com/a")).toBe("https://example.com/a");
  });
});

describe("audit", () => {
  it("redacts sensitive metadata", async () => {
    const sink = new MemoryAuditSink();
    await new AuditLogger(sink).log({
      action: "login",
      metadata: { password: "p", nested: { apiKey: "k", ok: 1 } },
    });
    expect(sink.events[0]?.metadata).toEqual({
      password: "[REDACTED]",
      nested: { apiKey: "[REDACTED]", ok: 1 },
    });
    expect(sink.events[0]?.at).toBeInstanceOf(Date);
    expect(redact([{ token: "t" }])).toEqual([{ token: "[REDACTED]" }]);
  });
});

describe("webhook", () => {
  it("verifies hmac signatures", () => {
    const body = '{"a":1}';
    const sig = hmacHex(body, "s3cret");
    expect(verifyHmacSignature(body, sig, "s3cret")).toBe(true);
    expect(verifyHmacSignature(body + " ", sig, "s3cret")).toBe(false);
    expect(verifyHmacSignature(body, "short", "s3cret")).toBe(false);
    expect(verifyHmacSignature(body, null, "s3cret")).toBe(false);
  });
});

describe("clientIpFromForwarded", () => {
  it("takes the entry appended by the trusted proxy, not the client's", () => {
    expect(clientIpFromForwarded("1.2.3.4, 9.9.9.9")).toBe("9.9.9.9");
    expect(clientIpFromForwarded("1.2.3.4, 5.5.5.5, 9.9.9.9", 2)).toBe("5.5.5.5");
  });

  it("returns undefined for missing, short or invalid input", () => {
    expect(clientIpFromForwarded(null)).toBeUndefined();
    expect(clientIpFromForwarded("1.1.1.1", 2)).toBeUndefined();
    expect(clientIpFromForwarded("1.1.1.1", 0)).toBeUndefined();
  });

  it("warns once a minute when the header is shorter than the trusted hops", () => {
    const msgs: string[] = [];
    const warn = (m: string) => msgs.push(m);
    const t0 = 1_000_000_000;
    expect(warnShortForwardedChain("1.1.1.1", 2, warn, t0)).toBe(true);
    expect(warnShortForwardedChain("1.1.1.1", 2, warn, t0 + 1000)).toBe(false);
    expect(warnShortForwardedChain("1.1.1.1", 2, warn, t0 + 61_000)).toBe(true);
    expect(msgs).toHaveLength(2);
    expect(msgs[0]).toMatch(/TRUSTED_PROXY_HOPS/);
  });

  it("does not warn for a missing header or a long enough chain", () => {
    const warn = () => {
      throw new Error("unexpected");
    };
    expect(warnShortForwardedChain(null, 2, warn, 9e12)).toBe(false);
    expect(warnShortForwardedChain("1.1.1.1, 2.2.2.2", 2, warn, 9e12)).toBe(false);
  });

  it("parses TRUSTED_PROXY_HOPS with a default of 1", () => {
    expect(trustedHopsFromEnv(undefined)).toBe(1);
    expect(trustedHopsFromEnv("abc")).toBe(1);
    expect(trustedHopsFromEnv("2")).toBe(2);
  });
});
