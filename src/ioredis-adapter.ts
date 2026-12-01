import type { Redis as RedisCore } from "@upstash/redis";

/** The ioredis methods needed by the single-region command adapter. */
export type IoredisClient = {
  eval: (...args: any[]) => Promise<unknown>;
  evalsha: (...args: any[]) => Promise<unknown>;
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string) => Promise<unknown>;
};

const IOREDIS_ADAPTER = Symbol.for("@upstash/ratelimit/ioredis-adapter");

export const isIoredisAdapter = (client: unknown): boolean =>
  typeof client === "object" && client !== null && IOREDIS_ADAPTER in client;

/**
 * Adapts ioredis script arguments to the shape used by @upstash/redis.
 * Optional SDK features may require additional commands beyond this adapter.
 */
export const adaptIoredis = (
  client: IoredisClient,
): Pick<RedisCore, "eval" | "evalsha" | "get" | "set"> => {
  const adapter = {
    eval: async <TArgs extends unknown[], TData = unknown>(
      script: string,
      keys: string[],
      args: TArgs,
    ): Promise<TData> =>
      await client.eval(
        script,
        keys.length,
        ...keys,
        ...args.map((arg) => arg ?? ""),
      ).then((result) => result as TData),
    evalsha: async <TArgs extends unknown[], TData = unknown>(
      hash: string,
      keys: string[],
      args: TArgs,
    ): Promise<TData> =>
      await client.evalsha(
        hash,
        keys.length,
        ...keys,
        ...args.map((arg) => arg ?? ""),
      ).then((result) => result as TData),
    get: async <TData>(key: string): Promise<TData | null> =>
      client.get(key).then((value) => value as TData | null),
    set: async <TData>(key: string, value: TData): Promise<"OK" | TData | null> =>
      client.set(key, String(value)).then((result) => result as "OK" | TData | null),
  };
  Object.defineProperty(adapter, IOREDIS_ADAPTER, { value: true });
  return adapter;
};
