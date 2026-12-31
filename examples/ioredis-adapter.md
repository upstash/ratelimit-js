# Single region fixed windows with ioredis

This standalone example uses a direct TCP connection to Redis. It adds no SDK feature or runtime dependency. Install `ioredis` in the application. When copying the helper, replace its first line with `import { Ratelimit, type RatelimitConfig as RegionRatelimitConfig } from "@upstash/ratelimit";`.

```ts
import Redis from "ioredis";
import { createIoredisRateLimiter } from "./ioredis-adapter";

const redis = new Redis("redis://127.0.0.1:6379");
const limiter = createIoredisRateLimiter(redis, "orders");
try {
  const result = await limiter.limit("user42", { rate: 2 });
  console.log(result.success, result.remaining);
} finally {
  await redis.quit();
}
```

Reuse the client in a server process and close it on shutdown. Use a separate prefix for each independent quota.

* The helper covers single region `fixedWindow(100, "60 s")` with an explicit prefix, `limit(id)` or `limit(id, { rate })` for positive integer costs, `getRemaining(id)` and `resetUsedTokens(id)`.
* The SDK timeout is zero, so Redis errors propagate and connection deadlines are up to the client. Ephemeral caching, dynamic limits, analytics, protection and telemetry are disabled.
* The helper sends only `EVAL`, translating the SDK's keys and arguments to the ioredis key count and positional arguments. It does not cover sliding windows, token buckets, cached fixed windows, multi region, cluster operation, refunds or other SDK options.

## Local test

With a disposable standalone Redis on loopback, run from the repository root.

```sh
npm install --no-save --package-lock=false ioredis
IOREDIS_TEST_URL=redis://127.0.0.1:6379 bun test examples/ioredis-adapter.test.js
```

The test skips without the URL. The default `npm test` runs only `src` and excludes this example. The repository does not install ioredis by default.
