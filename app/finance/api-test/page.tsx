"use client";

import { useState, useRef, useCallback } from "react";
import { decrypt } from "@/app/lib/crypto";
import PageHeader from "@/app/components/PageHeader";

interface LogEntry {
  time: string;
  level: "info" | "success" | "error" | "warn";
  message: string;
  data?: unknown;
}

// ── shared log helpers ──────────────────────────────────────────────────────

function useLog() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const addLog = useCallback((level: LogEntry["level"], message: string, data?: unknown) => {
    const time = new Date().toLocaleTimeString("en-IN", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3 });
    setLogs((prev) => [...prev, { time, level, message, data }]);
  }, []);
  const clearLogs = useCallback(() => setLogs([]), []);
  return { logs, addLog, clearLogs };
}

const levelColors: Record<LogEntry["level"], string> = {
  info:    "text-slate-600",
  success: "text-emerald-700 font-semibold",
  error:   "text-red-600 font-semibold",
  warn:    "text-amber-600 font-semibold",
};
const levelBg: Record<LogEntry["level"], string> = {
  info:    "",
  success: "bg-emerald-50",
  error:   "bg-red-50",
  warn:    "bg-amber-50",
};

function LogPanel({ logs }: { logs: LogEntry[] }) {
  if (!logs.length) return null;
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-4 py-2.5 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
        <span className="text-xs font-bold text-slate-500 uppercase tracking-wide">Output Log</span>
        <span className="text-[10px] text-slate-400">{logs.length} entries</span>
      </div>
      <div className="divide-y divide-slate-50 font-mono text-[11px]">
        {logs.map((entry, i) => (
          <div key={i} className={`px-4 py-1.5 flex gap-3 items-start ${levelBg[entry.level]}`}>
            <span className="text-slate-400 shrink-0 pt-px">{entry.time}</span>
            <span className={`shrink-0 w-12 uppercase text-[10px] pt-px ${levelColors[entry.level]}`}>{entry.level}</span>
            <div className="flex-1 min-w-0">
              <span className={levelColors[entry.level]}>{entry.message}</span>
              {entry.data !== undefined && (
                <pre className="mt-1 text-[10px] text-slate-500 whitespace-pre-wrap break-all bg-slate-50 rounded p-2 border border-slate-100">
                  {JSON.stringify(entry.data, null, 2)}
                </pre>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Panel 1: extract-bank-statement ────────────────────────────────────────

function ExtractBankStatementPanel() {
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [running, setRunning] = useState(false);
  const { logs, addLog, clearLogs } = useLog();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const run = async () => {
    if (!pdfFile) { addLog("error", "No PDF file selected"); return; }
    setRunning(true);
    clearLogs();

    // ── Step 1: File info ──────────────────────────────────────────
    addLog("info", `File selected: ${pdfFile.name} (${(pdfFile.size / 1024).toFixed(1)} KB, type: ${pdfFile.type || "unknown"})`);
    addLog("info", `Password: ${password ? `"${password}" (${password.length} chars)` : "(none)"}`);

    // ── Step 2: Build FormData ─────────────────────────────────────
    addLog("info", "Building FormData...");
    const fd = new FormData();
    fd.append("file", pdfFile);
    if (password.trim()) fd.append("password", password.trim());
    addLog("info", `FormData fields: ${[...fd.keys()].join(", ")}`);

    // ── Step 3: Send request ───────────────────────────────────────
    addLog("info", "POST /api/finance/extract-bank-statement ...");
    const t0 = performance.now();
    let res: Response;
    try {
      res = await fetch("/api/finance/extract-bank-statement", { method: "POST", body: fd });
    } catch (err) {
      addLog("error", `Network error: ${err instanceof Error ? err.message : String(err)}`);
      setRunning(false);
      return;
    }
    const elapsed = (performance.now() - t0).toFixed(0);

    // ── Step 4: Check HTTP status ──────────────────────────────────
    addLog(res.ok ? "success" : "error", `HTTP ${res.status} ${res.statusText} (${elapsed}ms)`);
    addLog("info", `Response headers: Content-Type=${res.headers.get("content-type") ?? "(none)"}`);

    // ── Step 5: Read body ──────────────────────────────────────────
    const rawText = await res.text();
    addLog("info", `Raw body (${rawText.length} chars): ${rawText.slice(0, 500)}${rawText.length > 500 ? "…" : ""}`);

    // ── Step 6: Decrypt + Parse JSON ──────────────────────────────
    let json: unknown = null;
    try {
      const jsonText = res.headers.get("content-type")?.includes("text/plain")
        ? await decrypt(rawText)
        : rawText;
      json = JSON.parse(jsonText);
      addLog("success", "JSON parsed OK", json);
    } catch {
      addLog("error", "Body is not valid JSON — cannot parse response");
      setRunning(false);
      return;
    }

    // ── Step 7: Analyse response fields ───────────────────────────
    if (!res.ok) {
      addLog("error", "Request failed. Full error object:", json);
      setRunning(false);
      return;
    }

    const obj = json as Record<string, unknown>;
    addLog("success", "Response fields:");
    addLog("info", `  account_no      : ${obj.account_no ?? "—"}`);
    addLog("info", `  statement_from  : ${obj.statement_from ?? "—"}`);
    addLog("info", `  statement_to    : ${obj.statement_to ?? "—"}`);
    addLog("info", `  opening_balance : ${obj.opening_balance ?? "—"}`);
    addLog("info", `  closing_balance : ${obj.closing_balance ?? "—"}`);

    const unexpected = Object.keys(obj).filter(
      (k) => !["account_no", "statement_from", "statement_to", "opening_balance", "closing_balance"].includes(k)
    );
    if (unexpected.length) {
      addLog("warn", `Extra fields in response: ${unexpected.join(", ")}`, Object.fromEntries(unexpected.map((k) => [k, obj[k]])));
    }

    addLog("success", "✓ Done");
    setRunning(false);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
      <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">
        POST /api/finance/extract-bank-statement
      </p>
      <div>
        <label className="block text-[11px] font-semibold text-slate-600 mb-1">PDF File *</label>
        <div
          onClick={() => fileInputRef.current?.click()}
          className={`flex items-center justify-between cursor-pointer rounded-lg border px-3 py-2 transition
            ${pdfFile ? "border-emerald-300 bg-emerald-50" : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/30"}`}
        >
          <input ref={fileInputRef} type="file" accept=".pdf,.PDF" className="hidden"
            onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)} />
          <span className={`text-xs ${pdfFile ? "text-emerald-700 font-medium" : "text-slate-400"}`}>
            {pdfFile ? `${pdfFile.name} (${(pdfFile.size / 1024).toFixed(1)} KB)` : "Click to select PDF…"}
          </span>
          {pdfFile && (
            <button onClick={(e) => { e.stopPropagation(); setPdfFile(null); }}
              className="text-slate-400 hover:text-red-500 transition text-xs ml-2">✕</button>
          )}
        </div>
      </div>
      <div>
        <label className="block text-[11px] font-semibold text-slate-600 mb-1">PDF Password (optional)</label>
        <input type="text" value={password} onChange={(e) => setPassword(e.target.value)}
          placeholder="Leave blank if not password-protected"
          className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400" />
      </div>
      <div className="flex gap-2">
        <button onClick={run} disabled={running || !pdfFile}
          className="flex items-center gap-2 px-5 py-2 rounded-lg text-xs font-bold text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 disabled:cursor-not-allowed transition">
          {running && <span className="animate-spin rounded-full h-3 w-3 border-b-2 border-white" />}
          {running ? "Running…" : "Run Test"}
        </button>
        <button onClick={clearLogs} disabled={running}
          className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-500 bg-slate-100 hover:bg-slate-200 transition">
          Clear
        </button>
      </div>
      <LogPanel logs={logs} />
    </div>
  );
}

// ── Panel 2: extract-pdf-page-aspdf ────────────────────────────────────────

function ExtractPdfPagePanel() {
  const [bucketName, setBucketName] = useState("bank-statements");
  const [filePath, setFilePath] = useState("");
  const [pageNo, setPageNo] = useState("1");
  const [running, setRunning] = useState(false);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const { logs, addLog, clearLogs } = useLog();

  const run = async () => {
    if (!filePath.trim()) { addLog("error", "file_path is required"); return; }
    if (pdfBlobUrl) { URL.revokeObjectURL(pdfBlobUrl); setPdfBlobUrl(null); }
    setRunning(true);
    clearLogs();

    const body = { bucket_name: bucketName.trim(), file_path: filePath.trim(), page_no: parseInt(pageNo) || 1 };
    addLog("info", "Request body:", body);

    const t0 = performance.now();
    let res: Response;
    try {
      addLog("info", "POST /api/finance/extract-pdf-page-aspdf ...");
      res = await fetch("/api/finance/extract-pdf-page-aspdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch (err) {
      addLog("error", `Network error: ${err instanceof Error ? err.message : String(err)}`);
      setRunning(false);
      return;
    }
    const elapsed = (performance.now() - t0).toFixed(0);
    const ct = res.headers.get("content-type") ?? "(none)";
    addLog(res.ok ? "success" : "error", `HTTP ${res.status} ${res.statusText} (${elapsed}ms) — Content-Type: ${ct}`);

    if (ct.includes("application/pdf") || ct.includes("octet-stream")) {
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setPdfBlobUrl(url);
      addLog("success", `PDF blob received (${(blob.size / 1024).toFixed(1)} KB) — rendered below`);
    } else {
      const text = await res.text();
      addLog("info", `Raw body (${text.length} chars): ${text.slice(0, 800)}${text.length > 800 ? "…" : ""}`);
      let json: unknown;
      try {
        const ct2 = res.headers.get("content-type") ?? "";
        const jsonText = ct2.includes("text/plain") ? await decrypt(text) : text;
        json = JSON.parse(jsonText);
        addLog(res.ok ? "success" : "error", "JSON response:", json);
        // If server returned a signed URL
        const url = (json as any)?.url || (json as any)?.signedUrl || (Array.isArray(json) && (json as any)[0]?.signedUrl);
        if (url) {
          setPdfBlobUrl(url);
          addLog("success", `Signed URL found — rendered below`);
        }
      } catch {
        addLog("warn", "Body is not valid JSON");
      }
    }
    setRunning(false);
  };

  return (
    <div className="bg-slate-100 flex flex-col">
      <div className="bg-amber-50 border-b border-amber-200 px-6 py-3">
        <h2 className="text-sm font-bold text-amber-800">extract-pdf-page-aspdf</h2>
        <p className="text-xs text-amber-600 mt-0.5">POST /api/finance/extract-pdf-page-aspdf → dev-api.ksvca.com</p>
      </div>
      <main className="flex-1 overflow-auto p-6">
        <div className="max-w-3xl mx-auto flex flex-col gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Request Parameters</p>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">bucket_name</label>
                <input type="text" value={bucketName} onChange={(e) => setBucketName(e.target.value)}
                  placeholder="bank-statements"
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">page_no</label>
                <input type="number" value={pageNo} onChange={(e) => setPageNo(e.target.value)} min={1}
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400" />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">file_path *</label>
              <input type="text" value={filePath} onChange={(e) => setFilePath(e.target.value)}
                placeholder="e.g. stmts/123/456/statement.pdf"
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400" />
              <p className="text-[10px] text-slate-400 mt-1">Paste the input_pdf_path value from a stmt_conversion_error record.</p>
            </div>
            <div className="flex gap-2">
              <button onClick={run} disabled={running || !filePath.trim()}
                className="flex items-center gap-2 px-5 py-2 rounded-lg text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed transition">
                {running && <span className="animate-spin rounded-full h-3 w-3 border-b-2 border-white" />}
                {running ? "Running…" : "Run Test"}
              </button>
              <button onClick={() => { clearLogs(); if (pdfBlobUrl) { URL.revokeObjectURL(pdfBlobUrl); setPdfBlobUrl(null); } }}
                disabled={running}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-500 bg-slate-100 hover:bg-slate-200 transition">
                Clear
              </button>
            </div>
          </div>
          <LogPanel logs={logs} />
          {pdfBlobUrl && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wide">PDF Preview</span>
                <a href={pdfBlobUrl} target="_blank" rel="noopener noreferrer"
                  className="text-[11px] text-indigo-500 hover:underline">Open in new tab</a>
              </div>
              <iframe src={pdfBlobUrl} className="w-full h-[600px] border-0" title="PDF page preview" />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

// ── Main page ───────────────────────────────────────────────────────────────

export default function StmtApiTestPage() {
  const [activePanel, setActivePanel] = useState<"extract" | "pdf-page">("pdf-page");
  return (
    <div className="h-full bg-slate-100 flex flex-col">
      <PageHeader category="Finance" title="API Test" />
      <div className="flex gap-1 px-6 pt-3 bg-white border-b border-slate-200">
        <button onClick={() => setActivePanel("extract")}
          className={`px-4 py-2 text-xs font-semibold rounded-t-lg transition ${activePanel === "extract" ? "bg-indigo-50 text-indigo-700 border-b-2 border-indigo-500" : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"}`}>
          extract-bank-statement
        </button>
        <button onClick={() => setActivePanel("pdf-page")}
          className={`px-4 py-2 text-xs font-semibold rounded-t-lg transition ${activePanel === "pdf-page" ? "bg-amber-50 text-amber-700 border-b-2 border-amber-500" : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"}`}>
          extract-pdf-page-aspdf
        </button>
      </div>
      <div className="flex-1 overflow-auto">
        {activePanel === "extract" ? <ExtractBankStatementPanelPage /> : <ExtractPdfPagePanel />}
      </div>
    </div>
  );
}

function ExtractBankStatementPanelPage() {
  return (
    <div className="p-6">
      <div className="max-w-3xl mx-auto">
        <ExtractBankStatementPanel />
      </div>
    </div>
  );
}
