import { expect, mock, setSystemTime, test } from "bun:test";
import { Analytics } from "./analytics";
import type { Redis } from "./types";

const hour = 3_600_000;
const start = Math.floor(Date.now() / hour) * hour;
const event = { identifier: "id", success: true, time: start + 1, country: "US" };

test("keep dashboard keys and members, reapplying the absolute deadline on each write", async () => {
  const zincrby = mock(async () => 1);
  const pexpireat = mock(async () => 1);
  const redis = { zincrby, pexpireat } as unknown as Redis;
  const analytics = new Analytics({ redis });
  const key = `@upstash/ratelimit:events:${start}`;
  const expiry = start + hour + 90 * 24 * hour;

  await Promise.all([analytics.record(event), new Analytics({ redis }).record(event)]);
  await analytics.record({ ...event, time: start + hour });
  await analytics.record(event);
  await new Analytics({ redis, prefix: "custom" }).record(event);
  await new Analytics({ redis: { zincrby, pexpireat } as unknown as Redis }).record(event);

  expect(zincrby).toHaveBeenCalledTimes(6);
  expect(zincrby.mock.calls[0]).toEqual([key, 1, '{"identifier":"id","success":true,"country":"US"}']);
  expect(pexpireat.mock.calls).toEqual([
    [key, expiry],
    [key, expiry],
    [`@upstash/ratelimit:events:${start + hour}`, expiry + hour],
    [key, expiry],
    [`custom:events:${start}`, expiry],
    [key, expiry],
  ]);
});

test("retry an unconfirmed expiry without repeating ingestion", async () => {
  const zincrby = mock(async () => 1);
  const pexpireat = mock(async () => 1).mockResolvedValueOnce(0).mockRejectedValueOnce(new Error("expiry"));
  const analytics = new Analytics({ redis: { zincrby, pexpireat } as unknown as Redis });
  await analytics.record(event);
  await expect(analytics.record(event)).rejects.toThrow("expiry");
  await analytics.record(event);
  await analytics.record(event);
  expect(zincrby).toHaveBeenCalledTimes(4);
  expect(pexpireat).toHaveBeenCalledTimes(4);
});

test("clients without pexpireat still ingest events", async () => {
  const zincrby = mock(async () => 1);
  await new Analytics({ redis: { zincrby } as unknown as Redis }).record(event);
  expect(zincrby).toHaveBeenCalledTimes(1);
});

test("late events cannot recreate expired buckets", async () => {
  const zincrby = mock(async () => 1);
  const analytics = new Analytics({ redis: { zincrby } as unknown as Redis });
  await analytics.record({ ...event, time: start - 91 * 24 * hour });
  expect(zincrby).toHaveBeenCalledTimes(0);
});

test("an ingest crossing the retention deadline reapplies an expired TTL", async () => {
  const deadline = start + hour + 90 * 24 * hour;
  const pexpireat = mock(async () => 1);
  const zincrby = mock(async () => 1);
  const analytics = new Analytics({ redis: { zincrby, pexpireat } as unknown as Redis });
  try {
    setSystemTime(new Date(deadline - 60_000));
    await analytics.record(event);
    zincrby.mockImplementationOnce(async () => {
      setSystemTime(new Date(deadline));
      return 1;
    });
    await analytics.record(event);
    expect(pexpireat.mock.calls).toEqual(Array.from({ length: 2 }, () => [
      `@upstash/ratelimit:events:${start}`, deadline,
    ]));
  } finally {
    setSystemTime();
  }
});

test("invalid timestamps never create buckets", async () => {
  const zincrby = mock(async () => 1);
  const analytics = new Analytics({ redis: { zincrby } as unknown as Redis });
  for (const time of [Number.NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
    await expect(analytics.record({ ...event, time })).rejects.toThrow(RangeError);
  }
  expect(zincrby).not.toHaveBeenCalled();
});


test("a recreated bucket receives its original deadline on the same client", async () => {
  let deadline: number | undefined;
  const redis = {
    zincrby: async () => 1,
    pexpireat: async (_key: string, timestamp: number) => {
      deadline = timestamp;
      return 1;
    },
  } as unknown as Redis;
  const analytics = new Analytics({ redis });
  await analytics.record(event);
  expect(deadline).toBe(start + hour + 90 * 24 * hour);
  deadline = undefined; // Simulate deletion or eviction of the original bucket.
  await analytics.record(event);
  expect(deadline).toBe(start + hour + 90 * 24 * hour);
});