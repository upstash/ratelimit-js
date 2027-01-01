import { expect, test } from "bun:test";
import { MultiRegionRatelimit as Multi } from "./multi";
import { RegionRatelimit as Single } from "./single";

const fixed = Single.fixedWindow(10, "1 m");
const sliding = Single.slidingWindow(10, "1 m");
const bucket = Single.tokenBucket(1, "1 m", 10);
const cached = Single.cachedFixedWindow(10, "1 d");

function single(limiter: typeof fixed, response: unknown, timeout?: number) {
  return new Single({ redis: { eval: async () => response } as never, limiter, timeout });
}

function multi(limiter: ReturnType<typeof Multi.fixedWindow>, response: unknown, timeout?: number) {
  return new Multi({ redis: [{ eval: async () => response } as never], limiter, timeout });
}

for (const timeout of [undefined, 0, 500]) {
  test(`rejects malformed limit replies with timeout ${timeout}`, async () => {
    for (const instance of [
      single(sliding, [null, 10], timeout),
      single(fixed, [null, 10], timeout),
      single(bucket, [null, 123, 10], timeout),
      single(cached, null, timeout),
      multi(Multi.fixedWindow(10, "1 m"), ["id", "1x"], timeout),
      multi(Multi.slidingWindow(10, "1 m"), [[], [], "0"], timeout),
    ]) {
      await expect(instance.limit("id")).rejects.toThrow();
    }
  });
}

test("rejects invalid tuple shape and coercible or unsafe values", async () => {
  for (const reply of [
    null, "19", [9], [9, 10, 0], [9, null], [undefined, 10],
    ...[false, [], "", " 1", "1.0", "1e2", "0x1", 0.5, Infinity, Number.NaN,
      2 ** 53, "9007199254740993"].map(value => [value, 10]),
  ]) {
    await expect(single(sliding, reply).limit("id")).rejects.toThrow("Invalid Redis");
  }
});

test("normalizes decimal integers before comparison and arithmetic", async () => {
  expect(await single(fixed, ["9", "10"]).limit("id")).toMatchObject({ success: true, remaining: 1, limit: 10 });
  expect(await single(sliding, ["-1", 10]).limit("id")).toMatchObject({ success: false, remaining: 0 });
  expect(await single(sliding, [0, "10"]).limit("id")).toMatchObject({ success: true, remaining: 0 });
  expect(await single(bucket, ["2", "123", "10"]).limit("id")).toMatchObject({ reset: 123, limit: 10 });
  const read = await single(bucket, ["2", "123", "10"]).getRemaining("id");
  expect(read.reset).toBe(60_123);
  const instance = single(cached, "1");
  await instance.limit("id");
  const hit = await instance.limit("id");
  await hit.pending;
  expect(hit.remaining).toBe(8);
});

test("rejects malformed EVALSHA and NOSCRIPT fallback replies", async () => {
  for (const fallback of [false, true]) {
    const redis = {
      client: { baseUrl: "https://mock.upstash.io" },
      evalsha: async () => {
        if (fallback) throw new Error("NOSCRIPT");
        return [null, 10];
      },
      eval: async () => [null, 10],
    };
    await expect(new Single({ redis: redis as never, limiter: sliding }).limit("id"))
      .rejects.toThrow("Invalid Redis");
  }
});

test("validates reads before computing remaining tokens", async () => {
  for (const instance of [
    single(sliding, [null, 10]), single(fixed, [1, null]), single(bucket, [1, null, 10]),
    single(cached, null), multi(Multi.fixedWindow(10, "1 m"), ["id"]),
    multi(Multi.slidingWindow(10, "1 m"), null),
  ]) {
    await expect(instance.getRemaining("id")).rejects.toThrow();
  }
});

test("validates both multi-region windows and preserves Lua false", async () => {
  const limiter = Multi.slidingWindow(10, "1 m");
  for (const reply of [[[], [], 1, 2], [[], [], true], [["id"], [], 1], [[], ["id", null], 1]]) {
    await expect(multi(limiter, reply).limit("id")).rejects.toThrow();
  }
  for (const flag of [null, 1, "1"]) {
    const response = await multi(limiter, [["a", "2", "b", -1], [], flag]).limit("id");
    await response.pending;
    expect(response.success).toBe(flag !== null);
    expect(response.remaining).toBe(flag === null ? 9 : 8);
  }
});

test("fixed window limit must include a request, but empty reads are valid", async () => {
  const limiter = Multi.fixedWindow(10, "1 m");
  await expect(multi(limiter, []).limit("id")).rejects.toThrow();
  const read = await multi(limiter, []).getRemaining("id");
  expect(read.remaining).toBe(10);
});
