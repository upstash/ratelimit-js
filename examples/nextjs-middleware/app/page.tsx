"use client";
import { useState } from "react";

type Status = { success: boolean; limit: number; remaining: number };

export default function Home() {
  const [status, setStatus] = useState<Status | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const sendRequest = async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api`);
      // handling the case when env variables are not set and
      // the proxy fails
      if (response.status === 500) {
        throw Error(`API responded with ${response.status}!`);
      }

      if (response.status === 429) {
        // the proxy redirected to /api/blocked
        setStatus({ success: false, limit: status?.limit ?? 10, remaining: 0 });
      } else {
        setStatus({
          success: response.headers.get("X-RateLimit-Success") === "true",
          limit: +(response.headers.get("X-RateLimit-Limit") ?? -1),
          remaining: +(response.headers.get("X-RateLimit-Remaining") ?? -1),
        });
      }
      setMessage(`Response: ${await response.text()}`);
    } catch (error) {
      console.error("Error fetching data:", error);
      setStatus(null);
      setMessage("Error fetching data. Make sure that env variables are set as explained in the README file.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto flex max-w-[640px] flex-col gap-6 px-4 py-16">
      <header>
        <h1 className="text-2xl font-semibold">Rate limiting in the Next.js proxy</h1>
        <p className="mt-2 text-neutral-600 dark:text-neutral-400">
          The button calls <code>/api</code>. The proxy (middleware) allows 10 requests per 10 seconds for each IP address.
        </p>
      </header>

      <button
        onClick={sendRequest}
        disabled={loading}
        className="self-start rounded-md bg-[#00C98D] px-4 py-2 font-medium text-neutral-950 hover:bg-[#00b880] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current disabled:opacity-60"
      >
        {loading ? "Sending..." : "Test Rate Limit"}
      </button>

      <dl className="grid grid-cols-3 divide-x divide-neutral-200 rounded-md border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900">
        {Object.entries({
          Status: status ? (status.success ? "Allowed" : "Rate limited") : "-",
          Limit: status?.limit ?? "-",
          Remaining: status?.remaining ?? "-",
        }).map(([key, value]) => (
          <div key={key} className="p-4">
            <dt className="text-sm text-neutral-600 dark:text-neutral-400">{key}</dt>
            <dd className="mt-1 text-lg font-medium">{value}</dd>
          </div>
        ))}
      </dl>

      <p role="status">{message}</p>
    </main>
  );
}
