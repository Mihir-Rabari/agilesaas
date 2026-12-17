import { Redis } from "ioredis";
import {
  MemoryRateLimiter,
  RedisRateLimiter,
  type RateLimitOptions,
  type RateLimiter,
  type RateLimitResult,
  type RedisLike,
} from "./rate-limit";

/**
 * Uses `primary`, and falls back to `fallback` when it throws, so a Redis outage degrades to
 * per-instance limits instead of failing every request.
 */
export class FallbackRateLimiter implements RateLimiter {
  constructor(
    private primary: RateLimiter,
    private fallback: RateLimiter,
    private onError: (err: unknown) => void = () => {},
  ) {}

  async consume(key: string): Promise<RateLimitResult> {
    try {
      return await this.primary.consume(key);
    } catch (err) {
      this.onError(err);
      return this.fallback.consume(key);
    }
  }
}

export interface RateLimiterEnv {
  RATE_LIMIT_STORE?: "memory" | "redis";
  REDIS_URL?: string;
}

const clients = new Map<string, Redis>();

function sharedRedis(url: string): Redis {
  let c = clients.get(url);
  if (!c) {
    c = new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: false, lazyConnect: false });
    c.on("error", () => {});
    clients.set(url, c);
  }
  return c;
}

/**
 * Node runtime only (ioredis needs TCP). Do not import from Next.js edge middleware.
 * Returns a Redis limiter when RATE_LIMIT_STORE=redis and REDIS_URL is set, else a memory limiter.
 * `redis` can be injected for tests.
 */
export function createRateLimiter(
  env: RateLimiterEnv,
  opts: RateLimitOptions,
  prefix: string,
  redis?: RedisLike,
): RateLimiter {
  const memory = new MemoryRateLimiter(opts);
  if (env.RATE_LIMIT_STORE !== "redis" || (!env.REDIS_URL && !redis)) return memory;
  const client = redis ?? (sharedRedis(env.REDIS_URL as string) as unknown as RedisLike);
  return new FallbackRateLimiter(
    new RedisRateLimiter(client, opts, `rl:${prefix}:`),
    memory,
    (err) => console.error("rate limit store error", err instanceof Error ? err.message : err),
  );
}
