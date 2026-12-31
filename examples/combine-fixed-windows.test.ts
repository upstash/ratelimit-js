import { expect, test } from "bun:test";
import { RedisClient } from "bun";
import {
  combinedFixedWindowBlockUntilReady,
  combinedFixedWindowLimit,
} from "./combine-fixed-windows";

const redisUrl = process.env.IOREDIS_TEST_URL;
if (redisUrl && new URL(redisUrl).hostname !== "127.0.0.1") {
  throw new Error("Use a disposable local Redis instance");
}

function adapter(client: RedisClient) {
  return {
    eval: (script: string, keys: string[], args: unknown[]) =>
      client.send("EVAL", [script, String(keys.length), ...keys, ...args.map(String)]),
  };
}

test("different window durations use separate counters", async () => {
  const keysSeen: string[] = [];
  const redis = {
    eval: async (_script: string, keys: string[]) => {
      keysSeen.push(...keys);
      return [1, 0];
    },
  };

  await combinedFixedWindowLimit(
    redis as never,
    "combined-test",
    [
      { name: "shared", identifier: "user", limit: 2, windowMs: 1_000 },
      { name: "shared", identifier: "user", limit: 2, windowMs: 2_000 },
    ],
    0,
  );

  expect(keysSeen).toHaveLength(2);
  expect(new Set(keysSeen).size).toBe(2);
});

test.skipIf(!redisUrl)("combined fixed windows reserve together on Redis", async () => {
  const client = new RedisClient(redisUrl!);
  const redis = adapter(client);

  try {
    const prefix = `combined-test-${crypto.randomUUID()}`;
    const rules = (domain: string) => [
      { name: "global", identifier: "all", limit: 2, windowMs: 86_400_000 },
      { name: "domain", identifier: domain, limit: 1, windowMs: 86_400_000 },
    ];

    expect((await combinedFixedWindowLimit(redis as never, prefix, rules("one"))).success).toBe(true);
    expect((await combinedFixedWindowLimit(redis as never, prefix, rules("one"))).success).toBe(false);
    expect((await combinedFixedWindowLimit(redis as never, prefix, rules("two"))).success).toBe(true);
    expect((await combinedFixedWindowLimit(redis as never, prefix, rules("three"))).success).toBe(false);

    const waitingPrefix = `${prefix}-waiting`;
    const shortRule = [{ name: "short", identifier: "all", limit: 1, windowMs: 1_000 }];
    expect((await combinedFixedWindowLimit(redis as never, waitingPrefix, shortRule)).success).toBe(true);
    const waited = await combinedFixedWindowBlockUntilReady(redis as never, waitingPrefix, shortRule, 10_000);
    expect(waited.success).toBe(true);

    const timeoutPrefix = `${prefix}-timeout`;
    const longRule = [{ name: "long", identifier: "all", limit: 1, windowMs: 86_400_000 }];
    expect((await combinedFixedWindowLimit(redis as never, timeoutPrefix, longRule)).success).toBe(true);
    const timedOut = await combinedFixedWindowBlockUntilReady(redis as never, timeoutPrefix, longRule, 25);
    expect(timedOut.success).toBe(false);
    expect(timedOut.timedOut).toBe(true);
  } finally {
    client.close();
  }
}, 30_000);

test.skipIf(!redisUrl)("a blocked rule in any position consumes no other quota", async () => {
  const client = new RedisClient(redisUrl!);
  const redis = adapter(client);
  try {
    for (const blocked of [0, 1, 2]) {
      const prefix = `combined-test-${crypto.randomUUID()}`;
      const rules = ["global", "domain", "user"].map((name, index) => ({
        name, identifier: "one", limit: index === blocked ? 1 : 2, windowMs: 86_400_000,
      }));
      const reserve = (subset: typeof rules) => combinedFixedWindowLimit(redis as never, prefix, subset);
      expect((await reserve(rules)).success).toBe(true);
      expect((await reserve(rules)).success).toBe(false);
      const others = rules.filter((_, index) => index !== blocked);
      expect((await reserve(others)).success).toBe(true);
      expect((await reserve(others)).success).toBe(false);
    }
  } finally {
    client.close();
  }
}, 30_000);
