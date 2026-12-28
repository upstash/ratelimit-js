# Rate Limiting a Vercel Edge API

In this example, we define an API using Vercel Edge and utilize
rate limiting to protect it.

The api is defined in [the route.ts file](https://github.com/upstash/ratelimit-js/blob/main/examples/vercel-edge/app/api/route.ts) as follows:

```ts
export const runtime = 'edge';

export const dynamic = 'force-dynamic';

import { after } from 'next/server';
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

// Create a new ratelimiter
const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(10, "10 s"),
  prefix: "@upstash/ratelimit",
  analytics: true
});

export async function GET(request: Request) {

  const identifier = "api";
  const { success, limit, remaining, pending } = await ratelimit.limit(identifier);
  const response = {
    success: success,
    limit: limit, 
    remaining: remaining
  }

  // pending is a promise for handling the analytics submission,
  // after() keeps the function alive until it settles
  after(() => pending)
    
  if (!success) {
    return new Response(JSON.stringify(response), { status: 429 });
  }
  return new Response(JSON.stringify(response));
}
```

> [!NOTE]
> Next.js 16 deprecates the [Edge Runtime](https://nextjs.org/docs/messages/edge-runtime-deprecated) and prints a warning during the build. The route works the same on Node.js: remove the `runtime` export.

It runs on Vercel Edge and upon request, it returns the result of the rate limit call. This response is then shown on the home page.

The `redis` parameter denotes the Upstash Redis instance we use. The `limiter` parameter denotes the algorithm used to limit requests. The `prefix` parameter is used when creating a key for entries in the Redis, allowing us to use a single Redis instance for different rate limiters. The `analytics` parameter denotes whether analytics will be sent to the Redis in order to use the Upstash Analytics dashboard.

To limit the requests, we call `ratelimit.limit` method with an identifier `"api"`. This identifier could be the ip address or the user id in your use case. See [our documentation](https://upstash.com/docs/redis/sdks/ratelimit-ts/methods#limit) for more information.

# Run Locally

To run the example in your local environment, create a Upstash Redis and set the `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` environment variables. Then run

```
npm install
npm run dev
```

# Deploy to Vercel

To deploy the project, install [Vercel CLI](https://vercel.com/docs/cli), set the environment variables `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` on Vercel and run:

```bash
vercel deploy
```
