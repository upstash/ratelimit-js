import type { Aggregate } from "@upstash/core-analytics";
import { Analytics as CoreAnalytics } from "@upstash/core-analytics";
import type { Redis } from "./types";

const hour = 3_600_000;
const retention = 90 * 24 * hour;

type ExpiryCache = {
  checkedAt: number;
  buckets: Map<string, { expiresAt: number; pending?: Promise<void> }>;
};

// Share in-flight and confirmed expiries across limiters using the same client.
const expiries = new WeakMap<Redis, ExpiryCache>();

export type Geo = {
  country?: string;
  city?: string;
  region?: string;
  ip?: string;
};

/**
 * denotes the success field in the analytics submission.
 * Set to true when ratelimit check passes. False when request is ratelimited.
 * Set to "denied" when some request value is in deny list.
 */
export type EventSuccess = boolean | "denied"

export type Event = Geo & {
  identifier: string;
  time: number;
  success: EventSuccess;
};

export type AnalyticsConfig = {
  redis: Redis;
  prefix?: string;
};

/**
 * The Analytics package is experimental and can change at any time.
 *
 * @see node_modules/@upstash/ratelimit/docs/features.mdx
 */
export class Analytics {
  private readonly analytics: CoreAnalytics;
  private readonly table = "events";

  private readonly redis: Redis;
  private readonly prefix: string;

  constructor(config: AnalyticsConfig) {
    this.redis = config.redis;
    this.prefix = config.prefix ?? "@upstash/ratelimit";
    this.analytics = new CoreAnalytics({
      // @ts-expect-error we need to fix the types in core-analytics, it should only require the methods it needs, not the whole sdk
      redis: config.redis,
      window: hour,
      prefix: this.prefix,
      retention,
    });
  }

  /**
   * Try to extract the geo information from the request
   *
   * This handles Vercel's `req.geo` and  and Cloudflare's `request.cf` properties
   * @param req
   * @returns
   */
  public extractGeo(req: { geo?: Geo; cf?: Geo }): Geo {
    if (req.geo !== undefined) {
      return req.geo;
    }
    if (req.cf !== undefined) {
      return req.cf;
    }

    return {};
  }

  public async record(event: Event): Promise<void> {
    const bucket = this.analytics.getBucket(event.time);
    const expiresAt = bucket + hour + retention;
    if (!Number.isSafeInteger(event.time) || !Number.isSafeInteger(expiresAt)) {
      throw new RangeError("Invalid analytics event timestamp");
    }
    if (expiresAt <= Date.now()) return;

    await this.analytics.ingest(this.table, event);
    if (typeof this.redis.pexpireat !== "function") return;

    const key = `${this.prefix}:${this.table}:${bucket}`;
    const now = Date.now();
    // A delayed write can recreate a bucket after its confirmed expiry.
    if (expiresAt <= now) {
      await this.redis.pexpireat(key, expiresAt);
      return;
    }

    let cache = expiries.get(this.redis);
    if (!cache) {
      cache = { checkedAt: now, buckets: new Map() };
      expiries.set(this.redis, cache);
    } else if (now - cache.checkedAt >= hour) {
      for (const [key, entry] of cache.buckets) {
        if (entry.expiresAt <= now) cache.buckets.delete(key);
      }
      cache.checkedAt = now;
    }

    const { buckets } = cache;
    const existing = buckets.get(key);
    if (existing) return existing.pending;

    // Redis can return 0 if the write isn't visible yet. Retry on the next event.
    const pending = this.redis.pexpireat(key, expiresAt).then(
      (result) => {
        if (result === 1) buckets.set(key, { expiresAt });
        else buckets.delete(key);
      },
      (error) => {
        buckets.delete(key);
        throw error;
      },
    );
    buckets.set(key, { expiresAt, pending });
    return pending;
  }

  public async series<TFilter extends keyof Omit<Event, "time">>(
    filter: TFilter,
    cutoff: number,
  ): Promise<Aggregate[]> {
    const timestampCount = Math.min(
      (
        this.analytics.getBucket(Date.now())
        - this.analytics.getBucket(cutoff)
      ) / (60 * 60 * 1000),
      256
    )
    return this.analytics.aggregateBucketsWithPipeline(this.table, filter, timestampCount)
  }

  public async getUsage(cutoff = 0): Promise<Record<string, { success: number; blocked: number }>> {
    
    const timestampCount = Math.min(
      (
        this.analytics.getBucket(Date.now())
        - this.analytics.getBucket(cutoff)
      ) / (60 * 60 * 1000),
      256
    )
    const records = await this.analytics.getAllowedBlocked(this.table, timestampCount)
    return records;
  }

  public async getUsageOverTime<TFilter extends keyof Omit<Event, "time">>(
    timestampCount: number, groupby: TFilter
  ): Promise<Aggregate[]> {
    const result = await this.analytics.aggregateBucketsWithPipeline(this.table, groupby, timestampCount)
    return result
  }

  public async getMostAllowedBlocked(timestampCount: number, getTop?: number, checkAtMost?: number) {
    getTop = getTop ?? 5
    const timestamp = undefined // let the analytics handle getting the timestamp
    return this.analytics.getMostAllowedBlocked(this.table, timestampCount, getTop, timestamp, checkAtMost)
  }
}
