# ioredis adapter

`ioredis-adapter.ts` provides a standalone adapter for the single-region fixed-window limiter. Install the optional example dependency with `npm install ioredis`, then use a direct Redis TCP connection, and disable analytics, protection, and telemetry as shown by `createIoredisRateLimiter`. The adapter translates the script key and argument arrays into ioredis's `EVAL`/`EVALSHA` calling convention. It does not add ioredis to the package runtime dependencies.

The example imports from `../src/single` so it type-checks in this repository. In an application, replace that import with `Ratelimit` and `RatelimitConfig` from `@upstash/ratelimit`.
