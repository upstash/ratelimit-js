import { expect, test } from "bun:test";
import { adaptIoredis } from "./ioredis-adapter";

test("adapts script calls to ioredis argument order", async () => {
  const calls: unknown[][] = [];
  const adapter = adaptIoredis({
    eval: async (...args: unknown[]) => {
      calls.push(args);
      return "eval-result";
    },
    evalsha: async (...args: unknown[]) => {
      calls.push(args);
      return "evalsha-result";
    },
    get: async () => null,
    set: async () => "OK",
  });

  expect(await adapter.eval("return ARGV[1]", ["key"], [null])).toBe("eval-result");
  expect(await adapter.evalsha("abc", ["key"], [2])).toBe("evalsha-result");
  expect(calls).toEqual([
    ["return ARGV[1]", 1, "key", ""],
    ["abc", 1, "key", 2],
  ]);
});
