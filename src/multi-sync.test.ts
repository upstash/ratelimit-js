import { describe, expect, test } from "bun:test";
import crypto from "node:crypto";
import { MultiRegionRatelimit } from "./multi";
import type { Algorithm, MultiRegionContext } from "./types";

/**
 * Stubs a region which already stores `fields`, a list of
 * `[requestId, tokens, requestId, tokens, ...]`, and records what is synced to it.
 */
function stubRegion(reply: (fields: string[]) => unknown, fields: string[]) {
  const synced: Record<string, number> = {};
  return {
    synced,
    redis: {
      eval: async () => reply([...fields]),
      hset: async (_key: string, values: Record<string, number>) => {
        Object.assign(synced, values);
        return 1;
      },
    } as any,
  };
}

async function syncRegions(
  limiter: Algorithm<MultiRegionContext>,
  reply: (fields: string[]) => unknown
) {
  // the second region missed an earlier request which used 5 tokens
  const complete = stubRegion(reply, ["earlierRequest", "5", "sharedRequest", "1"]);
  const behind = stubRegion(reply, ["sharedRequest", "1"]);

  const ratelimit = new MultiRegionRatelimit({
    prefix: crypto.randomUUID(),
    redis: [complete.redis, behind.redis],
    limiter,
    enableTelemetry: false,
  });

  const { pending } = await ratelimit.limit("id", { rate: 2 });
  await pending;
  return behind.synced;
}

describe("should sync requests to other regions with the tokens they used", () => {
  test("fixedWindow", async () => {
    const synced = await syncRegions(
      MultiRegionRatelimit.fixedWindow(100, "1 h"),
      (fields) => fields
    );
    expect(synced.earlierRequest).toBe(5);
  });

  test("slidingWindow", async () => {
    const synced = await syncRegions(MultiRegionRatelimit.slidingWindow(100, "1 h"), (fields) => [
      fields,
      [],
      1,
    ]);
    expect(synced.earlierRequest).toBe(5);
  });
});
