# Combine fixed-window limits

`combine-fixed-windows.ts` runs one Lua script against one Redis instance. It checks every configured counter before reserving any of them, so a global rule and a domain-specific rule are reserved together. Each rule supplies its own identifier. Use a shared identifier such as `"all"` for the global rule and the domain value for the scoped rule.

```ts
const result = await combinedFixedWindowBlockUntilReady(redis, "my-api", [
  { name: "global", identifier: "all", limit: 1000, windowMs: 60_000 },
  { name: "domain", identifier: domain, limit: 3, windowMs: 10_000 },
], 30_000);

if (!result.success) throw new Error("Rate limit exceeded");
```

The wait uses the latest blocked reset time and one overall deadline. All keys use a common Redis Cluster hash tag. This example covers fixed windows on one Redis instance.
