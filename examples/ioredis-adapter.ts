import type { Redis as IORedis } from "ioredis";
import { RegionRatelimit as Ratelimit, type RegionRatelimitConfig as RatelimitConfig } from "../src/single";

type IORedisAdapter = Pick<
  IORedis,
  "call" | "eval" | "evalsha" | "get" | "set"
>;

/**
 * Adapts ioredis command signatures for the single-region rate limiter.
 * The adapter uses ioredis's TCP connection and keeps ioredis outside the
 * ratelimit-js runtime dependencies.
 */
export function createIoredisAdapter(redis: IORedisAdapter): RatelimitConfig["redis"] {
  const set = async (
    key: string,
    value: unknown,
    options?: { ex?: number; px?: number; nx?: boolean; xx?: boolean; keepttl?: boolean },
  ) => {
    const args: Array<string | number> = [];
    if ((options?.ex !== undefined && options.px !== undefined) || (options?.nx && options.xx)) {
      throw new Error("Invalid Redis SET option combination");
    }
    if (options?.ex !== undefined) args.push("EX", options.ex);
    if (options?.px !== undefined) args.push("PX", options.px);
    if (options?.nx) args.push("NX");
    if (options?.xx) args.push("XX");
    if (options?.keepttl) args.push("KEEPTTL");
    return await redis.call("SET", key, String(value), ...args.map(String)) as "OK" | null;
  };

  return {
    get: (key) => redis.get(key),
    set,
    eval: async <TData>(script: string, keys: string[], args: unknown[]) =>
      await redis.eval(script, keys.length, ...keys, ...args.map(String)) as TData,
    evalsha: async <TData>(sha: string, keys: string[], args: unknown[]) =>
      await redis.evalsha(sha, keys.length, ...keys, ...args.map(String)) as TData,
  } as RatelimitConfig["redis"];
}

/** Example construction for a serverful Node.js process. */
export function createIoredisRateLimiter(redis: IORedisAdapter) {
  return new Ratelimit({
    redis: createIoredisAdapter(redis),
    limiter: Ratelimit.fixedWindow(100, "60 s"),
    analytics: false,
    enableProtection: false,
    enableTelemetry: false,
  });
}
