import { createHash } from "node:crypto";
import { Redis } from "@upstash/redis";
import { afterEach, describe, expect, test } from "bun:test";
import { DYNAMIC_LIMIT_KEY_SUFFIX } from "./constants";
import { KEY_LOCKING_SHEBANG, SCRIPTS } from "./lua-scripts/hash";
import { tokenBucketIdentifierNotFound } from "./lua-scripts/single";
import { RegionRatelimit } from "./single";
import type { RegionContext } from "./types";

const originalDateNow = Date.now;

afterEach(() => {
  Date.now = originalDateNow;
});

const setNow = (timestamp: number) => {
  Date.now = () => timestamp;
};

const sha1 = (source: string) => createHash("sha1").update(source, "utf8").digest("hex");

const sleep = (durationMs: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, durationMs);
  });

describe("tokenBucket.getRemaining", () => {
  test("passes refill parameters and current timestamp to the Lua script", async () => {
    const now = 1_700_000_015_000;
    const refilledAt = 1_700_000_010_000;
    const calls: { keys: string[]; args: unknown[] }[] = [];

    const redis = {
      client: { baseUrl: "https://token-bucket-test.upstash.io" },
      evalsha: async (_hash: string, keys: string[], args: unknown[]) => {
        calls.push({ keys, args });
        return [5, refilledAt, 15];
      },
    } as unknown as RegionContext["redis"];

    const ratelimit = new RegionRatelimit({
      prefix: "tb-test",
      redis,
      limiter: RegionRatelimit.tokenBucket(5, "10 s", 10),
      dynamicLimits: true,
    });

    setNow(now);
    const result = await ratelimit.getRemaining("alice");

    expect(calls).toEqual([
      {
        keys: ["tb-test:alice", `tb-test${DYNAMIC_LIMIT_KEY_SUFFIX}`],
        args: [10, 10_000, 5, now],
      },
    ]);
    expect(result).toEqual({
      remaining: 5,
      reset: refilledAt + 10_000,
      limit: 15,
    });
  });

  test("uses the captured pre-eval timestamp for missing-bucket reset", async () => {
    const start = 1_700_000_000_000;
    const recordedArgs: unknown[][] = [];

    const redis = {
      eval: async (_script: string, _keys: string[], args: unknown[]) => {
        recordedArgs.push(args);
        // Simulate clock advancing while the Redis request is in flight.
        setNow(start + 500);
        return [10, tokenBucketIdentifierNotFound, 10];
      },
    } as unknown as RegionContext["redis"];

    const ratelimit = new RegionRatelimit({
      redis,
      limiter: RegionRatelimit.tokenBucket(5, "10 s", 10),
    });

    setNow(start);
    const result = await ratelimit.getRemaining("missing");

    expect(recordedArgs).toEqual([[10, 10_000, 5, start]]);
    expect(result).toEqual({
      remaining: 10,
      reset: start + 10_000,
      limit: 10,
    });
  });

  test("matches the LF SHA-1 hash of tokenBucketRemainingTokensScript", () => {
    const info = SCRIPTS.singleRegion.tokenBucket.getRemaining;
    const sent = info.keyLocking ? `${KEY_LOCKING_SHEBANG}${info.script}` : info.script;

    expect(sha1(sent)).toBe(info.hash);
  });
});

const hasRedisEnv = Boolean(
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
);

describe.skipIf(!hasRedisEnv)("tokenBucket.getRemaining integration", () => {
  test(
    "accounts for elapsed integer refills and advances reset",
    async () => {
      const ratelimit = new RegionRatelimit({
        prefix: crypto.randomUUID(),
        redis: Redis.fromEnv({ enableAutoPipelining: true }),
        limiter: RegionRatelimit.tokenBucket(5, "2 s", 10),
        ephemeralCache: false,
      });
      const id = crypto.randomUUID();

      const consumed = await ratelimit.limit(id, { rate: 10 });
      expect(consumed.success).toBe(true);
      expect(consumed.remaining).toBe(0);
      await consumed.pending;

      await sleep(Math.max(0, consumed.reset + 250 - Date.now()));

      const afterRefill = await ratelimit.getRemaining(id);
      expect(afterRefill.remaining).toBe(5);
      expect(afterRefill.reset).toBe(consumed.reset + 2000);
      expect(afterRefill.limit).toBe(10);
    },
    { timeout: 15_000 }
  );

  test(
    "preserves fractional stored tokens across refills in Lua (0.5 + 1.5 = 2)",
    async () => {
      const ratelimit = new RegionRatelimit({
        prefix: crypto.randomUUID(),
        redis: Redis.fromEnv({ enableAutoPipelining: true }),
        limiter: RegionRatelimit.tokenBucket(1.5, "2 s", 10),
        ephemeralCache: false,
      });
      const id = crypto.randomUUID();

      const drained = await ratelimit.limit(id, { rate: 10 });
      expect(drained.success).toBe(true);
      expect(drained.remaining).toBe(0);
      await drained.pending;

      await sleep(Math.max(0, drained.reset + 250 - Date.now()));

      // Refills to 1.5, consumes 1, leaving 0.5 stored in Redis.
      const partial = await ratelimit.limit(id, { rate: 1 });
      expect(partial.success).toBe(true);
      expect(partial.remaining).toBe(0);
      await partial.pending;

      await sleep(Math.max(0, partial.reset + 250 - Date.now()));

      // Next interval refills 0.5 + 1.5 = 2 tokens in Lua.
      const afterSecondRefill = await ratelimit.getRemaining(id);
      expect(afterSecondRefill.remaining).toBe(2);
      expect(afterSecondRefill.reset).toBe(partial.reset + 2000);
      expect(afterSecondRefill.limit).toBe(10);
    },
    { timeout: 15_000 }
  );
});
