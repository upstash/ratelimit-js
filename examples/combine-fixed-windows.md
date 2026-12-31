# Combine fixed-window limits

`combine-fixed-windows.ts` runs one Lua script against one Redis instance. It checks every configured counter before reserving any of them, so a global rule and a domain-specific rule are reserved together. Each rule supplies its own identifier. Use a shared identifier such as `"all"` for the global rule and the domain value for the scoped rule.

```ts
const result = await combinedFixedWindowBlockUntilReady(redis, "my-api", [
  { name: "global", identifier: "all", limit: 1000, windowMs: 60_000 },
  { name: "domain", identifier: domain, limit: 3, windowMs: 10_000 },
], 30_000);

if (!result.success) throw new Error("Rate limit exceeded");
```

The wait uses the latest blocked reset time and one overall deadline. All keys use a common Redis Cluster hash tag. This standalone example covers one request per rule on one Redis instance. It is not an SDK method. Calling independent limiters with Promise.all can consume an available quota even if another limiter rejects the request. Use a dedicated prefix and unique rules. Redis runs the script without interleaving, but does not roll back a runtime error after writes begin. Avoid automatic retries after a lost response, which can count the request twice.

## Run the example tests

The root test command only covers src. The integration tests use Bun's built in Redis client with a disposable Redis instance on 127.0.0.1. The integration tests are skipped without IOREDIS_TEST_URL.

```sh
IOREDIS_TEST_URL=redis://127.0.0.1:6379 bun test examples/combine-fixed-windows.test.ts
```
