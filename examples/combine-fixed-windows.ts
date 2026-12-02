import type { Redis } from "@upstash/redis";

const combinedFixedWindowScript = `
local resetAt = 0
local time = redis.call("TIME")
local serverNow = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)
local count = #KEYS
for i = 1, count do
  local limit = tonumber(ARGV[(i - 1) * 3 + 1])
  local bucketStart = tonumber(ARGV[(i - 1) * 3 + 2])
  local bucketEnd = tonumber(ARGV[(i - 1) * 3 + 3])
  if serverNow < bucketStart or bucketEnd <= serverNow then
    return {-2, serverNow}
  end
  local rawUsed = redis.call("GET", KEYS[i]) or "0"
  if not string.match(rawUsed, "^%d+$") or
      (string.len(rawUsed) > 1 and string.sub(rawUsed, 1, 1) == "0") then
    return {-1, 0}
  end
  local used = tonumber(rawUsed)
  if not used or used > 9007199254740991 then
    return {-1, 0}
  end
  if used >= limit and bucketEnd > resetAt then
    resetAt = bucketEnd
  end
end
local deadline = tonumber(ARGV[count * 3 + 1])
if deadline > 0 and serverNow > deadline then
  return {-3, serverNow}
end

if resetAt > 0 then
  return {0, resetAt}
end

for i = 1, count do
  redis.call("INCR", KEYS[i])
  redis.call("PEXPIREAT", KEYS[i], ARGV[(i - 1) * 3 + 3])
end
return {1, 0}
`;

export type FixedWindowRule = {
  name: string;
  /** Use the same value for a shared global limit and a domain/IP value for a scoped limit. */
  identifier: string;
  limit: number;
  windowMs: number;
};

export type CombinedLimitResult = {
  success: boolean;
  reset: number;
  timedOut?: boolean;
};

/**
 * Atomically reserves one request across every fixed-window rule using one Redis
 * instance. If any rule is blocked, no rule's counter is incremented.
 * For a global plus domain rule, pass identifiers like "all" and the domain.
 * On Redis Cluster, the generated keys share a hash tag so the Lua call stays
 * in one slot.
 */
export async function combinedFixedWindowLimit(
  redis: Redis,
  prefix: string,
  rules: FixedWindowRule[],
  now = Date.now(),
  deadline = 0,
): Promise<CombinedLimitResult> {
  if (rules.length === 0) {
    throw new Error("At least one fixed-window rule is required");
  }
  if (!Number.isSafeInteger(now)) {
    throw new Error("now must be a safe integer timestamp in milliseconds");
  }
  if (!prefix) {
    throw new Error("prefix must be nonempty");
  }
  if (!Number.isSafeInteger(deadline) || deadline < 0) {
    throw new Error("deadline must be a nonnegative safe integer");
  }

  for (const rule of rules) {
    if (!rule.name || !rule.identifier || !Number.isSafeInteger(rule.limit) || rule.limit <= 0 ||
        !Number.isSafeInteger(rule.windowMs) || rule.windowMs <= 0) {
      throw new Error("Each rule needs a name and positive integer limit and windowMs");
    }
  }

  const keyPrefix = `{${encodeURIComponent(prefix)}}`;
  let effectiveNow = now;
  for (let staleRetries = 0; staleRetries < 3; staleRetries += 1) {
    const keys = rules.map((rule) => {
      const bucket = Math.floor(effectiveNow / rule.windowMs);
      return `${keyPrefix}:${encodeURIComponent(rule.name)}:${encodeURIComponent(rule.identifier)}:${rule.windowMs}:${bucket}`;
    });
    if (new Set(keys).size !== keys.length) {
      throw new Error("Each fixed-window rule must resolve to a unique Redis key");
    }
    const args = rules.flatMap((rule) => {
      const bucket = Math.floor(effectiveNow / rule.windowMs);
      const bucketEnd = (Math.floor(effectiveNow / rule.windowMs) + 1) * rule.windowMs;
      const bucketStart = bucket * rule.windowMs;
      if (!Number.isSafeInteger(bucketStart) || !Number.isSafeInteger(bucketEnd)) {
        throw new Error("Rule window produces an unsafe bucket timestamp");
      }
      return [rule.limit, bucketStart, bucketEnd];
    });
    args.push(deadline);
    const result = await redis.eval<number[], number[]>(combinedFixedWindowScript, keys, args);
    if (result[0] === -2) {
      effectiveNow = Number(result[1]);
      continue;
    }
    if (result[0] === -1) {
      throw new Error("Combined rate-limit counter contains an invalid value");
    }
    if (result[0] === -3) {
      return { success: false, reset: Number(result[1]), timedOut: true };
    }

    return {
      success: result[0] === 1,
      reset: Number(result[1]),
    };
  }
  throw new Error("Could not reserve a combined rate limit within the current fixed windows");
}

/**
 * Waits for the latest blocking window and retries atomically until one deadline.
 * A request that times out does not reserve any of the counters.
 */
export async function combinedFixedWindowBlockUntilReady(
  redis: Redis,
  prefix: string,
  rules: FixedWindowRule[],
  timeoutMs: number,
): Promise<CombinedLimitResult> {
  const deadline = Date.now() + timeoutMs;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 0 || !Number.isSafeInteger(deadline)) {
    throw new Error("timeoutMs must be a nonnegative safe integer");
  }

  while (true) {
    const result = await combinedFixedWindowLimit(redis, prefix, rules, Date.now(), deadline);
    if (result.success) {
      return result;
    }
    if (result.timedOut) {
      return result;
    }

    const delay = Math.max(0, result.reset - Date.now());
    if (Date.now() + delay > deadline) {
      return { ...result, timedOut: true };
    }
    await new Promise((resolve) => setTimeout(resolve, Math.min(delay, 2_147_483_647)));
    if (Date.now() >= deadline) {
      return { ...result, timedOut: true };
    }
  }
}
