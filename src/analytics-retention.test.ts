import { expect, test } from "bun:test";
import { Analytics } from "./analytics";

test("analytics buckets expire atomically after 90 days from the bucket end", async () => {
  const originalNow = Date.now;
  const now = 1_700_000_000_000;
  Date.now = () => now;
  const calls: unknown[][] = [];
  const redis = {
    eval: async (...args: unknown[]) => {
      calls.push(args);
      return 1;
    },
  };

  try {
    const analytics = new Analytics({ redis: redis as never, prefix: "retention-test" });
    await analytics.record({ identifier: "id", success: true, time: now });

    const bucketStart = Math.floor(now / (60 * 60 * 1000)) * (60 * 60 * 1000);
    const expiresAt = bucketStart + 60 * 60 * 1000 + 90 * 24 * 60 * 60 * 1000;
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toEqual([`retention-test:events:${bucketStart}`]);
    expect(calls[0][2]).toEqual(['{"identifier":"id","success":true}', expiresAt]);
    expect(calls[0][0]).toContain('redis.call("ZINCRBY"');
    expect(calls[0][0]).toContain('redis.call("PEXPIREAT"');

    await analytics.record({
      identifier: "old-id",
      success: true,
      time: now - 91 * 24 * 60 * 60 * 1000,
    });
    expect(calls).toHaveLength(1);
  } finally {
    Date.now = originalNow;
  }
});
