# Upstash Rate Limit

[![npm (scoped)](https://img.shields.io/npm/v/@upstash/ratelimit)](https://www.npmjs.com/package/@upstash/ratelimit)
[![Tests](https://github.com/upstash/ratelimit/actions/workflows/tests.yaml/badge.svg)](https://github.com/upstash/ratelimit/actions/workflows/tests.yaml)

> [!NOTE]
>  **This project is in GA Stage.**
> The Upstash Professional Support fully covers this project. It receives regular updates, and bug fixes. The Upstash team is committed to maintaining and improving its functionality.

It is the only connectionless (HTTP based) rate limiting library and designed
for:

- Serverless functions (AWS Lambda, Vercel ....)
- Cloudflare Workers & Pages
- Vercel Edge
- Fastly Compute@Edge
- Next.js, Jamstack ...
- Client side web/mobile applications
- WebAssembly
- and other environments where HTTP is preferred over TCP.

## Quick Start

### Install

#### npm

```bash
npm install @upstash/ratelimit
```

#### Deno

```ts
import { Ratelimit } from "https://cdn.skypack.dev/@upstash/ratelimit@latest";
```

### Create database

Create a new redis database on [upstash](https://console.upstash.com/). See [here](https://github.com/upstash/upstash-redis#quick-start) for documentation on how to create a redis instance.

### Basic Usage

```ts
import { Ratelimit } from "@upstash/ratelimit"; // for deno: see above
import { Redis } from "@upstash/redis"; // see below for cloudflare and fastly adapters

// Create a new ratelimiter, that allows 10 requests per 10 seconds
const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(10, "10 s"),
  analytics: true,
  /**
   * Optional prefix for the keys used in redis. This is useful if you want to share a redis
   * instance with other applications and want to avoid key collisions. The default prefix is
   * "@upstash/ratelimit"
   */
  prefix: "@upstash/ratelimit",
});

// Use a constant string to limit all requests with a single ratelimit
// Or use a userID, apiKey or ip address for individual limits.
const identifier = "api";
const { success } = await ratelimit.limit(identifier);

if (!success) {
  return "Unable to process at this time";
}
doExpensiveCalculation();
return "Here you go!";
```

For more information on getting started, you can refer to [our documentation](https://upstash.com/docs/oss/sdks/ts/ratelimit/gettingstarted).

[Here's a complete nextjs example](https://github.com/upstash/ratelimit/tree/main/examples/nextjs)

## Documentation

See [the documentation](https://upstash.com/docs/redis/sdks/ratelimit-ts/overview) for more information details about this package.

The npm package includes TypeScript source in `node_modules/@upstash/ratelimit/src/` and documentation in `node_modules/@upstash/ratelimit/docs/`. Start with `src/index.ts` to explore the source.

## Analytics retention

Analytics events are stored in hourly sorted sets and expire 90 days after the end of their hour bucket. Existing older analytics keys without a TTL are not migrated automatically. A write to a bucket applies its expiry. Rate limit counters are separate keys with algorithm-specific expiration behavior.

## Combining rate limits

Two independent limiters can provide best-effort checks, but they do not make an atomic combined decision. `Promise.all()` can consume quota in one limiter even if the other limiter is still waiting, reaches its timeout, or rejects. `blockUntilReady()` polls a limiter independently and can wait until its window resets before it gets a successful response. Separate prefixes keep each limiter's counters independent.

If a request must pass both limits as one decision, both checks and both counter updates must run in one atomic Redis operation. The SDK does not currently provide a combined multi-window limiter.

## ioredis

The SDK follows the `@upstash/redis` script call shape. ioredis expects a key count followed by keys and arguments. Use the exported `adaptIoredis` helper to translate both calls before passing the client to the SDK. The helper supports single-region limit checks only. It throws if analytics, dynamic limits, deny-list protection, or multi-region is enabled. Telemetry safely skips clients that do not expose the Upstash telemetry method.

```ts
import IORedis from "ioredis";
import {adaptIoredis, Ratelimit} from "@upstash/ratelimit";

const ioredis = new IORedis(process.env.REDIS_URL!);

const ratelimit = new Ratelimit({
  redis: adaptIoredis(ioredis),
  limiter: Ratelimit.fixedWindow(10, "60 s"),
  enableTelemetry: false,
});
```

The adapter maps a missing Lua argument (`null`) to an empty string, which ioredis can encode as an argument. The SDK uses native `EVAL` when talking to non-Upstash Redis servers.

## Telemetry

The SDK reports its name and version to Upstash as a header on the requests made
by the redis client you provide, so we know which SDK versions are in use. No
personal data, keys or identifiers are collected.

You can opt out with `enableTelemetry: false`:

```ts
const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(10, "10 s"),
  enableTelemetry: false,
});
```

or by setting the `UPSTASH_DISABLE_TELEMETRY` environment variable. Disabling
telemetry on the redis client itself also disables it here.

## Contributing

### Database

Create a new redis database on [upstash](https://console.upstash.com/) and copy
the url and token.

### Running tests

To run the tests, you will need to set some environment variables. Here is a list of
variables to set:
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`
- `US1_UPSTASH_REDIS_REST_URL`
- `US1_UPSTASH_REDIS_REST_TOKEN`
- `APN_UPSTASH_REDIS_REST_URL`
- `APN_UPSTASH_REDIS_REST_TOKEN`
- `EU2_UPSTASH_REDIS_REST_URL`
- `EU2_UPSTASH_REDIS_REST_TOKEN`

You can create a single Upstash Redis and use its URL and token for all four above.

Once you set the environment variables, simply run:
```sh
pnpm test
```
