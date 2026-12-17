export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  /** Milliseconds until the window resets. */
  resetMs: number;
}

export interface RateLimiter {
  consume(key: string): Promise<RateLimitResult>;
}

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
}

/** Fixed-window in-memory limiter. Single-process only. */
export class MemoryRateLimiter implements RateLimiter {
  private buckets = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private opts: RateLimitOptions,
    private now: () => number = Date.now,
  ) {}

  async consume(key: string): Promise<RateLimitResult> {
    const now = this.now();
    let b = this.buckets.get(key);
    if (!b || b.resetAt <= now) {
      b = { count: 0, resetAt: now + this.opts.windowMs };
      this.buckets.set(key, b);
    }
    b.count += 1;
    return {
      allowed: b.count <= this.opts.limit,
      remaining: Math.max(0, this.opts.limit - b.count),
      resetMs: b.resetAt - now,
    };
  }
}

/** Minimal subset of an ioredis client, so no hard dependency is needed. */
export interface RedisLike {
  incr(key: string): Promise<number>;
  pexpire(key: string, ms: number): Promise<number>;
  pttl(key: string): Promise<number>;
}

/** Fixed-window Redis limiter. Pass an ioredis instance. */
export class RedisRateLimiter implements RateLimiter {
  constructor(
    private redis: RedisLike,
    private opts: RateLimitOptions,
    private prefix = "rl:",
  ) {}

  async consume(key: string): Promise<RateLimitResult> {
    const k = this.prefix + key;
    const count = await this.redis.incr(k);
    if (count === 1) await this.redis.pexpire(k, this.opts.windowMs);
    let ttl = await this.redis.pttl(k);
    if (ttl < 0) {
      await this.redis.pexpire(k, this.opts.windowMs);
      ttl = this.opts.windowMs;
    }
    return {
      allowed: count <= this.opts.limit,
      remaining: Math.max(0, this.opts.limit - count),
      resetMs: ttl,
    };
  }
}

export function rateLimitHeaders(r: RateLimitResult, limit: number): Record<string, string> {
  const h: Record<string, string> = {
    "X-RateLimit-Limit": String(limit),
    "X-RateLimit-Remaining": String(r.remaining),
  };
  if (!r.allowed) h["Retry-After"] = String(Math.ceil(r.resetMs / 1000));
  return h;
}
