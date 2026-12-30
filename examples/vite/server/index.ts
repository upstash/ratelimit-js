import { existsSync } from "node:fs";
import path from "node:path";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import express, { type NextFunction, type Request, type Response } from "express";

const url = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;
if (!url || !token) {
  console.error("Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in .env (see .env.example).");
  process.exit(1);
}

// Allow 5 requests per 10 seconds for each IP address
const ratelimit = new Ratelimit({
  redis: new Redis({ url, token }),
  limiter: Ratelimit.slidingWindow(5, "10 s"),
  prefix: "@upstash/ratelimit/vite",
});

const app = express();

// Behind a proxy, req.ip is the address of the proxy unless Express trusts it.
// Leave this unset when Node is exposed directly, or any client could pick its
// own IP with an X-Forwarded-For header.
if (process.env.TRUST_PROXY) {
  app.set("trust proxy", Number(process.env.TRUST_PROXY));
}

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

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});

// After `npm run build`, this server also serves the built Vite app
const dist = path.join(import.meta.dirname, "../dist");
if (existsSync(dist)) {
  app.use(express.static(dist));
}

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(error);
  res.status(500).json({ error: "Internal server error" });
});

const port = Number(process.env.PORT ?? 3001);
const server = app.listen(port, (error) => {
  if (error) throw error;
  console.log(`API listening on http://localhost:${port}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => server.close());
}
