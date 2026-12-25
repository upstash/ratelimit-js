import { Redis } from "@upstash/redis";
import { describe, expect, test } from "bun:test";
import { KEY_LOCKING_SHEBANG, RESET_SCRIPT, SCRIPTS, type ScriptInfo } from "./hash";

describe("should use correct hash for lua scripts", () => {
  const redis = Redis.fromEnv();

  // the hash is of the script as sent to Upstash Redis
  const validateHash = async ({ script, hash, keyLocking }: ScriptInfo) => {
    const sent = keyLocking ? `${KEY_LOCKING_SHEBANG}${script}` : script
    expect(await redis.scriptLoad(sent)).toBe(hash)
  }

  const algorithms = [
    ...Object.entries(SCRIPTS.singleRegion), ...Object.entries(SCRIPTS.multiRegion)
  ]

  // for each algorithm (fixedWindow, slidingWindow etc)
  for (const [algorithm, scripts] of algorithms) {
    describe(`${algorithm}`, () => {
      // for each method (limit & getRemaining)
      for (const [method, scriptInfo] of Object.entries(scripts)) {
        test(method, async () => {
          await validateHash(scriptInfo)
        })
      }
    })
  }

  test("reset script", async () => {
    await validateHash(RESET_SCRIPT)
  })
})