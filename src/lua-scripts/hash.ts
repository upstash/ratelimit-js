import * as Single from "./single"
import * as Multi from "./multi"
import { resetScript } from "./reset"

export type ScriptInfo = {
  /**
   * The lua script, without a shebang line.
   */
  script: string,
  /**
   * sha1 of the script as sent to Upstash Redis: with the `allow-key-locking`
   * shebang when `keyLocking` is set (see `KEY_LOCKING_SHEBANG`), as is otherwise.
   */
  hash: string,
  /**
   * Whether the script runs with `flags=allow-key-locking` on Upstash Redis.
   * Only scripts which touch nothing but the keys passed in KEYS can.
   */
  keyLocking: boolean,
}

/**
 * Upstash Redis then locks only the keys a script declares, so requests for
 * different identifiers run in parallel. Other Redis servers reject the flag.
 */
export const KEY_LOCKING_SHEBANG = "#!lua flags=allow-key-locking"

type Algorithm = {
  limit: ScriptInfo,
  getRemaining: ScriptInfo,
}

type AlgorithmKind =
  | "fixedWindow"
  | "slidingWindow"
  | "tokenBucket"
  | "cachedFixedWindow"

export const SCRIPTS: {
  singleRegion: Record<AlgorithmKind, Algorithm>,
  multiRegion: Record<Exclude<AlgorithmKind, "tokenBucket" | "cachedFixedWindow">, Algorithm>,
} = {
  singleRegion: {
    fixedWindow: {
      limit: {
        script: Single.fixedWindowLimitScript,
        hash: "b2efc02798c8e9b471a10f9b1d5745db89923ff3",
        keyLocking: true,
      },
      getRemaining: {
        script: Single.fixedWindowRemainingTokensScript,
        hash: "823cb2a5a902d69681244f5e28e5ebb8f2a89edd",
        keyLocking: true,
      },
    },
    slidingWindow: {
      limit: {
        script: Single.slidingWindowLimitScript,
        hash: "74740bb3d7792848093cdef586b6b6037c455fd6",
        keyLocking: true,
      },
      getRemaining: {
        script: Single.slidingWindowRemainingTokensScript,
        hash: "7ca36169e0fc9caedd81b4eef8e99854c157f9b5",
        keyLocking: true,
      },
    },
    tokenBucket: {
      limit: {
        script: Single.tokenBucketLimitScript,
        hash: "d60be5bd3d83482ae229309f1f7425424f891204",
        keyLocking: true,
      },
      getRemaining: {
        script: Single.tokenBucketRemainingTokensScript,
        hash: "40daf4a441df736f5c99f8b77bbe176c909e5de4",
        keyLocking: true,
      },
    },
    cachedFixedWindow: {
      limit: {
        script: Single.cachedFixedWindowLimitScript,
        hash: "1861a700bafe96c833a483af6b1c28a8897cfdb0",
        keyLocking: true,
      },
      getRemaining: {
        script: Single.cachedFixedWindowRemainingTokenScript,
        hash: "eb82f0e853d2fc9a236fa9bfbe704fda6ac2fc36",
        keyLocking: true,
      },
    }
  },
  multiRegion: {
    fixedWindow: {
      limit: {
        script: Multi.fixedWindowLimitScript,
        hash: "e04b753a75909b7f99aae4c04cf8869a8de02a9e",
        keyLocking: true,
      },
      getRemaining: {
        script: Multi.fixedWindowRemainingTokensScript,
        hash: "e066c8ce3eaca142b0894ad1541e0a58c9924819",
        keyLocking: true,
      },
    },
    slidingWindow: {
      limit: {
        script: Multi.slidingWindowLimitScript,
        hash: "aeb4d8f381e8dafc8e69041baae1324d254ded44",
        keyLocking: true,
      },
      getRemaining: {
        script: Multi.slidingWindowRemainingTokensScript,
        hash: "87828c1088f6a8d1f512a434ea330189982a1c0a",
        keyLocking: true,
      },
    },
  }
}

/** COMMON */
export const RESET_SCRIPT: ScriptInfo = {
  script: resetScript,
  hash: "2456e0596b0cba036df5871178532f4b28305d5c",
  // scans keys by pattern, so it can't declare them all
  keyLocking: false,
}
