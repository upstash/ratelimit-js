import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { Cache } from "./cache";
import crypto from "node:crypto";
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

    // Cache hit past the limit: rejected.
    const third = await r.limit("id");
    expect(third.success).toBe(false);
  });

  test("evicts expired window entries from ephemeralCache across windows", async () => {
    const originalNow = Date.now;
    let now = 1_700_000_000_000;
    Date.now = () => now;

    try {
      let used = 0;
      const evalsha = async () => {
        used += 1;
        return used;
      };
      const cache = new Map<string, number>();
      const r = new RegionRatelimit({
        prefix: crypto.randomUUID(),
        redis: { evalsha, eval: evalsha } as never,
        limiter: RegionRatelimit.cachedFixedWindow(10, "1 s"),
        ephemeralCache: cache,
        analytics: false,
      });

      for (let i = 0; i < 500; i++) {
        const res = await r.limit(`user-${i % 50}`);
        await res.pending;
        if (i % 50 === 49) {
          now += 1000;
          used = 0;
        }
      }

      // Only the 50 identifiers from the final window remain in the cache.
      expect(cache.size).toBe(50);

      // One-off identifiers from past windows are also evicted once a new window starts.
      now += 1000;
      used = 0;
      const recreatedLimiter = new RegionRatelimit({
        prefix: crypto.randomUUID(),
        redis: { evalsha, eval: evalsha } as never,
        limiter: RegionRatelimit.cachedFixedWindow(10, "1 s"),
        ephemeralCache: cache,
        analytics: false,
      });
      await recreatedLimiter.limit("one-off-latest");
      expect(cache.size).toBe(1);
    } finally {
      Date.now = originalNow;
    }
  });

  test("does not cache a Redis response after its window has expired", async () => {
    const originalNow = Date.now;
    let now = 1_700_000_000_000;
    Date.now = () => now;

    try {
      const finishRequests: Array<(value: number) => void> = [];
      const evalsha = async () =>
        new Promise<number>((resolve) => {
          finishRequests.push(resolve);
        });
      const cache = new Map<string, number>();
      const r = new RegionRatelimit({
        prefix: crypto.randomUUID(),
        redis: { evalsha, eval: evalsha } as never,
        limiter: RegionRatelimit.cachedFixedWindow(10, "1 s"),
        ephemeralCache: cache,
        analytics: false,
      });

      const oldWindowRequest = r.limit("old-window-id");
      now += 1000;
      const currentWindowRequest = r.limit("current-window-id");
      finishRequests[0](1);
      await oldWindowRequest;
      finishRequests[1](1);
      await currentWindowRequest;

      expect(cache.size).toBe(1);
      expect([...cache.keys()][0]).toContain("current-window-id");
    } finally {
      Date.now = originalNow;
    }
  });

  test("keeps live entries when shared cache uses different window sizes", async () => {
    const originalNow = Date.now;
    const now = 1_700_000_000_000;
    Date.now = () => now;

    try {
      const cache = new Map<string, number>();
      const evalsha = async () => 1;
      const hourly = new RegionRatelimit({
        prefix: crypto.randomUUID(),
        redis: { evalsha, eval: evalsha } as never,
        limiter: RegionRatelimit.cachedFixedWindow(10, "1 h"),
        ephemeralCache: cache,
        analytics: false,
      });
      const perSecond = new RegionRatelimit({
        prefix: crypto.randomUUID(),
        redis: { evalsha, eval: evalsha } as never,
        limiter: RegionRatelimit.cachedFixedWindow(10, "1 s"),
        ephemeralCache: cache,
        analytics: false,
      });

      await hourly.limit("hourly-id");
      await perSecond.limit("second-id");
      expect(cache.size).toBe(2);
    } finally {
      Date.now = originalNow;
    }
  });
});

const clock = () => spyOn(Date, "now").mockReturnValue(10_000);

describe("cachedFixedWindow eviction", () => {
  const cache = new Map<string, number>();
  let now: ReturnType<typeof clock>;

  afterEach(() => {
    now.mockRestore();
    cache.clear();
  });

  function limiter(prefix: string, window: "1 s" | "1 h", reply = async () => 1) {
    return new RegionRatelimit({
      prefix,
      redis: { evalsha: reply, eval: reply } as never,
      limiter: RegionRatelimit.cachedFixedWindow(10, window),
      ephemeralCache: cache,
    });
  }

  test("two limiters sharing one Map evict only expired windows", async () => {
    now = clock();
    const hourly = limiter("hour", "1 h");
    await hourly.limit("id");
    await limiter("second", "1 s").limit("id");
    cache.set("unrelated", 42);
    now.mockReturnValue(11_000);
    const result = await hourly.getRemaining("id");
    expect(result.remaining).toBe(9);
    expect([...cache.keys()]).toEqual(["hour:id:0", "unrelated"]);
    now.mockReturnValue(3_600_000);
    await limiter("new", "1 s").limit("id");
    expect([...cache.keys()]).toEqual(["unrelated", "new:id:3600"]);
  });

  test("resetTokens removes the current counter and evicts stale windows", async () => {
    now = clock();
    const hourly = limiter("hour", "1 h");
    await hourly.limit("id");
    await limiter("second", "1 s").limit("id");
    now.mockReturnValue(11_000);
    await hourly.resetUsedTokens("id");
    expect(cache.size).toBe(0);
    cache.set("hour:id:0", 42);
    now.mockReturnValue(3_600_000);
    await hourly.getRemaining("id");
    expect(cache.get("hour:id:0")).toBe(42);
  });

  test("evicts 100k identifiers at rollover", () => {
    now = clock();
    const counters = new Cache(cache);
    for (let i = 0; i < 100_000; i++) counters.setUntil(String(i), 1, 11_000);
    counters.evictExpired();
    expect(cache.size).toBe(100_000);
    now.mockReturnValue(11_000);
    counters.evictExpired();
    expect(cache.size).toBe(0);
  }, 30_000);
});
