# @upstash/ratelimit in React Router (Remix)

This example shows how to use `@upstash/ratelimit` in a [React Router](https://reactrouter.com) app. React Router's framework mode is the successor of Remix v2: loaders, actions and file layout are the same. If you are still on Remix v2, follow the [upgrade guide](https://reactrouter.com/upgrading/remix).

## Getting Started

Create a database on [Upstash](https://console.upstash.com/redis?new=true) and copy `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` from the database settings to a `.env` file (see `.env.example`). Then run:

```bash
npm install
npm run dev
```

Open http://localhost:5173 and refresh the page more than 10 times within a minute to see the limit kick in. `npm run build` and `npm start` run the production server on port 3000.

The rate limit is in the `loader` of [`app/routes/index.tsx`](./app/routes/index.tsx):

```tsx
import { data } from "react-router";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import type { Route } from "./+types/index";

const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.fixedWindow(10, "60 s"),
  analytics: true,
});

export const meta: Route.MetaFunction = () => [{ title: "@upstash/ratelimit in React Router" }];

export const loader = async ({ request }: Route.LoaderArgs) => {
  // Getting the ip depends on your hosting provider. Vercel overwrites these headers, so clients
  // can't fake them. On other hosts, use a header that your proxy sets: a client that can send its
  // own value gets a new limit with every request.
  const ip = request.headers.get("X-Forwarded-For") ?? request.headers.get("x-real-ip");
  // Requests without an ip, like in local development, share one limit
  const identifier = ip ?? "global";
  // On serverless hosts, also pass `pending` to waitUntil so that the analytics are sent
  const { success, limit, remaining, reset } = await ratelimit.limit(identifier);
  return data(
    {
      success,
      limit,
      remaining,
      reset,
      identifier,
    },
    {
      status: success ? 200 : 429,
      headers: {
        "X-RateLimit-Limit": limit.toString(),
        "X-RateLimit-Remaining": remaining.toString(),
        "X-RateLimit-Reset": reset.toString(),
      },
    },
  );
};

// send the loader's headers with the page as well
export const headers: Route.HeadersFunction = ({ loaderHeaders }) => loaderHeaders;

export default function Index({ loaderData }: Route.ComponentProps) {
  return (
    <main>
      <h1>Welcome to @upstash/ratelimit in React Router</h1>
      <p>
        {loaderData.success
          ? "The loader allows 10 visits per minute. Refresh the page to use them up."
          : "Too many requests. Wait for the next minute and refresh the page."}
      </p>
      <pre>
        <code>{JSON.stringify(loaderData, null, 2)}</code>
      </pre>
    </main>
  );
}
```
