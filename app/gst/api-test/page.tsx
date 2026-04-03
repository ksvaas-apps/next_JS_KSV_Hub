"use client";

import { useState, useRef } from "react";
import PageHeader from "@/app/components/PageHeader";

export default function GstDetailsTestPage() {
  // — GST Details state
  const [gstNumber, setGstNumber] = useState("");
  const [loading, setLoading]     = useState(false);
  const [result, setResult]       = useState<unknown>(null);
  const [error, setError]         = useState<string | null>(null);

  // — File Hash state
  const [hashFile, setHashFile]     = useState<File | null>(null);
  const [hashLoading, setHashLoading] = useState(false);
  const [hashResult, setHashResult]   = useState<unknown>(null);
  const [hashError, setHashError]     = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  async function handleFileHash(e: React.FormEvent) {
    e.preventDefault();
    if (!hashFile) return;
    setHashLoading(true);
    setHashResult(null);
    setHashError(null);

    try {
      const form = new FormData();
      form.append("file", hashFile);

      const res = await fetch("/api/ext/file-hash", {
        method: "POST",
        body: form,
      });

      const data = await res.json();
      if (!res.ok) {
        setHashError(data?.error ?? data?.detail ?? `HTTP ${res.status}`);
      } else {
        setHashResult(data);
      }
    } catch (err: unknown) {
      setHashError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setHashLoading(false);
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

        {/* Result — GST Details */}
        {result !== null && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
            <h3 className="text-sm font-semibold text-gray-500 mb-3">Response</h3>
            <pre className="text-xs bg-gray-50 rounded-lg p-4 overflow-auto max-h-[600px] border border-gray-200">
              {JSON.stringify(result, null, 2)}
            </pre>
          </div>
        )}

        {/* ── File Hash ── */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          <h2 className="text-base font-semibold text-gray-700 mb-4">
            Endpoint: <code className="text-indigo-600 text-sm">POST /api/file-hash</code>
          </h2>

          <form onSubmit={handleFileHash} className="space-y-4">
            <div
              className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-gray-300
                         bg-gray-50 px-6 py-8 cursor-pointer hover:border-indigo-400 hover:bg-indigo-50 transition-colors"
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={(e) => setHashFile(e.target.files?.[0] ?? null)}
              />
              {hashFile ? (
                <div className="text-center">
                  <p className="text-sm font-medium text-gray-800">{hashFile.name}</p>
                  <p className="text-xs text-gray-400 mt-1">{(hashFile.size / 1024).toFixed(1)} KB</p>
                </div>
              ) : (
                <div className="text-center">
                  <p className="text-sm text-gray-500">Click to select a file</p>
                  <p className="text-xs text-gray-400 mt-1">Any file type</p>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={hashLoading || !hashFile}
              className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white
                         hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {hashLoading ? "Hashing…" : "Get Hash"}
            </button>
          </form>

          {hashError && (
            <div className="mt-4 rounded-xl bg-red-50 border border-red-200 px-5 py-4 text-sm text-red-700">
              <span className="font-semibold">Error: </span>{hashError}
            </div>
          )}

          {hashResult !== null && (
            <div className="mt-4">
              <h3 className="text-sm font-semibold text-gray-500 mb-3">Response</h3>
              <pre className="text-xs bg-gray-50 rounded-lg p-4 overflow-auto max-h-[400px] border border-gray-200">
                {JSON.stringify(hashResult, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
