import { Redis } from "@upstash/redis";
import { describe, expect, test } from "bun:test";
import { DEFAULT_PREFIX } from "./constants";
import { isUpstashRedis, safeEval } from "./hash";
import { KEY_LOCKING_SHEBANG, RESET_SCRIPT, SCRIPTS } from "./lua-scripts/hash";

const client = (url: string) => new Redis({ url, token: "token" });

describe("isUpstashRedis", () => {
  test("is true for Upstash Redis and Vercel KV hosts", () => {
    expect(isUpstashRedis(client("https://good-cat-12345.upstash.io"))).toBe(true);
    expect(isUpstashRedis(client("https://eu1-good-cat-12345.upstash.io/"))).toBe(true);
    expect(isUpstashRedis(client("https://good-cat-12345.kv.vercel-storage.com"))).toBe(true);
  });

  test("is false for other hosts", () => {
    expect(isUpstashRedis(client("http://localhost:8079"))).toBe(false);
    expect(isUpstashRedis(client("http://srh:80"))).toBe(false);
    expect(isUpstashRedis(client("https://redis.example.com"))).toBe(false);
    expect(isUpstashRedis(client("https://upstash.io.example.com"))).toBe(false);
  });

  test("is false for a client without a readable URL", () => {
    expect(isUpstashRedis({} as unknown as Redis)).toBe(false);
    expect(isUpstashRedis({ client: { baseUrl: "not a url" } } as unknown as Redis)).toBe(false);
  });
});

type Call = { command: "evalsha" | "eval"; arg: string };

/** A client at `url` which doesn't have any script loaded. */
const mockRedis = (url: string, calls: Call[]) =>
  ({
    client: { baseUrl: url },
    evalsha: async (hash: string) => {
      calls.push({ command: "evalsha", arg: hash });
      throw new Error("NOSCRIPT No matching script");
    },
    eval: async (script: string) => {
      calls.push({ command: "eval", arg: script });
      return 1;
    },
  }) as any;

describe("safeEval", () => {
  const info = SCRIPTS.singleRegion.fixedWindow.limit;

  test("Upstash: EVALSHA, then EVAL with the key locking shebang", async () => {
    const calls: Call[] = [];
    await safeEval({ redis: mockRedis("https://good-cat-12345.upstash.io", calls), prefix: DEFAULT_PREFIX }, info, [], []);
    expect(calls).toEqual([
      { command: "evalsha", arg: info.hash },
      { command: "eval", arg: `${KEY_LOCKING_SHEBANG}${info.script}` },
    ]);
  });

  test("Upstash: the reset script is sent without the shebang", async () => {
    const calls: Call[] = [];
    await safeEval({ redis: mockRedis("https://good-cat-12345.upstash.io", calls), prefix: DEFAULT_PREFIX }, RESET_SCRIPT, [], []);
    expect(calls[1]).toEqual({ command: "eval", arg: RESET_SCRIPT.script });
  });

  test("other Redis: one EVAL without the shebang", async () => {
    const calls: Call[] = [];
    await safeEval({ redis: mockRedis("http://localhost:8079", calls), prefix: DEFAULT_PREFIX }, info, [], []);
    expect(calls).toEqual([{ command: "eval", arg: info.script }]);
    expect(info.script).not.toContain("#!");
  });

  test("no script source carries a shebang of its own", () => {
    const all = [
      ...Object.values(SCRIPTS.singleRegion),
      ...Object.values(SCRIPTS.multiRegion),
    ].flatMap((algorithm) => Object.values(algorithm));
    for (const script of [...all, RESET_SCRIPT]) expect(script.script).not.toContain("#!");
  });
});
