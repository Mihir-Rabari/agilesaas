import { describe, expect, it } from "vitest";
import { FallbackRateLimiter, createRateLimiter } from "../src/redis";
import { rateLimitIdentity } from "../src/identity";
import { MemoryRateLimiter, RedisRateLimiter, type RedisLike } from "../src/rate-limit";

class FakeRedis implements RedisLike {
  counts = new Map<string, number>();
  keys: string[] = [];
  async incr(k: string) {
    this.keys.push(k);
    const n = (this.counts.get(k) ?? 0) + 1;
    this.counts.set(k, n);
    return n;
  }
  async pexpire() {
    return 1;
  }
  async pttl() {
    return 1000;
  }
}

describe("createRateLimiter", () => {
  it("uses the memory limiter by default", async () => {
    const l = createRateLimiter({}, { limit: 1, windowMs: 1000 }, "t");
    expect(l).toBeInstanceOf(MemoryRateLimiter);
  });

  it("uses Redis when RATE_LIMIT_STORE=redis, with a prefix", async () => {
    const redis = new FakeRedis();
    const l = createRateLimiter(
      { RATE_LIMIT_STORE: "redis", REDIS_URL: "redis://x" },
      { limit: 1, windowMs: 1000 },
      "chat",
      redis,
    );
    expect(l).toBeInstanceOf(FallbackRateLimiter);
    expect((await l.consume("a")).allowed).toBe(true);
    expect((await l.consume("a")).allowed).toBe(false);
    expect(redis.keys[0]).toBe("rl:chat:a");
  });

  it("falls back to memory when Redis throws", async () => {
    const broken = new RedisRateLimiter(
      {
        incr: async () => {
          throw new Error("down");
        },
        pexpire: async () => 1,
        pttl: async () => 1,
      },
      { limit: 1, windowMs: 1000 },
    );
    const errors: unknown[] = [];
    const l = new FallbackRateLimiter(
      broken,
      new MemoryRateLimiter({ limit: 1, windowMs: 1000 }),
      (e) => errors.push(e),
    );
    expect((await l.consume("a")).allowed).toBe(true);
    expect((await l.consume("a")).allowed).toBe(false);
    expect(errors).toHaveLength(2);
  });
});

describe("rateLimitIdentity", () => {
  const h = (ua: string) => new Headers({ "user-agent": ua });
  it("prefers the client ip", () => {
    expect(rateLimitIdentity("1.2.3.4", h("a"))).toBe("ip:1.2.3.4");
  });
  it("does not share one bucket when there is no ip", () => {
    const a = rateLimitIdentity(undefined, h("curl/8"));
    const b = rateLimitIdentity(undefined, h("Mozilla/5.0"));
    expect(a).not.toBe(b);
    expect(a).not.toBe("unknown");
    expect(rateLimitIdentity(undefined, h("curl/8"))).toBe(a);
  });
  it("prefers the socket address over header hashing", () => {
    expect(rateLimitIdentity(undefined, h("a"), "10.0.0.9")).toBe("sock:10.0.0.9");
  });
});
