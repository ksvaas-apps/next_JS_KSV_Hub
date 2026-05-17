"use client";

import { useState, useEffect, useMemo, useCallback, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import LoadingCard from "@/app/components/LoadingCard";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { useLOV } from "@/app/hooks/useLOV";
import { useGstClients } from "@/app/gst/lib/gstClients";
import type { GstClient } from "@/app/gst/lib/gstClients";
import GstClientSelect from "@/app/gst/components/GstClientSelect";
import PageHeader from "../../components/PageHeader";
import SearchSelect from "@/app/components/SearchSelect";
import SmallSpinner from "@/app/components/SmallSpinner";

// ─── Constants ────────────────────────────────────────────────────────────────

const BILL_TYPES = [
  { label: "Sales",    value: "Sales" },
  { label: "Purchase", value: "Purchase" },
];

const PROCESSED_OPTIONS = [
  { label: "All",        value: "all" },
  { label: "Pending L1", value: "0" },
  { label: "Pending L2", value: "1" },
  { label: "Approved",   value: "2" },
];

const REF_TABLE_INVOICE = "inv_processing.invoice_t";

// ── Place of Supply (State / UT) options ──────────────────────
const POS_CODE_OPTIONS: { label: string; value: string }[] = [
  { label: "35 - Andaman and Nicobar Islands",                value: "35" },
  { label: "37 - Andhra Pradesh",                             value: "37" },
  { label: "12 - Arunachal Pradesh",                          value: "12" },
  { label: "18 - Assam",                                      value: "18" },
  { label: "10 - Bihar",                                      value: "10" },
  { label: "99 - CBIC",                                       value: "99" },
  { label: "04 - Chandigarh",                                 value: "04" },
  { label: "22 - Chhattisgarh",                               value: "22" },
  { label: "26 - Dadra and Nagar Haveli and Daman and Diu",   value: "26" },
  { label: "25 - Daman and Diu",                              value: "25" },
  { label: "07 - Delhi",                                      value: "07" },
  { label: "30 - Goa",                                        value: "30" },
  { label: "24 - Gujarat",                                    value: "24" },
  { label: "06 - Haryana",                                    value: "06" },
  { label: "02 - Himachal Pradesh",                           value: "02" },
  { label: "01 - Jammu and Kashmir",                          value: "01" },
  { label: "20 - Jharkhand",                                  value: "20" },
  { label: "29 - Karnataka",                                  value: "29" },
  { label: "32 - Kerala",                                     value: "32" },
  { label: "38 - Ladakh",                                     value: "38" },
  { label: "31 - Lakshadweep",                                value: "31" },
  { label: "23 - Madhya Pradesh",                             value: "23" },
  { label: "27 - Maharashtra",                                value: "27" },
  { label: "14 - Manipur",                                    value: "14" },
  { label: "17 - Meghalaya",                                  value: "17" },
  { label: "15 - Mizoram",                                    value: "15" },
  { label: "13 - Nagaland",                                   value: "13" },
  { label: "21 - Odisha",                                     value: "21" },
  { label: "97 - Other Territory",                            value: "97" },
  { label: "34 - Puducherry",                                 value: "34" },
  { label: "03 - Punjab",                                     value: "03" },
  { label: "08 - Rajasthan",                                  value: "08" },
  { label: "11 - Sikkim",                                     value: "11" },
  { label: "33 - Tamil Nadu",                                 value: "33" },
  { label: "36 - Telangana",                                  value: "36" },
  { label: "16 - Tripura",                                    value: "16" },
  { label: "09 - Uttar Pradesh",                              value: "09" },
  { label: "05 - Uttarakhand",                                value: "05" },
  { label: "19 - West Bengal",                                value: "19" },
];

const POS_CODE_MAP = new Map(POS_CODE_OPTIONS.map((o) => [o.value, o.label.split(" - ").slice(1).join(" - ")]));

function posCodeDisplay(code: string | null | undefined): string {
  if (!code) return "—";
  const name = POS_CODE_MAP.get(code);
  return name ? `${code} - ${name}` : code;
}

function generateMonthOptions() {
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const options: { label: string; value: string }[] = [];
  const now = new Date();
  for (let i = 0; i < 36; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const yy = String(d.getFullYear() % 100).padStart(2, "0");
    options.push({ label: `${months[d.getMonth()]}-${yy}`, value: `${months[d.getMonth()]}-${yy}` });
  }
  return options;
}
const MONTH_OPTIONS = generateMonthOptions();

const LINE_ITEM_KEYS = [
  "hsn_code", "description", "quantity", "rate",
  "tax_rate", "taxable_value", "igst", "cgst", "sgst",
] as const;
type LineKey = typeof LINE_ITEM_KEYS[number];

const NUMERIC_KEYS = new Set(["quantity","rate","tax_rate","taxable_value","igst","cgst","sgst"]);
const CALC_KEYS    = new Set(["quantity","rate","tax_rate"]);


// ─── Queries & Mutations ──────────────────────────────────────────────────────

const QUERY_ALL_FILTER_DATA = `
  query ver_all_filter_data($where: inv_processing_invoice_t_bool_exp = {}) {
    inv_processing_invoice_t(where: $where) {
      inv_up_doc_t { client_id gstn_reg_id period gst_bill }
    }
  }
`;

const QUERY_INVOICES = `
  query fetch_invoices($where: inv_processing_invoice_t_bool_exp = {}) {
    inv_processing_invoice_t(where: $where, order_by: [{ invoice_id: asc }]) {
      invoice_id bill_type invoice_type doc_id invoice_no invoice_date
      ref_invoice_no ref_invoice_date total_value is_processed file_name
      current_verification_level
      supplier_gstin_extracted supplier_gstin_entered
      buyer_gstin_entered buyer_gstin_extracted
      buyer_name_extracted supplier_name_extracted
      supplier_state supplier_pos_code supplier_address
      buyer_pos_code buyer_address errors
      inv_up_doc_t { doc_url }
      invoice_item_ts(order_by: [{ sno_in_invoice: asc }]) {
        item_id sno_in_invoice hsn_code description
        quantity rate tax_rate taxable_value igst cgst sgst
      }
    }
  }
`;

const MUTATION_APPROVE = `
  mutation approve_invoice($object: sysadmin_hasura_obj_exe_t_insert_input!) {
    action: insert_sysadmin_hasura_obj_exe_t(objects: [$object]) {
      returning { response }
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

const QUERY_VERIFICATION_CONFIG = `
  query verification_config($ref_table: String!) {
    sysadmin_proc_verification_config_t_by_pk(ref_table: $ref_table) {
      required_levels level_labels
    }
  }
`;

const QUERY_USERS = `
  query fetch_users {
    sysadmin_user_t {
      user_id
      employee_t { first_name middle_name last_name }
    }
  }
`;

const QUERY_VERIFICATION_HISTORY = `
  query verification_history($ref_table: String!, $ref_id: String!) {
    sysadmin_proc_verification_t(
      where: { ref_table: { _eq: $ref_table }, ref_id: { _eq: $ref_id } }
      order_by: [{ verification_level: asc }]
    ) {
      verification_level verified_by verified_at remarks
    }
  }
`;

const MUTATION_INSERT_PROC_AUDIT = `
  mutation insert_proc_audit($objects: [sysadmin_proc_audit_t_insert_input!]!) {
    insert_sysadmin_proc_audit_t(objects: $objects) { affected_rows }
  }
`;

const MUTATION_INSERT_PROC_VERIFICATION = `
  mutation insert_proc_verification($object: sysadmin_proc_verification_t_insert_input!) {
    insert_sysadmin_proc_verification_t_one(object: $object) { verification_id }
  }
`;

const MUTATION_UPSERT_PROC_VERIFICATION_HOLD = `
  mutation upsert_proc_verification_hold($object: sysadmin_proc_verification_t_insert_input!) {
    insert_sysadmin_proc_verification_t_one(
      object: $object
      on_conflict: {
        constraint: uq_proc_verification
        update_columns: [remarks, verified_by]
      }
    ) { verification_id }
  }
`;

const MUTATION_UPDATE_VERIFICATION_LEVEL = `
  mutation update_verification_level($id: String!, $level: smallint!) {
    update_inv_processing_invoice_t_by_pk(
      pk_columns: { invoice_id: $id }
      _set: { current_verification_level: $level }
    ) { invoice_id current_verification_level }
  }
`;

const QUERY_FETCH_GST_TASK = `
  query fetch_gst_task($client_id: Int!, $period: String!, $serviceId: Int!, $statusIds: [Int!]!) {
    task_task_t(where: {
      _and: {
        client_id:  { _eq: $client_id }
        period:     { _eq: $period }
        service_id: { _eq: $serviceId }
        status_id:  { _in: $statusIds }
      }
    }) { task_id }
  }
`;

const MUTATION_UPDATE_GST_TASK = `
  mutation update_gst_task($task_id: Int!, $_set: task_task_t_set_input!) {
    update_task_task_t_by_pk(pk_columns: { task_id: $task_id }, _set: $_set) {
      task_id
    }
  }
`;

const MUTATION_INSERT_TASK_UPDATE_LOG = `
  mutation insert_task_update_log($objects: [task_task_update_t_insert_input!]!) {
    insert_task_task_update_t(objects: $objects) {
      returning { task_update_id }
    }
  }
`;

const QUERY_FETCH_HSN_FLAG = `
  query fetch_hsn_flag($where: inv_processing_inv_group_t_bool_exp = {}) {
    inv_processing_inv_group_t(where: $where) {
      hsn_flag
    }
  }
`;

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9][A-Z][A-Z0-9]$/;
function isValidGSTIN(gstin: string): boolean {
  return GSTIN_REGEX.test(gstin);
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface InvoiceItem {
  item_id: number | null;
  sno_in_invoice: number;
  hsn_code: string;
  description: string;
  quantity: string;
  rate: string;
  tax_rate: string;
  taxable_value: string;
  igst: string;
  cgst: string;
  sgst: string;
  _isNew?: boolean;
}

interface Invoice {
  invoice_id: string;
  bill_type: string | null;
  doc_id: number;
  invoice_no: string | null;
  invoice_date: string | null;
  ref_invoice_no: string | null;
  ref_invoice_date: string | null;
  total_value: string | null;
  is_processed: boolean;
  current_verification_level: number;
  file_name: string | null;
  supplier_gstin_extracted: string | null;
  supplier_gstin_entered: string | null;
  buyer_gstin_entered: string | null;
  buyer_gstin_extracted: string | null;
  buyer_name_extracted: string | null;
  supplier_name_extracted: string | null;
  invoice_type: string | null;
  supplier_state: string | null;
  supplier_pos_code: string | null;
  supplier_address: string | null;
  buyer_pos_code: string | null;
  buyer_address: string | null;
  errors: string | null;
  doc_url: string | null;
  invoice_item_ts: InvoiceItem[];
}

interface VerificationConfig {
  required_levels: number;
  level_labels: Record<string, string>;
}

interface VerificationHistoryEntry {
  verification_level: number;
  verified_by: number;
  verified_at: string;
  remarks: string | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt2(n: number): string {
  if (isNaN(n)) return "0.00";
  return n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function isoToDate(s: string | null): string {
  if (!s) return "";
  return s.split("T")[0];
}

/** Determine IGST vs CGST+SGST from existing non-new rows */
function usesIGST(allItems: InvoiceItem[]): boolean {
  return allItems.some((x) => !x._isNew && parseFloat(x.igst || "0") > 0);
}

function recalcItem(item: InvoiceItem, allItems: InvoiceItem[]): InvoiceItem {
  const qty     = parseFloat(item.quantity)  || 0;
  const rate    = parseFloat(item.rate)      || 0;
  const taxRate = parseFloat(item.tax_rate)  || 0;
  const taxable = qty * rate;
  const igstMode = usesIGST(allItems);
  return {
    ...item,
    taxable_value: fmt2(taxable),
    igst: fmt2(igstMode ? (taxable * taxRate) / 100 : 0),
    cgst: fmt2(!igstMode ? (taxable * (taxRate / 2)) / 100 : 0),
    sgst: fmt2(!igstMode ? (taxable * (taxRate / 2)) / 100 : 0),
  };
}

// ─── Micro-components ─────────────────────────────────────────────────────────

function Spinner() {
  return <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white" />;
}


function FInput({
  label, value, onChange, type = "text", placeholder, readOnly, rows,
}: {
  label: string;
  value: string;
  onChange?: (v: string) => void;
  type?: string;
  placeholder?: string;
  readOnly?: boolean;
  rows?: number;
}) {
  const base = `w-full px-2.5 py-1.5 text-xs text-slate-800 border border-slate-200 rounded-lg
    focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition
    ${readOnly ? "bg-slate-50 text-slate-500 cursor-default" : "bg-white"}`;
  return (
    <div>
      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">{label}</label>
      {rows ? (
        <textarea rows={rows} value={value} readOnly={readOnly}
          onChange={onChange ? (e) => onChange(e.target.value) : undefined}
          className={`${base} resize-none`} />
      ) : (
        <input type={type} value={value} readOnly={readOnly} placeholder={placeholder ?? label}
          onChange={onChange ? (e) => onChange(e.target.value) : undefined}
          className={base} />
      )}
    </div>
  );
}

function StatusBadge({ level, requiredLevels }: { level: number; requiredLevels: number }) {
  if (level >= requiredLevels) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />Approved
      </span>
    );
  }
  if (level > 0) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold">
        <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />L{level} Done
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-bold">
      <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />Pending L1
    </span>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

function GstVerificationPage() {
  const { data: session, status } = useSession();
  const { data: lovData, loading: lovLoading } = useLOV(["Group", "Task Status", "Services"]);
  const searchParams = useSearchParams();

  // ── URL params (navigated from task page) ─────────────────────
  const paramTaskId    = searchParams.get("task_id");
  const paramClientId  = searchParams.get("client_id");
  const paramPeriod    = searchParams.get("task_period"); // "January" format (legacy)
  const paramFinYear   = searchParams.get("fin_year");    // "2024-25" format (legacy)
  const paramLevel     = searchParams.get("level");       // "0" or "1" (legacy fallback)
  const paramStatus    = searchParams.get("status");      // label e.g. "First Validation"
  const paramGstRegId  = searchParams.get("gst_reg_id");  // reg_typ_id string
  const paramBillType  = searchParams.get("bill_type");   // "Purchase" / "Sales"

  // ── LOV helpers ───────────────────────────────────────────────
  const getLovId = useCallback(
    (field: string, value: string): number | null => {
      const all = lovData[field] ?? [];
      const found = all.find((l: any) => l.label === value);
      return found ? Number(found.value) : null;
    },
    [lovData]
  );
  const gstServiceId         = useMemo(() => getLovId("Services",    "GST Filing"),                    [getLovId]);
  const firstValidId         = useMemo(() => getLovId("Task Status", "First Validation"),              [getLovId]);
  const reopenFirstId        = useMemo(() => getLovId("Task Status", "Reopen First Level Validation"), [getLovId]);
  const secondValidId        = useMemo(() => getLovId("Task Status", "Second Validation"),             [getLovId]);
  const reopenSecondId       = useMemo(() => getLovId("Task Status", "Reopen Second Level Validation"),[getLovId]);
  const taskCompletedId      = useMemo(() => getLovId("Task Status", "Task Completed"),                [getLovId]);

  // ── Task submit confirmation state ────────────────────────────
  const [showTaskSubmitModal, setShowTaskSubmitModal] = useState(false);
  const [taskSubmitMsg,       setTaskSubmitMsg]       = useState("");
  const [taskSubmitNextId,    setTaskSubmitNextId]    = useState<number | null>(null);
  const [taskSubmitting,      setTaskSubmitting]      = useState(false);
  const [taskSubmitSub,       setTaskSubmitSub]       = useState("");
  const [taskSubmitDesc,      setTaskSubmitDesc]      = useState("");
  const [taskSubmitTimeSpent, setTaskSubmitTimeSpent] = useState("");

// Client list — hook provides fetching; filtered below from allLevelCombos
  const { clients: allClients, clientsLoading, includeInactive, setIncludeInactive } = useGstClients(status);

  // All (client_id, gstn_reg_id, period, gst_bill) combos available at the selected status level
  // null = not yet loaded (show all options); [] = loaded but empty; [...] = loaded with data
  type LevelCombo = { client_id: number | null; gstn_reg_id: number | null; period: string | null; gst_bill: string | null };
  const [allLevelCombos, setAllLevelCombos] = useState<LevelCombo[] | null>(null);

  // Filters
  const [fGroup,     setFGroup]     = useState("");
  const [fClient,    setFClient]    = useState("");
  const [fGstn,      setFGstn]      = useState("");
  const [fPeriod,    setFPeriod]    = useState("");
  const [fBillType,  setFBillType]  = useState("");
  const [fProcessed, setFProcessed] = useState("");

  const clients = useMemo<GstClient[]>(() => {
    if (allLevelCombos === null) return allClients;   // not loaded yet — no constraint
    if (allLevelCombos.length === 0) return [];        // loaded but empty — nothing available
    const validIds = new Set(
      allLevelCombos
        .filter((f) => (!fPeriod || f.period === fPeriod) && (!fBillType || f.gst_bill === fBillType))
        .map((f) => f.client_id).filter((id) => id != null)
    );
    return allClients.filter((c) => validIds.has(c.client_id));
  }, [allClients, allLevelCombos, fPeriod, fBillType]);

  // Search results
  const [invoices,   setInvoices]   = useState<Invoice[]>([]);
  const [searching,  setSearching]  = useState(false);
  const [searched,   setSearched]   = useState(false);
  const [approvingAll,   setApprovingAll]   = useState(false);
  const [downloadingJson, setDownloadingJson] = useState(false);

  // Selected invoice & edit state
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [editForm, setEditForm]       = useState<Record<string, string>>({});
  const [editLines, setEditLines]     = useState<InvoiceItem[]>([]);
  const [origLines, setOrigLines]     = useState<InvoiceItem[]>([]);
  const [saving,    setSaving]        = useState(false);
  const [showFile,  setShowFile]      = useState(false);
  const [isEditMode, setIsEditMode]   = useState(false); // L2+ starts in view mode; edit on demand

  // Verification config + history
  const [verificationConfig, setVerificationConfig] = useState<VerificationConfig>({
    required_levels: 2,
    level_labels: { "1": "Data Verified", "2": "Final Approval" },
  });
  const [verificationHistory, setVerificationHistory] = useState<VerificationHistoryEntry[]>([]);
  const [userNameMap,         setUserNameMap]         = useState<Record<number, string>>({});

  // Hold modal state
  const [showHoldModal, setShowHoldModal] = useState(false);
  const [holdMode,      setHoldMode]      = useState<"N" | "C">("N");
  const [holdReason,    setHoldReason]    = useState("");

  // Snapshots for audit diff (stored in refs to avoid re-renders)
  const originalFormRef  = useRef<Record<string, string>>({});
  const originalLinesRef = useRef<InvoiceItem[]>([]);

  // Toast
  const [toast, setToast] = useState<{ type: "success" | "error" | "info" | "warning"; msg: string } | null>(null);
  const showToast = useCallback((type: "success" | "error" | "info" | "warning", msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 5000);
  }, []);

  // ── Derived ──────────────────────────────────────────────────────

  const groupOptions = useMemo(() => {
    const groupsInClients = new Set(clients.map((c) => String(c.group_id)));
    return (lovData["Group"] ?? [])
      .filter((g) => groupsInClients.has(String(g.value)))
      .map((g) => ({ label: g.label, value: String(g.value) }));
  }, [lovData, clients]);

  const clientsForGroup = useCallback(
    (gid: string) => clients.filter((c) => !gid || String(c.group_id) === gid),
    [clients]
  );

  const clientOptions = useMemo(
    () => clientsForGroup(fGroup).map((c) => ({ label: c.trade_name, value: String(c.client_id) })),
    [clientsForGroup, fGroup]
  );

  const periodOptions = useMemo(() => {
    if (allLevelCombos === null || allLevelCombos.length === 0) return MONTH_OPTIONS;
    const valid = new Set(
      allLevelCombos
        .filter((f) => (!fBillType || f.gst_bill === fBillType))
        .map((f) => f.period).filter(Boolean)
    );
    return MONTH_OPTIONS.filter((m) => valid.has(m.value as string));
  }, [allLevelCombos, fBillType]);

  const billTypeOptions = useMemo(() => {
    if (allLevelCombos === null || allLevelCombos.length === 0) return BILL_TYPES;
    const valid = new Set(
      allLevelCombos
        .filter((f) => (!fPeriod || f.period === fPeriod))
        .map((f) => f.gst_bill).filter(Boolean)
    );
    return BILL_TYPES.filter((b) => valid.has(b.value as string));
  }, [allLevelCombos, fPeriod]);

  const gstnOptions = useMemo(() => {
    const c = clients.find((x) => String(x.client_id) === fClient);
    const allGstns = (c?.reg_nos ?? []).map((r) => ({ label: r.reg_no, value: String(r.reg_typ_id) }));
    if (allLevelCombos === null || !fClient) return allGstns;
    if (allLevelCombos.length === 0) return [];
    const validIds = new Set(
      allLevelCombos
        .filter((f) =>
          f.client_id === Number(fClient) &&
          (!fPeriod   || f.period   === fPeriod) &&
          (!fBillType || f.gst_bill === fBillType)
        )
        .map((f) => f.gstn_reg_id).filter((id) => id != null)
    );
    return allGstns.filter((g) => validIds.has(Number(g.value)));
  }, [clients, fClient, allLevelCombos, fPeriod, fBillType]);

  const selectedInvoice = selectedIdx !== null ? (invoices[selectedIdx] ?? null) : null;

  // Resolve GSTN label (reg_no string) from the selected reg_typ_id filter
  const selectedGstnLabel = useMemo(() => {
    const c = clients.find((x) => String(x.client_id) === fClient);
    return c?.reg_nos.find((r) => String(r.reg_typ_id) === fGstn)?.reg_no ?? "";
  }, [clients, fClient, fGstn]);

  const allProcessed   = searched && invoices.length > 0 && invoices.every((inv) => inv.current_verification_level >= verificationConfig.required_levels);
  const anyUnprocessed = searched && invoices.some((inv) => inv.current_verification_level < verificationConfig.required_levels);

  // When all invoices are verified and we came from the task page, prompt task status update
  useEffect(() => {
    if (!allProcessed) return;
    if (fProcessed !== "0" && fProcessed !== "1") return;
    if (showTaskSubmitModal) return; // already showing

    // Reset input fields
    setTaskSubmitSub(""); setTaskSubmitDesc(""); setTaskSubmitTimeSpent("");

    if (fProcessed === "0") {
      // L1 done → move to Second Validation
      if (secondValidId !== null) {
        setTaskSubmitNextId(secondValidId);
        setTaskSubmitMsg("All L1 invoices verified. Update task status to \u201cSecond Validation\u201d?");
        setShowTaskSubmitModal(true);
      }
    } else {
      // L2 done → move to Task Completed
      if (taskCompletedId !== null) {
        setTaskSubmitNextId(taskCompletedId);
        setTaskSubmitMsg("All L2 invoices verified. Update task status to \u201cTask Completed\u201d?");
        setShowTaskSubmitModal(true);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allProcessed]);

  const lineTotals = useMemo(() => ({
    quantity:      editLines.reduce((s, r) => s + (parseFloat(r.quantity)      || 0), 0),
    taxable_value: editLines.reduce((s, r) => s + (parseFloat(r.taxable_value) || 0), 0),
    igst:          editLines.reduce((s, r) => s + (parseFloat(r.igst)          || 0), 0),
    cgst:          editLines.reduce((s, r) => s + (parseFloat(r.cgst)          || 0), 0),
    sgst:          editLines.reduce((s, r) => s + (parseFloat(r.sgst)          || 0), 0),
  }), [editLines]);

  // ── Effects ──────────────────────────────────────────────────────

  useEffect(() => {
    if (status !== "authenticated") return;
    fetchVerificationConfig();
    fetchUsers();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  // Fetch all (client_id, gstn_reg_id, period, gst_bill) combos at the selected status level
  useEffect(() => {
    if (status !== "authenticated" || !fProcessed) { setAllLevelCombos(null); return; }
    // Do NOT reset to null here — keep previous data visible while loading to avoid
    // spurious auto-clear of fPeriod/fBillType during the loading flash.
    const where: any = {};
    if (fProcessed === "0") where.current_verification_level = { _eq: 0 };
    else if (fProcessed === "1") where.current_verification_level = { _eq: 1 };
    else if (fProcessed === "2") where.current_verification_level = { _gte: 2 };
    gql(QUERY_ALL_FILTER_DATA, { where })
      .then((d: any) => {
        const rows: { inv_up_doc_t: LevelCombo | null }[] = d?.inv_processing_invoice_t ?? [];
        const seen = new Set<string>();
        const combos: LevelCombo[] = [];
        rows.forEach((r) => {
          if (!r.inv_up_doc_t) return;
          const { client_id, gstn_reg_id, period, gst_bill } = r.inv_up_doc_t;
          const key = `${client_id}|${gstn_reg_id}|${period}|${gst_bill}`;
          if (seen.has(key)) return;
          seen.add(key);
          combos.push({ client_id, gstn_reg_id, period, gst_bill });
        });
        setAllLevelCombos(combos); // [] if no data, [...] if populated
      })
      .catch(() => { setAllLevelCombos([]); }); // on error treat as empty, not unfiltered
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, fProcessed]);

  // Auto-clear dependent filter selections when their options no longer include the current value
  useEffect(() => { if (fPeriod   && !periodOptions.some((o) => o.value   === fPeriod))   setFPeriod("");   }, [periodOptions]);
  useEffect(() => { if (fBillType && !billTypeOptions.some((o) => o.value === fBillType)) setFBillType(""); }, [billTypeOptions]);
  useEffect(() => {
    if (fGroup && !groupOptions.some((o) => o.value === fGroup)) { setFGroup(""); setFClient(""); setFGstn(""); }
  }, [groupOptions]);
  useEffect(() => {
    if (fClient && !clientOptions.some((o) => o.value === fClient)) { setFClient(""); setFGstn(""); }
  }, [clientOptions]);
  useEffect(() => { if (fGstn && !gstnOptions.some((o) => o.value === fGstn)) setFGstn(""); }, [gstnOptions]);

  // Prefill filters from URL params (navigated from task page)
  const prefillAppliedRef = useRef(false);
  useEffect(() => {
    if (prefillAppliedRef.current) return;
    if (!paramClientId || clients.length === 0) return;
    const c = clients.find((x) => String(x.client_id) === paramClientId);
    if (!c) return;
    prefillAppliedRef.current = true;

    // Map status label → fProcessed ("0"=L1/NP, "1"=L2/V)
    let processed = "";
    if (paramStatus === "First Validation" || paramStatus === "Reopen First Level Validation") {
      processed = "0";
    } else if (paramStatus === "Second Validation" || paramStatus === "Reopen Second Level Validation") {
      processed = "1";
    } else if (paramLevel !== null) {
      // Fallback: legacy level param
      const levelToProcessed: Record<string, string> = { "0": "0", "1": "1" };
      processed = levelToProcessed[paramLevel] ?? "";
    }
    if (processed) setFProcessed(processed);
    setFGroup(String(c.group_id));
    setFClient(String(c.client_id));

    // Prefill GSTN from URL param
    if (paramGstRegId) {
      const reg = c.reg_nos?.find((r) => String(r.reg_typ_id) === paramGstRegId);
      if (reg) setFGstn(String(reg.reg_typ_id));
    }
    // Prefill bill type from URL param
    if (paramBillType) setFBillType(paramBillType);

    // Convert "January" + "2024-25" → "Jan-2025"
    if (paramPeriod && paramFinYear) {
      const full  = ["January","February","March","April","May","June","July","August","September","October","November","December"];
      const short = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
      const idx = full.indexOf(paramPeriod);
      if (idx >= 0) {
        const parts   = paramFinYear.split("-");
        const fyStart = parseInt(parts[0], 10);
        const fyEnd   = 2000 + parseInt(parts[1], 10);
        const yr4     = idx < 3 ? String(fyEnd) : String(fyStart);
        const converted = `${short[idx]}-${yr4}`;
        if (MONTH_OPTIONS.some((o) => o.value === converted)) setFPeriod(converted);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clients, paramClientId, paramStatus, paramLevel, paramPeriod, paramFinYear, paramGstRegId, paramBillType]);

  // Auto-search once prefill is applied (all required filters set)
  const autoSearchDoneRef = useRef(false);
  const autoLoadFirstRef  = useRef(false);
  useEffect(() => {
    if (autoSearchDoneRef.current) return;
    if (!prefillAppliedRef.current) return;
    if (!fProcessed || !fClient) return;
    autoSearchDoneRef.current = true;
    autoLoadFirstRef.current  = true;
    handleSearch();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fProcessed, fClient]);

  // Auto-load first invoice after auto-search completes
  useEffect(() => {
    if (!autoLoadFirstRef.current) return;
    if (!searched) return;
    autoLoadFirstRef.current = false;
    if (invoices.length > 0) loadInvoice(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searched, invoices]);

  async function fetchVerificationConfig() {
    try {
      const data = await gql(QUERY_VERIFICATION_CONFIG, { ref_table: REF_TABLE_INVOICE });
      const cfg = data?.sysadmin_proc_verification_config_t_by_pk;
      if (cfg) {
        setVerificationConfig({
          required_levels: cfg.required_levels,
          level_labels: cfg.level_labels ?? {},
        });
      }
    } catch { /* use default config if fetch fails */ }
  }

  async function fetchUsers() {
    try {
      const data = await gql(QUERY_USERS);
      const users: { user_id: number; employee_t: { first_name: string; middle_name: string | null; last_name: string | null } | null }[] = data?.sysadmin_user_t ?? [];
      const map: Record<number, string> = {};
      users.forEach((u) => {
        if (u.employee_t) {
          map[u.user_id] = [u.employee_t.first_name, u.employee_t.middle_name || null, u.employee_t.last_name]
            .filter(Boolean).join(" ");
        }
      });
      setUserNameMap(map);
    } catch (e) {
      console.error("[fetchUsers]", e);
    }
  }

  // ── Search ───────────────────────────────────────────────────────

  async function handleSearch() {
    if (!fProcessed) { showToast("error", "Please select a Status first."); return; }
    if (!fClient) { showToast("error", "Please select a Client."); return; }
    setSearching(true); setSearched(false);
    setSelectedIdx(null); setEditForm({}); setEditLines([]); setOrigLines([]);
    try {
      const where: any = {};
      const docF: any = {};
      if (fClient)   docF.client_id     = { _eq: Number(fClient) };
      if (fBillType) docF.gst_bill      = { _eq: fBillType };
      if (fGstn)     docF.gstn_reg_id   = { _eq: Number(fGstn) };
      if (fPeriod)   docF.period        = { _eq: fPeriod };
      if (Object.keys(docF).length) where.inv_up_doc_t = docF;
      if (fProcessed === "0") where.current_verification_level = { _eq: 0 };
      if (fProcessed === "1") where.current_verification_level = { _eq: 1 };
      if (fProcessed === "2") where.current_verification_level = { _gte: 2 };

      // Artificial delay to ensure spinner is visible for at least 0.5s
      const delay = (ms: number) => new Promise((res) => setTimeout(res, ms));
      const [data] = await Promise.all([
        gql(QUERY_INVOICES, { where }),
        delay(500),
      ]);
      const raw: any[] = data?.inv_processing_invoice_t ?? [];
      const mapped: Invoice[] = raw.map((r) => ({
        ...r,
        doc_url:       r.inv_up_doc_t?.doc_url    ?? null,
        invoice_item_ts: (r.invoice_item_ts ?? []).map((it: any) => ({ ...it })),
      }));
      setInvoices(mapped);
      setSearched(true);
      if (mapped.length === 0) showToast("info", "No invoices found.");
    } catch (e: any) {
      showToast("error", e.message || "Search failed");
    } finally {
      setSearching(false);
    }
  }

  function resetSearch() {
    setFGroup(""); setFClient(""); setFGstn(""); setFPeriod(""); setFBillType(""); setFProcessed("");
    setInvoices([]); setSearched(false); setSelectedIdx(null);
    setEditForm({}); setEditLines([]); setOrigLines([]);
  }

  // ── Task Status Update (after verification complete) ──────────

  async function handleTaskStatusUpdate() {
    setTaskSubmitting(true);
    try {
      let taskId: number | null = paramTaskId ? Number(paramTaskId) : null;

      if (!taskId) {
        // Auto-detect: convert fPeriod "Jan-2025" → "January" for the task table
        const short = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
        const full  = ["January","February","March","April","May","June","July","August","September","October","November","December"];
        const monthPart = fPeriod.split("-")[0];
        const taskPeriodFmt = full[short.indexOf(monthPart)] ?? "";

        const validStatusIds = fProcessed === "0"
          ? [firstValidId, reopenFirstId].filter(Boolean) as number[]
          : [secondValidId, reopenSecondId].filter(Boolean) as number[];

        if (fClient && taskPeriodFmt && gstServiceId && validStatusIds.length) {
          const res = await gql(QUERY_FETCH_GST_TASK, {
            client_id: Number(fClient),
            period: taskPeriodFmt,
            serviceId: gstServiceId,
            statusIds: validStatusIds,
          });
          const rows: { task_id: number }[] = res?.task_task_t ?? [];
          if (rows.length > 0) taskId = rows[0].task_id;
        }
      }

      if (!taskId) {
        showToast("error", "Could not find the related task. Please update manually.");
        setShowTaskSubmitModal(false);
        return;
      }

      const userId = (session?.user as any)?.userId ?? null;
      // processtype: fProcessed "0" → "NP" (first validation); "1" → "V" (second validation)
      const processtype = fProcessed === "0" ? "NP" : "V";

      const fnRes = await gql(MUTATION_APPROVE, {
        object: {
          user_id:  userId,
          obj_name: "task.complete_first_level_validation",
          request: {
            client_id:   Number(fClient),
            period:      fPeriod,
            processtype,
            bill_type:   fBillType || null,
            gst_reg_id:  fGstn ? Number(fGstn) : null,
            task_id:     taskId,
            u_sub:       taskSubmitSub  || null,
            u_desc:      taskSubmitDesc || null,
            time_spent:  Number(taskSubmitTimeSpent) || 0,
          },
        },
      });
      const resp = fnRes?.action?.returning?.[0]?.response;
      if (resp?.status === "error") {
        showToast("error", resp.message || "Task update failed.");
        return;
      }
      showToast("success", "Task status updated successfully.");
      setShowTaskSubmitModal(false);
    } catch (e: any) {
      showToast("error", e.message || "Failed to update task status.");
    } finally {
      setTaskSubmitting(false);
    }
  }

  // ── Approve All ───────────────────────────────────────────────

  async function handleApproveAll() {
    const unprocessed = invoices.filter((inv) => inv.current_verification_level < verificationConfig.required_levels);
    if (unprocessed.length === 0) { showToast("info", "All invoices are already approved."); return; }
    setApprovingAll(true);
    const userId = (session?.user as any)?.userId ?? null;
    const approvedIds: string[] = [];
    const failedIds: string[] = [];
    try {
      for (const inv of unprocessed) {
        try {
          await gql(MUTATION_APPROVE, {
            object: {
              user_id:  userId,
              obj_name: "inv_processing.approve_invoices",
              request:  { invoice_id: inv.invoice_id, newInvLine: [] },
            },
          });
          // Set directly to required_levels (bulk approval skips intermediate levels)
          await gql(MUTATION_UPDATE_VERIFICATION_LEVEL, {
            id: String(inv.invoice_id), level: verificationConfig.required_levels,
          });
          await gql(MUTATION_INSERT_PROC_VERIFICATION, {
            object: {
              ref_table: REF_TABLE_INVOICE, ref_id: inv.invoice_id,
              verification_level: verificationConfig.required_levels,
              verified_by: userId ?? -1, remarks: "Bulk Approve All",
            },
          }).catch(() => {});
          approvedIds.push(inv.invoice_id);
          setInvoices((prev) => prev.map((i) =>
            i.invoice_id === inv.invoice_id
              ? { ...i, is_processed: true, current_verification_level: verificationConfig.required_levels }
              : i
          ));
        } catch {
          failedIds.push(inv.invoice_id);
        }
      }
      if (approvedIds.length > 0) {
        const clientName = clients.find((c) => String(c.client_id) === fClient)?.trade_name ?? fClient;
        await gql(MUTATION_INSERT_WARNINGLOG, {
          objects: [{
            ref_table:   "inv_processing.invoice_t",
            collide_id:  `APPROVE_ALL_${Date.now()}`,
            description: `Approve All: ${approvedIds.length} invoice(s) approved` +
                         ` for ${clientName}` +
                         (fPeriod   ? `, period ${fPeriod}`      : "") +
                         (fBillType ? `, bill type ${fBillType}` : "") +
                         (selectedGstnLabel ? `, GSTN ${selectedGstnLabel}` : "") + ".",
            collide_with: approvedIds.join(","),
            created_by:  userId ?? -1,
            approve_flag: false,
          }],
        }).catch(() => {});
      }
      if (failedIds.length === 0) {
        showToast("success", `All ${approvedIds.length} invoice(s) approved successfully.`);
      } else {
        showToast("warning", `${approvedIds.length} approved, ${failedIds.length} failed.`);
      }
    } finally {
      setApprovingAll(false);
    }
  }

  // ── Download GSTR1 JSON ───────────────────────────────────────

  async function handleDownloadJson() {
    if (!selectedGstnLabel || !fPeriod) {
      showToast("error", "Please filter by a specific GSTN and Period before downloading.");
      return;
    }
    setDownloadingJson(true);
    try {
      const qs = new URLSearchParams({ gstin: selectedGstnLabel, fp: fPeriod }).toString();
      const res = await fetch(`/api/gst/download-gstr1-sales-json?${qs}`, {
        method: "GET",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error ?? `API error ${res.status}`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `GSTR1_${selectedGstnLabel}_${fPeriod}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast("success", "GSTR1 JSON downloaded successfully.");
    } catch (e: any) {
      showToast("error", e.message || "Download failed");
    } finally {
      setDownloadingJson(false);
    }
  }

  // ── Load invoice into form ─────────────────────────────────────

  function setField(key: string, value: string) {
    setEditForm((prev) => ({ ...prev, [key]: value }));
  }

  function loadInvoice(idx: number) {
    const inv = invoices[idx];
    if (!inv) return;
    setSelectedIdx(idx);
    setShowFile(!!(inv.doc_url));
    // L1 (level 0) starts in edit mode; L2+ starts in view mode with optional edit toggle
    setIsEditMode(inv.current_verification_level === 0);
    const formSnapshot = {
      invoice_no:               inv.invoice_no               ?? "",
      invoice_date:             isoToDate(inv.invoice_date),
      ref_invoice_no:           inv.ref_invoice_no           ?? "",
      ref_invoice_date:         isoToDate(inv.ref_invoice_date),
      total_value:              inv.total_value              ?? "",
      bill_type:                inv.bill_type                ?? "",
      invoice_type:             inv.invoice_type             ?? "",
      supplier_pos_code:        inv.supplier_pos_code        ?? "",
      buyer_pos_code:           inv.buyer_pos_code           ?? "",
      supplier_name_extracted:  inv.supplier_name_extracted  ?? "",
      supplier_gstin_extracted: inv.supplier_gstin_extracted ?? "",
      supplier_gstin_entered:   inv.supplier_gstin_entered   ?? "",
      supplier_address:         inv.supplier_address         ?? "",
      buyer_name_extracted:     inv.buyer_name_extracted     ?? "",
      buyer_gstin_extracted:    inv.buyer_gstin_extracted    ?? "",
      buyer_gstin_entered:      inv.buyer_gstin_entered      ?? "",
      buyer_address:            inv.buyer_address            ?? "",
    };
    setEditForm(formSnapshot);
    originalFormRef.current = { ...formSnapshot };
    const items = (inv.invoice_item_ts ?? []).map((it) => ({ ...it }));
    setEditLines(items);
    setOrigLines(items);
    originalLinesRef.current = items.map((it) => ({ ...it }));
    loadVerificationHistory(inv.invoice_id);
  }

  async function loadVerificationHistory(invoiceId: string) {
    try {
      const data = await gql(QUERY_VERIFICATION_HISTORY, {
        ref_table: REF_TABLE_INVOICE,
        ref_id: invoiceId,
      });
      setVerificationHistory(data?.sysadmin_proc_verification_t ?? []);
    } catch {
      setVerificationHistory([]);
    }
  }

  function closeDetail() {
    setSelectedIdx(null); setEditForm({}); setEditLines([]); setOrigLines([]);
    setShowFile(false); setVerificationHistory([]); setIsEditMode(false);
    originalFormRef.current = {}; originalLinesRef.current = [];
  }

  // ── Submit Verification (L1 / L2 / ...) ─────────────────────

  async function handleSubmitVerification(mode: "C" | "N") {
    if (!selectedInvoice) return;

    // ── Validate required fields ──────────────────────────────────
    const isEmpty = (v: string | null | undefined) => !v?.trim();
    if (
      isEmpty(editForm.invoice_no) ||
      isEmpty(editForm.invoice_date) ||
      isEmpty(editForm.total_value) ||
      isEmpty(editForm.invoice_type) ||
      isEmpty(editForm.buyer_pos_code) ||
      isEmpty(editForm.supplier_pos_code)
    ) {
      showToast("error", "Invoice No, Invoice Date, Invoice Total, Invoice Type, Buyer State and Seller State cannot be empty.");
      return;
    }

    // ── Validate GSTIN format ─────────────────────────────────────
    const billType = editForm.bill_type || fBillType;
    if (billType === "Sales" && editForm.buyer_gstin_extracted) {
      if (!isValidGSTIN(editForm.buyer_gstin_extracted)) {
        showToast("error", "Buyer GST No. is not in the valid format.");
        return;
      }
    } else if (billType === "Purchase" && editForm.supplier_gstin_extracted) {
      if (!isValidGSTIN(editForm.supplier_gstin_extracted)) {
        showToast("error", "Seller GST No. is not in the valid format.");
        return;
      }
    }

    setSaving(true);
    const userId      = (session?.user as any)?.userId ?? null;
    const currentLevel = selectedInvoice.current_verification_level;
    const nextLevel    = currentLevel + 1;
    const isFinalLevel = nextLevel >= verificationConfig.required_levels;

    try {
      // ── 1. Build audit diff ───────────────────────────────────────
      const auditRows: any[] = [];
      const headerFields: [string, keyof Invoice][] = [
        ["supplier_name_extracted",  "supplier_name_extracted"],
        ["supplier_gstin_extracted", "supplier_gstin_extracted"],
        ["supplier_gstin_entered",   "supplier_gstin_entered"],
        ["supplier_address",         "supplier_address"],
        ["buyer_name_extracted",     "buyer_name_extracted"],
        ["buyer_gstin_extracted",    "buyer_gstin_extracted"],
        ["buyer_gstin_entered",      "buyer_gstin_entered"],
        ["buyer_address",            "buyer_address"],
        ["invoice_no",               "invoice_no"],
        ["total_value",              "total_value"],
        ["bill_type",                "bill_type"],
        ["invoice_type",             "invoice_type"],
        ["supplier_pos_code",        "supplier_pos_code"],
        ["buyer_pos_code",           "buyer_pos_code"],
        ["ref_invoice_no",           "ref_invoice_no"],
        ["invoice_date",             "invoice_date"],
        ["ref_invoice_date",         "ref_invoice_date"],
      ];
      const origForm = originalFormRef.current;
      for (const [fk] of headerFields) {
        const oldV = origForm[fk] || "";
        const newV = editForm[fk] || "";
        if (oldV !== newV) {
          auditRows.push({
            ref_table: REF_TABLE_INVOICE, ref_id: selectedInvoice.invoice_id,
            verification_level: nextLevel, field_name: fk,
            old_value: oldV || null, new_value: newV || null, changed_by: userId ?? -1,
          });
        }
      }
      // Line items diff
      for (const line of editLines) {
        if (line._isNew) {
          auditRows.push({
            ref_table: REF_TABLE_INVOICE, ref_id: selectedInvoice.invoice_id,
            verification_level: nextLevel, field_name: `line_new[sno:${line.sno_in_invoice}]`,
            old_value: null,
            new_value: JSON.stringify({ hsn: line.hsn_code, desc: line.description, qty: line.quantity, taxable: line.taxable_value }),
            changed_by: userId ?? -1,
          });
        } else {
          const orig = originalLinesRef.current.find((ol) => ol.item_id === line.item_id);
          if (!orig) continue;
          for (const k of LINE_ITEM_KEYS) {
            const oldV = String(orig[k] ?? "");
            const newV = String(line[k] ?? "");
            if (oldV !== newV) {
              auditRows.push({
                ref_table: REF_TABLE_INVOICE, ref_id: selectedInvoice.invoice_id,
                verification_level: nextLevel, field_name: `line[${line.item_id}].${k}`,
                old_value: oldV || null, new_value: newV || null, changed_by: userId ?? -1,
              });
            }
          }
        }
      }

      // ── 2. Persist audit rows (non-blocking) ─────────────────────
      if (auditRows.length > 0) {
        await gql(MUTATION_INSERT_PROC_AUDIT, { objects: auditRows }).catch(() => {});
      }

      // ── 3. HSN mandatory check ─────────────────────────────────
      const missingHsnItems = editLines.filter((item) => !item.hsn_code?.trim());
      if (missingHsnItems.length > 0) {
        // Fetch current hsn_flag from inv_group
        let hsnRequired = false;
        if (fGstn && fPeriod && fBillType) {
          try {
            const hsnRes = await gql(QUERY_FETCH_HSN_FLAG, {
              where: {
                _and: {
                  bill_type:   { _eq: fBillType },
                  gstn_reg_id: { _eq: Number(fGstn) },
                  period:      { _eq: fPeriod },
                },
              },
            });
            hsnRequired = hsnRes?.inv_processing_inv_group_t?.[0]?.hsn_flag ?? false;
          } catch { /* treat as not required on error */ }
        }
        if (hsnRequired) {
          showToast("error", "HSN Code is mandatory for all line items. Please fill in the missing HSN codes.");
          setSaving(false);
          return;
        }
      }

      // ── 4. Save invoice data via approve action ───────────────────
      const changes: Record<string, any> = { invoice_id: selectedInvoice.invoice_id };
      // Use slice(0,15) to include supplier_pos_code(12), buyer_pos_code(13), ref_invoice_no(14)
      // but exclude invoice_date(15) and ref_invoice_date(16) which need special date formatting
      for (const [fk, dk] of headerFields.slice(0, 15)) {
        const newV = editForm[fk] || null;
        const orgV = (selectedInvoice[dk] as string | null) || null;
        if (newV !== orgV) changes[dk] = newV;
      }
      const newInvDate = editForm.invoice_date || null;
      if (newInvDate !== (isoToDate(selectedInvoice.invoice_date) || null)) changes.invoice_date = newInvDate;
      const newRefDate = editForm.ref_invoice_date || null;
      if (newRefDate !== (isoToDate(selectedInvoice.ref_invoice_date) || null)) changes.ref_invoice_date = newRefDate;

      const invoice_lines: any[] = [];
      const newInvLine: any[] = [];
      for (const line of editLines) {
        if (line._isNew) {
          const { _isNew, ...clean } = line; newInvLine.push(clean);
        } else {
          const origLine = origLines.find((ol) => ol.item_id === line.item_id);
          if (!origLine) continue;
          const diff: Record<string, string> = {};
          for (const k of LINE_ITEM_KEYS) {
            if (String(line[k] ?? "") !== String(origLine[k] ?? "")) diff[k] = String(line[k] ?? "");
          }
          if (Object.keys(diff).length) invoice_lines.push({ item_id: line.item_id, updatedFields: diff });
        }
      }
      if (invoice_lines.length) changes.invoice_lines = invoice_lines;
      changes.newInvLine = newInvLine;

      // ── Set processing-level flags expected by approve_invoices ───
      if (currentLevel === 0) {
        // First validation (NP): mark first processing
        changes.is_first_processed    = true;
        changes.is_first_process_by   = userId;
      } else {
        // Second validation and above (V): mark fully processed
        if (Object.keys(changes).length > 2) changes.change = true;
        changes.is_processed = true;
      }

      const data = await gql(MUTATION_APPROVE, {
        object: { user_id: userId, obj_name: "inv_processing.approve_invoices", request: changes },
      });

      // ── 4. Update verification level ─────────────────────────────
      await gql(MUTATION_UPDATE_VERIFICATION_LEVEL, {
        id: String(selectedInvoice.invoice_id), level: nextLevel,
      });

      // ── 5. Record verification row (non-blocking) ─────────────────
      await gql(MUTATION_INSERT_PROC_VERIFICATION, {
        object: {
          ref_table: REF_TABLE_INVOICE, ref_id: selectedInvoice.invoice_id,
          verification_level: nextLevel, verified_by: userId ?? -1,
          remarks: auditRows.length > 0 ? `${auditRows.length} field(s) modified` : "No changes",
        },
      }).catch(() => {});

      // ── 6. Update local state ─────────────────────────────────────
      setInvoices((prev) => prev.map((i) =>
        i.invoice_id === selectedInvoice.invoice_id
          ? { ...i, current_verification_level: nextLevel, is_processed: isFinalLevel ? true : i.is_processed }
          : i
      ));

      const levelLabel = verificationConfig.level_labels[String(nextLevel)] ?? `Level ${nextLevel}`;
      const msg = data?.action?.returning?.[0]?.response?.msg ?? `${levelLabel} completed successfully`;
      showToast("success", msg);

      if (mode === "C") {
        closeDetail();
        handleSearch();
      } else {
        const nextIdx = (selectedIdx ?? 0) + 1;
        if (nextIdx < invoices.length) {
          loadInvoice(nextIdx);
          showToast("info", `Loaded invoice ${nextIdx + 1} of ${invoices.length}`);
        } else {
          showToast("info", "All records processed!");
          closeDetail();
          handleSearch();
        }
      }
    } catch (e: any) {
      showToast("error", e.message || "Save failed");
    } finally {
      setSaving(false);
    }
  }

  // ── Hold Invoice ──────────────────────────────────────────────

  function openHoldModal(mode: "N" | "C") {
    setHoldMode(mode);
    setHoldReason("");
    setShowHoldModal(true);
  }

  async function handleSubmitHold() {
    if (!selectedInvoice) return;
    if (!holdReason.trim()) { showToast("error", "Please enter a reason for hold."); return; }
    setSaving(true);
    const userId       = (session?.user as any)?.userId ?? null;
    const currentLevel = selectedInvoice.current_verification_level;
    try {
      // Record hold in proc_verification — upsert so repeated holds on the same level update the reason
      await gql(MUTATION_UPSERT_PROC_VERIFICATION_HOLD, {
        object: {
          ref_table:          REF_TABLE_INVOICE,
          ref_id:             selectedInvoice.invoice_id,
          verification_level: currentLevel,
          verified_by:        userId ?? -1,
          remarks:            `[HOLD] ${holdReason.trim()}`,
        },
      });

      showToast("warning", `Invoice put on hold. Reason: ${holdReason.trim()}`);
      setShowHoldModal(false);

      if (holdMode === "C") {
        closeDetail();
        handleSearch();
      } else {
        const nextIdx = (selectedIdx ?? 0) + 1;
        if (nextIdx < invoices.length) {
          loadInvoice(nextIdx);
          showToast("info", `Loaded invoice ${nextIdx + 1} of ${invoices.length}`);
        } else {
          showToast("info", "All records processed!");
          closeDetail();
          handleSearch();
        }
      }
    } catch (e: any) {
      showToast("error", e.message || "Hold failed");
    } finally {
      setSaving(false);
    }
  }

  // ── Line item editing ─────────────────────────────────────────

  function updateLine(idx: number, field: LineKey, value: string) {
    setEditLines((prev) => {
      const next = [...prev];
      const updated = { ...next[idx], [field]: value };
      next[idx] = CALC_KEYS.has(field) ? recalcItem(updated, prev) : updated;
      return next;
    });
  }

  function addLine() {
    setEditLines((prev) => [
      ...prev,
      {
        item_id: null, sno_in_invoice: prev.length + 1,
        hsn_code: "", description: "", quantity: "", rate: "", tax_rate: "",
        taxable_value: "", igst: "", cgst: "", sgst: "",
        _isNew: true,
      },
    ]);
  }

  function removeLine(idx: number) {
    setEditLines((prev) => prev.filter((_, i) => i !== idx));
  }

  // ─── Render ───────────────────────────────────────────────────────

  return (
    <div className="h-full flex flex-col overflow-hidden bg-slate-50">

      {/* ── Toast ── */}
      {toast && (
        <div className={`fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-xl text-sm font-medium max-w-md
          ${toast.type === "success" ? "bg-emerald-500" : toast.type === "error" ? "bg-red-500"
            : toast.type === "warning" ? "bg-amber-500" : "bg-indigo-500"} text-white`}>
          <span className="flex-1">{toast.msg}</span>
          <button onClick={() => setToast(null)} className="opacity-70 hover:opacity-100 ml-1 shrink-0">✕</button>
        </div>
      )}

      {/* ── Header ── */}
      <PageHeader category="GST" title="Invoice Verification" />

      {/* ── Hold Reason Modal ── */}
      {showHoldModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 overflow-hidden">
            <div className="flex items-center gap-2.5 px-5 py-4 bg-amber-50 border-b border-amber-100">
              <svg className="w-5 h-5 text-amber-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25v13.5m-7.5-13.5v13.5" />
              </svg>
              <h2 className="text-sm font-bold text-amber-900">Hold Invoice</h2>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs text-slate-600">
                Please provide a reason for putting this invoice on hold.
              </p>
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Reason <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={3}
                  value={holdReason}
                  onChange={(e) => setHoldReason(e.target.value)}
                  placeholder="Enter reason for hold…"
                  autoFocus
                  className="w-full px-3 py-2 text-xs text-slate-800 border border-slate-300 rounded-lg
                    focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-amber-400
                    resize-none bg-white transition"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 px-5 py-3 bg-slate-50 border-t border-slate-100">
              <button onClick={() => setShowHoldModal(false)} disabled={saving}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition">
                Cancel
              </button>
              <button onClick={handleSubmitHold} disabled={saving || !holdReason.trim()}
                className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white
                  bg-amber-500 hover:bg-amber-600 disabled:bg-amber-300 rounded-lg transition">
                {saving ? <Spinner /> : (
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25v13.5m-7.5-13.5v13.5" />
                  </svg>
                )}
                Confirm Hold &amp; {holdMode === "N" ? "Next" : "Close"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Body ── */}
      <div className="flex-1 overflow-hidden p-4 flex gap-4">

        {/* â•â• LEFT: Search + Results â•â• */}
        <div className={`w-80 shrink-0 flex flex-col gap-3 overflow-hidden transition-all ${selectedInvoice ? "hidden" : ""}`}>

          {/* Filters card — collapsed to summary pill after search */}
          {searched ? (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm shrink-0 px-3 py-2 flex items-center gap-2 flex-wrap">
              <svg className="w-3.5 h-3.5 text-indigo-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <circle cx="11" cy="11" r="8" /><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35" />
              </svg>
              <div className="flex-1 min-w-0 flex flex-wrap gap-1">
                {fProcessed && (
                  <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold">
                    {PROCESSED_OPTIONS.find((o) => o.value === fProcessed)?.label ?? fProcessed}
                  </span>
                )}
                {fClient && (
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold truncate max-w-[120px]">
                    {clients.find((c) => String(c.client_id) === fClient)?.trade_name ?? fClient}
                  </span>
                )}
                {selectedGstnLabel && (
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-mono truncate max-w-[100px]">
                    {selectedGstnLabel}
                  </span>
                )}
                {fPeriod && (
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">{fPeriod}</span>
                )}
                {fBillType && (
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">{fBillType}</span>
                )}
              </div>
              <button onClick={() => setSearched(false)}
                className="shrink-0 flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition">
                <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L6.832 19.82a4.5 4.5 0 01-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 011.13-1.897L16.863 4.487z" />
                </svg>
                Edit
              </button>
            </div>
          ) : (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden shrink-0">
            <div className="px-4 py-3 bg-indigo-50 border-b border-indigo-100 flex items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-indigo-500 flex items-center justify-center shrink-0">
                <svg className="w-3.5 h-3.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                  <circle cx="11" cy="11" r="8" /><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35" />
                </svg>
              </div>
              <h2 className="text-xs font-bold text-indigo-800 uppercase tracking-wide">Search Invoices</h2>
            </div>
            <div className="p-4 space-y-2.5">
              {/* Row 1: Period + Bill Type */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Period</label>
                  <SearchSelect value={fPeriod} options={periodOptions}
                    onChange={setFPeriod} />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Bill Type</label>
                  <SearchSelect value={fBillType} options={billTypeOptions}
                    onChange={setFBillType} />
                </div>
              </div>
              {/* Row 2: Status + Group */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Status <span className="text-red-400">*</span>
                  </label>
                  <SearchSelect value={fProcessed} options={PROCESSED_OPTIONS}
                    onChange={(v) => { setFProcessed(v); setFGroup(""); setFClient(""); setFGstn(""); }}
                    placeholder="Select" />
                  {allLevelCombos !== null && allLevelCombos.length === 0 && fProcessed && (
                    <p className="mt-1 text-[10px] text-amber-600 font-medium">
                      No invoices at this status
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Group</label>
                  <SearchSelect value={fGroup} options={groupOptions}
                    loading={(lovLoading || clientsLoading) && !!fProcessed}
                    onChange={(v) => { setFGroup(v); setFClient(""); setFGstn(""); }}
                    disabled={!fProcessed} />
                </div>
              </div>
              {/* Row 3: Client (full width) */}
              <GstClientSelect
                className="w-full"
                label="Client *"
                value={fClient}
                options={clientOptions}
                loading={clientsLoading && !!fProcessed}
                onChange={(v) => { setFClient(v); setFGstn(""); }}
                disabled={!fProcessed}
                placeholder="Select client"
                includeInactive={includeInactive}
                onIncludeInactiveChange={setIncludeInactive}
              />
              {/* Row 4: GSTN (full width) */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">GSTN</label>
                <SearchSelect value={fGstn} options={gstnOptions}
                  onChange={setFGstn} disabled={!fClient} placeholder="All GSTNs" />
              </div>
              {/* Actions */}
              <div className="flex gap-2 pt-1">
                <button onClick={handleSearch} disabled={searching || clientsLoading}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-bold text-white bg-indigo-500 hover:bg-indigo-600 disabled:bg-indigo-300 rounded-xl transition min-w-[90px]">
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
                  className="px-3 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition">
                  Reset
                </button>
              </div>
            </div>
          </div>
          )}

          {/* Results list */}
          {searched && (
            <div className="flex-1 min-h-0 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between shrink-0 flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Results</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-600 text-[10px] font-bold">
                    {invoices.length}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {anyUnprocessed && (
                    <button
                      onClick={handleApproveAll}
                      disabled={approvingAll || searching}
                      className="flex items-center gap-1 px-2.5 py-1 text-[10px] font-bold text-white
                        bg-amber-500 hover:bg-amber-600 disabled:bg-amber-300 rounded-lg transition">
                      {approvingAll ? (
                        <><SmallSpinner /><span>Approving…</span></>
                      ) : (
                        <>
                          <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                          Approve All
                        </>
                      )}
                    </button>
                  )}
                  {allProcessed && (
                    <button
                      onClick={handleDownloadJson}
                      disabled={downloadingJson || !selectedGstnLabel || !fPeriod}
                      title={!selectedGstnLabel || !fPeriod ? "Select a specific GSTN and Period to download" : "Download GSTR1 JSON"}
                      className="flex items-center gap-1 px-2.5 py-1 text-[10px] font-bold text-white
                        bg-emerald-500 hover:bg-emerald-600 disabled:bg-emerald-300 disabled:cursor-not-allowed rounded-lg transition">
                      {downloadingJson ? (
                        <><SmallSpinner /><span>Downloading…</span></>
                      ) : (
                        <>
                          <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M12 3v13.5m-4.5-4.5L12 16.5l4.5-4.5" />
                          </svg>
                          Download JSON
                        </>
                      )}
                    </button>
                  )}
                  {allProcessed && (fProcessed === "0" || fProcessed === "1") && (
                    <button
                      onClick={() => setShowTaskSubmitModal(true)}
                      className="flex items-center gap-1 px-2.5 py-1 text-[10px] font-bold text-white
                        bg-blue-600 hover:bg-blue-700 rounded-lg transition">
                      <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                      </svg>
                      Update Task Status
                    </button>
                  )}
                </div>
              </div>
              <div className="flex-1 overflow-y-auto">
                {searching ? (
                  <LoadingCard text="Searching..." />
                ) : invoices.length === 0 ? (
                  <div className="p-6 text-center text-slate-400 text-xs">No invoices found</div>
                ) : invoices.map((inv, idx) => (
                  <button key={inv.invoice_id} onClick={() => loadInvoice(idx)}
                    className={`w-full text-left px-4 py-3 border-b border-slate-50 transition
                      hover:bg-indigo-50/60 active:bg-indigo-100/60
                      ${selectedIdx === idx ? "bg-indigo-50 border-l-[3px] border-l-indigo-400" : ""}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-800 truncate">
                          {inv.invoice_no || `Invoice #${inv.invoice_id}`}
                        </p>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          {isoToDate(inv.invoice_date) || "—"} &middot; {inv.bill_type || "—"}
                        </p>
                        {inv.total_value && (
                          <p className="text-[10px] font-semibold text-slate-600 mt-0.5">₹{fmt2(parseFloat(inv.total_value))}</p>
                        )}
                      </div>
                      <StatusBadge level={inv.current_verification_level} requiredLevels={verificationConfig.required_levels} />
                    </div>
                    {inv.errors && (
                      <p className="text-[10px] text-red-500 mt-1 truncate line-clamp-1">{inv.errors}</p>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* â•â• RIGHT: Detail Panel â•â• */}
        <div className="flex-1 min-w-0 flex flex-col">
          {!selectedInvoice ? (
            <div className="flex-1 flex flex-col items-center justify-center bg-white rounded-2xl border border-slate-200 shadow-sm text-slate-400 gap-3">
              <svg className="w-14 h-14 opacity-15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <p className="text-sm font-semibold">Select an invoice to verify</p>
              <p className="text-xs opacity-60">Search and click a result to begin</p>
            </div>
          ) : (
            <div className="flex-1 min-h-0 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">

              {/* Detail sub-header */}
              <div className={`shrink-0 px-5 py-3 border-b flex items-center gap-3 flex-wrap
                ${selectedInvoice.current_verification_level >= verificationConfig.required_levels
                  ? "bg-emerald-50 border-emerald-100"
                  : "bg-indigo-50 border-indigo-100"}`}>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-bold text-indigo-900 truncate">
                      {selectedInvoice.invoice_no ? `Invoice: ${selectedInvoice.invoice_no}` : `Invoice #${selectedInvoice.invoice_id}`}
                    </p>
                    {selectedInvoice.current_verification_level >= verificationConfig.required_levels ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold shrink-0">
                        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        Approved — View Only
                      </span>
                    ) : selectedInvoice.current_verification_level > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-bold shrink-0">
                        L{selectedInvoice.current_verification_level} Done —
                        &nbsp;Pending {verificationConfig.level_labels[String(selectedInvoice.current_verification_level + 1)] ?? `Level ${selectedInvoice.current_verification_level + 1}`}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[10px] text-indigo-600 mt-0.5">
                    {selectedInvoice.bill_type || "—"}
                    {selectedInvoice.invoice_date ? ` · ${isoToDate(selectedInvoice.invoice_date)}` : ""}
                    {selectedIdx !== null ? ` · Record ${selectedIdx + 1} of ${invoices.length}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {selectedInvoice.doc_url && (
                    <>
                      <button onClick={() => setShowFile((v) => !v)}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg transition
                          ${showFile ? "bg-indigo-200 text-indigo-900" : "bg-indigo-100 text-indigo-700 hover:bg-indigo-200"}`}>
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.637 0-8.572-3.007-9.963-7.178z" />
                          <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                        {showFile ? "Hide PDF" : "View PDF"}
                      </button>
                      <button
                        onClick={() => { window.open(selectedInvoice.doc_url!, "_blank"); setShowFile(false); }}
                        className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition">
                        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
                        </svg>
                        New Tab
                      </button>
                    </>
                  )}
                  {selectedInvoice.current_verification_level < verificationConfig.required_levels && (() => {
                    const nextLevel = selectedInvoice.current_verification_level + 1;
                    const levelLabel = verificationConfig.level_labels[String(nextLevel)] ?? `Level ${nextLevel}`;
                    const isIntermediateLevel = selectedInvoice.current_verification_level > 0;
                    return (<>
                  {/* Edit toggle — only for L2+ (intermediate levels) that start in view mode */}
                  {isIntermediateLevel && (
                    <button onClick={() => setIsEditMode((v) => !v)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg transition
                        ${isEditMode
                          ? "bg-amber-100 text-amber-800 hover:bg-amber-200"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                      {isEditMode ? (
                        <>
                          <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                          </svg>
                          Cancel Edit
                        </>
                      ) : (
                        <>
                          <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125" />
                          </svg>
                          Edit
                        </>
                      )}
                    </button>
                  )}
                  <button onClick={() => handleSubmitVerification("N")} disabled={saving}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-white
                      bg-indigo-500 hover:bg-indigo-600 disabled:bg-indigo-300 rounded-lg transition shadow-sm shadow-indigo-200">
                    {saving ? <Spinner /> : (
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M17 8l4 4m0 0l-4 4m4-4H3" />
                      </svg>
                    )}
                    {levelLabel}{" "}&amp; Next
                  </button>
                  <button onClick={() => handleSubmitVerification("C")} disabled={saving}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-white
                      bg-slate-700 hover:bg-slate-800 disabled:bg-slate-400 rounded-lg transition">
                    {saving ? <Spinner /> : (
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    )}
                    {levelLabel}{" "}&amp; Close
                  </button>
                  {/* ── Hold buttons ── */}
                  <button onClick={() => openHoldModal("N")} disabled={saving}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-white
                      bg-amber-500 hover:bg-amber-600 disabled:bg-amber-300 rounded-lg transition shadow-sm shadow-amber-200">
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25v13.5m-7.5-13.5v13.5" />
                    </svg>
                    Hold &amp; Next
                  </button>
                  <button onClick={() => openHoldModal("C")} disabled={saving}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-white
                      bg-amber-700 hover:bg-amber-800 disabled:bg-amber-400 rounded-lg transition">
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25v13.5m-7.5-13.5v13.5" />
                    </svg>
                    Hold &amp; Close
                  </button>
                  </>);
                  })()}
                  <button onClick={closeDetail}
                    className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-500 bg-slate-100 hover:bg-slate-200 rounded-lg transition">
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                    Close
                  </button>
                </div>
              </div>

              {/* Split body: invoice form (left) | PDF viewer (right) */}
              <div className="flex-1 min-h-0 flex overflow-hidden">
                {/* Invoice form column */}
                <div className={`${showFile && selectedInvoice.doc_url ? "w-1/2 shrink-0" : "w-full"} overflow-y-auto`}>

                  {/* ── Verification History (top) ── */}
                  {verificationHistory.length > 0 && (
                    <div className="px-5 pt-4">
                      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                        <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest pb-1 border-b border-slate-100">
                          Verification History
                        </h3>
                        <div className="space-y-2">
                          {verificationHistory.map((entry, i) => {
                            const isHold = entry.remarks?.startsWith("[HOLD]");
                            const displayRemark = isHold
                              ? entry.remarks!.replace(/^\[HOLD\]\s*/, "")
                              : entry.remarks;
                            return (
                              <div key={i} className={`flex flex-wrap items-center gap-2 text-xs px-2.5 py-1.5 rounded-lg
                                ${isHold ? "bg-amber-50 border border-amber-100" : ""}`}>
                                {isHold ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px]">
                                    <svg className="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25v13.5m-7.5-13.5v13.5" />
                                    </svg>
                                    HOLD
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold text-[10px]">
                                    L{entry.verification_level}
                                  </span>
                                )}
                                {!isHold && (
                                  <span className="font-semibold text-slate-700">
                                    {verificationConfig.level_labels[String(entry.verification_level)] ?? `Level ${entry.verification_level}`}
                                  </span>
                                )}
                                <span className="text-slate-500">·</span>
                                <span className="text-slate-500">{userNameMap[entry.verified_by] ?? `User #${entry.verified_by}`}</span>
                                <span className="text-slate-500">·</span>
                                <span className="text-slate-400">
                                  {new Date(entry.verified_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                                </span>
                                {displayRemark && (
                                  <>
                                    <span className="text-slate-500">·</span>
                                    <span className={`italic ${isHold ? "text-amber-800 font-medium" : "text-slate-500"}`}>
                                      {displayRemark}
                                    </span>
                                  </>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                {(selectedInvoice.current_verification_level >= verificationConfig.required_levels ||
                  (selectedInvoice.current_verification_level > 0 && !isEditMode)) ? (

                  /* ══ VIEW mode: approved OR intermediate level not yet in edit mode ══ */
                  <div className="p-5 space-y-5">

                    {selectedInvoice.errors && (
                      <div className="flex items-start gap-2.5 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
                        <svg className="w-4 h-4 text-red-500 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
                        </svg>
                        <p className="text-xs text-red-700 font-medium leading-relaxed">{selectedInvoice.errors}</p>
                      </div>
                    )}

                    {/* Supplier / Buyer */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

                      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                        <h3 className="text-[10px] font-bold text-emerald-600 uppercase tracking-widest pb-1.5 border-b border-emerald-100">
                          Supplier / Seller
                        </h3>
                        <div>
                          <p className="text-[10px] text-slate-400 font-medium">Name</p>
                          <p className="text-sm font-semibold text-slate-800 mt-0.5">{editForm.supplier_name_extracted || "—"}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-400 font-medium">GSTIN</p>
                          <p className="text-xs font-semibold text-slate-800 mt-0.5 font-mono">
                            {(editForm.bill_type === "Sales" ? editForm.supplier_gstin_entered : editForm.supplier_gstin_extracted) || "—"}
                          </p>
                        </div>
                        {editForm.supplier_pos_code && (
                          <div>
                            <p className="text-[10px] text-slate-400 font-medium">State</p>
                            <p className="text-xs font-semibold text-slate-800 mt-0.5">{posCodeDisplay(editForm.supplier_pos_code)}</p>
                          </div>
                        )}
                        {editForm.supplier_address && (
                          <div>
                            <p className="text-[10px] text-slate-400 font-medium">Address</p>
                            <p className="text-xs text-slate-700 mt-0.5 whitespace-pre-wrap leading-relaxed">{editForm.supplier_address}</p>
                          </div>
                        )}
                      </div>

                      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                        <h3 className="text-[10px] font-bold text-emerald-600 uppercase tracking-widest pb-1.5 border-b border-emerald-100">
                          Buyer
                        </h3>
                        <div>
                          <p className="text-[10px] text-slate-400 font-medium">Name</p>
                          <p className="text-sm font-semibold text-slate-800 mt-0.5">{editForm.buyer_name_extracted || "—"}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-400 font-medium">GSTIN</p>
                          <p className="text-xs font-semibold text-slate-800 mt-0.5 font-mono">
                            {(editForm.bill_type === "Sales" ? editForm.buyer_gstin_extracted : editForm.buyer_gstin_entered) || "—"}
                          </p>
                        </div>
                        {editForm.buyer_pos_code && (
                          <div>
                            <p className="text-[10px] text-slate-400 font-medium">State</p>
                            <p className="text-xs font-semibold text-slate-800 mt-0.5">{posCodeDisplay(editForm.buyer_pos_code)}</p>
                          </div>
                        )}
                        {editForm.buyer_address && (
                          <div>
                            <p className="text-[10px] text-slate-400 font-medium">Address</p>
                            <p className="text-xs text-slate-700 mt-0.5 whitespace-pre-wrap leading-relaxed">{editForm.buyer_address}</p>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Invoice Details */}
                    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                      <h3 className="text-[10px] font-bold text-emerald-600 uppercase tracking-widest pb-1.5 border-b border-emerald-100">
                        Invoice Details
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-3">
                        <div>
                          <p className="text-[10px] text-slate-400 font-medium">Invoice No</p>
                          <p className="text-sm font-semibold text-slate-800 mt-0.5">{editForm.invoice_no || "—"}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-400 font-medium">Invoice Date</p>
                          <p className="text-sm font-semibold text-slate-800 mt-0.5">{isoToDate(editForm.invoice_date ?? null) || "—"}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-400 font-medium">Invoice Type</p>
                          <p className="text-sm font-semibold text-slate-800 mt-0.5">{editForm.invoice_type || "—"}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-400 font-medium">Total Value</p>
                          <p className="text-sm font-bold text-emerald-700 mt-0.5">{editForm.total_value ? fmt2(parseFloat(editForm.total_value)) : "—"}</p>
                        </div>
                        {editForm.invoice_type && !editForm.invoice_type.toLowerCase().includes("invoice") && (editForm.ref_invoice_no || editForm.ref_invoice_date) && (<>
                          <div>
                            <p className="text-[10px] text-slate-400 font-medium">Ref Invoice No</p>
                            <p className="text-xs font-semibold text-slate-700 mt-0.5">{editForm.ref_invoice_no || "—"}</p>
                          </div>
                          <div>
                            <p className="text-[10px] text-slate-400 font-medium">Ref Invoice Date</p>
                            <p className="text-xs font-semibold text-slate-700 mt-0.5">{isoToDate(editForm.ref_invoice_date ?? null) || "—"}</p>
                          </div>
                        </>)}
                      </div>
                    </div>

                    {/* Line Items */}
                    <div className="space-y-2">
                      <h3 className="text-[10px] font-bold text-emerald-600 uppercase tracking-widest">
                        Invoice Line Items
                        {editLines.length > 0 && (
                          <span className="ml-2 px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[9px]">{editLines.length}</span>
                        )}
                      </h3>
                      <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full text-xs border-collapse" style={{ minWidth: "860px" }}>
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200">
                              {["#","HSN Code","Description","Qty","Rate","Tax %","Taxable","IGST","CGST","SGST"].map((h) => (
                                <th key={h} className="px-3 py-2 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {editLines.map((item, idx) => (
                              <tr key={item.item_id ?? `v-${idx}`} className="border-b border-slate-50 hover:bg-slate-50/60 bg-white">
                                <td className="px-3 py-2 text-[10px] text-slate-400 text-center">{item.sno_in_invoice}</td>
                                <td className="px-3 py-2 font-mono text-slate-600">{item.hsn_code || "—"}</td>
                                <td className="px-3 py-2 text-slate-700 min-w-[140px]">{item.description || "—"}</td>
                                <td className="px-3 py-2 text-right text-slate-700">{item.quantity ? fmt2(parseFloat(item.quantity)) : "—"}</td>
                                <td className="px-3 py-2 text-right text-slate-700">{item.rate ? fmt2(parseFloat(item.rate)) : "—"}</td>
                                <td className="px-3 py-2 text-right text-slate-700">{item.tax_rate ? `${fmt2(parseFloat(item.tax_rate))}%` : "—"}</td>
                                <td className="px-3 py-2 text-right font-semibold text-slate-800">{item.taxable_value ? fmt2(parseFloat(item.taxable_value)) : "—"}</td>
                                <td className="px-3 py-2 text-right text-slate-700">{item.igst ? fmt2(parseFloat(item.igst)) : "—"}</td>
                                <td className="px-3 py-2 text-right text-slate-700">{item.cgst ? fmt2(parseFloat(item.cgst)) : "—"}</td>
                                <td className="px-3 py-2 text-right text-slate-700">{item.sgst ? fmt2(parseFloat(item.sgst)) : "—"}</td>
                              </tr>
                            ))}
                          </tbody>
                          {editLines.length > 0 && (
                            <tfoot>
                              <tr className="border-t-2 border-slate-200 bg-emerald-50">
                                <td colSpan={3} className="px-3 py-2 text-[10px] font-bold text-slate-500 text-right uppercase tracking-wider">Totals</td>
                                <td className="px-3 py-2 text-xs font-bold text-slate-700 text-right">{fmt2(lineTotals.quantity)}</td>
                                <td /><td />
                                <td className="px-3 py-2 text-xs font-bold text-slate-800 text-right">{fmt2(lineTotals.taxable_value)}</td>
                                <td className="px-3 py-2 text-xs font-bold text-slate-700 text-right">{fmt2(lineTotals.igst)}</td>
                                <td className="px-3 py-2 text-xs font-bold text-slate-700 text-right">{fmt2(lineTotals.cgst)}</td>
                                <td className="px-3 py-2 text-xs font-bold text-slate-700 text-right">{fmt2(lineTotals.sgst)}</td>
                              </tr>
                            </tfoot>
                          )}
                        </table>
                        {editLines.length === 0 && (
                          <div className="py-10 text-center text-slate-400 text-xs">No line items</div>
                        )}
                      </div>
                    </div>

                  </div>

                ) : (

                  /* ══ EDIT mode ══ */
                  <div className="p-5 space-y-5">

                    {selectedInvoice.errors && (
                      <div className="flex items-start gap-2.5 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
                        <svg className="w-4 h-4 text-red-500 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
                        </svg>
                        <p className="text-xs text-red-700 font-medium leading-relaxed">{selectedInvoice.errors}</p>
                      </div>
                    )}

                    {/* ── Supplier / Buyer ── */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                      <div className="space-y-2.5">
                        <h3 className="text-[10px] font-bold text-indigo-600 uppercase tracking-widest pb-1 border-b border-indigo-100">
                          Supplier / Seller
                        </h3>
                        <FInput label="Name (Extracted)"  value={editForm.supplier_name_extracted  ?? ""} onChange={(v) => setField("supplier_name_extracted", v)} />
                        {editForm.bill_type === "Sales"
                          ? <FInput label="GSTIN"   value={editForm.supplier_gstin_entered   ?? ""} onChange={(v) => setField("supplier_gstin_entered", v)} />
                          : <FInput label="GSTIN" value={editForm.supplier_gstin_extracted ?? ""} onChange={(v) => setField("supplier_gstin_extracted", v)} />}
                        <div>
                          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">State</label>
                          <SearchSelect
                            value={editForm.supplier_pos_code ?? ""}
                            options={POS_CODE_OPTIONS}
                            onChange={(v) => setField("supplier_pos_code", v)}
                            placeholder="Select state…"
                          />
                        </div>
                        <FInput label="Address" rows={2}  value={editForm.supplier_address         ?? ""} onChange={(v) => setField("supplier_address", v)} />
                      </div>
                      <div className="space-y-2.5">
                        <h3 className="text-[10px] font-bold text-indigo-600 uppercase tracking-widest pb-1 border-b border-indigo-100">
                          Buyer
                        </h3>
                        <FInput label="Name (Extracted)"  value={editForm.buyer_name_extracted  ?? ""} onChange={(v) => setField("buyer_name_extracted", v)} />
                        {editForm.bill_type === "Sales"
                          ? <FInput label="GSTIN" value={editForm.buyer_gstin_extracted ?? ""} onChange={(v) => setField("buyer_gstin_extracted", v)} />
                          : <FInput label="GSTIN"   value={editForm.buyer_gstin_entered   ?? ""} onChange={(v) => setField("buyer_gstin_entered", v)} />}
                        <div>
                          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">State</label>
                          <SearchSelect
                            value={editForm.buyer_pos_code ?? ""}
                            options={POS_CODE_OPTIONS}
                            onChange={(v) => setField("buyer_pos_code", v)}
                            placeholder="Select state…"
                          />
                        </div>
                        <FInput label="Address" rows={2}  value={editForm.buyer_address         ?? ""} onChange={(v) => setField("buyer_address", v)} />
                      </div>
                    </div>

                    {/* ── Invoice Header Fields ── */}
                    <div className="space-y-2.5">
                      <h3 className="text-[10px] font-bold text-indigo-600 uppercase tracking-widest pb-1 border-b border-indigo-100">
                        Invoice Details
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <FInput label="Invoice No"      value={editForm.invoice_no      ?? ""} onChange={(v) => setField("invoice_no", v)} />
                        <FInput label="Invoice Date"    type="date" value={editForm.invoice_date ?? ""} onChange={(v) => setField("invoice_date", v)} />
                        <FInput label="Invoice Type"    value={editForm.invoice_type    ?? ""} onChange={(v) => setField("invoice_type", v)} />
                        <FInput label="Total Value"     value={editForm.total_value     ?? ""} onChange={(v) => setField("total_value", v)} />
                      </div>
                      {editForm.invoice_type && !editForm.invoice_type.toLowerCase().includes("invoice") && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        <FInput label="Ref Invoice No"   value={editForm.ref_invoice_no  ?? ""} onChange={(v) => setField("ref_invoice_no", v)} />
                        <FInput label="Ref Invoice Date" type="date" value={editForm.ref_invoice_date ?? ""} onChange={(v) => setField("ref_invoice_date", v)} />
                      </div>
                      )}
                    </div>

                    {/* ── Line Items ── */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h3 className="text-[10px] font-bold text-indigo-600 uppercase tracking-widest">
                          Invoice Line Items
                          {editLines.length > 0 && (
                            <span className="ml-2 px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[9px]">
                              {editLines.length}
                            </span>
                          )}
                        </h3>
                        <button onClick={addLine}
                          className="flex items-center gap-1 px-2.5 py-1 text-[10px] font-bold text-indigo-600
                            bg-indigo-50 hover:bg-indigo-100 rounded-lg transition">
                          <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                          </svg>
                          Add Row
                        </button>
                      </div>

                      <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full text-xs border-collapse" style={{ minWidth: "900px" }}>
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200">
                              {["#","HSN Code","Description","Qty","Rate","Tax %","Taxable","IGST","CGST","SGST",""].map((h) => (
                                <th key={h} className="px-2 py-2 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {editLines.map((item, idx) => (
                              <tr key={item.item_id ?? `new-${idx}`}
                                className={`border-b border-slate-50 hover:bg-slate-50/50 ${item._isNew ? "bg-indigo-50/30" : "bg-white"}`}>
                                <td className="px-2 py-1 text-[10px] text-slate-500 text-center w-8 shrink-0">
                                  {item.sno_in_invoice}
                                </td>
                                {LINE_ITEM_KEYS.map((field) => (
                                  <td key={field} className="px-1 py-1">
                                    <input
                                      type={NUMERIC_KEYS.has(field) ? "number" : "text"}
                                      value={String(item[field] ?? "")}
                                      step="any"
                                      onChange={(e) => updateLine(idx, field, e.target.value)}
                                      className={`w-full px-2 py-1 text-xs border rounded focus:outline-none focus:ring-1 focus:ring-indigo-400 transition
                                        ${field === "description" ? "min-w-[130px]" : "min-w-[58px]"}
                                        bg-white text-slate-800 border-slate-200 hover:border-slate-300`}
                                    />
                                  </td>
                                ))}
                                <td className="px-2 py-1 text-center w-8">
                                  {item._isNew && (
                                    <button onClick={() => removeLine(idx)}
                                      className="text-red-400 hover:text-red-600 transition">
                                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                      </svg>
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>

                          {editLines.length > 0 && (
                            <tfoot>
                              <tr className="border-t-2 border-slate-200 bg-slate-50">
                                <td colSpan={3} className="px-3 py-2 text-[10px] font-bold text-slate-600 text-right uppercase tracking-wider">
                                  Totals
                                </td>
                                <td className="px-2 py-2 text-xs font-bold text-slate-700">{fmt2(lineTotals.quantity)}</td>
                                <td /><td />
                                <td className="px-2 py-2 text-xs font-bold text-slate-700">{fmt2(lineTotals.taxable_value)}</td>
                                <td className="px-2 py-2 text-xs font-bold text-slate-700">{fmt2(lineTotals.igst)}</td>
                                <td className="px-2 py-2 text-xs font-bold text-slate-700">{fmt2(lineTotals.cgst)}</td>
                                <td className="px-2 py-2 text-xs font-bold text-slate-700">{fmt2(lineTotals.sgst)}</td>
                                <td />
                              </tr>
                            </tfoot>
                          )}
                        </table>
                        {editLines.length === 0 && (
                          <div className="py-10 text-center text-slate-400 text-xs">No line items — click Add Row to add one</div>
                        )}
                      </div>
                    </div>

                  </div>
                )}
                </div>{/* end form column */}

                {/* PDF panel */}
                {showFile && selectedInvoice.doc_url && (
                  <div className="flex-1 border-l border-slate-200 flex flex-col min-w-0">
                    <div className="shrink-0 px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-600 truncate">
                        {selectedInvoice.file_name ? selectedInvoice.file_name.split("/").pop()!.split("\\").pop()! : "Document"}
                      </span>
                      <button
                        onClick={() => { window.open(selectedInvoice.doc_url!, "_blank"); setShowFile(false); }}
                        className="shrink-0 flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-indigo-600 hover:bg-indigo-50 rounded transition">
                        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
                        </svg>
                        Open in New Tab
                      </button>
                    </div>
                    <iframe src={selectedInvoice.doc_url} className="flex-1 w-full" title="Invoice Document" />
                  </div>
                )}

              </div>{/* end split body */}
            </div>
          )}
        </div>

      </div>

      {/* ── Task Status Update Confirmation Modal ─────────────────── */}
      {showTaskSubmitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-sm mx-4">
            <h3 className="text-sm font-bold text-slate-800 mb-2">Update Task Status</h3>
            <p className="text-xs text-slate-600 mb-4">{taskSubmitMsg}</p>
            <div className="space-y-2 mb-4">
              <input
                value={taskSubmitSub}
                onChange={(e) => setTaskSubmitSub(e.target.value)}
                placeholder="Subject (optional)"
                className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400"
              />
              <textarea
                value={taskSubmitDesc}
                onChange={(e) => setTaskSubmitDesc(e.target.value)}
                placeholder="Description (optional)"
                rows={3}
                className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400"
              />
              <input
                type="number"
                value={taskSubmitTimeSpent}
                onChange={(e) => setTaskSubmitTimeSpent(e.target.value)}
                placeholder="Time Spent (minutes)"
                className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowTaskSubmitModal(false)}
                disabled={taskSubmitting}
                className="px-4 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition">
                Cancel
              </button>
              <button
                onClick={handleTaskStatusUpdate}
                disabled={taskSubmitting}
                className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 rounded-lg transition">
                {taskSubmitting ? <><SmallSpinner /><span>Updating…</span></> : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Wrapper ──────────────────────────────────────────────────────────────────

export default function GstVerificationPageWrapper() {
  return (
    <Suspense fallback={<LoadingCard text="Loading..." /> }>
      <GstVerificationPage />
    </Suspense>
  );
}
