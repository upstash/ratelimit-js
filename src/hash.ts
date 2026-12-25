import { KEY_LOCKING_SHEBANG, type ScriptInfo } from "./lua-scripts/hash";
import type { Redis, RegionContext } from "./types";

const upstashClients = new WeakMap<Redis, boolean>();

/** REST hosts of Upstash Redis, including Vercel KV databases (served by Upstash). */
const UPSTASH_HOST_SUFFIXES = [".upstash.io", ".kv.vercel-storage.com"];

/**
 * Whether the client talks to Upstash Redis, judged by the host of its REST
 * URL. Decided once per client, without a request.
 *
 * Only Upstash Redis accepts `flags=allow-key-locking`, other Redis servers
 * (for example behind serverless-redis-http) reject every script carrying it.
 * A client without a readable URL counts as not Upstash: the scripts then run
 * everywhere, just without key locking.
 */
export const isUpstashRedis = (redis: Redis): boolean => {
  const known = upstashClients.get(redis);
  if (known !== undefined) return known;

  let upstash = false;
  try {
    // `client` is protected in @upstash/redis, so it isn't in the public types
    const baseUrl = (redis as unknown as { client?: { baseUrl?: unknown } }).client?.baseUrl;
    if (typeof baseUrl === "string") {
      const { hostname } = new URL(baseUrl);
      upstash = UPSTASH_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix));
    }
  } catch {
    // not a URL we can read
  }
  upstashClients.set(redis, upstash);
  return upstash;
}

/**
 * Runs the script on Redis.
 *
 * On Upstash Redis, scripts with `keyLocking` are sent with the
 * `allow-key-locking` shebang. The script runs with EVALSHA using its
 * hardcoded hash, and with EVAL if Redis doesn't have it yet.
 *
 * On other Redis servers, the script is sent without the shebang, with EVAL.
 *
 * @param ctx Regional or multi region context
 * @param script ScriptInfo of script to run. Contains the script and its hash
 * @param keys eval keys
 * @param args eval args
 */
export const safeEval = async (
  ctx: RegionContext,
  script: ScriptInfo,
  keys: any[],
  args: any[],
) => {
  if (!isUpstashRedis(ctx.redis)) {
    return await ctx.redis.eval(script.script, keys, args)
  }
  try {
    return await ctx.redis.evalsha(script.hash, keys, args)
  } catch (error) {
    if (`${error}`.includes("NOSCRIPT")) {
      const source = script.keyLocking ? `${KEY_LOCKING_SHEBANG}${script.script}` : script.script
      return await ctx.redis.eval(source, keys, args)
    }
    throw error;
  }
}
