import { describe, expect, test } from "bun:test";
import crypto from "node:crypto";
import { MultiRegionRatelimit } from "./multi";
import { RegionRatelimit } from "./single";

describe("cachedFixedWindow boundary", () => {
  test("request using the last token succeeds on cache hit like on cache miss", async () => {
    // Redis-side counter for the current window; every eval performs the INCR.
    let used = 8;
    const evalsha = async () => {
      used += 1;
      return used;
    };
    const r = new RegionRatelimit({
      prefix: crypto.randomUUID(),
      redis: { evalsha, eval: evalsha } as never,
      limiter: RegionRatelimit.cachedFixedWindow(10, "10 s"),
    });

    // Cache miss: redis counts 9 of 10 used, request passes.
    const first = await r.limit("id");
    expect(first.success).toBe(true);
    expect(first.remaining).toBe(1);

    // Cache hit: local counter goes to 10 — using the last token must succeed,
    // matching the cache-miss path where used == tokens still succeeds.
    const second = await r.limit("id");
    expect(second.success).toBe(true);
    expect(second.remaining).toBe(0);

    // Cache hit past the limit: rejected and remaining is clamped to 0.
    const third = await r.limit("id");
    expect(third.success).toBe(false);
    expect(third.remaining).toBe(0);
  });

  test("cache miss past the limit clamps remaining to 0", async () => {
    const evalsha = async () => 12;
    const r = new RegionRatelimit({
      prefix: crypto.randomUUID(),
      redis: { evalsha, eval: evalsha } as never,
      limiter: RegionRatelimit.cachedFixedWindow(10, "10 s"),
    });

    const result = await r.limit("id", { rate: 3 });
    expect(result.success).toBe(false);
    expect(result.remaining).toBe(0);
  });
});

describe("MultiRegionRatelimit.fixedWindow remaining", () => {
  test("clamps remaining to 0 when usage exceeds the limit", async () => {
    const redis = {
      eval: async () => ["req-1", "10", "req-2", "2"],
      evalsha: async () => ["req-1", "10", "req-2", "2"],
      hset: async () => 1,
    };
    const r = new MultiRegionRatelimit({
      prefix: crypto.randomUUID(),
      redis: [redis as never],
      limiter: MultiRegionRatelimit.fixedWindow(10, "10 s"),
      ephemeralCache: false,
      enableTelemetry: false,
    });

    const result = await r.limit("id", { rate: 2 });
    await result.pending;
    expect(result.success).toBe(false);
    expect(result.remaining).toBe(0);
  });
});
