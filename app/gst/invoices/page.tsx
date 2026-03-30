"use client";

import { useState, useEffect, useMemo, useCallback, useRef, Suspense } from "react";
import { useSession } from "next-auth/react";
import { useLOV } from "@/app/hooks/useLOV";
import LoadingCard from "@/app/components/LoadingCard";
import PageHeader from "../../components/PageHeader";

function SmallSpinner() {
  return (
    <span className="inline-block align-middle">
      <span className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white block" />
    </span>
  );
}

// ─── Constants ────────────────────────────────────────────────────────────────

const UPLOAD_BUCKET = "inv-processing";

const SPLIT_PAGES_OPTIONS = [
  { name: "No Split",            code: 0 },
  { name: "1 Page Per Invoice",   code: 1 },
  { name: "2 Pages Per Invoice",  code: 2 },
  { name: "3 Pages Per Invoice",  code: 3 },
  { name: "4 Pages Per Invoice",  code: 4 },
  { name: "5 Pages Per Invoice",  code: 5 },
];

const BILL_TYPES = [
  { label: "Sales",    value: "Sales" },
  { label: "Purchase", value: "Purchase" },
];

function generateMonthOptions() {
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const options: { label: string; value: string }[] = [];
  const now = new Date();
  for (let i = 0; i < 36; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const label = `${months[d.getMonth()]}-${d.getFullYear()}`;
    options.push({ label, value: label });
  }
  return options;
}
const MONTH_OPTIONS = generateMonthOptions();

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

const QUERY_GST_CLIENTS = `
  query gst_clients {
    party_client_t(where: {
      _and: [
        { active_flag: { _eq: true } }
        { start_date: { _lte: "now()" } }
        { _or: [{ end_date: { _gte: "now()" } }, { end_date: { _is_null: true } }] }
        { sub_services_ts: { _and: [
          { active_flag: { _eq: true } }
          { start_date: { _lte: "now()" } }
          { _or: [{ end_date: { _gte: "now()" } }, { end_date: { _is_null: true } }] }
          { lov_t: { value: { _eq: "GST Filing" }, active_flag: { _eq: true } } }
        ] } }
      ]
      is_register: { _eq: true }
    }) {
      client_id
      trade_name
      group_id
      reg_typ_ts(where: { lov_t: { value: { _eq: "GST" } } }) {
        reg_typ_id
        reg_no
      }
    }
  }
`;

const QUERY_FULL_DOC_CHECK = `
  query full_doc_check($client_id: Int!, $period: String!) {
    inv_processing_inv_up_doc_t(where: {
      _and: {
        client_id: { _eq: $client_id }
        period: { _eq: $period }
        full_doc_up: { _eq: true }
      }
    }) { doc_id }
  }
`;

const QUERY_FETCH_UPLOADS = `
  query fetch_uploads($where: inv_processing_inv_up_doc_t_bool_exp = {}) {
    inv_processing_inv_up_doc_t(
      where: $where
      distinct_on: [client_id, period, gst_bill]
      order_by: [{ client_id: asc }, { period: desc }, { gst_bill: asc }]
    ) {
      client_id period gst_bill processed gstn_reg_id inv_split_count cancelled_bill_flag full_doc_up
      client_t { trade_name }
    }
  }
`;

const QUERY_FETCH_FILES = `
  query fetch_files($client_id: Int, $gst_bill: String, $period: String, $processed: Boolean) {
    inv_processing_inv_up_doc_t(where: {
      client_id: { _eq: $client_id }
      gst_bill: { _eq: $gst_bill }
      period: { _eq: $period }
      processed: { _eq: $processed }
    }) {
      doc_id doc_name doc_path doc_url
    }
  }
`;

const QUERY_FETCH_TASK = `
  query fetch_task($client_id: Int!, $period: String!) {
    task_task_t(where: {
      _and: {
        service_id: { _eq: 56 }
        status_id: { _eq: 86 }
        client_id: { _eq: $client_id }
        period: { _eq: $period }
      }
    }) { task_id client_id }
  }
`;

const MUTATION_INSERT_UPLOADS = `
  mutation insert_invoice_uploads($objects: [inv_processing_inv_up_doc_t_insert_input!]!) {
    insert_inv_processing_inv_up_doc_t(objects: $objects) {
      returning { doc_id doc_name }
    }
  }
`;

const MUTATION_UPDATE_TASK = `
  mutation update_task($task_id: Int!, $_set: task_task_t_set_input!) {
    update_task_task_t_by_pk(pk_columns: { task_id: $task_id }, _set: $_set) {
      task_id
    }
  }
`;

// ─── Types ────────────────────────────────────────────────────────────────────

interface GstClient {
  client_id: number;
  trade_name: string;
  group_id: number;
  reg_nos: { reg_typ_id: number; reg_no: string }[];
}

interface UploadRow {
  client_id: number;
  trade_name: string;
  gst_bill: string;
  period: string;
  gstn_reg_id: number | null;
  processed: boolean;
  inv_split_count: number | null;
  cancelled_bill_flag: boolean;
  full_doc_up: boolean;
}

interface UploadFile {
  doc_id: string;
  doc_name: string;
  doc_path: string;
  doc_url: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "");
}

function nowISO(): string {
  return new Date().toISOString();
}

// ─── Micro-components ─────────────────────────────────────────────────────────



function FSelect({ value, options, onChange, placeholder, disabled, loading, className = "" }: {
  value: string;
  options: { label: string; value: string | number }[];
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
  className?: string;
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled || loading}
      className={`w-full px-2.5 py-1.5 text-xs text-slate-800 border border-slate-200 rounded-lg bg-white
        focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition
        disabled:bg-slate-50 disabled:text-slate-400 ${className}`}>
      <option value="">{loading ? "Loading…" : (placeholder ?? "Select…")}</option>
      {options.map((o) => <option key={o.value} value={String(o.value)}>{o.label}</option>)}
    </select>
  );
}

function Toggle({ on, onToggle, disabled }: { on: boolean; onToggle: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onToggle} disabled={disabled}
      className={`relative w-9 h-5 rounded-full transition-colors ${on ? "bg-indigo-500" : "bg-slate-200"} disabled:opacity-50`}>
      <span className="absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-all"
        style={{ left: on ? "17px" : "2px" }} />
    </button>
  );
}

function StatusBadge({ processed }: { processed: boolean }) {
  return processed
    ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />Processed
      </span>
    : <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-bold">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />Pending
      </span>;
}

// ─── Main Page ────────────────────────────────────────────────────────────────

function GstInvoicePage() {
  const { data: session, status } = useSession();
  const { data: lovData, loading: lovLoading } = useLOV(["Group"]);

  // Client master list
  const [clients, setClients] = useState<GstClient[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);

  // ── Upload form state ────────────────────────────────────────────
  const [upGroup, setUpGroup] = useState("");
  const [upClient, setUpClient] = useState("");
  const [upGstn, setUpGstn] = useState("");
  const [upPeriod, setUpPeriod] = useState("");
  const [upBillType, setUpBillType] = useState("");
  const [upFullDoc, setUpFullDoc] = useState(false);
  const [upCancelBill, setUpCancelBill] = useState(false);
  const [upSplitPages, setUpSplitPages] = useState("0");
  const [upFiles, setUpFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Upload progress tracking
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ file: string; status: "pending" | "uploading" | "done" | "error" }[]>([]);

  // ── Search form state ─────────────────────────────────────────────
  const [srchGroup, setSrchGroup] = useState("");
  const [srchClient, setSrchClient] = useState("");
  const [srchGstn, setSrchGstn] = useState("");
  const [srchPeriod, setSrchPeriod] = useState("");
  const [srchBillType, setSrchBillType] = useState("");
  const [searchResults, setSearchResults] = useState<UploadRow[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);

  // ── Files modal ───────────────────────────────────────────────────
  const [filesModalOpen, setFilesModalOpen] = useState(false);
  const [filesModalRow, setFilesModalRow] = useState<UploadRow | null>(null);
  const [filesModalData, setFilesModalData] = useState<UploadFile[]>([]);
  const [filesModalLoading, setFilesModalLoading] = useState(false);

  // Toast
  const [toast, setToast] = useState<{ type: "success" | "error" | "info" | "warning"; message: string } | null>(null);
  const showToast = useCallback((type: "success" | "error" | "info" | "warning", message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 5000);
  }, []);

  // ── Derived options ───────────────────────────────────────────────

  const groupOptions = useMemo(
    () => (lovData["Group"] ?? []).map((g) => ({ label: g.label, value: String(g.value) })),
    [lovData]
  );

  const clientsForGroup = useCallback((groupId: string) =>
    clients.filter((c) => !groupId || String(c.group_id) === groupId),
    [clients]);

  const upClientOptions = useMemo(() =>
    clientsForGroup(upGroup).map((c) => ({ label: c.trade_name, value: String(c.client_id) })),
    [clientsForGroup, upGroup]);

  const srchClientOptions = useMemo(() =>
    clientsForGroup(srchGroup).map((c) => ({ label: c.trade_name, value: String(c.client_id) })),
    [clientsForGroup, srchGroup]);

  const upGstnOptions = useMemo(() => {
    const c = clients.find((x) => String(x.client_id) === upClient);
    return (c?.reg_nos ?? []).map((r) => ({ label: r.reg_no, value: String(r.reg_typ_id) }));
  }, [clients, upClient]);

  const srchGstnOptions = useMemo(() => {
    const c = clients.find((x) => String(x.client_id) === srchClient);
    return (c?.reg_nos ?? []).map((r) => ({ label: r.reg_no, value: String(r.reg_typ_id) }));
  }, [clients, srchClient]);

  // Look up GSTN string from reg_typ_id across all loaded clients
  const getRegNo = useCallback((regTypId: number | null): string => {
    if (!regTypId) return "—";
    for (const c of clients) {
      const r = c.reg_nos.find((x) => x.reg_typ_id === regTypId);
      if (r) return r.reg_no;
    }
    return String(regTypId);
  }, [clients]);

  const selectedUpClient = useMemo(() =>
    clients.find((c) => String(c.client_id) === upClient) ?? null,
    [clients, upClient]);

  const splitPagesNum = Number(upSplitPages) || 0;

  // ── Effects ───────────────────────────────────────────────────────
  useEffect(() => {
    if (status !== "authenticated") return;
    fetchClients();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  // Auto-select GSTN when only one option
  useEffect(() => {
    if (upGstnOptions.length === 1) setUpGstn(upGstnOptions[0].value);
    else setUpGstn("");
  }, [upGstnOptions]);

  async function fetchClients() {
    setClientsLoading(true);
    try {
      const data = await gql(QUERY_GST_CLIENTS);
      const raw: any[] = data?.party_client_t ?? [];
      const mapped: GstClient[] = raw.map((r) => ({
        client_id: r.client_id,
        trade_name: r.trade_name ?? "—",
        group_id: r.group_id ?? 0,
        reg_nos: r.reg_typ_ts ?? [],
      }));
      setClients(mapped);
    } catch (e: any) {
      showToast("error", e.message || "Failed to load clients");
    } finally {
      setClientsLoading(false);
    }
  }

  // ── Upload handler ────────────────────────────────────────────────
  async function handleUpload() {
    // Validation
    if (!upClient || !upPeriod || !upBillType || !upGstn) {
      showToast("error", "Please fill all required fields: Client, GSTN, Period, Bill Type.");
      return;
    }
    if (upFiles.length === 0) {
      showToast("error", "Please select at least one file to upload.");
      return;
    }

    // For PDFs: split pages is required
    const hasPdf = upFiles.some((f) => f.name.toLowerCase().endsWith(".pdf"));
    // If split > 0, allow only one file
    if (splitPagesNum > 0 && upFiles.length > 1) {
      showToast("error", "Only one file can be uploaded when Split Pages is enabled.");
      return;
    }

    // Check full doc permission
    if (upFullDoc) {
      try {
        const checkData = await gql(QUERY_FULL_DOC_CHECK, {
          client_id: Number(upClient),
          period: upPeriod,
        });
        if ((checkData?.inv_processing_inv_up_doc_t?.length ?? 0) > 0) {
          showToast("warning",
            `Permission Denied! ${selectedUpClient?.trade_name} of ${upPeriod} already has a full document uploaded.`
          );
          return;
        }
      } catch (e: any) {
        showToast("error", "Full document check failed: " + (e.message || "unknown"));
        return;
      }
    }

    setUploading(true);
    setUploadProgress(upFiles.map((f) => ({ file: f.name, status: "pending" })));

    const userId = (session?.user as any)?.userId ?? null;
    const recordsToInsert: any[] = [];
    const skipped: string[] = [];

    try {
      for (let i = 0; i < upFiles.length; i++) {
        const file = upFiles[i];
        const cleanName = sanitizeFilename(file.name);

        setUploadProgress((p) => p.map((x, idx) => idx === i ? { ...x, status: "uploading" } : x));

        // Build upload path: {group_id}/{client_id}/{period}/{billType}/{filename}
        const filePath = `${selectedUpClient?.group_id}/${upClient}/${upPeriod}/${upBillType}`;

        const formData = new FormData();
        formData.append("file", file, cleanName);
        formData.append("bucket", UPLOAD_BUCKET);
        formData.append("fileName", cleanName);
        formData.append("filePath", filePath);

        let uploadRes: Response;
        try {
          uploadRes = await fetch("/api/files/upload", { method: "POST", body: formData });
        } catch {
          setUploadProgress((p) => p.map((x, idx) => idx === i ? { ...x, status: "error" } : x));
          skipped.push(cleanName);
          continue;
        }

        const upData = await uploadRes.json();
        if (!uploadRes.ok || !upData.url) {
          setUploadProgress((p) => p.map((x, idx) => idx === i ? { ...x, status: "error" } : x));
          skipped.push(cleanName);
          continue;
        }

        const url: string = upData.url;
        // Parse: https://host/bucket/path.../filename
        const withoutProtocol = url.split("://")[1] ?? "";
        const pathParts = withoutProtocol.split("/").slice(1); // skip host
        const bucketName = pathParts[0] ?? UPLOAD_BUCKET;
        const fileName = pathParts[pathParts.length - 1] ?? cleanName;
        const docPath = pathParts.slice(1, -1).join("/") + "/" + fileName;

        const record: Record<string, unknown> = {
          client_id: Number(upClient),
          gst_bill: upBillType,
          period: upPeriod,
          gstn_reg_id: Number(upGstn),
          full_doc_up: upFullDoc,
          cancelled_bill_flag: upCancelBill,
          doc_name: fileName,
          doc_path: docPath,
          doc_bucket: bucketName,
          doc_url: url,
          created_by: userId,
          last_updated_by: userId,
        };

        if (file.name.toLowerCase().endsWith(".pdf") && upSplitPages !== "") {
          record.inv_split_count = splitPagesNum;
        }

        recordsToInsert.push(record);
        setUploadProgress((p) => p.map((x, idx) => idx === i ? { ...x, status: "done" } : x));
      }

      if (recordsToInsert.length === 0) {
        showToast("warning", skipped.length ? `All files failed to upload: ${skipped.join(", ")}` : "Nothing to insert.");
        return;
      }

      // Insert all records
      await gql(MUTATION_INSERT_UPLOADS, { objects: recordsToInsert });

      // Update task if full doc
      if (upFullDoc) {
        try {
          const taskData = await gql(QUERY_FETCH_TASK, { client_id: Number(upClient), period: upPeriod });
          const tasks = taskData?.task_task_t ?? [];
          if (tasks.length > 0) {
            await gql(MUTATION_UPDATE_TASK, {
              task_id: tasks[0].task_id,
              _set: { status_id: 87, last_updated_by: userId, last_updated_date: nowISO() },
            });
          }
        } catch { /* task update failure is non-critical */ }
      }

      const msg = skipped.length
        ? `${recordsToInsert.length} file(s) uploaded. Skipped: ${skipped.join(", ")}`
        : `${recordsToInsert.length} file(s) uploaded successfully!`;
      showToast("success", msg);
      resetUploadForm();

    } catch (e: any) {
      showToast("error", e.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  function resetUploadForm() {
    setUpBillType(""); setUpPeriod(""); setUpFullDoc(false); setUpCancelBill(false);
    setUpSplitPages("0"); setUpFiles([]); setUploadProgress([]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  // ── Search handler ────────────────────────────────────────────────
  function handleSearchClick() {
    if (!srchClient && !srchPeriod) {
      showToast("error", "Please select at least a Client or Period to search.");
      return;
    }
    setSearching(true);
    setSearched(false);
    setTimeout(() => { handleSearchActual(); }, 0);
  }

  async function handleSearchActual() {
    try {
      const andClauses: any[] = [];
      if (srchClient) andClauses.push({ client_id: { _eq: Number(srchClient) } });
      if (srchPeriod) andClauses.push({ period: { _eq: srchPeriod } });
      if (srchBillType) andClauses.push({ gst_bill: { _eq: srchBillType } });
      if (srchGstn) andClauses.push({ gstn_reg_id: { _eq: Number(srchGstn) } });

      const data = await gql(QUERY_FETCH_UPLOADS, {
        where: andClauses.length ? { _and: andClauses } : {},
      });
      const raw: any[] = data?.inv_processing_inv_up_doc_t ?? [];
      const rows: UploadRow[] = raw.map((r) => ({
        client_id: r.client_id,
        trade_name: r.client_t?.trade_name ?? "—",
        gst_bill: r.gst_bill,
        period: r.period,
        gstn_reg_id: r.gstn_reg_id ?? null,  // integer reg_typ_id
        processed: r.processed ?? false,
        inv_split_count: r.inv_split_count ?? null,
        cancelled_bill_flag: r.cancelled_bill_flag ?? false,
        full_doc_up: r.full_doc_up ?? false,
      }));
      setSearchResults(rows);
      setSearched(true);
      if (rows.length === 0) showToast("info", "No records found for the selected filters.");
    } catch (e: any) {
      showToast("error", e.message || "Search failed");
    } finally {
      setSearching(false);
    }
  }

  function resetSearch() {
    setSrchGroup(""); setSrchClient(""); setSrchGstn(""); setSrchPeriod(""); setSrchBillType("");
    setSearchResults([]); setSearched(false);
  }

  // ── View files modal ──────────────────────────────────────────────
  async function openFilesModal(row: UploadRow) {
    setFilesModalRow(row);
    setFilesModalData([]);
    setFilesModalOpen(true);
    setFilesModalLoading(true);
    try {
      const data = await gql(QUERY_FETCH_FILES, {
        client_id: row.client_id,
        gst_bill: row.gst_bill,
        period: row.period,
        processed: row.processed,
      });
      setFilesModalData(data?.inv_processing_inv_up_doc_t ?? []);
    } catch (e: any) {
      showToast("error", "Failed to load files: " + (e.message || "unknown"));
    } finally {
      setFilesModalLoading(false);
    }
  }

  // ── Drag-drop ─────────────────────────────────────────────────────
  function handleDrop(e: React.DragEvent) {
    e.preventDefault(); setDragging(false);
    const newFiles = Array.from(e.dataTransfer.files);
    setUpFiles((prev) => [...prev, ...newFiles]);
  }

  // ─── Render ───────────────────────────────────────────────────────

  return (
    <div className="h-full flex flex-col overflow-hidden bg-slate-50">

      {/* ── Toast ── */}
      {toast && (
        <div className={`fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-lg text-sm font-medium max-w-md
          ${toast.type === "success" ? "bg-emerald-500 text-white"
            : toast.type === "error" ? "bg-red-500 text-white"
            : toast.type === "warning" ? "bg-amber-500 text-white"
            : "bg-indigo-500 text-white"}`}>
          <span className="flex-1">{toast.message}</span>
          <button onClick={() => setToast(null)} className="ml-1 opacity-70 hover:opacity-100 shrink-0">&#x2715;</button>
        </div>
      )}

      {/* ── Files Modal ── */}
      {filesModalOpen && (
        <div className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col max-h-[80vh]">
            {/* Modal header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-800">Uploaded Files</h3>
                {filesModalRow && (
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {filesModalRow.trade_name} &middot; {filesModalRow.period} &middot;
                    <span className="ml-1 font-semibold text-indigo-700">{filesModalRow.gst_bill}</span>
                  </p>
                )}
              </div>
              <button onClick={() => setFilesModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            {/* Modal body */}
            <div className="flex-1 overflow-y-auto p-4">
              {filesModalLoading ? (
                <div className="py-10">
                  <LoadingCard text="Loading files..." />
                </div>
              ) : filesModalData.length === 0 ? (
                <div className="text-center py-10 text-slate-400 text-sm">No files found.</div>
              ) : (
                <div className="space-y-2">
                  {filesModalData.map((f) => (
                    <div key={f.doc_id} className="flex items-center gap-3 px-3 py-2.5 rounded-xl border border-slate-100 bg-slate-50 hover:bg-indigo-50/50 hover:border-indigo-100 transition group">
                      <div className="w-8 h-8 rounded-lg bg-indigo-100 flex items-center justify-center shrink-0">
                        <svg className="w-4 h-4 text-indigo-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-slate-700 truncate">{f.doc_name}</p>
                        <p className="text-[10px] text-slate-400 truncate">{f.doc_path}</p>
                      </div>
                      {f.doc_url && (
                        <a href={f.doc_url} target="_blank" rel="noopener noreferrer"
                          className="px-2.5 py-1 text-[10px] font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition opacity-0 group-hover:opacity-100">
                          Open
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Header ── */}
      <PageHeader category="GST" title="Invoice Management" />

      {/* ── Body ── */}
      <div className="flex-1 overflow-hidden p-4 flex gap-4">

        {/* ══ LEFT: Upload Card ══ */}
        <div className="w-80 shrink-0 flex flex-col bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">

          {/* Card header */}
          <div className="px-4 py-3 bg-indigo-50 border-b border-indigo-100 flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-indigo-500 flex items-center justify-center">
              <svg className="w-3.5 h-3.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
              </svg>
            </div>
            <h2 className="text-xs font-bold text-indigo-800 uppercase tracking-wide">Upload Invoices</h2>
          </div>

          {/* Form fields */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">

            {/* Group */}
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Group <span className="text-red-400">*</span>
              </label>
              <FSelect value={upGroup} options={groupOptions} loading={lovLoading}
                onChange={(v) => { setUpGroup(v); setUpClient(""); setUpGstn(""); }}
                placeholder="Select group" />
            </div>

            {/* Client */}
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Client <span className="text-red-400">*</span>
              </label>
              <FSelect value={upClient} options={upClientOptions}
                onChange={(v) => { setUpClient(v); setUpGstn(""); }}
                disabled={!upGroup} placeholder="Select client" />
            </div>

            {/* GSTN */}
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                GSTN <span className="text-red-400">*</span>
              </label>
              <FSelect value={upGstn} options={upGstnOptions}
                onChange={setUpGstn}
                disabled={!upClient} placeholder="Select GSTN" />
            </div>

            {/* Period */}
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Period <span className="text-red-400">*</span>
              </label>
              <FSelect value={upPeriod} options={MONTH_OPTIONS}
                onChange={setUpPeriod}
                disabled={!upClient} placeholder="Select period" />
            </div>

            {/* Bill Type */}
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Bill Type <span className="text-red-400">*</span>
              </label>
              <FSelect value={upBillType}
                options={BILL_TYPES}
                onChange={setUpBillType}
                disabled={!upClient} placeholder="Select type" />
            </div>

            {/* Toggles row */}
            <div className="flex items-center gap-4 pt-1 pb-1">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <Toggle on={upFullDoc} onToggle={() => setUpFullDoc(!upFullDoc)} />
                <span className="text-[11px] font-semibold text-slate-600">Full Document</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <Toggle on={upCancelBill} onToggle={() => setUpCancelBill(!upCancelBill)} />
                <span className="text-[11px] font-semibold text-slate-600">Cancelled Bill</span>
              </label>
            </div>

            {/* Split Pages */}
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Split Pages <span className="text-slate-300">(PDF only)</span>
              </label>
              <FSelect
                value={upSplitPages}
                options={SPLIT_PAGES_OPTIONS.map((o) => ({ label: o.name, value: String(o.code) }))}
                onChange={setUpSplitPages}
                placeholder="Select…" />
            </div>

            {/* File drop zone */}
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Files <span className="text-red-400">*</span>
              </label>
              <div
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition
                  ${dragging ? "border-indigo-400 bg-indigo-50" : "border-slate-200 hover:border-indigo-300 hover:bg-slate-50/80"}`}>
                <svg className="w-6 h-6 text-slate-300 mx-auto mb-1.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
                </svg>
                <p className="text-[11px] text-slate-400">
                  {upFiles.length > 0
                    ? <span className="text-indigo-600 font-semibold">{upFiles.length} file(s) selected</span>
                    : <><span className="text-indigo-600 font-semibold">Click to select</span> or drag files here</>
                  }
                </p>
                <p className="text-[10px] text-slate-300 mt-0.5">PDF, Excel supported</p>
                <input ref={fileInputRef} type="file" multiple
                  className="hidden"
                  onChange={(e) => {
                    setUpFiles(Array.from(e.target.files ?? []));
                  }} />
              </div>
            </div>

            {/* Selected files list */}
            {upFiles.length > 0 && (
              <div className="space-y-1">
                {upFiles.map((f, idx) => {
                  const prog = uploadProgress.find((p) => p.file === f.name || p.file === sanitizeFilename(f.name));
                  return (
                    <div key={idx} className="flex items-center gap-2 px-2.5 py-1.5 bg-slate-50 rounded-lg">
                      <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        prog?.status === "done" ? "bg-indigo-500"
                        : prog?.status === "error" ? "bg-red-400"
                        : prog?.status === "uploading" ? "bg-amber-400 animate-pulse"
                        : "bg-slate-300"}`} />
                      <span className="text-[11px] text-slate-600 truncate flex-1">{f.name}</span>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {(f.size / 1024).toFixed(0)} KB
                      </span>
                      {!uploading && (
                        <button onClick={(e) => { e.stopPropagation(); setUpFiles((p) => p.filter((_, i) => i !== idx)); }}
                          className="text-slate-300 hover:text-red-400 transition">
                          <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Upload button */}
          <div className="shrink-0 px-4 py-3 border-t border-slate-100 bg-white">
            <button
              onClick={handleUpload}
              disabled={uploading || !upClient || !upPeriod || !upBillType || !upGstn || upFiles.length === 0}
              className="w-full flex items-center justify-center gap-2 py-2 px-4 text-xs font-bold text-white bg-indigo-500 hover:bg-indigo-600 disabled:bg-indigo-300 rounded-xl transition shadow-sm shadow-indigo-200">
              {uploading
                ? <><LoadingCard text="Uploading…" className="py-2" />
                </>
                : <><svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
                  </svg>Upload Files</>
              }
            </button>
            {upFiles.length > 0 && !uploading && (
              <button onClick={resetUploadForm}
                className="w-full mt-1.5 py-1.5 text-[11px] text-slate-400 hover:text-slate-600 text-center transition">
                Clear form
              </button>
            )}
          </div>
        </div>

        {/* ══ RIGHT: Search & Browse Card ══ */}
        <div className="flex-1 flex flex-col bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden min-w-0">

          {/* Card header */}
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-100 flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-slate-700 flex items-center justify-center">
              <svg className="w-3.5 h-3.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <circle cx="11" cy="11" r="8" /><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35" />
              </svg>
            </div>
            <h2 className="text-xs font-bold text-slate-700 uppercase tracking-wide">Browse Uploads</h2>
            {searched && (
              <span className="ml-auto px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-600 text-[10px] font-bold">
                {searchResults.length} result{searchResults.length !== 1 ? "s" : ""}
              </span>
            )}
          </div>

          {/* Search filters */}
          <div className="shrink-0 px-4 py-3 border-b border-slate-100 bg-white">
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-36">
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Group</label>
                <FSelect value={srchGroup} options={groupOptions} loading={lovLoading}
                  onChange={(v) => { setSrchGroup(v); setSrchClient(""); setSrchGstn(""); }}
                  placeholder="All groups" />
              </div>
              <div className="w-48">
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Client</label>
                <FSelect value={srchClient} options={srchClientOptions}
                  onChange={(v) => { setSrchClient(v); setSrchGstn(""); }}
                  placeholder="All clients" />
              </div>
              <div className="w-40">
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">GSTN</label>
                <FSelect value={srchGstn} options={srchGstnOptions}
                  onChange={setSrchGstn}
                  disabled={!srchClient} placeholder="All GSTNs" />
              </div>
              <div className="w-32">
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Period</label>
                <FSelect value={srchPeriod} options={MONTH_OPTIONS}
                  onChange={setSrchPeriod} placeholder="All periods" />
              </div>
              <div className="w-28">
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Bill Type</label>
                <FSelect value={srchBillType}
                  options={BILL_TYPES}
                  onChange={setSrchBillType} placeholder="All types" />
              </div>

              <div className="flex items-center gap-2 pb-0.5">
                <button onClick={handleSearchClick} disabled={searching || clientsLoading}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-500 hover:bg-indigo-600 disabled:bg-indigo-300 rounded-lg transition min-w-[90px] justify-center">
                  {searching ? (
                    <>
                      <SmallSpinner />
                      <span>Search</span>
                    </>
                  ) : (
                    <>
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                        <circle cx="11" cy="11" r="8" /><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35" />
                      </svg>
                      <span>Search</span>
                    </>
                  )}
                </button>
                <button onClick={resetSearch}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition">
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
                  </svg>
                  Reset
                </button>
              </div>
            </div>
          </div>

          {/* Results table */}
          <div className="flex-1 overflow-auto">
            {!searched ? (
              <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-3 py-20">
                <svg className="w-12 h-12 opacity-20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                </svg>
                <p className="text-sm font-medium">Use filters above to search uploaded invoices</p>
                <p className="text-xs opacity-60">Filter by client, period, bill type or GSTN</p>
              </div>
            ) : searching ? (
              <div className="py-20">
                <LoadingCard text="Searching..." />
              </div>
            ) : searchResults.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-3 py-20">
                <svg className="w-10 h-10 opacity-20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.182 16.318A4.486 4.486 0 0012.016 15a4.486 4.486 0 00-3.198 1.318M21 12a9 9 0 11-18 0 9 9 0 0118 0zM9.75 9.75c0 .414-.168.75-.375.75S9 10.164 9 9.75 9.168 9 9.375 9s.375.336.375.75zm-.375 0h.008v.015h-.008V9.75zm5.625 0c0 .414-.168.75-.375.75s-.375-.336-.375-.75.168-.75.375-.75.375.336.375.75zm-.375 0h.008v.015h-.008V9.75z" />
                </svg>
                <p className="text-sm font-medium">No records found</p>
              </div>
            ) : (
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
                    <th className="px-4 py-2.5 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider">Client</th>
                    <th className="px-3 py-2.5 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider">Period</th>
                    <th className="px-3 py-2.5 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider">Bill Type</th>
                    <th className="px-3 py-2.5 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider">GSTN</th>
                    <th className="px-3 py-2.5 text-center text-[10px] font-bold text-slate-500 uppercase tracking-wider">Full Doc</th>
                    <th className="px-3 py-2.5 text-center text-[10px] font-bold text-slate-500 uppercase tracking-wider">Cancelled</th>
                    <th className="px-3 py-2.5 text-center text-[10px] font-bold text-slate-500 uppercase tracking-wider">Status</th>
                    <th className="px-3 py-2.5 text-center text-[10px] font-bold text-slate-500 uppercase tracking-wider w-16">Files</th>
                  </tr>
                </thead>
                <tbody>
                  {searchResults.map((row, idx) => (
                    <tr key={`${row.client_id}-${row.period}-${row.gst_bill}`}
                      onClick={() => openFilesModal(row)}
                      className={`border-b border-slate-50 cursor-pointer transition hover:bg-indigo-50/60 active:bg-indigo-100/60
                        ${idx % 2 === 0 ? "bg-white" : "bg-slate-50/40"}`}>
                      <td className="px-4 py-2 font-semibold text-slate-700">{row.trade_name}</td>
                      <td className="px-3 py-2 text-slate-600">{row.period}</td>
                      <td className="px-3 py-2">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[10px] font-bold border border-indigo-100">
                          {row.gst_bill}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-slate-500 font-mono text-[10px]">{getRegNo(row.gstn_reg_id)}</td>
                      <td className="px-3 py-2 text-center">
                        {row.full_doc_up
                          ? <span className="inline-block w-4 h-4 rounded-full bg-indigo-100 text-indigo-600 text-[9px] font-bold leading-4 text-center">✓</span>
                          : <span className="text-slate-300">—</span>}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {row.cancelled_bill_flag
                          ? <span className="inline-block w-4 h-4 rounded-full bg-red-100 text-red-500 text-[9px] font-bold leading-4 text-center">✓</span>
                          : <span className="text-slate-300">—</span>}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <StatusBadge processed={row.processed} />
                      </td>
                      <td className="px-3 py-2 text-center">
                        <button
                          onClick={(e) => { e.stopPropagation(); openFilesModal(row); }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition">
                          <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 014.5 9.75h15A2.25 2.25 0 0121.75 12v.75m-8.69-6.44l-2.12-2.12a1.5 1.5 0 00-1.061-.44H4.5A2.25 2.25 0 002.25 6v12a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9a2.25 2.25 0 00-2.25-2.25h-5.379a1.5 1.5 0 01-1.06-.44z" />
                          </svg>
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}

// ─── Wrapper ──────────────────────────────────────────────────────────────────

export default function GstInvoicePageWrapper() {
  return (
    <Suspense fallback={<LoadingCard text="Loading..." /> }>
      <GstInvoicePage />
    </Suspense>
  );
}
