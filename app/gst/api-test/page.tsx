"use client";

import { useState } from "react";
import PageHeader from "@/app/components/PageHeader";

export default function GstDetailsTestPage() {
  const [gstNumber, setGstNumber] = useState("");
  const [loading, setLoading]     = useState(false);
  const [result, setResult]       = useState<unknown>(null);
  const [error, setError]         = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setResult(null);
    setError(null);

    try {
      const res = await fetch(`/api/ext/gst-details/${encodeURIComponent(gstNumber.trim())}`, {
        method: "GET",
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data?.error ?? `HTTP ${res.status}`);
      } else {
        setResult(data);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader category="GST" title="API Test — GST Details" showLogos={false} />

      <main className="max-w-2xl mx-auto px-4 py-10 space-y-6">
        {/* Input form */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          <h2 className="text-base font-semibold text-gray-700 mb-4">
            Endpoint: <code className="text-indigo-600 text-sm">GET /api/gst-details/&#123;gstnumber&#125;</code>
          </h2>

          <form onSubmit={handleSubmit} className="flex gap-3">
            <input
              type="text"
              value={gstNumber}
              onChange={(e) => setGstNumber(e.target.value)}
              placeholder="Enter GST Number"
              required
              className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-sm
                         focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
            <button
              type="submit"
              disabled={loading || !gstNumber.trim()}
              className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white
                         hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed
                         transition-colors"
            >
              {loading ? "Fetching…" : "Fetch"}
            </button>
          </form>
        </div>

        {/* Error */}
        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-5 py-4 text-sm text-red-700">
            <span className="font-semibold">Error: </span>{error}
          </div>
        )}

        {/* Result */}
        {result !== null && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
            <h3 className="text-sm font-semibold text-gray-500 mb-3">Response</h3>
            <pre className="text-xs bg-gray-50 rounded-lg p-4 overflow-auto max-h-[600px] border border-gray-200">
              {JSON.stringify(result, null, 2)}
            </pre>
          </div>
        )}
      </main>
    </div>
  );
}
