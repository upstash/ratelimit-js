# Next.js on Cloudflare

This is a [Next.js](https://nextjs.org/) project that shows how to use Upstash Ratelimit in a Next.js app deployed to Cloudflare.

It used to run on Cloudflare Pages with `@cloudflare/next-on-pages`. That adapter is deprecated and does not support current Next.js versions, and Cloudflare now recommends [vinext on Workers](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/) for full-stack Next.js apps, so the example uses that. vinext is in beta. The app code is a regular `app/` directory.

The [page.tsx](./app/page.tsx) file has a simple page to test ratelimiting. It calls the endpoint in [route.ts](./app/api/route.ts), where the rate limit is defined:

```ts
export const dynamic = 'force-dynamic';

import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

// Create a new ratelimiter
const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(10, "10 s"),
  prefix: "@upstash/ratelimit",
});

export async function GET(request: Request) {

  const identifier = "api";
  const { success, limit, remaining } = await ratelimit.limit(identifier);
  const response = {
    success: success,
    limit: limit, 
    remaining: remaining
  }
    
  if (!success) {
    return new Response(JSON.stringify(response), { status: 429 });
  }
  return new Response(JSON.stringify(response));
}
```

[cloudflare.config.ts](./cloudflare.config.ts) declares the two Upstash credentials as secrets of the Worker.

## Getting Started

First, create an Upstash Redis through [the Upstash console](https://console.upstash.com/redis) and put its REST URL and token in a `.dev.vars` file in this directory:

```
UPSTASH_REDIS_REST_URL="****"
UPSTASH_REDIS_REST_TOKEN="****"
```

Then, run the development server:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result. To try the production build in the Workers runtime, run `npm run build` and `npm run preview`.

## Deployment

```bash
npx cf auth login
npx cf deploy --secrets-file .dev.vars
```

The first deployment needs `--secrets-file`, because the Worker requires both secrets. It uploads the values in `.dev.vars` as secrets of the Worker. After that, `npm run deploy` is enough.
