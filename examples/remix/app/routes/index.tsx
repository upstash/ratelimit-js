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
  // getting the ip can be different depending on your hosting provider
  const ip = request.headers.get("X-Forwarded-For") ?? request.headers.get("x-real-ip");
  const identifier = ip ?? "global";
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
