# Vite Example

This example rate limits an API that a [Vite](https://vite.dev) + React app calls. Vite only builds the browser code, so the rate limit runs in a small [Express](https://expressjs.com) server. The Redis token stays on that server. Never put it in a `VITE_` variable, because those end up in the browser bundle.

The API is defined in [`server/index.ts`](./server/index.ts):

```ts
app.get("/api/hello", async (req, res) => {
  const { success, limit, remaining, reset } = await ratelimit.limit(req.ip ?? "anonymous");

  res.set({
    "X-RateLimit-Limit": String(limit),
    "X-RateLimit-Remaining": String(remaining),
    "X-RateLimit-Reset": String(reset),
  });

  if (!success) {
    const retryAfter = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
    res.set("Retry-After", String(retryAfter)).status(429).json({ error: "Too many requests" });
    return;
  }

  // Do the expensive work here
  res.json({ message: "Hello from the server!" });
});
```

[`src/App.tsx`](./src/App.tsx) calls the endpoint, shows the remaining requests, and handles the `429` response by telling the user when to try again.

The identifier is the IP address of the client. If you deploy behind a proxy or load balancer, set `TRUST_PROXY` to the number of proxies in front of the server, otherwise all clients share the address of the proxy. If your users are logged in, use the user id instead. See [our documentation](https://upstash.com/docs/redis/sdks/ratelimit-ts/overview) for more information.

# Run locally

To run the example in your local environment, create an Upstash Redis in the [Upstash Console](https://console.upstash.com/redis), copy `.env.example` to `.env` and set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. Node.js 22.18 or newer is required. Then run

```bash
npm install
npm run dev
```

to start the Vite dev server and the API. Vite forwards `/api` requests to the API on port 3001. Then visit http://localhost:5173/.

# Run in production

`npm run build` type checks the project and builds the app into `dist`. `npm start` then serves both the built app and the API on http://localhost:3001/. Set `PORT` to use another port.
