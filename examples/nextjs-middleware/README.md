# Nextjs Example with Middleware

In this example, we set up rate limiting for an API endpoint in a Nextjs project using the middleware. Next.js 16 renamed `middleware.ts` to [`proxy.ts`](https://nextjs.org/docs/app/api-reference/file-conventions/proxy), so that is the file to look at.

We define two api endpoints `/api` and `/api/blocked`. First one simply returns `Voila!` while the second one returns `Rate Limited!` with status 429. In the proxy, we initialize a Ratelimit and use it to rate limit requests made to `/api` endpoint. If the request is rate limited, we redirect to the `/api/blocked` endpoint:

```ts
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { ipAddress } from "@vercel/functions";
import { type NextFetchEvent, type NextRequest, NextResponse } from "next/server";

const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.fixedWindow(10, "10s"),
  ephemeralCache: new Map(),
  prefix: "@upstash/ratelimit",
  analytics: true,
});

export default async function proxy(
  request: NextRequest,
  context: NextFetchEvent,
): Promise<Response | undefined> {
  // ipAddress reads a header that Vercel sets, so clients can't fake it there.
  // It is missing in local development, where all requests share one limit.
  const ip = ipAddress(request) ?? "127.0.0.1";

  const { success, pending, limit, remaining } = await ratelimit.limit(ip);
  // we use context.waitUntil since analytics: true.
  // see https://upstash.com/docs/redis/sdks/ratelimit-ts/gettingstarted#serverless-environments
  context.waitUntil(pending);

  const res = success
    ? NextResponse.next()
    : NextResponse.redirect(new URL("/api/blocked", request.url));

  res.headers.set("X-RateLimit-Success", success.toString());
  res.headers.set("X-RateLimit-Limit", limit.toString());
  res.headers.set("X-RateLimit-Remaining", remaining.toString());

  return res;
}

export const config = {
  matcher: "/api",
};
```

# Run locally

To run the example in your local environment, create a Upstash Redis and set the `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` environment variables. Then run

```bash
npm install
npm run dev
```

# Deploy to Vercel

To deploy the project, install [Vercel CLI](https://vercel.com/docs/cli), set the environment variables `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` on Vercel and run:

```bash
vercel deploy
```