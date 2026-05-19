"use client";

import { useState, useRef, useCallback } from "react";
import { useSecureSession } from "@/app/hooks/useSecureSession";
import PageHeader from "@/app/components/PageHeader";

const CONVERSION_TYPES = [
  { value: "1", label: "Journal XML" },
  { value: "2", label: "Purchase Sales XML" },
];

const TEMPLATES: Record<string, { file: string; label: string }> = {
  "1": { file: "/journal_template.xlsx",            label: "Journal Template" },
  "2": { file: "/invoice_importing_template.xlsx",   label: "Purchase Sales Template" },
};

// ── local UI helpers ──────────────────────────────────────────────────────────

function FField({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-semibold text-gray-700">
        {label}
        {required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
    </div>
  );
}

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

  const pickFile = useCallback(
    (f: File | null | undefined) => { if (f) onFile(f); },
    [onFile]
  );

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      if (!disabled) pickFile(e.dataTransfer.files[0]);
    },
    [disabled, pickFile]
  );

  function formatBytes(bytes: number) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); if (!disabled) setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      onClick={() => !disabled && inputRef.current?.click()}
      className={`
        relative flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed
        px-6 py-8 cursor-pointer transition-all select-none
        ${disabled ? "opacity-50 cursor-not-allowed" : "hover:border-blue-400 hover:bg-blue-50/40"}
        ${dragging ? "border-blue-500 bg-blue-50" : "border-gray-300 bg-gray-50"}
        ${file && !dragging ? "border-emerald-400 bg-emerald-50/30" : ""}
      `}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls,.xlsm"
        className="hidden"
        disabled={disabled}
        onChange={(e) => pickFile(e.target.files?.[0])}
      />
      {file ? (
        <>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
            </svg>
          </div>
          <div className="text-center">
            <p className="text-sm font-semibold text-gray-800 truncate max-w-xs">{file.name}</p>
            <p className="text-xs text-gray-400 mt-0.5">{formatBytes(file.size)}</p>
          </div>
          {!disabled && <p className="text-xs text-gray-400">Click to change file</p>}
        </>
      ) : (
        <>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-100 text-blue-500">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="16 16 12 12 8 16" />
              <line x1="12" y1="12" x2="12" y2="21" />
              <path d="M20.39 18.39A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.3" />
            </svg>
          </div>
          <div className="text-center">
            <p className="text-sm font-semibold text-gray-700">Drop your Excel file here</p>
            <p className="text-xs text-gray-400 mt-0.5">
              or <span className="text-blue-500 underline underline-offset-2">browse</span>
              {" · .xlsx / .xls / .xlsm"}
            </p>
          </div>
        </>
      )}
    </div>
  );
}

function StatusBanner({
  status,
}: {
  status: { ok: boolean; message: string } | null;
}) {
  if (!status) return null;
  return (
    <div
      className={`rounded-lg px-4 py-3 text-sm font-medium border ${
        status.ok
          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
          : "bg-red-50 text-red-700 border-red-200"
      }`}
    >
      {status.message}
    </div>
  );
}

// ── page ──────────────────────────────────────────────────────────────────────

export default function XmlConverterPage() {
  useSecureSession();
  const [type, setType] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(
    null
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus(null);

    if (!type) {
      setStatus({ ok: false, message: "Please select a conversion type." });
      return;
    }
    if (!file) {
      setStatus({ ok: false, message: "Please select an Excel file." });
      return;
    }

    setLoading(true);
    try {
      const form = new FormData();
      form.append("file", file);

      const res = await fetch(`/api/gst/convert-to-xml?type=${encodeURIComponent(type)}`, {
        method: "POST",
        body: form,
      });

      if (!res.ok) {
        const errText = await res.text();
        let msg = `Error: HTTP ${res.status}`;
        try {
          msg = (JSON.parse(errText) as { error?: string }).error ?? msg;
        } catch {
          // leave default msg
        }
        setStatus({ ok: false, message: msg });
        return;
      }

      const contentType = res.headers.get("content-type") ?? "";
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;

      const baseName = file.name.replace(/\.[^.]+$/, "");
      const isXml = contentType.includes("xml");
      a.download = isXml ? `${baseName}.xml` : `${baseName}_error.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setStatus({
        ok: isXml,
        message: isXml
          ? "XML file downloaded successfully."
          : "Conversion failed — error file downloaded.",
      });
    } catch (err: unknown) {
      setStatus({
        ok: false,
        message: err instanceof Error ? err.message : "Request failed.",
      });
    } finally {
      setLoading(false);
    }
  }

  function handleReset() {
    setType("");
    setFile(null);
    setStatus(null);
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader category="GST" title="Excel to XML Converter" />

      <main className="max-w-2xl mx-auto px-4 py-10">
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          {/* Card header */}
          <div className="px-8 pt-6 pb-4 border-b border-gray-100 flex items-start justify-between gap-4">
            <p className="text-sm text-gray-500">
              Upload an Excel file and choose the conversion type to download the
              corresponding XML.
            </p>
            {type && TEMPLATES[type] && (
              <a
                href={TEMPLATES[type].file}
                download={TEMPLATES[type].file.replace("/", "")}
                className="inline-flex items-center gap-1.5 shrink-0 px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 hover:border-amber-400 transition-colors"
              >
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-amber-500" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1M16 12l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                {TEMPLATES[type].label}
              </a>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-6 px-8 py-6">
            {/* Type selector */}
            <FField label="Conversion Type" required>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                <option value="">— Select type —</option>
                {CONVERSION_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </FField>

            {/* File picker */}
            <FField label="Excel File" required>
              <FileDropZone
                file={file}
                onFile={(f) => { setFile(f); setStatus(null); }}
                disabled={loading}
              />
            </FField>

            {/* Status banner */}
            <StatusBanner status={status} />

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={handleReset}
                disabled={loading}
                className="px-4 py-2 text-sm rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                Reset
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-6 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
              >
                {loading && (
                  <svg
                    className="animate-spin w-4 h-4"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8v8H4z"
                    />
                  </svg>
                )}
                {loading ? "Converting…" : "Convert & Download"}
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
