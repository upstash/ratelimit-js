# Using deny list by enabling protection

To use the deny list, simply set the `enableProtection` parameter to true when
initializing the ratelimiter.

```tsx
const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(10, "10 s"),
  prefix: "@upstash/ratelimit",
  analytics: true,
  enableProtection: true
});
```

When this parameter is enabled, the ratelimiter will check the identifier and
other parameters against a deny list managed through [Ratelimit Dashboard](https://console.upstash.com/ratelimit).

When analytics is set to true, requests blocked with the deny list are
logged under Denied and shown in the dashboard.

In addition to passing an identifier, you can pass IP address, user agent
and country in the `limit` method. If any of these values is in the deny
list, the request will be denied.

```tsx
const { success, limit, remaining, pending, reason } = await ratelimit.limit(
  identifier, {
    ip: ipAddress,
    userAgent: userAgent,
    country: country
  }
);
```

The `reason` field tells whether a request passed with a timeout or was rejected
by the cache or the deny list.

# Running the example locally

To run the example, create a Redis database in the
[Upstash Console](https://console.upstash.com/redis) and save its REST URL and token to
a `.env.local` file in this directory:

```
UPSTASH_REDIS_REST_URL="****"
UPSTASH_REDIS_REST_TOKEN="****"
```

Then run `npm install` and `npm run dev`.
