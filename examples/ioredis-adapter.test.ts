import { expect, test } from "bun:test";
import crypto from "node:crypto";
import IORedis from "ioredis";
import { createIoredisAdapter } from "./ioredis-adapter";
import { RegionRatelimit } from "../src/single";

const redisUrl = process.env.IOREDIS_TEST_URL;

test.skipIf(!redisUrl)("ioredis adapter runs fixed-window checks over TCP", async () => {
  const client = new IORedis(redisUrl!);
  const limiter = new RegionRatelimit({
    redis: createIoredisAdapter(client),
    limiter: RegionRatelimit.fixedWindow(1, "60 s"),
    prefix: `ioredis-test-${crypto.randomUUID()}`,
    ephemeralCache: false,
    analytics: false,
    enableProtection: false,
    enableTelemetry: false,
  });

  try {
    expect((await limiter.limit("id")).success).toBe(true);
    expect((await limiter.limit("id")).success).toBe(false);
  } finally {
    await client.quit();
  }
});
