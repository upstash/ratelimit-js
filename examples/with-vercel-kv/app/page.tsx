import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { headers } from "next/headers";

const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.fixedWindow(10, "30s"),
});

export default async function Home() {
  // Vercel overwrites this header, so clients can't fake their ip. On other hosts,
  // use the header that your proxy sets. Requests without an ip share one limit.
  const ip = (await headers()).get("x-forwarded-for");
  const { success, limit, reset, remaining } = await ratelimit.limit(
    ip ?? "anonymous011"
  );

  return (
    <main className="mx-auto flex max-w-[640px] flex-col gap-6 px-4 py-16">
      <header>
        <h1 className="text-2xl font-semibold">
          {success
            ? "@upstash/ratelimit + Upstash Redis"
            : "You have reached the limit, please come back later"}
        </h1>
        <p className="mt-2 text-neutral-600 dark:text-neutral-400">
          This page allows {limit} visits per 30 seconds for each IP address.
          Refresh it to use them up.
        </p>
      </header>

      <dl className="grid grid-cols-2 rounded-md border border-neutral-200 bg-white sm:grid-cols-4 dark:border-neutral-800 dark:bg-neutral-900">
        {Object.entries({
          Success: success.toString(),
          Limit: limit,
          Remaining: remaining,
          Reset: new Date(reset).toUTCString(),
        }).map(([key, value]) => (
          <div key={key} className="p-4">
            <dt className="text-sm text-neutral-600 dark:text-neutral-400">{key}</dt>
            <dd className="mt-1 font-medium">{value}</dd>
          </div>
        ))}
      </dl>

      <a
        href="https://github.com/upstash/ratelimit-js/tree/main/examples/with-vercel-kv"
        className="self-start underline underline-offset-4"
      >
        Source on GitHub
      </a>
    </main>
  );
}
