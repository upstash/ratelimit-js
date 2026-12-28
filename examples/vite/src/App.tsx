import { useState } from "react";

type Result = { message: string; limit: string | null; remaining: string | null };

export default function App() {
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);

  async function sendRequest() {
    setLoading(true);
    try {
      const res = await fetch("/api/hello");
      const limits = {
        limit: res.headers.get("X-RateLimit-Limit"),
        remaining: res.headers.get("X-RateLimit-Remaining"),
      };

      if (res.status === 429) {
        const seconds = res.headers.get("Retry-After");
        setResult({ message: `Too many requests. Try again in about ${seconds} seconds.`, ...limits });
        return;
      }
      if (!res.ok) throw new Error(`The API responded with ${res.status}`);

      const { message } = (await res.json()) as { message: string };
      setResult({ message, ...limits });
    } catch (error) {
      console.error(error);
      setResult({ message: "The request failed. Is the API server running?", limit: null, remaining: null });
    } finally {
      setLoading(false);
    }
  }

  return (
    <main>
      <h1>Vite + Upstash Ratelimit</h1>
      <p>
        The button calls <code>/api/hello</code>, which allows 5 requests per 10 seconds for each IP address.
      </p>
      <button onClick={sendRequest} disabled={loading}>
        {loading ? "Sending..." : "Send a request"}
      </button>
      <dl>
        <div>
          <dt>Limit</dt>
          <dd>{result?.limit ?? "-"}</dd>
        </div>
        <div>
          <dt>Remaining</dt>
          <dd>{result?.remaining ?? "-"}</dd>
        </div>
      </dl>
      <p role="status">{result?.message}</p>
    </main>
  );
}
