import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { Ratelimit } from "../ratelimit";
import type { Algorithm, Context, Redis } from "../types";
import { ThresholdError, updateIpDenyList } from "./ip-deny-list";

class TestRatelimit extends Ratelimit<Context> {}

const unusedRedis = {
  multi: () => {
    throw new Error("Redis must not be called for an invalid threshold");
  },
} as unknown as Redis;

const stubRedis = {
  multi: () => {
    const chain = {
      sdiffstore: () => chain,
      del: () => chain,
      sadd: () => chain,
      sunionstore: () => chain,
      set: () => chain,
      exec: async () => [],
    };
    return chain;
  },
} as unknown as Redis;

const dummyLimiter: Algorithm<Context> = () => ({
  limit: async () => ({
    success: true,
    limit: 1,
    remaining: 0,
    reset: Date.now() + 1000,
    pending: Promise.resolve(),
  }),
  getRemaining: async () => ({ remaining: 1, reset: Date.now() + 1000, limit: 1 }),
  resetTokens: async () => {},
});

const INVALID_THRESHOLDS: unknown[] = [
  Number.NaN,
  2.5,
  1.5,
  7.999,
  0,
  -0,
  -1,
  9,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  "6",
  null,
];

describe("deny-list threshold validation", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  for (const value of INVALID_THRESHOLDS) {
    test(`updateIpDenyList rejects ${String(value)} with ThresholdError without fetching`, async () => {
      const fetchSpy = spyOn(globalThis, "fetch");

      await expect(updateIpDenyList(unusedRedis, "test", value as number)).rejects.toBeInstanceOf(
        ThresholdError
      );
      expect(fetchSpy).not.toHaveBeenCalled();

      fetchSpy.mockRestore();
    });
  }

  for (const value of [1, 2, 3, 4, 5, 6, 7, 8]) {
    test(`updateIpDenyList accepts integer threshold ${value}`, async () => {
      const fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(
        new Response("1.2.3.4\n", { status: 200 })
      );

      await expect(updateIpDenyList(stubRedis, "test", value)).resolves.toEqual([]);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy).toHaveBeenCalledWith(
        `https://raw.githubusercontent.com/stamparm/ipsum/master/levels/${value}.txt`
      );

      fetchSpy.mockRestore();
    });
  }

  for (const value of [Number.NaN, 2.5, 0, -1, 9, Number.POSITIVE_INFINITY, "6"]) {
    test(`Ratelimit throws ThresholdError synchronously when enableProtection is true and threshold is ${String(value)}`, () => {
      expect(
        () =>
          new TestRatelimit({
            ctx: { redis: unusedRedis, prefix: "test" },
            limiter: dummyLimiter,
            enableProtection: true,
            denyListThreshold: value as number,
          })
      ).toThrow(ThresholdError);
    });
  }

  test("Ratelimit allows default and valid thresholds when enableProtection is true", () => {
    expect(
      () =>
        new TestRatelimit({
          ctx: { redis: unusedRedis, prefix: "test" },
          limiter: dummyLimiter,
          enableProtection: true,
        })
    ).not.toThrow();

    expect(
      () =>
        new TestRatelimit({
          ctx: { redis: unusedRedis, prefix: "test" },
          limiter: dummyLimiter,
          enableProtection: true,
          denyListThreshold: 8,
        })
    ).not.toThrow();
  });

  test("Ratelimit does not validate denyListThreshold when enableProtection is false", () => {
    expect(
      () =>
        new TestRatelimit({
          ctx: { redis: unusedRedis, prefix: "test" },
          limiter: dummyLimiter,
          enableProtection: false,
          denyListThreshold: Number.NaN,
        })
    ).not.toThrow();
  });
});
