import { expect, test } from "bun:test";
import IORedis from "ioredis";
import { combinedFixedWindowLimit } from "./combine-fixed-windows";

const redisUrl = process.env.IOREDIS_TEST_URL;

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
  } finally {
    await client.quit();
  }
});
