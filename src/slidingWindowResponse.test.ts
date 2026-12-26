import { describe, expect, mock, test } from "bun:test";

import { RegionRatelimit } from "./single";

describe("sliding window Redis response", () => {
  test.each([
    { name: "null remaining count", response: [null, 10] },
    { name: "string remaining count", response: ["9", 10] },
    { name: "non-finite remaining count", response: [Infinity, 10] },
    { name: "null limit", response: [9, null] },
    { name: "missing value", response: [9] },
    { name: "extra value", response: [9, 10, 1] },
    { name: "non-array response", response: null },
  ])("rejects $name", async ({ response }) => {
    const redis = {
      eval: async () => response,
    };

    const limiter = new RegionRatelimit({
      redis: redis as never,
      limiter: RegionRatelimit.slidingWindow(10, "1 m"),
      ephemeralCache: false,
      analytics: false,
      enableTelemetry: false,
      timeout: 0,
    });

    await expect(limiter.limit("test-user")).rejects.toThrow(
      "Invalid sliding window response from Redis"
    );
  });

  test("rejects a malformed EVALSHA response", async () => {
    const evalsha = mock(async () => [null, 10]);

    const redis = {
      client: { baseUrl: "https://test.upstash.io" },
      evalsha,
    };

    const limiter = new RegionRatelimit({
      redis: redis as never,
      limiter: RegionRatelimit.slidingWindow(10, "1 m"),
      ephemeralCache: false,
      analytics: false,
      enableTelemetry: false,
      timeout: 0,
    });

    await expect(limiter.limit("test-user")).rejects.toThrow(
      "Invalid sliding window response from Redis"
    );

    expect(evalsha).toHaveBeenCalledTimes(1);
  });

  test("rejects a malformed EVAL response after NOSCRIPT", async () => {
    const evalsha = mock(async () => {
      throw new Error("NOSCRIPT No matching script");
    });

    const evalCommand = mock(async () => [null, 10]);

    const redis = {
      client: { baseUrl: "https://test.upstash.io" },
      evalsha,
      eval: evalCommand,
    };

    const limiter = new RegionRatelimit({
      redis: redis as never,
      limiter: RegionRatelimit.slidingWindow(10, "1 m"),
      ephemeralCache: false,
      analytics: false,
      enableTelemetry: false,
      timeout: 0,
    });

    await expect(limiter.limit("test-user")).rejects.toThrow(
      "Invalid sliding window response from Redis"
    );

    expect(evalsha).toHaveBeenCalledTimes(1);
    expect(evalCommand).toHaveBeenCalledTimes(1);
  });

  test.each([
    { response: [9, 10], success: true, remaining: 9 },
    { response: [0, 10], success: true, remaining: 0 },
    { response: [-1, 10], success: false, remaining: 0 },
    { response: [19, 20], success: true, remaining: 19 },
  ])("handles valid response $response", async ({ response, success, remaining }) => {
    const redis = {
      eval: async () => response,
    };

    const limiter = new RegionRatelimit({
      redis: redis as never,
      limiter: RegionRatelimit.slidingWindow(10, "1 m"),
      ephemeralCache: false,
      analytics: false,
      enableTelemetry: false,
      timeout: 0,
    });

    const result = await limiter.limit("test-user");

    expect(result.success).toBe(success);
    expect(result.remaining).toBe(remaining);
    expect(result.limit).toBe(response[1]);
  });
});
