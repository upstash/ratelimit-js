import { expect, test } from "bun:test";
import crypto from "node:crypto";
import { Redis } from "@upstash/redis";
import { Analytics } from "./analytics";

test("analytics event buckets expire 90 days after the hour ends", async () => {
  const calls: unknown[][] = [];
  const analytics = new Analytics({
    redis: {
      eval: async (...args: unknown[]) => {
        calls.push(args);
        return 1;
      },
    } as never,
    prefix: "custom-prefix",
  });
  const time = 1_700_000_000_123;

  await analytics.record({ identifier: "user-1", success: true, time });

  const bucket = Math.floor(time / (60 * 60 * 1000)) * 60 * 60 * 1000;
  expect(calls).toHaveLength(1);
  expect(calls[0][1]).toEqual([`custom-prefix:events:${bucket}`]);
  expect(calls[0][2]).toEqual([
    JSON.stringify({ identifier: "user-1", success: true }),
    bucket + 60 * 60 * 1000 + 90 * 24 * 60 * 60 * 1000,
  ]);
  expect(calls[0][0]).toContain('redis.call("ZINCRBY", key, 1, event)');
  expect(calls[0][0]).toContain('redis.call("PEXPIREAT", key, expiresAt)');
});

test("analytics", async () => {
  const redis = Redis.fromEnv();
  const a = new Analytics({ redis, prefix: crypto.randomUUID() });
  const time = Date.now();
  for (let i = 0; i < 20; i++) {
    await a.record({
      identifier: "id",
      success: true,
      time,
    });
  }

  const usage = await a.getUsage(Date.now() - 1000 * 60 * 60 * 24);
  expect(Object.entries(usage).length).toBe(1);
  expect(Object.keys(usage)).toContain("id");
  expect(usage.id.success).toBe(20);
  expect(usage.id.blocked).toBe(0);
});
