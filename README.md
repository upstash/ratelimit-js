# Upstash Rate Limit

[![npm (scoped)](https://img.shields.io/npm/v/@upstash/ratelimit)](https://www.npmjs.com/package/@upstash/ratelimit)
[![skills.sh](https://skills.sh/b/upstash/skills)](https://skills.sh/upstash/skills/upstash-ratelimit-js)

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

If you are using an AI agent, give it this prompt:

```
Read https://upstash.com/get-started.md and set up Upstash,
then create a Redis database and add its credentials to my .env
```

This connects the [Upstash MCP server](https://upstash.com/docs/agent-resources/mcp) and installs the Upstash skills.

To do it by hand instead, create a Redis database in the [Upstash Console](https://console.upstash.com/redis). See [Create an Upstash Redis Database](https://upstash.com/docs/redis/overall/getstarted#1-create-an-upstash-redis-database) in the docs for the steps.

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

## Analytics retention

Each hourly analytics sorted set expires 90 days after the hour ends. The SDK records the event first, then sends one PEXPIREAT command per event. This restores the same absolute deadline if a bucket was evicted and recreated. If a process exits between commands, the bucket may need cleanup. If Redis reports a missing key or the expiry fails, the next event retries. Custom clients without `pexpireat` still record events but must manage retention separately. Await `pending` or pass it to `waitUntil` in edge runtimes.

### Preview legacy buckets before cleanup

1. Start with a read only scan. For the default prefix, run `SCAN 0 MATCH @upstash/ratelimit:events:* COUNT 100`. Continue with each returned cursor until it reaches zero. Escape any Redis glob characters in a custom prefix. Limit pages per run and save the cursor.
2. Deduplicate keys. Require the exact configured prefix followed by `:events:` and only decimal digits. The suffix must be a safe integer in milliseconds divisible by 3,600,000. Require `TYPE` of `zset` and `PTTL` of `-1`. Skip all other keys, including limiter counters.
3. Preview each exact key and its deadline, calculated as the suffix plus 3,600,000 plus 7,776,000,000 milliseconds. Flag deadlines in the past for immediate deletion. Review the list and counts before applying anything.
4. After approval, process small batches. For each approved key, use `WATCH`, repeat the checks, then queue `PEXPIREAT <key> <deadline-ms>` inside `MULTI` and run `EXEC`. Use a dedicated connection. Unwatch skipped keys and review any transaction conflicts again. A past deadline deletes the key immediately. Verify remaining TTLs with `PTTL`.

## Documentation

See [the documentation](https://upstash.com/docs/redis/sdks/ratelimit-ts/overview) for more information details about this package.

The npm package includes TypeScript source in `node_modules/@upstash/ratelimit/src/` and documentation in `node_modules/@upstash/ratelimit/docs/`. Start with `src/index.ts` to explore the source.

## Agent Skills

The [Upstash skills](https://skills.sh/upstash/skills) teach coding agents how to use this SDK and other Upstash products. Install them with:

```bash
npx skills add upstash/skills
```

See the [docs](https://upstash.com/docs/agent-resources/skills) for other ways to install them.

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
