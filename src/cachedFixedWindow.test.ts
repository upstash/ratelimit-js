import { afterEach, describe, expect, spyOn, test } from "bun:test";
import crypto from "node:crypto";
import { Cache } from "./cache";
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

  test("a late Redis reply cannot restore a previous window", async () => {
    now = clock();
    const delayed = Promise.withResolvers<number>();
    const slow = limiter("p", "1 s", () => delayed.promise);
    const request = slow.limit("id");
    now.mockReturnValue(11_000);
    await limiter("p", "1 s").limit("id");
    delayed.resolve(1);
    await request;
    expect([...cache.keys()]).toEqual(["p:id:11"]);
  });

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
