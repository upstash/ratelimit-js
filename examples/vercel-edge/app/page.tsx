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
      setStatus(await response.json());
      setMessage("");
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
        <h1 className="text-2xl font-semibold">Rate limiting an API on Vercel Edge</h1>
        <p className="mt-2 text-neutral-600 dark:text-neutral-400">
          The button calls <code>/api</code>, an Edge route that allows 10 requests per 10 seconds.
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
