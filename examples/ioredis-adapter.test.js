import { expect, setSystemTime, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { createIoredisRateLimiter } from "./ioredis-adapter";

const url = process.env.IOREDIS_TEST_URL;

test.skipIf(!url)("ioredis fixed windows isolate prefixes and support reads and resets", async () => {
  if (new URL(url).hostname !== "127.0.0.1") throw new Error("Use a disposable local Redis");
  const { default: Redis } = await import("ioredis");
  const client = new Redis(url);
  const id = randomUUID();
  const first = createIoredisRateLimiter(client, "first");
  const second = createIoredisRateLimiter(client, "second");
  setSystemTime(new Date("2025-01-01T12:00:10Z"));
  try {
    expect((await first.limit(id, { rate: 100 })).success).toBe(true);
    expect((await first.limit(id)).success).toBe(false);
    expect((await second.limit(id)).success).toBe(true);
    expect((await first.getRemaining(id)).remaining).toBe(0);
    await first.resetUsedTokens(id);
    expect((await first.getRemaining(id)).remaining).toBe(100);
    expect((await second.getRemaining(id)).remaining).toBe(99);
  } finally {
    setSystemTime();
    await client.quit();
  }
});
