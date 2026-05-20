"use client";

import { useState, useEffect, useMemo, useCallback, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { decrypt } from "@/app/lib/crypto";
import { useLOV } from "@/app/hooks/useLOV";
import { useGstClients } from "@/app/gst/lib/gstClients";
import type { GstClient } from "@/app/gst/lib/gstClients";
import GstClientSelect from "@/app/gst/components/GstClientSelect";
import LoadingCard from "@/app/components/LoadingCard";
import PageHeader from "../../components/PageHeader";
import SearchSelect from "@/app/components/SearchSelect";
import { nowTimestamp } from "@/app/lib/utils";
import SmallSpinner from "@/app/components/SmallSpinner";
import { useToast, ToastContainer } from "@/app/hooks/useToast";


// ─── Constants ────────────────────────────────────────────────────────────────

const UPLOAD_BUCKET = "inv-processing";

const SPLIT_PAGES_OPTIONS = [
  { name: "No Split",            code: 0 },
  { name: "1 Page Per Invoice",   code: 1 },
  { name: "2 Pages Per Invoice",  code: 2 },
  { name: "3 Pages Per Invoice",  code: 3 },
  { name: "4 Pages Per Invoice",  code: 4 },
  { name: "5 Pages Per Invoice",  code: 5 },
  { name: "Custom…",             code: -1 },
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


// ─── Queries & Mutations ──────────────────────────────────────────────────────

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

const MUTATION_INSERT_INV_GROUP = `
  mutation insert_inv_group($object: inv_processing_inv_group_t_insert_input!) {
    insert_inv_processing_inv_group_t_one(object: $object) {
      id
    }
  }
`;

const MUTATION_UPDATE_INV_GROUP_COUNT = `
  mutation update_inv_group_count($id: Int!, $expected_docs: Int!, $state: String!) {
    update_inv_processing_inv_group_t_by_pk(
      pk_columns: { id: $id }
      _set: { expected_docs: $expected_docs, state: $state }
    ) { id }
  }
`;

const QUERY_FETCH_INV_GROUP_STATE = `
  query fetch_inv_group_state($gstn_reg_id: Int!, $period: String!, $bill_type: String!) {
    inv_processing_inv_group_t(
      where: {
        gstn_reg_id: { _eq: $gstn_reg_id }
        period:      { _eq: $period }
        bill_type:   { _eq: $bill_type }
      }
      order_by: { id: desc }
      limit: 1
    ) { id state expected_docs actual_docs full_doc_up }
  }
`;

const QUERY_FETCH_BROWSE_GROUP_STATES = `
  query fetch_browse_group_states($where: inv_processing_inv_group_t_bool_exp = {}) {
    inv_processing_inv_group_t(where: $where, order_by: { id: desc }) {
      id gstn_reg_id period bill_type state expected_docs actual_docs full_doc_up
    }
  }
`;

const QUERY_FETCH_UPLOADS = `
  query fetch_uploads($where: inv_processing_inv_up_doc_t_bool_exp = {}) {
    inv_processing_inv_up_doc_t(
      where: $where
      distinct_on: [client_id, period, gst_bill]
      order_by: [{ client_id: asc }, { period: desc }, { gst_bill: asc }]
    ) {
      client_id period gst_bill processed gstn_reg_id inv_split_count cancelled_bill_flag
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
      task_id subject description status_id parent_task_id
    }
  }
`;

const QUERY_FETCH_PARENT_TASK_STATUS = `
  query fetch_parent_task_status($task_id: Int!) {
    task_task_t(where: { task_id: { _eq: $task_id } }, limit: 1) {
      task_id subject status_id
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

const MUTATION_INSERT_TASK = `
  mutation insert_task($objects: [task_task_t_insert_input!]!) {
    insert_task_task_t(objects: $objects) {
      returning { task_id subject }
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

// ─── Types ────────────────────────────────────────────────────────────────────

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
  group_id: number | null;
  group_state: string | null;
  group_expected_docs: number | null;
  group_actual_docs: number | null;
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

// ─── Helpers ──────────────────────────────────────────────────────────────────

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

// ─── Micro-components ─────────────────────────────────────────────────────────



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

  const getLovLabel = useCallback(
    (field: string, id: number | null | undefined): string | null => {
      if (id == null) return null;
      const found = (lovData[field] ?? []).find((l: any) => Number(l.value) === id);
      return found ? String(found.label) : null;
    },
    [lovData]
  );

  const docReceivedStatusId = useMemo(() => getLovId("Task Status", "Document Received"), [getLovId]);
  const docPendingStatusId   = useMemo(() => getLovId("Task Status", "Document Pending"),  [getLovId]);

  // Resolved LOV IDs — no hardcoding, survives migration
  // ── URL param prefill (from task page navigation) ──────────────────────────
  const paramTaskId   = searchParams.get("task_id");     // set when navigating from task page
  const paramClientId = searchParams.get("client_id");
  const paramPeriod   = searchParams.get("task_period"); // "January" format
  const paramFinYear  = searchParams.get("fin_year");    // "2024-25" format
  const paramGstRegId = searchParams.get("gst_reg_id");  // gstn reg_typ_id
  const paramBillType = searchParams.get("bill_type");   // "Purchase" / "Sales"

  // ── Doc-pending → Document Received confirmation ──────────────────────────
  const [docPendingConfirmOpen, setDocPendingConfirmOpen] = useState(false);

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
  const { clients, clientsLoading, includeInactive, setIncludeInactive } = useGstClients(status);

  // ── Upload form state ────────────────────────────────────────────
  const [upGroup, setUpGroup] = useState("");
  const [upClient, setUpClient] = useState("");
  const [upGstnText, setUpGstnText] = useState("");   // free-text GST number
  const [upGstnRegId, setUpGstnRegId] = useState<number | null>(null);  // resolved reg_typ_id
  const [upPeriod, setUpPeriod] = useState(MONTH_OPTIONS[1]?.value ?? "");
  const [upBillType, setUpBillType] = useState("");
  const [upFullDoc, setUpFullDoc] = useState(false);
  const [upExpectedDocs, setUpExpectedDocs] = useState("");  // required when upFullDoc=true
  const [upHsnFlag, setUpHsnFlag] = useState(false);           // user-confirmed HSN flag (default sourced from GSTN reg)
  const [upCancelBill, setUpCancelBill] = useState(false);
  // staging: files being selected before queuing
  const [stageSplit, setStageSplit] = useState("0");
  const [stageCustomSplit, setStageCustomSplit] = useState("");
  const [editingInvCount, setEditingInvCount] = useState<{ bi: number; fi: number; val: string } | null>(null);
  const [stageFiles, setStageFiles] = useState<File[]>([]);
  const [stageDragging, setStageDragging] = useState(false);
  const stageFileInputRef      = useRef<HTMLInputElement>(null);
  const docPendingUpgradedRef  = useRef(false); // set after status-upgrade to skip second check
  // batches queued for final submit
  const [stagedBatches, setStagedBatches] = useState<{ splitPages: string; files: StagedFile[] }[]>([]);

  // Task resolved for current upload params (undefined = not yet fetched, null = fetched / not found)
  const [upTask, setUpTask] = useState<{
    task_id: number;
    subject: string | null;
    status_id: number | null;
    parent_task_id: number | null;
    parent_task_id_ref: number | null;  // same as parent_task_id, carried for display
    parent_status_id: number | null;
    parent_subject: string | null;
  } | null | undefined>(undefined);
  const [upTaskLoading, setUpTaskLoading] = useState(false);

  // Inline task creation form (shown when upTask === null)
  const [showCreateTask,        setShowCreateTask]        = useState(false);
  const [createTaskSubject,     setCreateTaskSubject]     = useState("");
  const [createTaskDesc,        setCreateTaskDesc]        = useState("");
  const [createTaskTargetDate,  setCreateTaskTargetDate]  = useState("");
  const [createTaskLoading,     setCreateTaskLoading]     = useState(false);
  const [createTaskErr,         setCreateTaskErr]         = useState<string | null>(null);
  const [myEmployeeId,          setMyEmployeeId]          = useState<number | null>(null);

  // inv_group_t record for current GSTN+period+bill_type (fetched when upFullDoc=true)
  const [upGroupRecord, setUpGroupRecord] = useState<{
    id: number;
    state: string | null;
    expected_docs: number;
    actual_docs: number | null;
    full_doc_up: boolean | null;
  } | null | undefined>(undefined);
  const [upGroupLoading, setUpGroupLoading] = useState(false);

  // Upload progress tracking
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ file: string; status: "pending" | "uploading" | "done" | "error" }[]>([]);
  const [hashChecking, setHashChecking] = useState(false);

  // ── Search form state ─────────────────────────────────────────────
  const [srchGroup, setSrchGroup] = useState("");
  const [srchClient, setSrchClient] = useState("");
  const [srchGstn, setSrchGstn] = useState("");
  const [srchPeriod, setSrchPeriod] = useState(MONTH_OPTIONS[1]?.value ?? "");
  const [srchBillType, setSrchBillType] = useState("");
  const [searchResults, setSearchResults] = useState<UploadRow[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);

  // ── Files modal ───────────────────────────────────────────────────
  const [filesModalOpen, setFilesModalOpen] = useState(false);
  const [filesModalRow, setFilesModalRow] = useState<UploadRow | null>(null);
  const [filesModalData, setFilesModalData] = useState<UploadFile[]>([]);
  const [filesModalLoading, setFilesModalLoading] = useState(false);

  // Right panel tab
  const [rightTab, setRightTab] = useState<"queue" | "browse">("queue");

  // ── Browse: inline count edit ─────────────────────────────────────
  const [browseEditCountKey, setBrowseEditCountKey] = useState<string | null>(null);
  const [browseEditCountVal, setBrowseEditCountVal] = useState("");
  const [browseEditCountSaving, setBrowseEditCountSaving] = useState(false);

  // Toast
  const { toasts, showToast } = useToast();

  // ── Derived options ───────────────────────────────────────────────

  const groupOptions = useMemo(() => {
    const groupsInClients = new Set(clients.map((c) => String(c.group_id)));
    return (lovData["Group"] ?? [])
      .filter((g) => groupsInClients.has(String(g.value)))
      .map((g) => ({ label: g.label, value: String(g.value) }));
  }, [lovData, clients]);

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

  // HSN required flag for the currently selected GSTN registration
  const upHsnRequiredFlag = useMemo(() => {
    if (!upGstnRegId) return false;
    for (const c of clients) {
      const r = c.reg_nos.find((x) => x.reg_typ_id === upGstnRegId);
      if (r) return r.hsn_required_flag ?? false;
    }
    return false;
  }, [clients, upGstnRegId]);

  // Sync the user-editable HSN flag whenever the selected GSTN changes
  useEffect(() => {
    setUpHsnFlag(upHsnRequiredFlag);
  }, [upHsnRequiredFlag]);

  // Fetch current user's employee_id (used for assigned_to_id on inline task creation)
  useEffect(() => {
    if (status !== "authenticated") return;
    const uid = (session?.user as any)?.userId;
    if (!uid) return;
    gql(`query { sysadmin_user_t(where: { user_id: { _eq: ${uid} } }) { employee_id } }`)
      .then((d: any) => { setMyEmployeeId(d?.sysadmin_user_t?.[0]?.employee_id ?? null); })
      .catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  // Reset the inline create-task form whenever key upload fields change
  useEffect(() => {
    setShowCreateTask(false);
    setCreateTaskSubject("");
    setCreateTaskDesc("");
    setCreateTaskTargetDate("");
    setCreateTaskErr(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upClient, upGstnRegId, upPeriod, upBillType]);

  // ── Effects ───────────────────────────────────────────────────────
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
    // Clear staged queue and file picker when client changes
    setStagedBatches([]);
    setStageFiles([]);
    if (stageFileInputRef.current) stageFileInputRef.current.value = "";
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

  // Fetch inv_group_t state when full-doc flag is on + all key fields are filled
  useEffect(() => {
    if (!upFullDoc || !upGstnRegId || !upPeriod || !upBillType) {
      setUpGroupRecord(undefined);
      return;
    }
    let cancelled = false;
    setUpGroupLoading(true);
    setUpGroupRecord(undefined);
    (async () => {
      try {
        const data = await gql(QUERY_FETCH_INV_GROUP_STATE, {
          gstn_reg_id: upGstnRegId,
          period:      upPeriod,
          bill_type:   upBillType,
        });
        if (cancelled) return;
        const row = data?.inv_processing_inv_group_t?.[0] ?? null;
        setUpGroupRecord(row ? {
          id:            row.id,
          state:         row.state ?? null,
          expected_docs: row.expected_docs,
          actual_docs:   row.actual_docs ?? null,
          full_doc_up:   row.full_doc_up ?? null,
        } : null);
        // Pre-fill expected docs when there is a count mismatch
        if (row?.state === 'count_not_match') {
          setUpExpectedDocs(String(row.expected_docs ?? ''));
        }
      } catch {
        if (!cancelled) setUpGroupRecord(null);
      } finally {
        if (!cancelled) setUpGroupLoading(false);
      }
    })();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upFullDoc, upGstnRegId, upPeriod, upBillType]);

  // Fetch task when all upload fields are filled (group+client+gstn+period+billType)
  useEffect(() => {
    if (!upClient || !upGstnRegId || !upPeriod || !upBillType) {
      setUpTask(undefined);
      return;
    }
    let cancelled = false;
    setUpTaskLoading(true);
    setUpTask(undefined);
    (async () => {
      try {
        const data = await gql(QUERY_FETCH_TASK, {
          client_id:  Number(upClient),
          period:     upPeriod,
          gst_reg_id: upGstnRegId,
          bill_type:  upBillType,
        });
        if (cancelled) return;
        const row = data?.task_task_t?.[0] ?? null;
        if (!row) { setUpTask(null); return; }
        // If the task has a parent, also fetch parent status
        let parentStatusId: number | null = null;
        let parentSubject: string | null = null;
        if (row.parent_task_id) {
          try {
            const pd = await gql(QUERY_FETCH_PARENT_TASK_STATUS, { task_id: row.parent_task_id });
            const pr = pd?.task_task_t?.[0] ?? null;
            parentStatusId = pr?.status_id ?? null;
            parentSubject  = pr?.subject  ?? null;
          } catch { /* non-critical */ }
        }
        if (cancelled) return;
        setUpTask({
          task_id:            row.task_id,
          subject:            row.subject ?? null,
          status_id:          row.status_id ?? null,
          parent_task_id:     row.parent_task_id ?? null,
          parent_task_id_ref: row.parent_task_id ?? null,
          parent_status_id:   parentStatusId,
          parent_subject:     parentSubject,
        });
      } catch {
        if (!cancelled) setUpTask(null);
      } finally {
        if (!cancelled) setUpTaskLoading(false);
      }
    })();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upClient, upGstnRegId, upPeriod, upBillType]);

  // ── Upload handler ────────────────────────────────────────────────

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
          // Hash check failed — treat as unique (non-blocking)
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
      showToast("error", `Split mismatch — ${details}. Please fix the pages per invoice or re-upload the correct file.`);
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

  // Confirm status upgrade: change both tasks Document Pending → Document Received, then continue upload
  async function handleConfirmDocPendingUpgrade() {
    setDocPendingConfirmOpen(false);
    const userId = (session?.user as any)?.userId ?? null;
    try {
      if (upTask?.task_id) {
        await gql(MUTATION_UPDATE_TASK, {
          task_id: upTask.task_id,
          _set: { status_id: docReceivedStatusId, last_updated_by: userId },
        });
      }
      if (upTask?.parent_task_id) {
        await gql(MUTATION_UPDATE_TASK, {
          task_id: upTask.parent_task_id,
          _set: { status_id: docReceivedStatusId, last_updated_by: userId },
        });
      }
      docPendingUpgradedRef.current = true;
      handleUpload();
    } catch (e: any) {
      showToast("error", "Failed to update task status: " + (e.message || "Unknown error"));
    }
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
      // Block if already fully uploaded — unless it's a count_not_match correction
      if (upGroupRecord?.full_doc_up && upGroupRecord?.state !== 'count_not_match') {
        showToast("warning",
          `Permission Denied! ${selectedUpClient?.trade_name} of ${upPeriod} already has a full document uploaded.`
        );
        return;
      }
      // If any task is still Document Pending, ask user to confirm status upgrade
      if (!docPendingUpgradedRef.current) {
        const childLbl  = getLovLabel("Task Status", upTask?.status_id ?? null);
        const parentLbl = getLovLabel("Task Status", upTask?.parent_status_id ?? null);
        const anyPending = childLbl === "Document Pending" ||
          (!!upTask?.parent_task_id && parentLbl === "Document Pending");
        if (anyPending) {
          setDocPendingConfirmOpen(true);
          return;
        }
      }
      docPendingUpgradedRef.current = false;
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
    const stagedSfs: StagedFile[] = [];   // parallel to recordsToInsert — for warninglog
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
              `computed ${sf.originalInvoiceCount} (${sf.pdfPageCount} pages) → changed to ${sf.invoiceCount}`,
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

      // If full doc: insert inv_group_t record, then prompt for task close
      if (upFullDoc) {
        const fnUserId = (session?.user as any)?.userId ?? null;
        const cgGroupTaskId: number | null = upTask?.task_id ?? null;

        // Log HSN flag override if user changed it from the GSTN default
        if (upHsnFlag !== upHsnRequiredFlag) {
          try {
            await gql(MUTATION_INSERT_WARNINGLOG, { objects: [{
              ref_table:   "inv_group_t",
              collide_id:  `${upGstnRegId}_${upPeriod}_${upBillType}`,
              description: `HSN flag overridden at upload: default from reg_typ_t was ${
                upHsnRequiredFlag ? "true" : "false"
              }, user set to ${upHsnFlag ? "true" : "false"}`,
              collide_with: String(upHsnRequiredFlag),
              created_by:   fnUserId ?? -1,
              approve_flag: false,
            }] });
          } catch { /* non-critical */ }
        }

        // Insert or update inv_group_t — only executed when full_doc_up is true
        try {
          if (upGroupRecord?.state === 'count_not_match') {
            // UPDATE existing record: correct the expected_docs; state is recalculated server-side by trigger
            const newExpected = Number(upExpectedDocs) || 0;
            const newActual   = upGroupRecord.actual_docs ?? 0;
            await gql(MUTATION_UPDATE_INV_GROUP_COUNT, {
              id:            upGroupRecord.id,
              expected_docs: newExpected,
              state:         newExpected === newActual ? 'pending' : 'count_not_match',
            });
          } else {
            // INSERT new group record
            await gql(MUTATION_INSERT_INV_GROUP, {
              object: {
                gstn_reg_id:        upGstnRegId,
                period:             upPeriod,
                bill_type:          upBillType,
                expected_docs:      Number(upExpectedDocs) || 0,
                actual_docs:        recordsToInsert.length,
                full_doc_up:        true,
                task_id:            cgGroupTaskId,
                hsn_flag:           upHsnFlag,
                created_by:         fnUserId,
                created_at:         nowTimestamp(),
              },
            });
          }
        } catch (e: any) {
          showToast("error", e.message || "Failed to record full document group.");
          resetUploadForm();
          return;  // abort — don't open task close modal
        }

        // Prepare modal state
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
    setUpBillType(""); setUpPeriod(""); setUpFullDoc(false); setUpExpectedDocs(""); setUpHsnFlag(upHsnRequiredFlag); setUpCancelBill(false);
    setStageSplit("0"); setStageCustomSplit(""); setStageFiles([]); setStagedBatches([]); setUploadProgress([]);
    setHashChecking(false);
    setEditingInvCount(null);
    setUpTask(undefined); setUpTaskLoading(false);
    setShowCreateTask(false); setCreateTaskSubject(""); setCreateTaskDesc(""); setCreateTaskTargetDate(""); setCreateTaskErr(null);
    setUpGroupRecord(undefined); setUpGroupLoading(false);
    if (stageFileInputRef.current) stageFileInputRef.current.value = "";
    if (searchResults.length > 0) { setSearchResults([]); setSearched(false); }
  }

  // Create a new GST task inline when no task is found for the selected combination
  async function handleCreateTask() {
    if (!upClient || !upGstnRegId || !upPeriod || !upBillType) return;
    if (!createTaskSubject.trim()) { setCreateTaskErr("Subject is required"); return; }
    if (!createTaskTargetDate)    { setCreateTaskErr("Target Date is required"); return; }
    setCreateTaskLoading(true); setCreateTaskErr(null);
    try {
      const userId = (session?.user as any)?.userId ?? null;
      const now    = nowTimestamp();
      // Derive financial year from period ("Jan-25" → "2024-25")
      const shortMonths = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
      const [monPart, yrPart] = upPeriod.split("-");
      const monIdx  = shortMonths.indexOf(monPart);
      const yrNum   = 2000 + parseInt(yrPart, 10);
      const finYear = monIdx >= 3
        ? `${yrNum}-${String(yrNum + 1).slice(-2)}`
        : `${yrNum - 1}-${String(yrNum).slice(-2)}`;

      const gstFilingServiceId = getLovId("Services", "GST Filing");

      // Insert task
      const result = await gql(MUTATION_INSERT_TASK, {
        objects: [{
          client_id:         Number(upClient),
          service_id:        gstFilingServiceId,
          status_id:         docReceivedStatusId,
          gst_reg_id:        upGstnRegId,
          bill_type:         upBillType,
          period:            upPeriod,
          fin_year:          finYear,
          subject:           createTaskSubject.trim(),
          description:       createTaskDesc.trim() || null,
          target_date:       createTaskTargetDate,
          assigned_to_id:    myEmployeeId,
          created_by:        userId,
          creation_date:     now,
          last_updated_by:   userId,
          last_updated_date: now,
        }]
      });
      const newTaskId: number | null = result?.insert_task_task_t?.returning?.[0]?.task_id ?? null;
      if (!newTaskId) throw new Error("Task creation failed — no ID returned");

      // Task activity log
      await gql(MUTATION_INSERT_TASK_UPDATE, {
        objects: [{
          task_id:    newTaskId,
          u_sub:      "Task Created",
          u_desc:     `Created from Invoice Upload page. GSTN: ${upGstnText}, Period: ${upPeriod}, Bill Type: ${upBillType}.`,
          time_spent: 0,
          created_by: userId,
        }]
      });

      // Warning log — record that a task was created inline (no prior task existed)
      try {
        await gql(MUTATION_INSERT_WARNINGLOG, { objects: [{
          ref_table:    "task_t",
          collide_id:   String(newTaskId),
          description:  `Task #${newTaskId} created inline from Invoice Upload page — no prior task found. ` +
                        `Client: ${selectedUpClient?.trade_name ?? upClient}, GSTN: ${upGstnText}, ` +
                        `Period: ${upPeriod}, Bill Type: ${upBillType}.`,
          collide_with: "no_prior_task",
          created_by:   userId ?? -1,
          approve_flag: false,
        }] });
      } catch { /* non-critical */ }

      // Populate upTask immediately so the upload form becomes available
      setUpTask({
        task_id:            newTaskId,
        subject:            createTaskSubject.trim(),
        status_id:          docReceivedStatusId,
        parent_task_id:     null,
        parent_task_id_ref: null,
        parent_status_id:   null,
        parent_subject:     null,
      });
      setShowCreateTask(false);
    } catch (e: any) {
      setCreateTaskErr(e.message ?? "Failed to create task");
    } finally {
      setCreateTaskLoading(false);
    }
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
        gstn_reg_id: r.gstn_reg_id ?? null,
        processed: r.processed ?? false,
        inv_split_count: r.inv_split_count ?? null,
        cancelled_bill_flag: r.cancelled_bill_flag ?? false,
        full_doc_up: false,  // sourced exclusively from inv_group_t below
        group_id: null,
        group_state: null,
        group_expected_docs: null,
        group_actual_docs: null,
      }));

      // Fetch inv_group_t state for all rows that have a gstn_reg_id
      // Use inv_group_t as the source of truth for full_doc_up and group state
      const rowsWithGstn = rows.filter((r) => r.gstn_reg_id != null);
      if (rowsWithGstn.length > 0) {
        try {
          const orClauses = rowsWithGstn.map((r) => ({
            gstn_reg_id: { _eq: r.gstn_reg_id },
            period:      { _eq: r.period },
            bill_type:   { _eq: r.gst_bill },
          }));
          const grpData = await gql(QUERY_FETCH_BROWSE_GROUP_STATES, { where: { _or: orClauses } });
          const grpRows: any[] = grpData?.inv_processing_inv_group_t ?? [];
          // Build lookup (latest record per key wins — already ordered desc)
          const grpMap = new Map<string, { id: number | null; state: string | null; expected_docs: number | null; actual_docs: number | null; full_doc_up: boolean }>();
          for (const g of grpRows) {
            const key = `${g.gstn_reg_id}|${g.period}|${g.bill_type}`;
            if (!grpMap.has(key)) grpMap.set(key, { id: g.id ?? null, state: g.state ?? null, expected_docs: g.expected_docs ?? null, actual_docs: g.actual_docs ?? null, full_doc_up: g.full_doc_up ?? false });
          }
          for (const row of rows) {
            if (row.gstn_reg_id != null) {
              const key = `${row.gstn_reg_id}|${row.period}|${row.gst_bill}`;
              const grp = grpMap.get(key);
              if (grp) {
                row.group_id = grp.id;
                row.full_doc_up = grp.full_doc_up;
                row.group_state = grp.state;
                row.group_expected_docs = grp.expected_docs;
                row.group_actual_docs = grp.actual_docs;
              }
            }
          }
        } catch { /* non-critical — group state is informational */ }
      }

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
    e.preventDefault(); setStageDragging(false);
    const newFiles = Array.from(e.dataTransfer.files);
    setStageFiles((prev) => [...prev, ...newFiles]);
  }

  // ─── Render ───────────────────────────────────────────────────────

  return (
    <div className="h-full flex flex-col overflow-hidden bg-slate-50">

      {/* ── Toast ── */}
      <ToastContainer toasts={toasts} />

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

        {/* LEFT: Upload Card */}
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
              title="New — clear form"
              className="ml-auto flex items-center gap-1 text-[10px] font-semibold text-indigo-400 hover:text-indigo-700 transition">
              <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              New
            </button>
          </div>

          {/* Form fields */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">

            {/* GSTN — free text, auto-resolves group/client */}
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
                placeholder="Type GST number to search…"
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

            {/* Group + Client — for manual selection or shown auto-filled */}
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Group <span className="text-red-400">*</span>
              </label>
              <SearchSelect value={upGroup} options={groupOptions} loading={lovLoading || clientsLoading}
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

            {/* Period + Bill Type — single row */}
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

            {/* Task lookup status — shown after all 5 fields are filled */}
            {upClient && upGstnRegId && upPeriod && upBillType && (
              <div>
                {upTaskLoading ? (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
                    <SmallSpinner />
                    <span className="text-[11px] text-slate-500">Finding task…</span>
                  </div>
                ) : upTask ? (() => {
                  const childStatusLabel  = getLovLabel("Task Status", upTask.status_id);
                  const parentStatusLabel = getLovLabel("Task Status", upTask.parent_status_id);
                  const childReceived  = childStatusLabel  === "Document Received";
                  const parentReceived = !upTask.parent_task_id || parentStatusLabel === "Document Received";
                  const childPending   = childStatusLabel  === "Document Pending";
                  const parentPending  = !upTask.parent_task_id || parentStatusLabel === "Document Pending";
                  // "OK" means Document Received or Document Pending (upload allowed)
                  const childOk  = childReceived  || childPending;
                  const parentOk = parentReceived || parentPending;
                  const allOk    = childOk && parentOk;
                  const allReady = childReceived && parentReceived; // fully ready (green)
                  return (
                    <div className={`rounded-lg border p-3 space-y-1.5 ${
                      allReady ? "bg-emerald-50 border-emerald-200"
                        : allOk ? "bg-amber-50 border-amber-200"
                        : "bg-red-50 border-red-200"}`}>
                      <p className={`text-[10px] font-bold uppercase tracking-wide ${
                        allReady ? "text-emerald-700" : allOk ? "text-amber-700" : "text-red-700"}`}>
                        {allReady ? "Task Ready" : allOk ? "Document Pending" : "Status Check Failed"}
                      </p>
                      {/* Accountant task row */}
                      <div className="flex items-center gap-2">
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          childReceived ? "bg-emerald-500" : childPending ? "bg-amber-400" : "bg-red-400"}`} />
                        <span className="text-[11px] font-semibold text-slate-700 flex-1 truncate">
                          Accountant Task #{upTask.task_id}
                          {upTask.subject ? ` — ${upTask.subject}` : ""}
                        </span>
                        <span className={`text-[10px] font-bold shrink-0 ${
                          childReceived ? "text-emerald-600" : childPending ? "text-amber-600" : "text-red-500"}`}>
                          {childStatusLabel ?? "—"}
                        </span>
                      </div>
                      {/* Doc Collection task row (parent) */}
                      {upTask.parent_task_id && (
                        <div className="flex items-center gap-2">
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            parentReceived ? "bg-emerald-500" : parentPending ? "bg-amber-400" : "bg-red-400"}`} />
                          <span className="text-[11px] font-semibold text-slate-700 flex-1 truncate">
                            Doc Collection Task #{upTask.parent_task_id}
                            {upTask.parent_subject ? ` — ${upTask.parent_subject}` : ""}
                          </span>
                          <span className={`text-[10px] font-bold shrink-0 ${
                            parentReceived ? "text-emerald-600" : parentPending ? "text-amber-600" : "text-red-500"}`}>
                            {parentStatusLabel ?? "—"}
                          </span>
                        </div>
                      )}
                      {!allOk && (
                        <p className="text-[10px] text-red-600 mt-1 pt-1.5 border-t border-red-100">
                          Change status to <span className="font-bold">Document Received</span> on the task(s) marked above before uploading.
                        </p>
                      )}
                      {allOk && !allReady && (
                        <p className="text-[10px] text-amber-600 mt-1 pt-1.5 border-t border-amber-100">
                          Upload allowed. Checking <span className="font-bold">Full Document</span> will update both tasks to Document Received automatically.
                        </p>
                      )}
                    </div>
                  );
                })() : upTask === null ? (
                  <div className="space-y-2">
                    {/* Banner */}
                    <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-amber-50 border border-amber-200">
                      <div className="flex items-center gap-2">
                        <svg className="w-3.5 h-3.5 text-amber-500 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
                        </svg>
                        <span className="text-[11px] text-amber-700 font-medium">No task found for this selection</span>
                      </div>
                      {!showCreateTask && (
                        <button
                          onClick={() => {
                            const tradeName = selectedUpClient?.trade_name ?? "";
                            // Derive financial year for description pre-fill
                            const shortMons = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
                            const [mon, yr] = upPeriod.split("-");
                            const mIdx = shortMons.indexOf(mon);
                            const yNum = 2000 + parseInt(yr, 10);
                            const fy   = mIdx >= 3 ? `${yNum}-${String(yNum+1).slice(-2)}` : `${yNum-1}-${String(yNum).slice(-2)}`;
                            setCreateTaskSubject(
                              `GST ${upBillType} Filing (${upPeriod}) for ${tradeName} | GSTIN: ${upGstnText}`
                            );
                            setCreateTaskDesc(
                              `Prepare ${upBillType} GST filing for ${tradeName} (GSTIN: ${upGstnText}) for period ${upPeriod} FY ${fy}`
                            );
                            setCreateTaskTargetDate(new Date().toISOString().slice(0, 10));
                            setCreateTaskErr(null);
                            setShowCreateTask(true);
                          }}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-bold hover:bg-indigo-700 transition shrink-0">
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                          </svg>
                          Create Task
                        </button>
                      )}
                    </div>

                    {/* Inline create task form */}
                    {showCreateTask && (
                      <div className="border border-indigo-200 rounded-lg p-3 bg-indigo-50/40 space-y-2.5">
                        <p className="text-[10px] font-bold text-indigo-600 uppercase tracking-wider">New Task</p>

                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                            Subject <span className="text-red-400">*</span>
                          </label>
                          <input
                            value={createTaskSubject}
                            onChange={e => setCreateTaskSubject(e.target.value)}
                            placeholder="Task subject"
                            className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-400 bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                            Target Date <span className="text-red-400">*</span>
                          </label>
                          <input
                            type="date"
                            value={createTaskTargetDate}
                            onChange={e => setCreateTaskTargetDate(e.target.value)}
                            className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-400 bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 mb-1">Description</label>
                          <textarea
                            value={createTaskDesc}
                            onChange={e => setCreateTaskDesc(e.target.value)}
                            rows={2}
                            placeholder="Optional description…"
                            className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-400 bg-white resize-none"
                          />
                        </div>

                        {createTaskErr && (
                          <p className="text-[11px] text-red-600 bg-red-50 border border-red-200 rounded px-2 py-1">{createTaskErr}</p>
                        )}

                        <div className="flex justify-end gap-2 pt-0.5">
                          <button
                            onClick={() => setShowCreateTask(false)}
                            className="px-3 py-1.5 rounded-lg text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 transition">
                            Cancel
                          </button>
                          <button
                            onClick={handleCreateTask}
                            disabled={createTaskLoading}
                            className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 transition">
                            {createTaskLoading ? "Creating…" : "Create Task"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            )}

            {/* File upload section — visible when task found AND all statuses are Document Received or Document Pending */}
            {upTask && (() => {
              const childLbl  = getLovLabel("Task Status", upTask.status_id);
              const parentLbl = getLovLabel("Task Status", upTask.parent_status_id);
              const childOk  = childLbl  === "Document Received" || childLbl  === "Document Pending";
              const parentOk = !upTask.parent_task_id || parentLbl === "Document Received" || parentLbl === "Document Pending";
              return childOk && parentOk;
            })() && (
              <>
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

                {/* Expected Documents + HSN Required — shown only when Full Document is toggled on */}
                {upFullDoc && (
                  <div className="flex items-end gap-3">
                    <div className="flex-1">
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
                    <label className="flex items-center gap-2 cursor-pointer select-none pb-1.5">
                      <Toggle on={upHsnFlag} onToggle={() => setUpHsnFlag(!upHsnFlag)} />
                      <span className="text-[11px] font-semibold text-slate-600">HSN Required</span>
                    </label>
                  </div>
                )}

                {/* ── Add batch ── */}
                <div className="space-y-2 rounded-xl border border-slate-200 p-3 bg-slate-50/60">
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Add Files</p>

                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Split Pages <span className="text-slate-300">(PDF only)</span></label>
                    <SearchSelect
                      value={stageSplit}
                      options={SPLIT_PAGES_OPTIONS.map((o) => ({ label: o.name, value: String(o.code) }))}
                      onChange={(v) => { setStageSplit(v); if (v !== "-1") setStageCustomSplit(""); }}
                      placeholder="Select…" />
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
                    <input ref={stageFileInputRef} type="file" multiple accept=".pdf" className="hidden"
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

                {/* Add to Queue — full-width solid button outside the Add Files box */}
                <button type="button" onClick={() => { handleAddBatch(); }}
                  disabled={stageFiles.length === 0 || hashChecking || (stageSplit === "-1" && (!stageCustomSplit || Number(stageCustomSplit) < 1))}
                  className="w-full flex items-center justify-center gap-2 py-2 px-4 text-xs font-bold text-white
                             bg-indigo-500 hover:bg-indigo-600 disabled:bg-indigo-300 disabled:cursor-not-allowed
                             rounded-xl transition shadow-sm shadow-indigo-200">
                  {hashChecking ? (
                    <><SmallSpinner /><span>Checking…</span></>
                  ) : (
                    <>
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                      </svg>
                      Add to Upload Queue
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </div>

        {/* RIGHT: Search & Browse Card */}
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

            {/* Submit All — far right */}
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
                  <><SmallSpinner /><span>Uploading…</span></>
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
                      : `${splitNum}p/inv → ${batchInvoiceTotal > 0 ? batchInvoiceTotal + " inv" : batch.files.length + " file(s)"}`;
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
                                        <span className="text-slate-300">·</span>
                                        <span className="text-[10px] text-slate-400">{sf.pdfPageCount} pages</span>
                                      </>
                                    )}
                                    {splitNum > 0 && (
                                      <>
                                        <span className="text-slate-300">→</span>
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
                                            title={sf.invoiceCount !== undefined ? "Click to edit invoice count" : "Page count unreadable — click to enter manually"}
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
                                {prog?.status === "uploading" && <span className="text-[10px] text-amber-500">Uploading…</span>}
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

          {/* ── Browse Uploads panel ── */}
          {rightTab === "browse" && (<>

          {/* Search filters */}
          <div className="shrink-0 px-4 py-3 border-b border-slate-100 bg-white">
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-36">
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Group</label>
                <SearchSelect value={srchGroup} options={groupOptions} loading={lovLoading || clientsLoading}
                  onChange={(v) => { setSrchGroup(v); setSrchClient(""); setSrchGstn(""); }}
                  placeholder="All groups" />
              </div>
              <GstClientSelect
                className="w-48"
                value={srchClient}
                options={srchClientOptions}
                onChange={(v) => { setSrchClient(v); setSrchGstn(""); }}
                placeholder="All clients"
                includeInactive={includeInactive}
                onIncludeInactiveChange={setIncludeInactive}
                loading={clientsLoading}
              />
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
                    <th className="px-3 py-2.5 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider">Group Status</th>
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
                      <td className="px-3 py-2">
                        {row.full_doc_up
                          ? row.group_state === 'count_not_match'
            ? (() => {
                                const rowKey = `${row.client_id}|${row.period}|${row.gst_bill}`;
                                const isEditing = browseEditCountKey === rowKey;
                                const enteredMatchesActual = browseEditCountVal !== '' && Number(browseEditCountVal) === row.group_actual_docs;
                                return (
                                  <div className="flex flex-col gap-0.5">
                                    <div className="flex items-center gap-1 flex-wrap">
                                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-100 text-amber-700 text-[9px] font-semibold border border-amber-200">Count Mismatch</span>
                                      {!isEditing && (
                                        <button
                                          onClick={(e) => { e.stopPropagation(); setBrowseEditCountKey(rowKey); setBrowseEditCountVal(String(row.group_expected_docs ?? '')); }}
                                          className="text-[9px] text-indigo-600 hover:underline font-semibold"
                                        >Edit</button>
                                      )}
                                    </div>
                                    {!isEditing && (
                                      <span className="text-[9px] text-slate-400">Exp: {row.group_expected_docs ?? '?'} / Act: {row.group_actual_docs ?? '?'}</span>
                                    )}
                                    {isEditing && (
                                      <div className="flex flex-col gap-1" onClick={(e) => e.stopPropagation()}>
                                        <div className="flex items-center gap-1">
                                          <input
                                            type="number"
                                            min={1}
                                            value={browseEditCountVal}
                                            onChange={(e) => setBrowseEditCountVal(e.target.value)}
                                            className="w-14 border border-slate-300 rounded px-1 py-0.5 text-[10px] text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-400"
                                            autoFocus
                                          />
                                          <button
                                            disabled={browseEditCountSaving || !browseEditCountVal || !enteredMatchesActual}
                                            onClick={async (e) => {
                                              e.stopPropagation();
                                              if (!row.group_id) return;
                                              setBrowseEditCountSaving(true);
                                              try {
                                                await gql(MUTATION_UPDATE_INV_GROUP_COUNT, { id: row.group_id, expected_docs: Number(browseEditCountVal), state: 'pending' });
                                                setSearchResults(prev => prev.map(r =>
                                                  `${r.client_id}|${r.period}|${r.gst_bill}` === rowKey
                                                    ? { ...r, group_expected_docs: Number(browseEditCountVal), group_state: 'pending' }
                                                    : r
                                                ));
                                                setBrowseEditCountKey(null);
                                                showToast("success", "Count updated — status set to Pending");
                                              } catch (err: any) {
                                                showToast("error", err.message || "Update failed");
                                              } finally {
                                                setBrowseEditCountSaving(false);
                                              }
                                            }}
                                            className="text-[9px] px-1.5 py-0.5 bg-indigo-600 text-white rounded font-semibold disabled:opacity-50"
                                          >{browseEditCountSaving ? '…' : 'Save'}</button>
                                          <button
                                            onClick={(e) => { e.stopPropagation(); setBrowseEditCountKey(null); }}
                                            className="text-[9px] text-slate-500 hover:underline"
                                          >Cancel</button>
                                        </div>
                                        {browseEditCountVal && !enteredMatchesActual && (
                                          <span className="text-[9px] text-red-500 leading-snug max-w-[160px]">Entered count does not match actual ({row.group_actual_docs ?? '?'}). Contact admin if you believe your count is correct.</span>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })()
                            : row.group_state === 'verified'
                            ? <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700 text-[9px] font-semibold border border-emerald-200">Verified</span>
                            : row.group_state
                            ? <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[9px] font-semibold border border-slate-200">{row.group_state}</span>
                            : <span className="text-slate-300 text-[10px]">—</span>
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
          </>)}
        </div>

      </div>

      {/* ── Doc Pending → Document Received Confirmation ──────────────────── */}
      {docPendingConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-sm mx-4">
            <h3 className="text-sm font-bold text-slate-800 mb-1">Update Task Status?</h3>
            <p className="text-xs text-slate-500 mb-4">
              Full Document upload requires <span className="font-bold text-slate-700">Document Received</span> status.
              {upTask?.parent_task_id
                ? " Both the Data Collection task and the Accountant task will be updated automatically."
                : " The Accountant task will be updated automatically."}
            </p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setDocPendingConfirmOpen(false)}
                className="px-4 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
                Cancel
              </button>
              <button
                onClick={handleConfirmDocPendingUpgrade}
                className="px-4 py-1.5 text-xs rounded-lg bg-blue-600 text-white hover:bg-blue-700">
                Confirm &amp; Upload
              </button>
            </div>
          </div>
        </div>
      )}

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

// ─── Wrapper ──────────────────────────────────────────────────────────────────

export default function GstInvoicePageWrapper() {
  return (
    <Suspense fallback={<LoadingCard text="Loading..." /> }>
      <GstInvoicePage />
    </Suspense>
  );
}

