import { expect, test } from "bun:test";
import IORedis from "ioredis";
import {
  combinedFixedWindowBlockUntilReady,
  combinedFixedWindowLimit,
} from "./combine-fixed-windows";

const redisUrl = process.env.IOREDIS_TEST_URL;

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
  const client = new IORedis(redisUrl!);
  const redis = {
    eval: (script: string, keys: string[], args: unknown[]) =>
      client.eval(script, keys.length, ...keys, ...args.map(String)),
  };

  try {
    const prefix = `combined-test-${crypto.randomUUID()}`;
    const rules = (domain: string) => [
      { name: "global", identifier: "all", limit: 2, windowMs: 60_000 },
      { name: "domain", identifier: domain, limit: 1, windowMs: 60_000 },
    ];

    expect((await combinedFixedWindowLimit(redis as never, prefix, rules("one"))).success).toBe(true);
    expect((await combinedFixedWindowLimit(redis as never, prefix, rules("one"))).success).toBe(false);
    expect((await combinedFixedWindowLimit(redis as never, prefix, rules("two"))).success).toBe(true);
    expect((await combinedFixedWindowLimit(redis as never, prefix, rules("three"))).success).toBe(false);

    const waitingPrefix = `${prefix}-waiting`;
    const shortRule = [{ name: "short", identifier: "all", limit: 1, windowMs: 100 }];
    expect((await combinedFixedWindowLimit(redis as never, waitingPrefix, shortRule)).success).toBe(true);
    const waited = await combinedFixedWindowBlockUntilReady(redis as never, waitingPrefix, shortRule, 2_000);
    expect(waited.success).toBe(true);

    const timeoutPrefix = `${prefix}-timeout`;
    const longRule = [{ name: "long", identifier: "all", limit: 1, windowMs: 60_000 }];
    expect((await combinedFixedWindowLimit(redis as never, timeoutPrefix, longRule)).success).toBe(true);
    const timedOut = await combinedFixedWindowBlockUntilReady(redis as never, timeoutPrefix, longRule, 25);
    expect(timedOut.success).toBe(false);
    expect(timedOut.timedOut).toBe(true);
  } finally {
    await client.quit();
  }
});
