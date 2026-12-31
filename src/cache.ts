import type { EphemeralCache } from "./types";

// Separate limiter instances may wrap the same caller-provided Map.
const windows = new WeakMap<Map<string, number>, Map<number, Set<string>>>();

export class Cache implements EphemeralCache {
  /**
   * Stores identifier -> reset (in milliseconds)
   */
  private readonly cache: Map<string, number>;

  constructor(cache: Map<string, number>) {
    this.cache = cache;
  }

  public isBlocked(identifier: string): { blocked: boolean; reset: number } {
    if (!this.cache.has(identifier)) {
      return { blocked: false, reset: 0 };
    }
    const reset = this.cache.get(identifier)!;
    if (reset < Date.now()) {
      this.pop(identifier);
      return { blocked: false, reset: 0 };
    }

    return { blocked: true, reset: reset };
  }

  public blockUntil(identifier: string, reset: number): void {
    this.set(identifier, reset);
  }

  public set(key: string, value: number): void {
    if (this.cache.has(key)) this.untrack(key);
    this.cache.set(key, value);
  }

  public setUntil(key: string, value: number, expiresAt: number): void {
    // A Redis reply may arrive after another request evicted this window.
    if (expiresAt <= Date.now()) return;
    this.set(key, value);
    let buckets = windows.get(this.cache);
    if (!buckets) {
      buckets = new Map();
      windows.set(this.cache, buckets);
    }
    let keys = buckets.get(expiresAt);
    if (!keys) {
      keys = new Set();
      buckets.set(expiresAt, keys);
    }
    keys.add(key);
  }

  public evictExpired(now = Date.now()): void {
    const buckets = windows.get(this.cache);
    if (!buckets) return;
    for (const [expiry, keys] of buckets) {
      if (expiry > now) continue;
      for (const key of keys) this.cache.delete(key);
      buckets.delete(expiry);
    }
  }

  private untrack(key: string): void {
    const buckets = windows.get(this.cache);
    if (!buckets) return;
    for (const [expiry, keys] of buckets) {
      if (keys.delete(key) && keys.size === 0) buckets.delete(expiry);
    }
  }

  public get(key: string): number | null {
    return this.cache.get(key) ?? null;
  }

  public incr(key: string, incrementAmount: number = 1): number {
    let value = this.cache.get(key) ?? 0;
    value += incrementAmount;
    this.cache.set(key, value);
    return value;
  }

  public pop(key: string): void {
    this.untrack(key);
    this.cache.delete(key);
  }

  public empty(): void {
    windows.delete(this.cache);
    this.cache.clear();
  }

  public size(): number {
    return this.cache.size;
  }
}
