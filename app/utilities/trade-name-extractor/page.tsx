"use client";

import { useState, useRef, useCallback } from "react";
import { useSecureSession } from "@/app/hooks/useSecureSession";
import PageHeader from "@/app/components/PageHeader";

// ── Types ─────────────────────────────────────────────────────────────────────

type Phase = "idle" | "processing" | "done" | "error";

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const ACCEPTED = [".xlsx", ".xls", ".xlsm"];
const MAX_SIZE = 15 * 1024 * 1024;

// ── Sub-components ────────────────────────────────────────────────────────────

function FileDropZone({
  file,
  onFile,
  disabled,
}: {
  file: File | null;
  onFile: (f: File) => void;
  disabled: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const pickFile = (f: File | null | undefined) => {
    if (!f) return;
    onFile(f);
  };

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      if (disabled) return;
      pickFile(e.dataTransfer.files[0]);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [disabled]
  );

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      onClick={() => !disabled && inputRef.current?.click()}
      className={`
        relative flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed
        px-6 py-10 cursor-pointer transition-all select-none
        ${disabled ? "opacity-50 cursor-not-allowed" : "hover:border-blue-400 hover:bg-blue-50/40"}
        ${dragging ? "border-blue-500 bg-blue-50" : "border-gray-300 bg-gray-50"}
        ${file ? "border-emerald-400 bg-emerald-50/30" : ""}
      `}
    >
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED.join(",")}
        className="hidden"
        disabled={disabled}
        onChange={(e) => pickFile(e.target.files?.[0])}
      />

      {file ? (
        <>
          {/* File icon */}
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
              <polyline points="10 9 9 9 8 9" />
            </svg>
          </div>
          <div className="text-center">
            <p className="text-sm font-semibold text-gray-800 truncate max-w-xs">{file.name}</p>
            <p className="text-xs text-gray-400 mt-0.5">{formatBytes(file.size)}</p>
          </div>
          {!disabled && (
            <p className="text-xs text-gray-400">Click to change file</p>
          )}
        </>
      ) : (
        <>
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-100 text-blue-500">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="16 16 12 12 8 16" />
              <line x1="12" y1="12" x2="12" y2="21" />
              <path d="M20.39 18.39A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.3" />
            </svg>
          </div>
          <div className="text-center">
            <p className="text-sm font-semibold text-gray-700">
              Drop your Excel file here
            </p>
            <p className="text-xs text-gray-400 mt-0.5">
              or <span className="text-blue-500 underline underline-offset-2">browse</span> · .xlsx / .xls · max 15 MB
            </p>
          </div>
        </>
      )}
    </div>
  );
}

function StatusCard({ phase, message }: { phase: Phase; message: string }) {
  if (phase === "idle") return null;

  const config: Record<Exclude<Phase, "idle">, { bg: string; border: string; icon: React.ReactNode; textColor: string }> = {
    processing: {
      bg: "bg-blue-50",
      border: "border-blue-200",
      textColor: "text-blue-700",
      icon: (
        <svg className="h-4 w-4 animate-spin shrink-0" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
        </svg>
      ),
    },
    done: {
      bg: "bg-emerald-50",
      border: "border-emerald-200",
      textColor: "text-emerald-700",
      icon: (
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
        </svg>
      ),
    },
    error: {
      bg: "bg-red-50",
      border: "border-red-200",
      textColor: "text-red-700",
      icon: (
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="8" x2="12" y2="12" />
          <line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
      ),
    },
  };

  const c = config[phase];
  return (
    <div className={`flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm font-medium ${c.bg} ${c.border} ${c.textColor}`}>
      {c.icon}
      <span>{message}</span>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function TradeNameExtractorPage() {
  useSecureSession();
  const [file, setFile] = useState<File | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [statusMessage, setStatusMessage] = useState("");
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

  const isProcessing = phase === "processing";

  function resetState() {
    setFile(null);
    setPhase("idle");
    setStatusMessage("");
    setDownloadUrl(null);
  }

  function handleFile(f: File) {
    if (f.size > MAX_SIZE) {
      setPhase("error");
      setStatusMessage("File exceeds the 15 MB size limit. Please choose a smaller file.");
      setFile(null);
      return;
    }
    setFile(f);
    setPhase("idle");
    setStatusMessage("");
    setDownloadUrl(null);
  }

  async function handleProcess() {
    if (!file) {
      setPhase("error");
      setStatusMessage("Please select a GST Excel file before processing.");
      return;
    }

    setPhase("processing");
    setStatusMessage("Uploading and processing your file, please wait…");
    setDownloadUrl(null);

    try {
      const form = new FormData();
      form.append("file", file);

      const res = await fetch("/api/gst/extract-trade-names", {
        method: "POST",
        body: form,
      });

      const json = await res.json().catch(() => null);

      if (!res.ok) {
        const errMsg =
          (json as { error?: string } | null)?.error ??
          `Server error ${res.status}`;
        setPhase("error");
        setStatusMessage(errMsg);
        return;
      }

      const url = (json as { url?: string } | null)?.url;
      if (!url) {
        setPhase("error");
        setStatusMessage("Processing succeeded but no download URL was returned.");
        return;
      }

      setDownloadUrl(url);
      setPhase("done");
      setStatusMessage("Processing complete. Your file is ready to download.");
      setFile(null);
    } catch (err: unknown) {
      setPhase("error");
      setStatusMessage(
        err instanceof Error ? err.message : "An unexpected error occurred. Please try again."
      );
    }
  }

  function handleDownload() {
    if (!downloadUrl) return;
    const a = document.createElement("a");
    a.href = downloadUrl;
    a.download = "TradeNames_Processed.xlsx";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader category="GST" title="Trade Name Extractor" />

      <main className="max-w-xl mx-auto px-4 py-10">
        {/* Card */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          {/* Card header */}
          <div className="px-6 pt-6 pb-4 border-b border-gray-100 flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-gray-800">Upload GST Excel</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Upload a GST Excel file to extract trade names. The processed file
                will be made available for download.
              </p>
            </div>
            <a
              href="/gst_trade_name_template.xlsx"
              download="gst_trade_name_template.xlsx"
              className="inline-flex items-center gap-1.5 shrink-0 px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 hover:border-amber-400 transition-colors"
            >
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-amber-500" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1M16 12l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              Template
            </a>
          </div>

          {/* Card body */}
          <div className="px-6 py-6 space-y-5">
            {/* Drop zone */}
            <FileDropZone
              file={file}
              onFile={handleFile}
              disabled={isProcessing}
            />

            {/* Status */}
            <StatusCard phase={phase} message={statusMessage} />

            {/* Actions */}
            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={resetState}
                disabled={isProcessing}
                className="px-4 py-2 text-sm rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Reset
              </button>

              <div className="flex items-center gap-2">
                {phase === "done" && downloadUrl && (
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="inline-flex items-center gap-2 px-5 py-2 bg-emerald-600 text-white text-sm font-semibold rounded-lg hover:bg-emerald-700 transition-colors"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1M16 12l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    Download
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleProcess}
                  disabled={isProcessing || !file}
                  className="inline-flex items-center gap-2 px-5 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  {isProcessing ? (
                    <>
                      <svg className="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                      </svg>
                      Processing…
                    </>
                  ) : (
                    <>
                      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="3" />
                        <path d="M19.07 4.93a10 10 0 0 1 0 14.14M4.93 4.93a10 10 0 0 0 0 14.14" />
                      </svg>
                      Process File
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Info note */}
        <p className="mt-4 text-center text-xs text-gray-400">
          Supported formats: .xlsx · .xls · .xlsm &nbsp;·&nbsp; Max size: 15 MB
        </p>
      </main>
    </div>
  );
}
