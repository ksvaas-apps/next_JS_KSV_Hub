"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import PageHeader from "../../components/PageHeader";

// ─── Helpers ──────────────────────────────────────────────────────────────────

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const MONTH_OPTIONS = MONTHS.map((m) => ({ label: m, value: m }));

function getFinYearOptions(): { label: string; value: string }[] {
  const today = new Date();
  const y = today.getFullYear();
  const m = today.getMonth() + 1;
  const startYear = m >= 4 ? y : y - 1;
  return [
    { label: `${startYear}-${String(startYear + 1).slice(-2)}`,     value: `${startYear}-${String(startYear + 1).slice(-2)}` },
    { label: `${startYear - 1}-${String(startYear).slice(-2)}`, value: `${startYear - 1}-${String(startYear).slice(-2)}` },
  ];
}

const FY_OPTIONS = getFinYearOptions();

function sanitizePart(s: string) {
  return String(s || "").trim().replace(/\s+/g, "_").replace(/[^a-zA-Z0-9._-]/g, "");
}

// ─── GraphQL Helper ───────────────────────────────────────────────────────────

async function gql(query: string, variables?: Record<string, unknown>) {
  const res = await fetch("/api/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(json.errors[0]?.message || "GraphQL error");
  return json.data;
}

// ─── Queries & Mutations ──────────────────────────────────────────────────────

/** Clients with GST registrations — reg_type_lov_id=35 is the LOV id for "GST" */
const QUERY_CLIENTS = `
  query gst_recon_clients {
    party_reg_typ_t(
      where: {
        _and: [
          { reg_type_lov_id: { _eq: 35 } }
          { client_t: {
            is_register: { _eq: true }
            active_flag: { _eq: true }
          }}
        ]
      }
      order_by: [{ client_t: { trade_name: asc } }]
    ) {
      reg_no
      client_t {
        client_id
        trade_name
      }
    }
  }
`;

const QUERY_GST_REC = `
  query fetch_gst_rec($where: inv_processing_gst_reconciliation_t_bool_exp = {}) {
    inv_processing_gst_reconciliation_t(where: $where, order_by: [{ month: asc }]) {
      gst_rec_id
      client_id
      gst_no
      month
      financial_year
      bucket_name
      gstr1_path
      gstr1_pdf_path
      gstr2a_path
      gstr2b_path
      gstr3b_path
    }
  }
`;

const MUTATION_INSERT = `
  mutation insert_gst_rec($object: inv_processing_gst_reconciliation_t_insert_input = {}) {
    insert_inv_processing_gst_reconciliation_t_one(object: $object) {
      gst_rec_id
    }
  }
`;

const MUTATION_UPDATE = `
  mutation update_gst_rec($_set: inv_processing_gst_reconciliation_t_set_input = {}, $gst_rec_id: Int!) {
    update_inv_processing_gst_reconciliation_t_by_pk(
      pk_columns: { gst_rec_id: $gst_rec_id }
      _set: $_set
    ) {
      gst_rec_id
    }
  }
`;

// ─── Types ────────────────────────────────────────────────────────────────────

interface ClientOption {
  client_id: number;
  trade_name: string;
  gstn_list: string[];
}

interface GstRecRow {
  gst_rec_id: number;
  client_id: number;
  gst_no: string;
  month: string;
  financial_year: string;
  bucket_name: string | null;
  gstr1_path: string | null;
  gstr1_pdf_path: string | null;
  gstr2a_path: string | null;
  gstr2b_path: string | null;
  gstr3b_path: string | null;
}

type FileKey = "gstr1" | "gstr1_pdf" | "gstr2a" | "gstr2b" | "gstr3b";

interface FileSlot {
  key: FileKey;
  label: string;
  accept: string;
  pathField: keyof GstRecRow;
  description: string;
  icon: string;
}

const FILE_SLOTS: FileSlot[] = [
  { key: "gstr1",     label: "GSTR-1",        accept: ".json",              pathField: "gstr1_path",     description: "JSON file",                icon: "📄" },
  { key: "gstr1_pdf", label: "GSTR-1 PDF",    accept: ".pdf",               pathField: "gstr1_pdf_path", description: "PDF file",                 icon: "📑" },
  { key: "gstr2a",    label: "GSTR-2A",       accept: ".xls,.xlsx,.csv",    pathField: "gstr2a_path",    description: "Excel / CSV file",         icon: "📊" },
  { key: "gstr2b",    label: "GSTR-2B",       accept: ".json",              pathField: "gstr2b_path",    description: "JSON file",                icon: "📄" },
  { key: "gstr3b",    label: "GSTR-3B",       accept: ".pdf",               pathField: "gstr3b_path",    description: "PDF file",                 icon: "📑" },
];

const ACCEPT_EXTS: Record<FileKey, string[]> = {
  gstr1:     [".json"],
  gstr1_pdf: [".pdf"],
  gstr2a:    [".xls", ".xlsx", ".csv"],
  gstr2b:    [".json"],
  gstr3b:    [".pdf"],
};

// ─── Micro-components ─────────────────────────────────────────────────────────

function Spinner({ sm }: { sm?: boolean }) {
  return (
    <div className={`animate-spin rounded-full ${sm ? "h-3.5 w-3.5" : "h-5 w-5"} border-b-2 border-white`} />
  );
}

function FSelect({
  label, value, options, onChange, placeholder, disabled, loading,
}: {
  label: string;
  value: string;
  options: { label: string; value: string | number }[];
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled || loading}
        className="px-2.5 py-1.5 text-xs text-slate-800 border border-slate-200 rounded-lg bg-white
          focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition
          disabled:bg-slate-50 disabled:text-slate-400"
      >
        <option value="">{loading ? "Loading…" : (placeholder ?? `Select ${label}…`)}</option>
        {options.map((o) => (
          <option key={o.value} value={String(o.value)}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

function Toast({ type, msg, onClose }: {
  type: "success" | "error" | "info" | "warning";
  msg: string;
  onClose: () => void;
}) {
  const styles = {
    success: "bg-emerald-50 border-emerald-200 text-emerald-800",
    error:   "bg-red-50 border-red-200 text-red-800",
    info:    "bg-blue-50 border-blue-200 text-blue-800",
    warning: "bg-amber-50 border-amber-200 text-amber-800",
  };
  const icons = { success: "✓", error: "✕", info: "ℹ", warning: "⚠" };
  return (
    <div className={`fixed bottom-4 right-4 z-[9999] flex items-center gap-3 px-4 py-3 rounded-xl
      border shadow-lg text-xs font-medium max-w-sm ${styles[type]}`}>
      <span className="font-bold text-base leading-none">{icons[type]}</span>
      <span className="flex-1">{msg}</span>
      <button onClick={onClose} className="opacity-60 hover:opacity-100 transition ml-2 text-sm">×</button>
    </div>
  );
}

function Badge({ children, color = "slate" }: { children: React.ReactNode; color?: "slate" | "emerald" | "amber" | "red" | "indigo" }) {
  const cls = {
    slate:   "bg-slate-100 text-slate-600 border-slate-200",
    emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
    amber:   "bg-amber-50 text-amber-700 border-amber-200",
    red:     "bg-red-50 text-red-700 border-red-200",
    indigo:  "bg-indigo-50 text-indigo-700 border-indigo-200",
  };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${cls[color]}`}>
      {children}
    </span>
  );
}

// ─── File Drop Zone ────────────────────────────────────────────────────────────

function FileDropZone({
  slot,
  file,
  existingPath,
  onFileChange,
  onDownload,
  uploading,
  uploadDone,
  uploadError,
}: {
  slot: FileSlot;
  file: File | null;
  existingPath: string | null;
  onFileChange: (key: FileKey, f: File | null) => void;
  onDownload: (path: string) => void;
  uploading?: boolean;
  uploadDone?: boolean;
  uploadError?: string | null;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files[0];
    if (!dropped) return;
    const ext = "." + dropped.name.split(".").pop()!.toLowerCase();
    if (!ACCEPT_EXTS[slot.key].includes(ext)) return;
    onFileChange(slot.key, dropped);
  }

  const hasFile = !!file;
  const hasExisting = !!existingPath;

  return (
    <div className={`relative rounded-xl border-2 transition-all
      ${dragging ? "border-indigo-400 bg-indigo-50/50" : hasFile ? "border-indigo-300 bg-indigo-50/30" : "border-dashed border-slate-200 bg-white hover:border-slate-300"}
    `}>
      <input
        ref={inputRef}
        type="file"
        accept={slot.accept}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          onFileChange(slot.key, f);
          e.target.value = "";
        }}
      />

      <div
        className="p-3 cursor-pointer select-none"
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => !hasFile && inputRef.current?.click()}
      >
        {/* Header row */}
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <span className="text-base leading-none">{slot.icon}</span>
            <div>
              <p className="text-xs font-bold text-slate-800">{slot.label}</p>
              <p className="text-[10px] text-slate-400">{slot.description}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {hasExisting && !hasFile && (
              <button
                onClick={(e) => { e.stopPropagation(); onDownload(existingPath!); }}
                className="flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-indigo-600
                  bg-indigo-50 hover:bg-indigo-100 rounded-lg border border-indigo-200 transition"
              >
                <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
                </svg>
                View
              </button>
            )}
            {hasFile ? (
              <button
                onClick={(e) => { e.stopPropagation(); onFileChange(slot.key, null); }}
                className="flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-red-600
                  bg-red-50 hover:bg-red-100 rounded-lg border border-red-200 transition"
              >
                × Clear
              </button>
            ) : (
              <button
                onClick={(e) => { e.stopPropagation(); inputRef.current?.click(); }}
                className="flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-slate-600
                  bg-slate-100 hover:bg-slate-200 rounded-lg border border-slate-200 transition"
              >
                Browse
              </button>
            )}
          </div>
        </div>

        {/* Status row */}
        {hasFile ? (
          <div className="flex items-center gap-2">
            {uploading ? (
              <div className="flex items-center gap-2 text-[10px] text-indigo-600 font-medium">
                <div className="w-3 h-3 rounded-full border-b-2 border-indigo-500 animate-spin" />
                Uploading…
              </div>
            ) : uploadDone ? (
              <Badge color="emerald">
                <svg className="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                </svg>
                Uploaded
              </Badge>
            ) : uploadError ? (
              <Badge color="red">✕ {uploadError}</Badge>
            ) : (
              <Badge color="indigo">
                <svg className="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m6.75 12H9m1.5-12H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                </svg>
                {file!.name}
              </Badge>
            )}
          </div>
        ) : hasExisting ? (
          <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
            <svg className="w-3 h-3 text-emerald-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span className="font-medium text-slate-600 truncate max-w-[180px]">
              {existingPath!.split("/").pop()}
            </span>
            <span className="text-slate-400">— click Browse to replace</span>
          </div>
        ) : (
          <p className="text-[10px] text-slate-400">
            Drag &amp; drop or click Browse · {slot.accept.split(",").join(", ")}
          </p>
        )}
      </div>
    </div>
  );
}

// ─── Processing Status Cell ───────────────────────────────────────────────────

function FileBadge({ path, label, onDownload }: {
  path: string | null; label: string; onDownload: (p: string) => void;
}) {
  if (!path) return <span className="text-[10px] text-slate-300">—</span>;
  return (
    <button
      onClick={() => onDownload(path)}
      className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-full
        bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition"
    >
      <svg className="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
      </svg>
      {label}
    </button>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function GstReconciliationPage() {
  const { data: session, status } = useSession();

  // ── Client data ────────────────────────────────────────────────────────────
  const [clients, setClients]           = useState<ClientOption[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);

  // ── Filters ────────────────────────────────────────────────────────────────
  const [fClient, setFClient] = useState("");
  const [fGstn,   setFGstn]   = useState("");
  const [fFy,     setFFy]     = useState(FY_OPTIONS[0]?.value ?? "");
  const [fMonth,  setFMonth]  = useState("");

  // ── Rec table ──────────────────────────────────────────────────────────────
  const [rows,         setRows]        = useState<GstRecRow[]>([]);
  const [tableLoading, setTableLoading]= useState(false);
  const [selectedIdx,  setSelectedIdx] = useState<number>(-1);

  // ── Upload form files ──────────────────────────────────────────────────────
  const [files, setFiles] = useState<Partial<Record<FileKey, File | null>>>({});
  const [uploading, setUploading] = useState(false);

  // ── Toast ─────────────────────────────────────────────────────────────────
  const [toast, setToast] = useState<{ type: "success" | "error" | "info" | "warning"; msg: string } | null>(null);
  const showToast = useCallback((type: "success" | "error" | "info" | "warning", msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 6000);
  }, []);

  // ── Derived ───────────────────────────────────────────────────────────────
  const gstnOptions = useMemo(() => {
    const c = clients.find((x) => String(x.client_id) === fClient);
    return (c?.gstn_list ?? []).map((g) => ({ label: g, value: g }));
  }, [clients, fClient]);

  const selectedRow = selectedIdx >= 0 ? rows[selectedIdx] ?? null : null;
  const isEditMode  = selectedIdx >= 0;
  const isInsertMode = rows.length === 0 && !tableLoading;
  const canSubmit   = !!fClient && !!fGstn && !!fFy;

  const hasAnyFile = Object.values(files).some((f) => f != null);

  // ── Effects ───────────────────────────────────────────────────────────────
  useEffect(() => { if (status === "authenticated") fetchClients(); }, [status]);
  useEffect(() => { setFGstn(""); resetTable(); }, [fClient]);
  useEffect(() => { resetTable(); }, [fFy]);
  useEffect(() => {
    if (gstnOptions.length === 1) setFGstn(gstnOptions[0].value);
  }, [gstnOptions]);
  useEffect(() => {
    if (fGstn && fFy) fetchRecs();
    else resetTable();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fGstn, fFy, fMonth]);

  function resetTable() {
    setRows([]);
    setSelectedIdx(-1);
  }

  // ── Data fetchers ──────────────────────────────────────────────────────────
  async function fetchClients() {
    setClientsLoading(true);
    try {
      const data = await gql(QUERY_CLIENTS);
      const raw: any[] = data?.party_reg_typ_t ?? [];
      const grouped: Record<number, ClientOption> = {};
      for (const item of raw) {
        const id = item.client_t.client_id;
        if (!grouped[id]) {
          grouped[id] = { client_id: id, trade_name: item.client_t.trade_name, gstn_list: [] };
        }
        if (!grouped[id].gstn_list.includes(item.reg_no)) {
          grouped[id].gstn_list.push(item.reg_no);
        }
      }
      setClients(Object.values(grouped).sort((a, b) => a.trade_name.localeCompare(b.trade_name)));
    } catch (e: any) {
      showToast("error", e.message || "Failed to load clients");
    } finally {
      setClientsLoading(false);
    }
  }

  async function fetchRecs() {
    if (!fGstn || !fFy) return;
    setTableLoading(true);
    setSelectedIdx(-1);
    try {
      const where: Record<string, unknown> = {
        gst_no:         { _eq: fGstn },
        financial_year: { _eq: fFy },
      };
      if (fMonth) where.month = { _eq: fMonth };
      const data = await gql(QUERY_GST_REC, { where });
      setRows(data?.inv_processing_gst_reconciliation_t ?? []);
    } catch (e: any) {
      showToast("error", e.message || "Failed to fetch records");
    } finally {
      setTableLoading(false);
    }
  }

  // ── Row selection ──────────────────────────────────────────────────────────
  function handleRowClick(idx: number) {
    if (selectedIdx === idx) {
      setSelectedIdx(-1);
      setFiles({});
    } else {
      setSelectedIdx(idx);
      setFiles({});
      // Pre-fill month from selected row
      const row = rows[idx];
      if (row?.month) setFMonth(row.month);
    }
  }

  // ── File change ────────────────────────────────────────────────────────────
  function handleFileChange(key: FileKey, f: File | null) {
    setFiles((prev) => ({ ...prev, [key]: f }));
  }

  // ── Upload helper ──────────────────────────────────────────────────────────
  async function uploadFile(key: FileKey, file: File, clientId: number): Promise<string | null> {
    const extn = file.name.split(".").pop()!.toLowerCase();
    const gstNo  = sanitizePart(fGstn);
    const month  = sanitizePart(fMonth || selectedRow?.month || "");
    const fy     = sanitizePart(fFy);
    const fn     = `${key}_${gstNo}_${month}_${fy}.${extn}`;
    const path   = `${clientId}/${key.toUpperCase()}/${fn}`;

    const fd = new FormData();
    fd.append("file", file);
    fd.append("bucket", "gst-reconciliation");
    fd.append("fileName", fn);
    fd.append("filePath", `${clientId}/${key.toUpperCase()}`);

    const res = await fetch("/api/files/upload", { method: "POST", body: fd });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: "Upload failed" }));
      throw new Error(err.error || "Upload failed");
    }
    const result = await res.json();
    // Return path relative to bucket (after "gst-reconciliation/")
    const fullUrl: string = result.url || "";
    const rel = fullUrl.includes("gst-reconciliation/")
      ? fullUrl.split("gst-reconciliation/")[1]
      : path;
    return rel;
  }

  // ── Hash/duplicate check ───────────────────────────────────────────────────
  async function checkDuplicate(key: FileKey, file: File): Promise<boolean> {
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("file_types", key);
      const res = await fetch("/api/gst-recon/check-upload", { method: "POST", body: fd });
      if (!res.ok) return true; // allow if check fails
      const result = await res.json();
      if (!result.status) {
        showToast("warning",
          `File already exists for GSTN ${result.files?.[0]?.gst_no ?? ""} · Month ${result.files?.[0]?.month ?? ""} · FY ${result.files?.[0]?.financial_year ?? ""}. Contact IT team.`
        );
        return false;
      }
      return true;
    } catch {
      return true; // allow on error
    }
  }

  // ── Trigger processing API ─────────────────────────────────────────────────
  async function triggerProcessing(fileType: string, gstRecId: number) {
    try {
      await fetch("/api/gst-recon/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file_type: fileType, gst_rec_id: gstRecId }),
      });
    } catch {
      // Non-fatal — processing runs async
    }
  }

  // ── Download ───────────────────────────────────────────────────────────────
  async function handleDownload(path: string) {
    try {
      const res = await fetch("/api/gst-recon/download-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bucket_name: "gst-reconciliation", file_path: path }),
      });
      const result = await res.json();
      if (result.download_url) {
        window.open(result.download_url, "_blank");
      } else {
        showToast("error", "Could not generate download link");
      }
    } catch {
      showToast("error", "Download failed");
    }
  }

  // ── Submit ─────────────────────────────────────────────────────────────────
  async function handleSubmit() {
    if (!canSubmit) {
      showToast("warning", "Please select Client, GSTN and Financial Year.");
      return;
    }
    // Need month for insert
    if (isInsertMode && !fMonth) {
      showToast("warning", "Month is mandatory for new record.");
      return;
    }
    if (isEditMode && selectedIdx < 0) {
      showToast("warning", "Please select a row to edit.");
      return;
    }

    const clientId = Number(fClient);
    const fileKeys = (Object.keys(files) as FileKey[]).filter((k) => files[k] != null);

    if (fileKeys.length === 0 && !isEditMode) {
      showToast("warning", "Upload at least one file.");
      return;
    }

    setUploading(true);
    try {
      const object: Record<string, unknown> = {
        client_id:      clientId,
        gst_no:         fGstn,
        financial_year: fFy,
        bucket_name:    "gst-reconciliation",
      };
      if (fMonth) object.month = fMonth;

      // ── Upload each file ──
      const uploadedPaths: Partial<Record<FileKey, string>> = {};
      for (const key of fileKeys) {
        const file = files[key]!;
        // Extension validation
        const ext = "." + file.name.split(".").pop()!.toLowerCase();
        if (!ACCEPT_EXTS[key].includes(ext)) {
          showToast("error", `${key.toUpperCase()} must be ${ACCEPT_EXTS[key].join(" or ")}`);
          return;
        }
        // Duplicate check
        const ok = await checkDuplicate(key, file);
        if (!ok) return;
        // Upload
        const pathKey = (key + "_path") as keyof GstRecRow;
        const rel = await uploadFile(key, file, clientId);
        if (!rel) throw new Error(`Failed to upload ${key}`);
        uploadedPaths[key] = rel;
        object[String(pathKey)] = rel;
      }

      let gstRecId: number;

      if (!isEditMode) {
        // ── INSERT ──
        object.created_by = (session?.user as any)?.id ?? 1;
        const res = await gql(MUTATION_INSERT, { object });
        gstRecId = res?.insert_inv_processing_gst_reconciliation_t_one?.gst_rec_id;
        if (!gstRecId) throw new Error("Insert failed");
        showToast("success", "GST Reconciliation record created.");
      } else {
        // ── UPDATE ── only changed fields
        const old = selectedRow!;
        gstRecId = old.gst_rec_id;
        const changes: Record<string, unknown> = {};
        const checkFields: (keyof GstRecRow)[] = [
          "gstr1_path","gstr1_pdf_path","gstr2a_path","gstr2b_path","gstr3b_path"
        ];
        checkFields.forEach((f) => {
          const newVal = object[String(f)];
          if (newVal && newVal !== old[f]) changes[String(f)] = newVal;
        });
        if (Object.keys(changes).length === 0) {
          showToast("info", "No changes detected.");
          return;
        }
        changes.last_updated_by = (session?.user as any)?.id ?? 1;
        changes.last_updated_at = new Date().toISOString();
        await gql(MUTATION_UPDATE, { gst_rec_id: gstRecId, _set: changes });
        showToast("success", "GST Reconciliation record updated.");
      }

      // ── Reset uploaded file slots, null out processed fields & trigger API ──
      await Promise.allSettled(
        fileKeys.map((key) => triggerProcessing(key === "gstr1_pdf" ? "gstr1" : key, gstRecId))
      );

      // Reset and reload
      setFiles({});
      setSelectedIdx(-1);
      await fetchRecs();
    } catch (e: any) {
      showToast("error", e.message || "Submission failed");
    } finally {
      setUploading(false);
    }
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  const clientOptions = useMemo(
    () => clients.map((c) => ({ label: c.trade_name, value: String(c.client_id) })),
    [clients]
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-100">

      {/* ── Header ── */}
      <PageHeader category="GST" title="Reconciliation Upload" />

      {/* ── Filter Bar ── */}
      <div className="shrink-0 bg-white border-b border-slate-100 px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-44">
            <FSelect label="Client" value={fClient} options={clientOptions}
              onChange={(v) => { setFClient(v); }}
              loading={clientsLoading} placeholder="Select Client…" />
          </div>
          <div className="w-44">
            <FSelect label="GSTN" value={fGstn} options={gstnOptions}
              onChange={setFGstn} disabled={!fClient} placeholder="Select GSTN…" />
          </div>
          <div className="w-28">
            <FSelect label="Financial Year" value={fFy} options={FY_OPTIONS}
              onChange={(v) => { setFFy(v); }} />
          </div>
          <div className="w-24">
            <FSelect label="Month (optional)" value={fMonth} options={MONTH_OPTIONS}
              onChange={setFMonth} disabled={!fGstn} placeholder="All months" />
          </div>
          {fGstn && (
            <button
              onClick={() => { setFClient(""); setFGstn(""); setFMonth(""); setFiles({}); resetTable(); }}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-100 transition"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="p-6">
        {!fGstn ? (
          /* Empty state */
          <div className="flex flex-col items-center justify-center py-24 text-slate-400 gap-4">
            <div className="p-5 bg-white rounded-full border border-slate-200 shadow-sm">
              <svg className="w-12 h-12 opacity-30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.2}>
                <path strokeLinecap="round" strokeLinejoin="round"
                  d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
              </svg>
            </div>
            <div className="text-center">
              <p className="text-sm font-semibold text-slate-600">Select a Client and GSTN</p>
              <p className="text-xs text-slate-400 mt-1">Choose a client and GSTN to view and upload GST reconciliation files</p>
            </div>
          </div>
        ) : (
          <div className="max-w-6xl mx-auto space-y-5">

            {/* ── Context badges ── */}
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-2 px-3 py-1.5 bg-white rounded-lg border border-slate-200 shadow-sm">
                <svg className="w-3.5 h-3.5 text-indigo-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
                </svg>
                <span className="text-xs font-semibold text-slate-700">
                  {clients.find((c) => String(c.client_id) === fClient)?.trade_name ?? "—"}
                </span>
              </div>
              <div className="flex items-center gap-2 px-3 py-1.5 bg-white rounded-lg border border-slate-200 shadow-sm">
                <span className="text-[10px] font-bold text-slate-400 uppercase">GSTN</span>
                <span className="text-xs font-mono font-semibold text-indigo-700">{fGstn}</span>
              </div>
              <div className="flex items-center gap-2 px-3 py-1.5 bg-white rounded-lg border border-slate-200 shadow-sm">
                <span className="text-[10px] font-bold text-slate-400">FY</span>
                <span className="text-xs font-semibold text-slate-700">{fFy}</span>
              </div>
              {isEditMode && selectedRow && (
                <Badge color="indigo">
                  ✏ Editing: {selectedRow.month} · {selectedRow.financial_year}
                </Badge>
              )}
              {isInsertMode && (
                <Badge color="amber">+ New record</Badge>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">

              {/* ══════════════════════════════════════════
                  LEFT: Records table (3/5 width)
              ══════════════════════════════════════════ */}
              <div className="lg:col-span-3">
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  {/* Table header */}
                  <div className="px-5 py-3 bg-gradient-to-r from-indigo-900 to-indigo-800 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <svg className="w-4 h-4 text-indigo-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                        <path strokeLinecap="round" strokeLinejoin="round"
                          d="M3.375 19.5h17.25m-17.25 0a1.125 1.125 0 01-1.125-1.125M3.375 19.5h7.5c.621 0 1.125-.504 1.125-1.125m-9.75 0V5.625m0 12.75v-1.5c0-.621.504-1.125 1.125-1.125m18.375 2.625V5.625m0 12.75c0 .621-.504 1.125-1.125 1.125m1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125m0 3.75h-7.5A1.125 1.125 0 0112 18.375m9.75-12.75c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125m19.5 0v1.5c0 .621-.504 1.125-1.125 1.125M2.25 5.625v1.5c0 .621.504 1.125 1.125 1.125m0 0h17.25m-17.25 0c0 .621.504 1.125 1.125 1.125h15" />
                      </svg>
                      <h2 className="text-sm font-bold text-white">Reconciliation Records</h2>
                    </div>
                    <span className="text-[10px] text-indigo-300">
                      {tableLoading ? "Loading…" : `${rows.length} record${rows.length !== 1 ? "s" : ""}`}
                    </span>
                  </div>

                  {tableLoading ? (
                    <div className="flex items-center justify-center py-14 gap-3">
                      <div className="w-5 h-5 rounded-full border-b-2 border-indigo-500 animate-spin" />
                      <span className="text-xs text-slate-500">Loading records…</span>
                    </div>
                  ) : rows.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-14 gap-3 text-slate-400">
                      <svg className="w-8 h-8 opacity-20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.2}>
                        <path strokeLinecap="round" strokeLinejoin="round"
                          d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
                      </svg>
                      <div className="text-center">
                        <p className="text-xs font-semibold text-slate-500">No records found</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">Upload files on the right to create a new record</p>
                      </div>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-[11px]">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200">
                            <th className="px-3 py-2.5 text-left font-bold text-slate-500 uppercase tracking-wider">Month</th>
                            <th className="px-3 py-2.5 text-left font-bold text-slate-500 uppercase tracking-wider">GSTR-1</th>
                            <th className="px-3 py-2.5 text-left font-bold text-slate-500 uppercase tracking-wider">GSTR-1 PDF</th>
                            <th className="px-3 py-2.5 text-left font-bold text-slate-500 uppercase tracking-wider">GSTR-2A</th>
                            <th className="px-3 py-2.5 text-left font-bold text-slate-500 uppercase tracking-wider">GSTR-2B</th>
                            <th className="px-3 py-2.5 text-left font-bold text-slate-500 uppercase tracking-wider">GSTR-3B</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row, idx) => {
                            const isSelected = selectedIdx === idx;
                            return (
                              <tr
                                key={row.gst_rec_id}
                                onClick={() => handleRowClick(idx)}
                                className={`border-b border-slate-100 cursor-pointer transition-colors
                                  ${isSelected ? "bg-indigo-50 border-indigo-200" : "bg-white hover:bg-slate-50"}`}
                              >
                                <td className="px-3 py-2.5">
                                  <div className="flex items-center gap-1.5">
                                    {isSelected && (
                                      <div className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                                    )}
                                    <span className={`font-bold ${isSelected ? "text-indigo-700" : "text-slate-700"}`}>
                                      {row.month}
                                    </span>
                                  </div>
                                </td>
                                <td className="px-3 py-2.5">
                                  <FileBadge path={row.gstr1_path} label="JSON" onDownload={handleDownload} />
                                </td>
                                <td className="px-3 py-2.5">
                                  <FileBadge path={row.gstr1_pdf_path} label="PDF" onDownload={handleDownload} />
                                </td>
                                <td className="px-3 py-2.5">
                                  <FileBadge path={row.gstr2a_path} label="XLS" onDownload={handleDownload} />
                                </td>
                                <td className="px-3 py-2.5">
                                  <FileBadge path={row.gstr2b_path} label="JSON" onDownload={handleDownload} />
                                </td>
                                <td className="px-3 py-2.5">
                                  <FileBadge path={row.gstr3b_path} label="PDF" onDownload={handleDownload} />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {rows.length > 0 && (
                    <div className="px-4 py-2 bg-slate-50 border-t border-slate-100">
                      <p className="text-[10px] text-slate-400">
                        {isEditMode
                          ? `Row selected — uploading will replace existing files for ${selectedRow?.month}`
                          : "Click a row to select it for editing, or upload new files below to add a new month"}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* ══════════════════════════════════════════
                  RIGHT: Upload form (2/5 width)
              ══════════════════════════════════════════ */}
              <div className="lg:col-span-2">
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  {/* Panel header */}
                  <div className={`px-5 py-3 flex items-center justify-between
                    ${isEditMode
                      ? "bg-gradient-to-r from-amber-600 to-amber-700"
                      : "bg-gradient-to-r from-indigo-900 to-indigo-800"}`}
                  >
                    <div className="flex items-center gap-2">
                      <svg className="w-4 h-4 text-white/70" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                        <path strokeLinecap="round" strokeLinejoin="round"
                          d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
                      </svg>
                      <h2 className="text-sm font-bold text-white">
                        {isEditMode ? `Edit Files · ${selectedRow?.month}` : "Upload Files"}
                      </h2>
                    </div>
                    {isEditMode && (
                      <button
                        onClick={() => { setSelectedIdx(-1); setFiles({}); }}
                        className="text-white/60 hover:text-white text-xs transition"
                      >
                        × Deselect
                      </button>
                    )}
                  </div>

                  <div className="p-4 space-y-3">
                    {/* Month selector (only for new insert) */}
                    {!isEditMode && (
                      <div>
                        <FSelect
                          label="Month *"
                          value={fMonth}
                          options={MONTH_OPTIONS}
                          onChange={setFMonth}
                          placeholder="Select Month…"
                        />
                        {!fMonth && (
                          <p className="text-[10px] text-amber-600 mt-1 font-medium">Month is required for new records</p>
                        )}
                      </div>
                    )}

                    {/* File dropzones */}
                    {FILE_SLOTS.map((slot) => (
                      <FileDropZone
                        key={slot.key}
                        slot={slot}
                        file={files[slot.key] ?? null}
                        existingPath={selectedRow ? String(selectedRow[slot.pathField] ?? "") || null : null}
                        onFileChange={handleFileChange}
                        onDownload={handleDownload}
                        uploading={uploading && !!(files[slot.key])}
                      />
                    ))}

                    {/* Submit button */}
                    <button
                      onClick={handleSubmit}
                      disabled={uploading || !canSubmit || (!hasAnyFile && !isEditMode)}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2.5 mt-1 rounded-xl text-xs font-bold text-white
                        bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800
                        disabled:opacity-50 disabled:cursor-not-allowed shadow-sm shadow-indigo-200 transition"
                    >
                      {uploading ? (
                        <>
                          <Spinner sm />
                          Uploading &amp; Processing…
                        </>
                      ) : (
                        <>
                          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
                          </svg>
                          {isEditMode ? "Update Files" : "Submit & Process"}
                        </>
                      )}
                    </button>

                    {uploading && (
                      <p className="text-[10px] text-center text-slate-500">
                        Files are being uploaded and the processing pipeline is being triggered…
                      </p>
                    )}
                  </div>
                </div>
              </div>

            </div>
          </div>
        )}
      </div>

      {toast && <Toast type={toast.type} msg={toast.msg} onClose={() => setToast(null)} />}
    </div>
  );
}
