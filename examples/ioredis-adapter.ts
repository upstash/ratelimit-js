import { RegionRatelimit as Ratelimit, type RegionRatelimitConfig } from "../src/single";

// Only the TCP command used by this fixed-window example.
type ScriptClient = {
  eval(script: string, keyCount: number, ...args: string[]): Promise<unknown>;
};

export function createIoredisRateLimiter(client: ScriptClient, prefix: string) {
  // Without an Upstash REST URL, safeEval uses EVAL with no key-locking flag.
  const adapter = {
    eval: (script: string, keys: string[], args: unknown[]) =>
      client.eval(script, keys.length, ...keys, ...args.map(String)),
  };
  const limiter = new Ratelimit({
    // The SDK's Redis type lists methods this specific configuration never calls.
    redis: adapter as unknown as RegionRatelimitConfig["redis"],
    prefix,
    limiter: Ratelimit.fixedWindow(100, "60 s"),
    timeout: 0,
    ephemeralCache: false,
    dynamicLimits: false,
    analytics: false,
    enableProtection: false,
    enableTelemetry: false,
  });

  return {
    limit: (id: string, options?: { rate: number }) => limiter.limit(id, options),
    getRemaining: limiter.getRemaining,
    resetUsedTokens: limiter.resetUsedTokens,
  };
}
