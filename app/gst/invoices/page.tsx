"use client";

import { useState, useEffect, useMemo, useCallback, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { decrypt } from "@/app/lib/crypto";
import { useLOV } from "@/app/hooks/useLOV";
import LoadingCard from "@/app/components/LoadingCard";
import PageHeader from "../../components/PageHeader";
import SearchSelect from "@/app/components/SearchSelect";
import { nowTimestamp } from "@/app/lib/utils";
import SmallSpinner from "@/app/components/SmallSpinner";


// â”€â”€â”€ Constants â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const UPLOAD_BUCKET = "inv-processing";

const SPLIT_PAGES_OPTIONS = [
  { name: "No Split",            code: 0 },
  { name: "1 Page Per Invoice",   code: 1 },
  { name: "2 Pages Per Invoice",  code: 2 },
  { name: "3 Pages Per Invoice",  code: 3 },
  { name: "4 Pages Per Invoice",  code: 4 },
  { name: "5 Pages Per Invoice",  code: 5 },
  { name: "Customâ€¦",             code: -1 },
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
    const label = `${months[d.getMonth()]}-${String(d.getFullYear()).slice(-2)}`;
    options.push({ label, value: label });
  }
  return options;
}
const MONTH_OPTIONS = generateMonthOptions();


// â”€â”€â”€ Queries & Mutations â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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
  query full_doc_check($gstn_reg_id: Int!, $period: String!, $bill_type: String!) {
    inv_processing_inv_group_t(where: {
      _and: {
        gstn_reg_id: { _eq: $gstn_reg_id }
        period: { _eq: $period }
        bill_type: { _eq: $bill_type }
        full_doc_up: { _eq: true }
      }
    }) { id }
  }
`;

const QUERY_FETCH_GROUP_TASK = `
  query fetch_group_task($gstn_reg_id: Int!, $period: String!, $bill_type: String!) {
    inv_processing_inv_group_t(where: {
      _and: {
        gstn_reg_id: { _eq: $gstn_reg_id }
        period: { _eq: $period }
        bill_type: { _eq: $bill_type }
      }
    }, order_by: { id: desc }, limit: 1) { id task_id }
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

const MUTATION_CALL_FN = `
  mutation call_fn($object: sysadmin_hasura_obj_exe_t_insert_input!) {
    action: insert_sysadmin_hasura_obj_exe_t(objects: [$object]) {
      returning { response }
    }
  }
`;

const MUTATION_INSERT_TASK_UPDATE = `
  mutation insert_task_update($objects: [task_task_update_t_insert_input!]!) {
    insert_task_task_update_t(objects: $objects) {
      returning { task_update_id }
    }
  }
`;

const QUERY_FETCH_TASK_BY_ID = `
  query fetch_task_by_id($task_id: Int!) {
    task_task_t(where: { task_id: { _eq: $task_id } }, limit: 1) {
      task_id subject description
    }
  }
`;

const QUERY_FETCH_TASK = `
  query fetch_gst_task($client_id: Int!, $period: String!, $gst_reg_id: Int!, $bill_type: String) {
    task_task_t(where: {
      _and: [
        { client_id:  { _eq: $client_id } }
        { period:     { _eq: $period } }
        { gst_reg_id: { _eq: $gst_reg_id } }
        { _or: [
          { bill_type: { _eq: $bill_type } }
          { bill_type: { _is_null: true } }
        ] }
      ]
    }, order_by: { task_id: desc }, limit: 1) {
      task_id subject description
    }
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

const MUTATION_INSERT_WARNINGLOG = `
  mutation insert_warninglog($objects: [sysadmin_warninglog_insert_input!]!) {
    insert_sysadmin_warninglog(objects: $objects) {
      affected_rows
    }
  }
`;

const CHECK_HASH_API = "/api/finance/check-invoice-upload";

// â”€â”€â”€ Types â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

interface StagedFile {
  file: File;
  hash: string | null;
  pdfPageCount?: number;
  invoiceCount?: number;
  originalInvoiceCount?: number;  // computed value before any manual edit
}

// â”€â”€â”€ Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "");
}



async function getPdfPageCount(file: File): Promise<number> {
  try {
    const buffer = await file.arrayBuffer();
    const text = new TextDecoder("latin1").decode(buffer);
    // Method 1: count individual /Type /Page entries (not /Pages parent nodes)
    const pageTypeMatches = [...text.matchAll(/\/Type\s*\/Page(?!s)/g)];
    if (pageTypeMatches.length > 0) return pageTypeMatches.length;
    // Method 2: highest /Count value from the Pages tree dictionary
    const countMatches = [...text.matchAll(/\/Count\s+(\d+)/g)];
    if (countMatches.length > 0) return Math.max(...countMatches.map((m) => parseInt(m[1], 10)));
    return 0;
  } catch {
    return 0;
  }
}

// â”€â”€â”€ Micro-components â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€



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

// â”€â”€â”€ Main Page â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function GstInvoicePage() {
  const { data: session, status } = useSession();
  const { data: lovData, loading: lovLoading } = useLOV(["Group", "Task Status", "Services"]);
  const searchParams = useSearchParams();

  const getLovId = useCallback(
    (field: string, value: string): number | null => {
      const all = lovData[field] ?? [];
      const found = all.find((l: any) => l.label === value);
      return found ? Number(found.value) : null;
    },
    [lovData]
  );

  // Resolved LOV IDs — no hardcoding, survives migration
  // ── URL param prefill (from task page navigation) ──────────────────────────
  const paramTaskId   = searchParams.get("task_id");     // set when navigating from task page
  const paramClientId = searchParams.get("client_id");
  const paramPeriod   = searchParams.get("task_period"); // "January" format
  const paramFinYear  = searchParams.get("fin_year");    // "2024-25" format
  const paramGstRegId = searchParams.get("gst_reg_id");  // gstn reg_typ_id
  const paramBillType = searchParams.get("bill_type");   // "Purchase" / "Sales"

  // ── Full doc task close modal state ────────────────────────────────────────
  const [showFullDocModal, setShowFullDocModal] = useState(false);
  const [fullDocSubmitting, setFullDocSubmitting] = useState(false);
  const [fullDocTaskSub,  setFullDocTaskSub]  = useState("");
  const [fullDocTaskDesc, setFullDocTaskDesc] = useState("");
  const [fullDocTimeSpent, setFullDocTimeSpent] = useState("");
  const [pendingFullDocState, setPendingFullDocState] = useState<{
    clientId: number; billType: string; gstnRegId: number; period: string; rawPeriod: string;
    groupTaskId: number | null; expectedDocs: string;
    groupLabel: string; clientName: string; finYear: string;
  } | null>(null);
  const [pendingTaskInfo, setPendingTaskInfo] = useState<{ subject: string | null; description: string | null } | null | undefined>(undefined);

  // Client master list
  const [clients, setClients] = useState<GstClient[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);

  // â”€â”€ Upload form state â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const [upGroup, setUpGroup] = useState("");
  const [upClient, setUpClient] = useState("");
  const [upGstnText, setUpGstnText] = useState("");   // free-text GST number
  const [upGstnRegId, setUpGstnRegId] = useState<number | null>(null);  // resolved reg_typ_id
  const [upPeriod, setUpPeriod] = useState(MONTH_OPTIONS[1]?.value ?? "");
  const [upBillType, setUpBillType] = useState("");
  const [upFullDoc, setUpFullDoc] = useState(false);
  const [upExpectedDocs, setUpExpectedDocs] = useState("");  // required when upFullDoc=true
  const [upCancelBill, setUpCancelBill] = useState(false);
  // staging: files being selected before queuing
  const [stageSplit, setStageSplit] = useState("0");
  const [stageCustomSplit, setStageCustomSplit] = useState("");
  const [editingInvCount, setEditingInvCount] = useState<{ bi: number; fi: number; val: string } | null>(null);
  const [stageFiles, setStageFiles] = useState<File[]>([]);
  const [stageDragging, setStageDragging] = useState(false);
  const stageFileInputRef = useRef<HTMLInputElement>(null);
  // batches queued for final submit
  const [stagedBatches, setStagedBatches] = useState<{ splitPages: string; files: StagedFile[] }[]>([]);

  // Upload progress tracking
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ file: string; status: "pending" | "uploading" | "done" | "error" }[]>([]);
  const [hashChecking, setHashChecking] = useState(false);

  // â”€â”€ Search form state â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const [srchGroup, setSrchGroup] = useState("");
  const [srchClient, setSrchClient] = useState("");
  const [srchGstn, setSrchGstn] = useState("");
  const [srchPeriod, setSrchPeriod] = useState(MONTH_OPTIONS[1]?.value ?? "");
  const [srchBillType, setSrchBillType] = useState("");
  const [searchResults, setSearchResults] = useState<UploadRow[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);

  // â”€â”€ Files modal â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const [filesModalOpen, setFilesModalOpen] = useState(false);
  const [filesModalRow, setFilesModalRow] = useState<UploadRow | null>(null);
  const [filesModalData, setFilesModalData] = useState<UploadFile[]>([]);
  const [filesModalLoading, setFilesModalLoading] = useState(false);

  // Right panel tab
  const [rightTab, setRightTab] = useState<"queue" | "browse">("queue");

  // Toast
  const [toast, setToast] = useState<{ type: "success" | "error" | "info" | "warning"; message: string } | null>(null);
  const showToast = useCallback((type: "success" | "error" | "info" | "warning", message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 5000);
  }, []);

  // â”€â”€ Derived options â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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
    if (!regTypId) return "â€”";
    for (const c of clients) {
      const r = c.reg_nos.find((x) => x.reg_typ_id === regTypId);
      if (r) return r.reg_no;
    }
    return String(regTypId);
  }, [clients]);

  const selectedUpClient = useMemo(() =>
    clients.find((c) => String(c.client_id) === upClient) ?? null,
    [clients, upClient]);

  // â”€â”€ Effects â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  useEffect(() => {
    if (status !== "authenticated") return;
    fetchClients();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  // Prefill upload form from URL params (navigated from task page)
  const prefillAppliedRef = useRef(false);
  useEffect(() => {
    if (prefillAppliedRef.current) return;
    if (!paramClientId || clients.length === 0) return;
    const c = clients.find((x) => String(x.client_id) === paramClientId);
    if (!c) return;
    prefillAppliedRef.current = true;
    setUpGroup(String(c.group_id));
    setUpClient(String(c.client_id));
    // Prefill GSTN: prefer URL param gst_reg_id, else auto-select if only one
    if (paramGstRegId) {
      const reg = c.reg_nos.find((r) => String(r.reg_typ_id) === paramGstRegId);
      if (reg) { setUpGstnText(reg.reg_no); setUpGstnRegId(reg.reg_typ_id); }
    } else if (c.reg_nos.length === 1) {
      setUpGstnText(c.reg_nos[0].reg_no);
      setUpGstnRegId(c.reg_nos[0].reg_typ_id);
    }
    // Prefill bill type from URL param
    if (paramBillType) setUpBillType(paramBillType);
    // Set period: if already in "Mon-YY" format use directly, else convert full month name + fin_year
    if (paramPeriod) {
      if (MONTH_OPTIONS.some((o) => o.value === paramPeriod)) {
        // Already in short format e.g. "Mar-26" (stored by Appsmith-created tasks)
        setUpPeriod(paramPeriod);
      } else if (paramFinYear) {
        // Full month name e.g. "March" + "2025-26" → "Mar-26"
        const full  = ["January","February","March","April","May","June","July","August","September","October","November","December"];
        const short = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
        const idx = full.indexOf(paramPeriod);
        if (idx >= 0) {
          const parts   = paramFinYear.split("-");
          const fyStart = parseInt(parts[0], 10);
          const fyEnd   = 2000 + parseInt(parts[1], 10);
          const yr      = idx < 3 ? String(fyEnd).slice(-2) : String(fyStart).slice(-2);
          const converted = `${short[idx]}-${yr}`;
          if (MONTH_OPTIONS.some((o) => o.value === converted)) setUpPeriod(converted);
        }
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clients, paramClientId, paramPeriod, paramFinYear, paramGstRegId, paramBillType]);

  // When client changes via dropdown: auto-fill GSTN text if only one option
  useEffect(() => {
    if (!upClient) return;
    const c = clients.find((x) => String(x.client_id) === upClient);
    if (!c) return;
    if (c.reg_nos.length === 1) {
      setUpGstnText(c.reg_nos[0].reg_no);
      setUpGstnRegId(c.reg_nos[0].reg_typ_id);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upClient, clients]);

  // When GSTN text reaches 15 chars and matches a known registration: auto-set group/client
  useEffect(() => {
    if (!upGstnText) { setUpGstnRegId(null); return; }
    if (upGstnText.length < 15) { setUpGstnRegId(null); return; }
    const upper = upGstnText.toUpperCase();
    for (const c of clients) {
      const r = c.reg_nos.find((x) => x.reg_no.toUpperCase() === upper);
      if (r) {
        setUpGroup(String(c.group_id));
        setUpClient(String(c.client_id));
        setUpGstnRegId(r.reg_typ_id);
        return;
      }
    }
    setUpGstnRegId(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upGstnText, clients]);

  async function fetchClients() {
    setClientsLoading(true);
    try {
      const data = await gql(QUERY_GST_CLIENTS);
      const raw: any[] = data?.party_client_t ?? [];
      const mapped: GstClient[] = raw.map((r) => ({
        client_id: r.client_id,
        trade_name: r.trade_name ?? "â€”",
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

  // â”€â”€ Upload handler â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  function addFilesToBatch(files: StagedFile[], splitPages: string) {
    if (files.length === 0) return;
    setStagedBatches((prev) => {
      const existing = prev.findIndex((b) => b.splitPages === splitPages);
      if (existing >= 0) {
        const updated = [...prev];
        updated[existing] = { ...updated[existing], files: [...updated[existing].files, ...files] };
        return updated;
      }
      return [...prev, { splitPages, files }];
    });
  }

  async function handleAddBatch() {
    if (stageFiles.length === 0) {
      showToast("error", "Please select at least one file.");
      return;
    }
    const splitPages = stageSplit === "-1" ? (Number(stageCustomSplit) || 0) : (Number(stageSplit) || 0);
    if (splitPages > 0 && stageFiles.length > 1) {
      showToast("error", "Only one file allowed per batch when Split Pages is enabled.");
      return;
    }

    setHashChecking(true);
    const uniqueFiles: StagedFile[] = [];
    const skippedNames: string[] = [];

    // Build sets from files already sitting in the queue
    const queuedNames = new Set<string>(
      stagedBatches.flatMap((b) => b.files.map((sf) => sanitizeFilename(sf.file.name)))
    );
    const queuedHashes = new Set<string>(
      stagedBatches.flatMap((b) =>
        b.files.filter((sf) => sf.hash != null).map((sf) => sf.hash as string)
      )
    );
    // Track names/hashes seen within the current selection to catch in-selection duplicates
    const seenNamesThisBatch = new Set<string>();
    const seenHashesThisBatch = new Set<string>();

    try {
      for (const file of stageFiles) {
        const cleanName = sanitizeFilename(file.name);

        // Check filename against queue and current selection
        if (queuedNames.has(cleanName) || seenNamesThisBatch.has(cleanName)) {
          skippedNames.push(file.name);
          continue;
        }

        try {
          const fd = new FormData();
          fd.append("file", file);
          const res = await fetch(CHECK_HASH_API, { method: "POST", body: fd });
          const result: any = res.ok
            ? await res.text().then(async (t) => JSON.parse(await decrypt(t))).catch(() => null)
            : null;

          if (result?.status === false) {
            // Duplicate confirmed by DB
            skippedNames.push(file.name);
          } else {
            const hash: string | null = result?.sha256_hash ?? null;
            // Check hash against queue and current selection
            if (hash && (queuedHashes.has(hash) || seenHashesThisBatch.has(hash))) {
              skippedNames.push(file.name);
            } else {
              if (hash) { seenHashesThisBatch.add(hash); }
              seenNamesThisBatch.add(cleanName);
              uniqueFiles.push({ file, hash });
            }
          }
        } catch {
          // Hash check failed â€” treat as unique (non-blocking)
          seenNamesThisBatch.add(cleanName);
          uniqueFiles.push({ file, hash: null });
        }
      }
    } finally {
      setHashChecking(false);
    }

    if (skippedNames.length > 0) {
      showToast("warning", `Skipped ${skippedNames.length} duplicate file(s): ${skippedNames.join(", ")}`);
    }

    if (uniqueFiles.length === 0) {
      setStageFiles([]);
      if (stageFileInputRef.current) stageFileInputRef.current.value = "";
      return;
    }

    // Read PDF page count and compute invoice count when split is enabled
    const enhancedFiles: StagedFile[] = [];
    const invalidFiles: { name: string; pages: number }[] = [];

    await Promise.all(
      uniqueFiles.map(async (sf) => {
        if (splitPages > 0 && sf.file.name.toLowerCase().endsWith(".pdf")) {
          const pdfPageCount = await getPdfPageCount(sf.file);
          if (pdfPageCount > 0 && pdfPageCount % splitPages !== 0) {
            invalidFiles.push({ name: sf.file.name, pages: pdfPageCount });
          } else {
            const invoiceCount = pdfPageCount > 0 ? Math.ceil(pdfPageCount / splitPages) : undefined;
            enhancedFiles.push({ ...sf, pdfPageCount, invoiceCount, originalInvoiceCount: invoiceCount });
          }
        } else {
          enhancedFiles.push(sf);
        }
      })
    );

    if (invalidFiles.length > 0) {
      const details = invalidFiles
        .map((f) => `"${f.name}" has ${f.pages} pages, which is not divisible by ${splitPages}`)
        .join("; ");
      showToast("error", `Split mismatch â€” ${details}. Please fix the pages per invoice or re-upload the correct file.`);
      return;
    }

    if (enhancedFiles.length === 0) {
      showToast("warning", "No valid files to add after validation.");
      return;
    }

    addFilesToBatch(enhancedFiles, String(splitPages));
    setStageFiles([]);
    if (stageFileInputRef.current) stageFileInputRef.current.value = "";
    setRightTab("queue");
  }

  async function handleUpload() {
    if (!upClient || !upPeriod || !upBillType || !upGstnText) {
      showToast("error", "Please fill all required fields: Client, GSTN, Period, Bill Type.");
      return;
    }
    if (!upGstnRegId) {
      showToast("error", "GSTN number not found in the system. Please verify and retry.");
      return;
    }
    if (stagedBatches.length === 0) {
      showToast("error", "Please add at least one batch to the upload queue.");
      return;
    }

    // Check full doc permission
    if (upFullDoc) {
      if (!upExpectedDocs || Number(upExpectedDocs) <= 0) {
        showToast("error", "Please enter a valid Expected Documents count for Full Document upload.");
        return;
      }
      try {
        if (!upGstnRegId) throw new Error("GSTN not selected");
        const checkData = await gql(QUERY_FULL_DOC_CHECK, {
          gstn_reg_id: upGstnRegId,
          period: upPeriod,
          bill_type: upBillType,
        });
        if ((checkData?.inv_processing_inv_group_t?.length ?? 0) > 0) {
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

    // Flatten all batches
    const allItems = stagedBatches.flatMap((batch, bi) =>
      batch.files.map((sf) => ({
        sf,
        splitPages: batch.splitPages,
        progressKey: `${bi}-${sanitizeFilename(sf.file.name)}`,
      }))
    );

    setUploading(true);
    setUploadProgress(allItems.map((item) => ({ file: item.progressKey, status: "pending" as const })));

    const userId = (session?.user as any)?.userId ?? null;
    const recordsToInsert: any[] = [];
    const stagedSfs: StagedFile[] = [];   // parallel to recordsToInsert â€” for warninglog
    const skipped: string[] = [];

    try {
      for (const item of allItems) {
        const { sf, splitPages, progressKey } = item;
        const file = sf.file;
        const cleanName = sanitizeFilename(file.name);
        const splitPagesNum = Number(splitPages) || 0;

        setUploadProgress((p) => p.map((x) => x.file === progressKey ? { ...x, status: "uploading" } : x));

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
          setUploadProgress((p) => p.map((x) => x.file === progressKey ? { ...x, status: "error" } : x));
          skipped.push(cleanName);
          continue;
        }

        const upData = JSON.parse(await decrypt(await uploadRes.text()));
        if (!uploadRes.ok || !upData.url) {
          setUploadProgress((p) => p.map((x) => x.file === progressKey ? { ...x, status: "error" } : x));
          skipped.push(cleanName);
          continue;
        }

        const url: string = upData.url;
        const withoutProtocol = url.split("://")[1] ?? "";
        const pathParts = withoutProtocol.split("/").slice(1);
        const bucketName = pathParts[0] ?? UPLOAD_BUCKET;
        const fileName = pathParts[pathParts.length - 1] ?? cleanName;
        const docPath = pathParts.slice(1, -1).join("/") + "/" + fileName;

        const record: Record<string, unknown> = {
          client_id: Number(upClient),
          gst_bill: upBillType,
          period: upPeriod,
          gstn_reg_id: upGstnRegId,
          full_doc_up: upFullDoc,
          cancelled_bill_flag: upCancelBill,
          doc_name: fileName,
          doc_path: docPath,
          doc_bucket: bucketName,
          doc_url: url,
          doc_hash: sf.hash ?? null,
          created_by: userId,
          last_updated_by: userId,
          creation_date: nowTimestamp(),
          last_updated_date: nowTimestamp(),
        };

        if (file.name.toLowerCase().endsWith(".pdf") && splitPagesNum > 0 && sf.invoiceCount !== undefined) {
          record.inv_split_count = sf.invoiceCount;
        }

        if (file.name.toLowerCase().endsWith(".pdf") && sf.pdfPageCount !== undefined && sf.pdfPageCount > 0) {
          record.number_of_invoices = sf.pdfPageCount;
        }

        recordsToInsert.push(record);
        stagedSfs.push(sf);
        setUploadProgress((p) => p.map((x) => x.file === progressKey ? { ...x, status: "done" } : x));
      }

      if (recordsToInsert.length === 0) {
        showToast("warning", skipped.length ? `All files failed to upload: ${skipped.join(", ")}` : "Nothing to insert.");
        return;
      }

      // Insert all records
      const insertResult = await gql(MUTATION_INSERT_UPLOADS, { objects: recordsToInsert });
      const returnedDocs: { doc_id: string; doc_name: string }[] =
        insertResult?.insert_inv_processing_inv_up_doc_t?.returning ?? [];

      // Write warninglog entries for any files whose invoice count was manually edited
      const warnLogs: any[] = [];
      stagedSfs.forEach((sf, idx) => {
        if (
          sf.originalInvoiceCount !== undefined &&
          sf.invoiceCount !== undefined &&
          sf.invoiceCount !== sf.originalInvoiceCount
        ) {
          const docId = returnedDocs[idx]?.doc_id ?? sf.file.name;
          warnLogs.push({
            ref_table: "inv_processing_inv_up_doc_t",
            collide_id: String(docId),
            description:
              `Invoice count manually edited for "${sf.file.name}": ` +
              `computed ${sf.originalInvoiceCount} (${sf.pdfPageCount} pages) â†’ changed to ${sf.invoiceCount}`,
            collide_with: String(sf.originalInvoiceCount),
            created_by: userId ?? -1,
            approve_flag: false,
          });
        }
      });
      if (warnLogs.length > 0) {
        try {
          await gql(MUTATION_INSERT_WARNINGLOG, { objects: warnLogs });
        } catch { /* warninglog failure is non-critical */ }
      }

      // If full doc: call complete_gst_group backend function, then prompt for task close
      if (upFullDoc) {
        const fnUserId = (session?.user as any)?.userId ?? null;

        // Step 1: complete_gst_group — MUST succeed before we open task close modal
        let cgGroupTaskId: number | null = null;
        try {
          const cgReq = {
            client_id:     Number(upClient),
            bill_type:     upBillType,
            gstn_reg_id:   upGstnRegId,
            period:        upPeriod,
            expected_docs: Number(upExpectedDocs) || 0,
          };
          console.log("[complete_gst_group] request:", cgReq);
          const cgRes = await gql(MUTATION_CALL_FN, {
            object: {
              user_id: fnUserId,
              obj_name: "inv_processing.complete_gst_group",
              request: cgReq,
            },
          });
          const cgResp = cgRes?.action?.returning?.[0]?.response;
          console.log("[complete_gst_group] response:", cgResp);
          if (cgResp?.status === "error") {
            showToast("error", cgResp.message || "Failed to mark full document group.");
            resetUploadForm();
            return;  // abort — don't open task close modal
          }
        } catch (e: any) {
          showToast("error", e.message || "Failed to mark full document group.");
          resetUploadForm();
          return;  // abort
        }

        // Step 2: Verify inv_group_t has a task_id linked (set by complete_gst_group)
        try {
          const grpData = await gql(QUERY_FETCH_GROUP_TASK, {
            gstn_reg_id: upGstnRegId!,
            period:      upPeriod,
            bill_type:   upBillType,
          });
          const grpRow = grpData?.inv_processing_inv_group_t?.[0] ?? null;
          cgGroupTaskId = grpRow?.task_id ?? null;
          console.log("[inv_group_t] row:", grpRow, "→ task_id:", cgGroupTaskId);
        } catch (e) {
          console.warn("[inv_group_t] fetch failed:", e);
        }

        // Step 3: Prepare modal state
        const shortMonths = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
        const fullMonths  = ["January","February","March","April","May","June","July","August","September","October","November","December"];
        const [monPart, yrPart] = upPeriod.split("-");
        const monIdx    = shortMonths.indexOf(monPart);
        const yrNum     = 2000 + parseInt(yrPart, 10);
        const finYear   = monIdx >= 3
          ? `${yrNum}-${String(yrNum + 1).slice(-2)}`
          : `${yrNum - 1}-${String(yrNum).slice(-2)}`;
        const taskPeriod  = fullMonths[monIdx] ?? upPeriod;
        const groupLabel  = groupOptions.find((g) => g.value === upGroup)?.label ?? upGroup;
        const clientName  = selectedUpClient?.trade_name ?? upClient;

        // Show "Do you want to close the task?" modal
        setPendingFullDocState({
          clientId:     Number(upClient),
          billType:     upBillType,
          gstnRegId:    upGstnRegId!,
          period:       taskPeriod,   // "January" — for display
          rawPeriod:    upPeriod,     // "Jan-25"  — for API calls
          groupTaskId:  cgGroupTaskId, // task_id from inv_group_t (set by complete_gst_group)
          expectedDocs: upExpectedDocs,
          groupLabel,
          clientName,
          finYear,
        });

        // Fetch existing task subject & description from task_t
        // If we navigated from the task page, task_id is in the URL — use it directly.
        // Otherwise fall back to filtering by client/period/gstn/bill_type.
        try {
          let taskRow: any = null;
          if (paramTaskId) {
            const byId = await gql(QUERY_FETCH_TASK_BY_ID, { task_id: Number(paramTaskId) });
            taskRow = byId?.task_task_t?.[0] ?? null;
          }
          if (!taskRow) {
            const byFilter = await gql(QUERY_FETCH_TASK, {
              client_id:  Number(upClient),
              period:     upPeriod,   // "Mar-26" format matching task_t.period
              gst_reg_id: upGstnRegId!,
              bill_type:  upBillType || null,
            });
            taskRow = byFilter?.task_task_t?.[0] ?? null;
          }
          setPendingTaskInfo(taskRow ? { subject: taskRow.subject ?? null, description: taskRow.description ?? null } : null);
        } catch {
          setPendingTaskInfo(null);
        }

        setFullDocTaskSub("");
        setFullDocTaskDesc("");
        setFullDocTimeSpent("");
        setShowFullDocModal(true);
      }

      const msg = skipped.length
        ? `${recordsToInsert.length} file(s) uploaded. Skipped: ${skipped.join(", ")}`
        : `${recordsToInsert.length} file(s) uploaded successfully!`;
      showToast("success", msg);
      if (!upFullDoc) resetUploadForm();

    } catch (e: any) {
      showToast("error", e.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  function resetUploadForm() {
    setUpGroup(""); setUpClient(""); setUpGstnText(""); setUpGstnRegId(null);
    setUpBillType(""); setUpPeriod(""); setUpFullDoc(false); setUpExpectedDocs(""); setUpCancelBill(false);
    setStageSplit("0"); setStageCustomSplit(""); setStageFiles([]); setStagedBatches([]); setUploadProgress([]);
    setHashChecking(false);
    setEditingInvCount(null);
    if (stageFileInputRef.current) stageFileInputRef.current.value = "";
    if (searchResults.length > 0) { setSearchResults([]); setSearched(false); }
  }

  // Submit full-doc task close (task.complete_gst_task)
  async function submitFullDocTask() {
    if (!pendingFullDocState) return;
    setFullDocSubmitting(true);
    try {
      const fnUserId = (session?.user as any)?.userId ?? null;
      const s = pendingFullDocState;
      const request: Record<string, unknown> = {
        client_id:     s.clientId,
        bill_type:     s.billType || null,
        gstn_reg_id:   s.gstnRegId,
        period:        s.rawPeriod,
        expected_docs: Number(s.expectedDocs) || 0,
        u_sub:         fullDocTaskSub  || null,
        u_desc:        fullDocTaskDesc || null,
        time_spent:    Number(fullDocTimeSpent) || 0,
      };
      // If complete_gst_group linked this group to a task, include task_id so backend can find it directly
      if (s.groupTaskId) request.task_id = s.groupTaskId;
      console.log("[complete_gst_task] request:", request);
      const fnRes = await gql(MUTATION_CALL_FN, {
        object: { user_id: fnUserId, obj_name: "task.complete_gst_task", request },
      });
      const resp = fnRes?.action?.returning?.[0]?.response;
      console.log("[complete_gst_task] response:", resp);
      if (resp?.status === "error") {
        showToast("error", resp.message || "Task completion failed.");
        return;
      }
      showToast("success", "Task closed successfully.");
    } catch (e: any) {
      showToast("error", e.message || "Task completion failed.");
    } finally {
      setFullDocSubmitting(false);
      setShowFullDocModal(false);
      setPendingFullDocState(null);
      setPendingTaskInfo(undefined);
      resetUploadForm();
    }
  }

  // â”€â”€ Search handler â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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
        trade_name: r.client_t?.trade_name ?? "â€”",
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

  // â”€â”€ View files modal â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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

  // â”€â”€ Drag-drop â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  function handleDrop(e: React.DragEvent) {
    e.preventDefault(); setStageDragging(false);
    const newFiles = Array.from(e.dataTransfer.files);
    setStageFiles((prev) => [...prev, ...newFiles]);
  }

  // â”€â”€â”€ Render â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  return (
    <div className="h-full flex flex-col overflow-hidden bg-slate-50">

      {/* â”€â”€ Toast â”€â”€ */}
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

      {/* â”€â”€ Files Modal â”€â”€ */}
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

      {/* â”€â”€ Header â”€â”€ */}
      <PageHeader category="GST" title="Invoice Management" />

      {/* â”€â”€ Body â”€â”€ */}
      <div className="flex-1 overflow-hidden p-4 flex gap-4">

        {/* Ã¢â€¢ÂÃ¢â€¢Â LEFT: Upload Card Ã¢â€¢ÂÃ¢â€¢Â */}
        <div className="w-80 shrink-0 flex flex-col bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">

          {/* Card header */}
          <div className="px-4 py-3 bg-indigo-50 border-b border-indigo-100 flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-indigo-500 flex items-center justify-center">
              <svg className="w-3.5 h-3.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
              </svg>
            </div>
            <h2 className="text-xs font-bold text-indigo-800 uppercase tracking-wide">Upload Invoices</h2>
            <button
              onClick={resetUploadForm}
              title="New â€” clear form"
              className="ml-auto flex items-center gap-1 text-[10px] font-semibold text-indigo-400 hover:text-indigo-700 transition">
              <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              New
            </button>
          </div>

          {/* Form fields */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">

            {/* GSTN â€” free text, auto-resolves group/client */}
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                GSTN <span className="text-red-400">*</span>
              </label>
              <input
                type="text"
                value={upGstnText}
                onChange={(e) => {
                  const v = e.target.value.toUpperCase();
                  setUpGstnText(v);
                  if (!v) { setUpGroup(""); setUpClient(""); setUpGstnRegId(null); }
                }}
                placeholder="Type GST number to searchâ€¦"
                maxLength={15}
                spellCheck={false}
                className={`w-full px-2.5 py-1.5 text-xs font-mono border rounded-lg bg-white
                  focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition
                  ${upGstnText && upGstnRegId ? "border-emerald-300 text-slate-800" :
                    upGstnText && upGstnText.length >= 15 && !upGstnRegId ? "border-red-300 text-red-700" :
                    "border-slate-200 text-slate-800"}`}
              />
              {upGstnText && upGstnRegId && (
                <p className="text-[10px] text-emerald-600 mt-1 flex items-center gap-1">
                  <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  {clients.find((c) => c.reg_nos.some((r) => r.reg_typ_id === upGstnRegId))?.trade_name ?? "Matched"}
                </p>
              )}
              {upGstnText && upGstnText.length >= 15 && !upGstnRegId && (
                <p className="text-[10px] text-red-500 mt-1">GSTN not found in system</p>
              )}
            </div>

            {/* Group + Client â€” for manual selection or shown auto-filled */}
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Group <span className="text-red-400">*</span>
              </label>
              <SearchSelect value={upGroup} options={groupOptions} loading={lovLoading}
                onChange={(v) => { setUpGroup(v); setUpClient(""); setUpGstnText(""); setUpGstnRegId(null); }}
                placeholder="Select group" />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Client <span className="text-red-400">*</span>
              </label>
              <SearchSelect value={upClient} options={upClientOptions}
                onChange={(v) => { setUpClient(v); setUpGstnText(""); setUpGstnRegId(null); }}
                disabled={!upGroup} placeholder="Select client" />
              {/* GSTN chips when client has multiple registrations */}
              {upClient && upGstnOptions.length > 1 && (
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {upGstnOptions.map((o) => (
                    <button key={o.value} type="button"
                      onClick={() => { setUpGstnText(o.label); setUpGstnRegId(Number(o.value)); }}
                      className={`text-[10px] font-mono px-2 py-0.5 rounded border transition
                        ${upGstnText === o.label
                          ? "bg-indigo-500 text-white border-indigo-500"
                          : "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"}` }>
                      {o.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Period + Bill Type â€” single row */}
            <div className="flex gap-2">
              <div className="flex-1">
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Period <span className="text-red-400">*</span>
                </label>
                <SearchSelect value={upPeriod} options={MONTH_OPTIONS}
                  onChange={setUpPeriod}
                  disabled={!upClient} placeholder="Select period" />
              </div>
              <div className="flex-1">
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Bill Type <span className="text-red-400">*</span>
                </label>
                <SearchSelect value={upBillType}
                  options={BILL_TYPES}
                  onChange={setUpBillType}
                  disabled={!upClient} placeholder="Select type" />
              </div>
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

            {/* Expected Documents — shown only when Full Document is toggled on */}
            {upFullDoc && (
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Expected Documents <span className="text-red-400">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  value={upExpectedDocs}
                  onChange={(e) => setUpExpectedDocs(e.target.value)}
                  placeholder="Enter expected document count"
                  className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-400"
                />
              </div>
            )}

            {/* â”€â”€ Add batch â”€â”€ */}
            <div className="space-y-2 rounded-xl border border-slate-200 p-3 bg-slate-50/60">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Add Files</p>

              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Split Pages <span className="text-slate-300">(PDF only)</span></label>
                <SearchSelect
                  value={stageSplit}
                  options={SPLIT_PAGES_OPTIONS.map((o) => ({ label: o.name, value: String(o.code) }))}
                  onChange={(v) => { setStageSplit(v); if (v !== "-1") setStageCustomSplit(""); }}
                  placeholder="Selectâ€¦" />
                {stageSplit === "-1" && (
                  <div className="mt-1.5">
                    <input
                      type="number"
                      min="1"
                      value={stageCustomSplit}
                      onChange={(e) => setStageCustomSplit(e.target.value)}
                      placeholder="Pages per invoice"
                      className="w-full px-2.5 py-1.5 text-xs text-slate-800 border border-indigo-300 rounded-lg bg-white
                        focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition
                        placeholder:text-slate-400" />
                    {stageCustomSplit && Number(stageCustomSplit) > 0 && (
                      <p className="text-[10px] text-indigo-500 mt-0.5">{Number(stageCustomSplit)} pages per invoice</p>
                    )}
                  </div>
                )}
              </div>

              <div
                onDragOver={(e) => { e.preventDefault(); setStageDragging(true); }}
                onDragLeave={() => setStageDragging(false)}
                onDrop={handleDrop}
                onClick={() => stageFileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-3 text-center cursor-pointer transition
                  ${stageDragging ? "border-indigo-400 bg-indigo-50" : "border-slate-200 hover:border-indigo-300 hover:bg-white"}`}>
                <p className="text-[11px] text-slate-400">
                  {stageFiles.length > 0
                    ? <span className="text-indigo-600 font-semibold">{stageFiles.length} file(s) selected</span>
                    : <><span className="text-indigo-600 font-semibold">Click to select</span> or drag files</>
                  }
                </p>
                <input ref={stageFileInputRef} type="file" multiple className="hidden"
                  onChange={(e) => setStageFiles(Array.from(e.target.files ?? []))} />
              </div>

              {stageFiles.length > 0 && (
                <div className="space-y-1">
                  {stageFiles.map((f, i) => (
                    <div key={i} className="flex items-center gap-2 px-2 py-1 bg-white rounded-lg border border-slate-100">
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-300 shrink-0" />
                      <span className="text-[11px] text-slate-600 truncate flex-1">{f.name}</span>
                      <span className="text-[10px] text-slate-400 shrink-0">{(f.size / 1024).toFixed(0)} KB</span>
                      <button type="button" onClick={() => setStageFiles((p) => p.filter((_, j) => j !== i))}
                        className="text-slate-300 hover:text-red-400 transition">
                        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  ))}
                </div>
              )}

            </div>

            {/* Add to Queue â€” full-width solid button outside the Add Files box */}
            <button type="button" onClick={() => { handleAddBatch(); }}
              disabled={stageFiles.length === 0 || hashChecking || (stageSplit === "-1" && (!stageCustomSplit || Number(stageCustomSplit) < 1))}
              className="w-full flex items-center justify-center gap-2 py-2 px-4 text-xs font-bold text-white
                         bg-indigo-500 hover:bg-indigo-600 disabled:bg-indigo-300 disabled:cursor-not-allowed
                         rounded-xl transition shadow-sm shadow-indigo-200">
              {hashChecking ? (
                <><SmallSpinner /><span>Checkingâ€¦</span></>
              ) : (
                <>
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                  </svg>
                  Add to Upload Queue
                </>
              )}
            </button>
          </div>
        </div>

        {/* Ã¢â€¢ÂÃ¢â€¢Â RIGHT: Search & Browse Card Ã¢â€¢ÂÃ¢â€¢Â */}
        <div className="flex-1 flex flex-col bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden min-w-0">

          {/* Tab header + Submit All */}
          <div className="px-4 py-2 border-b border-slate-100 flex items-center gap-1 bg-slate-50">
            <button
              onClick={() => setRightTab("queue")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition
                ${rightTab === "queue" ? "bg-indigo-500 text-white shadow-sm" : "text-slate-500 hover:bg-slate-100"}`}>
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
              </svg>
              Upload Queue
              {stagedBatches.length > 0 && (
                <span className={`ml-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-black
                  ${rightTab === "queue" ? "bg-white/25 text-white" : "bg-indigo-100 text-indigo-600"}`}>
                  {stagedBatches.reduce((n, b) => n + b.files.length, 0)} files
                </span>
              )}
              {stagedBatches.length > 0 && (() => {
                const totalInv = stagedBatches.reduce((sum, b) => {
                  const splitNum = Number(b.splitPages) || 0;
                  return sum + (splitNum === 0
                    ? b.files.length
                    : b.files.reduce((s, sf) => s + (sf.invoiceCount ?? 0), 0));
                }, 0);
                return totalInv > 0 ? (
                  <span className={`ml-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-black
                    ${rightTab === "queue" ? "bg-emerald-400/30 text-white" : "bg-emerald-100 text-emerald-700"}`}>
                    {totalInv} inv
                  </span>
                ) : null;
              })()}
            </button>
            <button
              onClick={() => setRightTab("browse")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition
                ${rightTab === "browse" ? "bg-slate-700 text-white shadow-sm" : "text-slate-500 hover:bg-slate-100"}`}>
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <circle cx="11" cy="11" r="8" /><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35" />
              </svg>
              Browse Uploads
              {searched && (
                <span className={`ml-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-black
                  ${rightTab === "browse" ? "bg-white/25 text-white" : "bg-slate-200 text-slate-600"}`}>
                  {searchResults.length}
                </span>
              )}
            </button>

            {/* Submit All â€” far right */}
            <div className="ml-auto flex items-center gap-2">
              {stagedBatches.length > 0 && !uploading && (
                <button onClick={() => setStagedBatches([])}
                  className="text-[11px] text-slate-400 hover:text-red-500 transition">
                  Clear all
                </button>
              )}
              <button
                onClick={handleUpload}
                disabled={uploading || !upClient || !upPeriod || !upBillType || !upGstnText || !upGstnRegId || stagedBatches.length === 0}
                className="flex items-center gap-2 px-4 py-1.5 text-xs font-bold text-white bg-indigo-500 hover:bg-indigo-600
                           disabled:bg-indigo-300 disabled:cursor-not-allowed rounded-lg transition shadow-sm shadow-indigo-200">
                {uploading ? (
                  <><SmallSpinner /><span>Uploadingâ€¦</span></>
                ) : (
                  <>
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
                    </svg>
                    Submit All
                    {stagedBatches.length > 0 && (
                      <span className="px-1.5 py-0.5 bg-white/25 rounded-md text-[10px] font-black">
                        {stagedBatches.reduce((n, b) => n + b.files.length, 0)} file(s)
                      </span>
                    )}
                  </>
                )}
              </button>
            </div>
          </div>
          {rightTab === "queue" && (
            <div className="flex-1 overflow-y-auto p-4">
              {stagedBatches.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-3 py-20">
                  <svg className="w-12 h-12 opacity-20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
                  </svg>
                  <p className="text-sm font-medium">No files queued yet</p>
                  <p className="text-xs opacity-60">Select files on the left and click &ldquo;Add to Upload Queue&rdquo;</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {stagedBatches.map((batch, bi) => {
                    const splitNum = Number(batch.splitPages) || 0;
                    const splitLabel = splitNum === 0
                      ? "No Split"
                      : (SPLIT_PAGES_OPTIONS.find((o) => o.code > 0 && String(o.code) === batch.splitPages)?.name
                          ?? `${batch.splitPages} Pages Per Invoice`);
                    const batchInvoiceTotal = splitNum === 0
                      ? batch.files.length
                      : batch.files.reduce((sum, sf) => sum + (sf.invoiceCount ?? 0), 0);
                    const invoiceLabel = splitNum === 0
                      ? `${batchInvoiceTotal} invoice${batchInvoiceTotal !== 1 ? "s" : ""}`
                      : `${splitNum}p/inv â†’ ${batchInvoiceTotal > 0 ? batchInvoiceTotal + " inv" : batch.files.length + " file(s)"}`;
                    return (
                      <div key={bi} className="rounded-xl border border-indigo-100 overflow-hidden">
                        <div className="flex items-center gap-2 px-4 py-2.5 bg-indigo-50">
                          <span className="w-2 h-2 rounded-full bg-indigo-400 shrink-0" />
                          <span className="text-xs font-bold text-indigo-700 flex-1">{splitLabel}</span>
                          <span className="text-[10px] font-semibold text-indigo-500">{invoiceLabel}</span>
                          {!uploading && (
                            <button type="button" onClick={() => setStagedBatches((p) => p.filter((_, i) => i !== bi))}
                              className="text-indigo-300 hover:text-red-400 transition ml-1">
                              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                              </svg>
                            </button>
                          )}
                        </div>
                        <div className="divide-y divide-slate-50">
                          {batch.files.map((sf, fi) => {
                            const key = `${bi}-${sanitizeFilename(sf.file.name)}`;
                            const prog = uploadProgress.find((p) => p.file === key);
                            const isEditingThis = editingInvCount?.bi === bi && editingInvCount?.fi === fi;
                            return (
                              <div key={fi} className="flex items-center gap-3 px-4 py-2">
                                <div className={`w-2 h-2 rounded-full shrink-0 ${
                                  prog?.status === "done" ? "bg-emerald-500"
                                  : prog?.status === "error" ? "bg-red-400"
                                  : prog?.status === "uploading" ? "bg-amber-400 animate-pulse"
                                  : "bg-slate-300"}`} />
                                <div className="flex-1 min-w-0">
                                  <p className="text-[11px] font-medium text-slate-700 truncate">{sf.file.name}</p>
                                  <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                    <span className="text-[10px] text-slate-400">{(sf.file.size / 1024).toFixed(0)} KB</span>
                                    {sf.pdfPageCount !== undefined && sf.pdfPageCount > 0 && (
                                      <>
                                        <span className="text-slate-300">Â·</span>
                                        <span className="text-[10px] text-slate-400">{sf.pdfPageCount} pages</span>
                                      </>
                                    )}
                                    {splitNum > 0 && (
                                      <>
                                        <span className="text-slate-300">â†’</span>
                                        {isEditingThis ? (
                                          <input
                                            type="number"
                                            min="1"
                                            autoFocus
                                            value={editingInvCount!.val}
                                            onChange={(e) => setEditingInvCount({ ...editingInvCount!, val: e.target.value })}
                                            onBlur={() => {
                                              const newCount = parseInt(editingInvCount!.val, 10);
                                              if (newCount > 0) {
                                                setStagedBatches((p) => p.map((b, i) => i !== bi ? b : {
                                                  ...b,
                                                  files: b.files.map((f, j) => j !== fi ? f : {
                                                    ...f,
                                                    invoiceCount: newCount,
                                                    originalInvoiceCount: f.originalInvoiceCount ?? newCount,
                                                  }),
                                                }));
                                              }
                                              setEditingInvCount(null);
                                            }}
                                            onKeyDown={(e) => {
                                              if (e.key === "Enter") { e.currentTarget.blur(); }
                                              if (e.key === "Escape") { setEditingInvCount(null); }
                                            }}
                                            className="w-14 text-[10px] px-1.5 py-0.5 border border-indigo-400 rounded text-indigo-700 font-bold
                                              focus:outline-none focus:ring-1 focus:ring-indigo-400" />
                                        ) : (
                                          <button type="button"
                                            onClick={() => !uploading && setEditingInvCount({ bi, fi, val: sf.invoiceCount !== undefined ? String(sf.invoiceCount) : "" })}
                                            title={sf.invoiceCount !== undefined ? "Click to edit invoice count" : "Page count unreadable â€” click to enter manually"}
                                            className={`flex items-center gap-0.5 text-[10px] font-bold transition group/inv
                                              ${sf.invoiceCount !== undefined
                                                ? "text-indigo-600 hover:text-indigo-800"
                                                : "text-amber-500 hover:text-amber-700 underline decoration-dashed"}`}>
                                            {sf.invoiceCount !== undefined ? `${sf.invoiceCount} inv` : "? inv"}
                                            {!uploading && (
                                              <svg className="w-2.5 h-2.5 opacity-0 group-hover/inv:opacity-60 transition"
                                                viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                                <path strokeLinecap="round" strokeLinejoin="round"
                                                  d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125" />
                                              </svg>
                                            )}
                                          </button>
                                        )}
                                      </>
                                    )}
                                  </div>
                                </div>
                                {prog?.status === "done" && <span className="text-[10px] font-bold text-emerald-600">Done</span>}
                                {prog?.status === "error" && <span className="text-[10px] font-bold text-red-500">Error</span>}
                                {prog?.status === "uploading" && <span className="text-[10px] text-amber-500">Uploadingâ€¦</span>}
                                {!uploading && (
                                  <button type="button"
                                    onClick={() => setStagedBatches((p) =>
                                      p.map((b, i) => i !== bi ? b : { ...b, files: b.files.filter((_, j) => j !== fi) })
                                       .filter((b) => b.files.length > 0)
                                    )}
                                    className="text-slate-300 hover:text-red-400 transition">
                                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                    </svg>
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* â”€â”€ Browse Uploads panel â”€â”€ */}
          {rightTab === "browse" && (<>

          {/* Search filters */}
          <div className="shrink-0 px-4 py-3 border-b border-slate-100 bg-white">
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-36">
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Group</label>
                <SearchSelect value={srchGroup} options={groupOptions} loading={lovLoading}
                  onChange={(v) => { setSrchGroup(v); setSrchClient(""); setSrchGstn(""); }}
                  placeholder="All groups" />
              </div>
              <div className="w-48">
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Client</label>
                <SearchSelect value={srchClient} options={srchClientOptions}
                  onChange={(v) => { setSrchClient(v); setSrchGstn(""); }}
                  placeholder="All clients" />
              </div>
              <div className="w-40">
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">GSTN</label>
                <SearchSelect value={srchGstn} options={srchGstnOptions}
                  onChange={setSrchGstn}
                  disabled={!srchClient} placeholder="All GSTNs" />
              </div>
              <div className="w-32">
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Period</label>
                <SearchSelect value={srchPeriod} options={MONTH_OPTIONS}
                  onChange={setSrchPeriod} placeholder="All periods" />
              </div>
              <div className="w-28">
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Bill Type</label>
                <SearchSelect value={srchBillType}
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
                          ? <span className="inline-block w-4 h-4 rounded-full bg-indigo-100 text-indigo-600 text-[9px] font-bold leading-4 text-center">âœ“</span>
                          : <span className="text-slate-300">â€”</span>}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {row.cancelled_bill_flag
                          ? <span className="inline-block w-4 h-4 rounded-full bg-red-100 text-red-500 text-[9px] font-bold leading-4 text-center">âœ“</span>
                          : <span className="text-slate-300">â€”</span>}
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
          </>)}
        </div>

      </div>

      {/* ── Full Document Task Close Modal ─────────────────────────────────── */}
      {showFullDocModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-md mx-4">
            <>
              <h3 className="text-sm font-bold text-slate-800 mb-1">Close Task</h3>
              <p className="text-xs text-slate-500 mb-3">Full document uploaded. Do you want to close the related task?</p>

              {/* Task info summary */}
              {pendingFullDocState && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 mb-4 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                  <div>
                    <span className="text-slate-400 font-semibold uppercase tracking-wide text-[10px]">Group</span>
                    <p className="text-slate-700 font-medium mt-0.5">{pendingFullDocState.groupLabel || "—"}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 font-semibold uppercase tracking-wide text-[10px]">Client</span>
                    <p className="text-slate-700 font-medium mt-0.5">{pendingFullDocState.clientName || "—"}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 font-semibold uppercase tracking-wide text-[10px]">Fin Year</span>
                    <p className="text-slate-700 font-medium mt-0.5">{pendingFullDocState.finYear || "—"}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 font-semibold uppercase tracking-wide text-[10px]">Period</span>
                    <p className="text-slate-700 font-medium mt-0.5">{pendingFullDocState.period || "—"}</p>
                  </div>
                </div>
              )}

              {/* Existing task subject & description from task_t */}
              {pendingTaskInfo && (pendingTaskInfo.subject || pendingTaskInfo.description) ? (
                <div className="mb-4">
                  <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide mb-1">Task</p>
                  <div className="border border-slate-200 bg-slate-50 rounded-xl p-3">
                    {pendingTaskInfo.subject && (
                      <span className="text-xs font-bold text-slate-700 block mb-1">{pendingTaskInfo.subject}</span>
                    )}
                    {pendingTaskInfo.description && (
                      <p className="text-xs text-slate-600 whitespace-pre-wrap">{pendingTaskInfo.description}</p>
                    )}
                  </div>
                </div>
              ) : pendingTaskInfo === null ? (
                <p className="text-[10px] text-slate-400 italic mb-3">No matching task found.</p>
              ) : null}

              {/* Update entry inputs */}
              <div className="space-y-2 mb-3">
                <div className="flex flex-col gap-0.5">
                  <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">Subject</label>
                  <input
                    value={fullDocTaskSub}
                    onChange={(e) => setFullDocTaskSub(e.target.value)}
                    placeholder="Subject (optional)"
                    className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 bg-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-400"
                  />
                </div>
                <div className="flex flex-col gap-0.5">
                  <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">Description</label>
                  <textarea
                    value={fullDocTaskDesc}
                    onChange={(e) => setFullDocTaskDesc(e.target.value)}
                    placeholder="Description (optional)"
                    rows={3}
                    className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 bg-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-400 resize-none"
                  />
                </div>
                <div className="flex flex-col gap-0.5">
                  <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">Time Spent (minutes)</label>
                  <input
                    type="number"
                    value={fullDocTimeSpent}
                    onChange={(e) => setFullDocTimeSpent(e.target.value)}
                    placeholder="e.g. 30"
                    className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 bg-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-400"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  disabled={fullDocSubmitting}
                  onClick={() => { setShowFullDocModal(false); setPendingFullDocState(null); setPendingTaskInfo(undefined); resetUploadForm(); }}
                  className="px-4 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50"
                >Skip</button>
                <button
                  disabled={fullDocSubmitting}
                  onClick={submitFullDocTask}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
                >{fullDocSubmitting ? "Closing…" : "Close Task"}</button>
              </div>
            </>
          </div>
        </div>
      )}

    </div>
  );
}

// â”€â”€â”€ Wrapper â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export default function GstInvoicePageWrapper() {
  return (
    <Suspense fallback={<LoadingCard text="Loading..." /> }>
      <GstInvoicePage />
    </Suspense>
  );
}

