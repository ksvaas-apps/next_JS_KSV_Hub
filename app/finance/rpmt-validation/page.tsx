﻿﻿﻿"use client";

import { useState, useEffect, useMemo, useCallback, useRef, Suspense } from "react";
import { useSecureSession as useSession, refreshSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { formatDate, nowTimestamp } from "@/app/lib/utils";
import { useRouter, useSearchParams } from "next/navigation";
import PageHeader from "../../components/PageHeader";
import SearchSelect from "@/app/components/SearchSelect";
import { encrypt, decrypt } from "@/app/lib/crypto";


// â”€â”€â”€ Queries & Mutations â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const QUERY_LOV = `
  query rpmt_val_lov {
    fins_account_t(
      distinct_on: normalized_account_number
      where: {
        fk_attachments: { approved_flag: { _eq: false }, removed_flag: { _eq: false } }
        active_flag: { _eq: true }
        client_t: { is_register: { _eq: true }, active_flag: { _eq: true } }
      }
    ) {
      account_id
      account_number
      client_t {
        client_id
        legal_name
        lov_t { lov_id value }
      }
    }
  }
`;

const QUERY_ERR_CHK = `
  query err_chk($account_id: Int) {
    fins_rpmt_schedule_error_t(where: {
      corrected_flag: { _eq: false }
      delete_flag: { _eq: false }
      fk_attachment_t: { ref_id: { _eq: $account_id } }
    }) { int_id }
  }
`;

const QUERY_RPMT_VAL = `
  query rpmt_sch_val($where: fins_rpmt_schedule_val_v_bool_exp = {}) {
    fins_rpmt_schedule_val_v(order_by: { schedule_line_no: asc }, where: $where) {
      int_id
      page_no
      schedule_line_no
      principal_amount
      interest_amount
      installment_amount
      outstanding_principal
      installment_validation
      outstanding_validation
      due_date
      attachment_id
      delete_flag
      fk_attachment_t { attach_bkt attach_path }
    }
  }
`;

const MUTATION_RPMT_UPT = `
  mutation rpmt_sch_upt($updates: [fins_rpmt_schedule_t_updates!]!) {
    update_fins_rpmt_schedule_t_many(updates: $updates) {
      returning { int_id }
    }
  }
`;

const MUTATION_APPROVE = `
  mutation approve_rpmt($attachment_id: Int!, $_set: common_attachment_t_set_input = {}) {
    update_common_attachment_t_by_pk(
      pk_columns: { attachment_id: $attachment_id }
      _set: $_set
    ) { attachment_id }
  }
`;

const MUTATION_CALL_FN = `
  mutation call_fn($object: sysadmin_hasura_obj_exe_t_insert_input!) {
    action: insert_sysadmin_hasura_obj_exe_t(objects: [$object]) {
      returning { response }
    }
  }
`;

const MUTATION_INSERT_RPMT_ONE = `
  mutation ins_rpmt_schedule($object: fins_rpmt_schedule_t_insert_input!) {
    insert_fins_rpmt_schedule_t_one(object: $object) {
      int_id
    }
  }
`;

// â”€â”€â”€ Types â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

interface RpmtValRow {
  int_id: string;
  page_no: number | null;
  schedule_line_no: number | null;
  principal_amount: string | number | null;
  interest_amount: string | number | null;
  installment_amount: string | number | null;
  outstanding_principal: string | number | null;
  installment_validation: number | string | null;
  outstanding_validation: number | string | null;
  due_date: string | null;
  attachment_id: number | null;
  delete_flag: boolean;
  fk_attachment_t?: { attach_bkt: string | null; attach_path: string | null } | null;
}

interface RpmtLovEntry {
  account_id: number;
  account_number: string;
  group_id: number;
  group_name: string;
  client_id: number;
  client_name: string;
}

type RowEdits = Partial<{
  page_no: string;
  schedule_line_no: string;
  due_date: string;
  principal_amount: string;
  interest_amount: string;
  installment_amount: string;
  outstanding_principal: string;
  delete_flag: boolean;
}>;

// â”€â”€â”€ Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€


function toISODate(val: string): string | null {
  if (!val) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(val)) return val.substring(0, 10);
  const ddmm = val.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (ddmm) return `${ddmm[3]}-${ddmm[2]}-${ddmm[1]}`;
  return val;
}

function toNumStr(val: string | number | null | undefined): string {
  if (val === null || val === undefined || val === "") return "0";
  const n = parseFloat(String(val).replace(/,/g, "").trim());
  return isNaN(n) ? "0" : String(n);
}



function valAbs(v: string | number | null | undefined): number {
  if (v === null || v === undefined || v === "") return 0;
  return Math.abs(Number(v));
}

// â”€â”€â”€ Micro-components â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function Spinner({ text = "Loading..." }: { text?: string }) {
  return (
    <div className="flex items-center justify-center py-16">
      <div className="text-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600 mx-auto mb-3"></div>
        <p className="text-slate-500 text-xs">{text}</p>
      </div>
    </div>
  );
}

function ValidationBadge({ value, label }: { value: string | number | null | undefined; label?: string }) {
  const abs = valAbs(value);
  const num = Number(value ?? 0);
  const tag = label ? <span className="opacity-60 mr-1">{label}</span> : null;

  if (abs === 0) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-600 text-[10px] font-bold">
        {tag}
        <svg className="w-3 h-3" viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
        </svg>
        OK
      </span>
    );
  }
  if (abs <= 1) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-600 text-[10px] font-bold">
        {tag}Ã‚Â±{abs.toFixed(2)}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 text-red-600 text-[10px] font-bold">
      {tag}{num > 0 ? "+" : ""}{num.toFixed(2)}
    </span>
  );
}

function InlineInput({ value, onChange, type = "text", className = "" }: {
  value: string;
  onChange: (v: string) => void;
  type?: string;
  className?: string;
}) {
  return (
    <input type={type} value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`px-1.5 py-1 text-xs text-slate-800 border border-slate-200 rounded bg-white
        focus:outline-none focus:ring-1 focus:ring-indigo-400 focus:border-indigo-400 transition ${className}`} />
  );
}

// â”€â”€â”€ Inner Page (needs useSearchParams) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function RpmtValidationPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();

  // LOV & filters
  const [lovList, setLovList] = useState<RpmtLovEntry[]>([]);
  const [lovLoading, setLovLoading] = useState(false);
  const [filterGroup, setFilterGroup] = useState("");
  const [filterClient, setFilterClient] = useState("");
  const [filterAccount, setFilterAccount] = useState(""); // stores account_id as string

  // Table data
  const [rows, setRows] = useState<RpmtValRow[]>([]);
  const [tableLoading, setTableLoading] = useState(false);
  const [tableVisible, setTableVisible] = useState(false);

  // Per-row edit mode: set of int_ids currently being edited
  const [editingRows, setEditingRows] = useState<Set<string>>(new Set());

  // Inline edits: int_id â†’ changed fields
  const [edits, setEdits] = useState<Map<string, RowEdits>>(new Map());

  // Filter toggles
  const [errorsOnly, setErrorsOnly] = useState(false);

  // Approve toggle & state
  const [approveFlag, setApproveFlag] = useState(false);
  const [saving, setSaving] = useState(false);
  const [approving, setApproving] = useState(false);

  // Error check modal
  const [errModalOpen, setErrModalOpen] = useState(false);
  const [errCount, setErrCount] = useState(0);

  // Add row modal
  const [addRowOpen, setAddRowOpen] = useState(false);
  const [newRow, setNewRow] = useState<Record<string, string>>({});
  const [addRowSaving, setAddRowSaving] = useState(false);

  // PDF viewer
  const blobUrlRef = useRef<string | null>(null);
  const [pdfOpen, setPdfOpen] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  // Context expansion for errors-only mode
  const [expandedCtx, setExpandedCtx] = useState<Set<string>>(new Set());

  // Toast
  const [toast, setToast] = useState<{ type: "success" | "error" | "info" | "warning"; message: string } | null>(null);
  const showToast = useCallback((type: "success" | "error" | "info" | "warning", message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4500);
  }, []);

  // â”€â”€ Derived LOV options â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const groupOptions = useMemo(() => {
    const seen = new Set<number>();
    return lovList
      .filter((s) => { if (seen.has(s.group_id)) return false; seen.add(s.group_id); return true; })
      .map((s) => ({ label: s.group_name, value: String(s.group_id) }));
  }, [lovList]);

  const clientOptions = useMemo(() => {
    const seen = new Set<number>();
    return lovList
      .filter((s) => {
        if (filterGroup && String(s.group_id) !== filterGroup) return false;
        if (seen.has(s.client_id)) return false;
        seen.add(s.client_id); return true;
      })
      .map((s) => ({ label: s.client_name, value: String(s.client_id) }));
  }, [lovList, filterGroup]);

  const accountOptions = useMemo(() => {
    const seen = new Set<number>();
    return lovList
      .filter((s) => {
        if (filterGroup && String(s.group_id) !== filterGroup) return false;
        if (filterClient && String(s.client_id) !== filterClient) return false;
        if (seen.has(s.account_id)) return false;
        seen.add(s.account_id); return true;
      })
      .map((s) => ({ label: s.account_number, value: String(s.account_id) }));
  }, [lovList, filterGroup, filterClient]);

  const selectedAccount = useMemo(
    () => lovList.find((s) => String(s.account_id) === filterAccount) ?? null,
    [lovList, filterAccount]
  );

  // Computed from loaded rows
  const instErrCount = useMemo(
    () => rows.filter((r) => !r.delete_flag && valAbs(r.installment_validation) > 1).length,
    [rows]
  );
  const outstandErrCount = useMemo(
    () => rows.filter((r) => !r.delete_flag && valAbs(r.outstanding_validation) > 1).length,
    [rows]
  );
  const errorRowCount = useMemo(
    () => rows.filter((r) => !r.delete_flag && (valAbs(r.installment_validation) > 1 || valAbs(r.outstanding_validation) > 1)).length,
    [rows]
  );
  const editedCount = edits.size;

  const canApprove = useMemo(
    () => rows.every((r) => r.delete_flag || (valAbs(r.installment_validation) <= 1 && valAbs(r.outstanding_validation) <= 1)),
    [rows]
  );

  const displayRows = useMemo(() => {
    if (!errorsOnly) return rows;
    return rows.filter((r) => valAbs(r.installment_validation) !== 0 || valAbs(r.outstanding_validation) !== 0);
  }, [rows, errorsOnly]);

  // Attachment id for approve (taken from first row)
  const attachmentId = useMemo(() => rows[0]?.attachment_id ?? null, [rows]);

  // Flattened row list for render — includes context rows when errorsOnly is active
  type RenderItem = { row: RpmtValRow; isCtx: boolean; ctxFor: string | null };
  const renderItems = useMemo((): RenderItem[] => {
    if (!errorsOnly) return displayRows.map((r) => ({ row: r, isCtx: false, ctxFor: null }));
    const items: RenderItem[] = [];
    const displayIds = new Set(displayRows.map((r) => r.int_id));
    const addedCtxIds = new Set<string>();
    for (const errRow of displayRows) {
      const fi = rows.findIndex((r) => r.int_id === errRow.int_id);
      const prev = fi > 0 ? rows[fi - 1] : null;
      const next = fi < rows.length - 1 ? rows[fi + 1] : null;
      const expanded = expandedCtx.has(errRow.int_id);
      if (expanded && prev && !displayIds.has(prev.int_id) && !addedCtxIds.has(prev.int_id)) {
        addedCtxIds.add(prev.int_id);
        items.push({ row: prev, isCtx: true, ctxFor: errRow.int_id });
      }
      items.push({ row: errRow, isCtx: false, ctxFor: null });
      if (expanded && next && !displayIds.has(next.int_id) && !addedCtxIds.has(next.int_id)) {
        addedCtxIds.add(next.int_id);
        items.push({ row: next, isCtx: true, ctxFor: errRow.int_id });
      }
    }
    return items;
  }, [displayRows, errorsOnly, expandedCtx, rows]);

  // â”€â”€ Effects â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  useEffect(() => {
    fetchLov();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Apply URL params once LOV loaded
  useEffect(() => {
    if (lovLoading || lovList.length === 0) return;
    const urlAccountId = searchParams.get("account_id");
    const urlGroup = searchParams.get("group");
    const urlClient = searchParams.get("client");
    if (!urlAccountId) return;

    const entry = lovList.find((e) => String(e.account_id) === urlAccountId);
    if (!entry) return;
    if (urlGroup) setFilterGroup(urlGroup);
    else setFilterGroup(String(entry.group_id));
    if (urlClient) setFilterClient(urlClient);
    else setFilterClient(String(entry.client_id));
    setFilterAccount(urlAccountId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lovLoading, lovList]);

  // Auto-fetch when filterAccount set from URL params
  useEffect(() => {
    const urlAccountId = searchParams.get("account_id");
    if (!urlAccountId || filterAccount !== urlAccountId) return;
    if (tableVisible || tableLoading) return;
    doSearch(Number(urlAccountId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterAccount]);

  // â”€â”€ Fetchers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  async function fetchLov() {
    setLovLoading(true);
    try {
      const data = await gql(QUERY_LOV);
      const raw: any[] = data?.fins_account_t ?? [];
      const entries: RpmtLovEntry[] = raw.map((r) => ({
        account_id: r.account_id ?? 0,
        account_number: r.account_number ?? "â€”",
        group_id: r.client_t?.lov_t?.lov_id ?? 0,
        group_name: r.client_t?.lov_t?.value ?? "â€”",
        client_id: r.client_t?.client_id ?? 0,
        client_name: r.client_t?.legal_name ?? "â€”",
      }));
      setLovList(entries);
    } catch (e: any) {
      showToast("error", e.message || "Failed to load accounts list");
    } finally {
      setLovLoading(false);
    }
  }

  async function handleSearch() {
    if (!filterAccount) { showToast("error", "Please select an account."); return; }
    await doSearch(Number(filterAccount));
  }

  async function doSearch(accountId: number) {
    // Step 1: check for uncorrected repayment schedule errors
    try {
      const errData = await gql(QUERY_ERR_CHK, { account_id: accountId });
      const count = errData?.fins_rpmt_schedule_error_t?.length ?? 0;
      if (count > 0) {
        setErrCount(count);
        setErrModalOpen(true);
        return;
      }
    } catch (e: any) {
      showToast("error", "Error check failed: " + (e.message || "unknown"));
      return;
    }
    // Step 2: load schedule validation data (always load all rows; errorsOnly is a client-side filter)
    await loadValData(accountId);
  }

  async function loadValData(accountId: number) {
    setTableLoading(true);
    setEdits(new Map());
    setEditingRows(new Set());
    setExpandedCtx(new Set());
    setApproveFlag(false);
    try {
      const where: any = {
        fk_attachment_t: {
          ref_id: { _eq: accountId },
          ref_table: { _eq: "account_t" },
          removed_flag: { _eq: false },
        },
      };
      const data = await gql(QUERY_RPMT_VAL, { where });
      const loaded: RpmtValRow[] = data?.fins_rpmt_schedule_val_v ?? [];
      setRows(loaded);
      setTableVisible(true);
      if (loaded.length === 0) showToast("info", "No schedule records found for this account.");
    } catch (e: any) {
      showToast("error", e.message || "Failed to load schedule data.");
    } finally {
      setTableLoading(false);
    }
  }

  function handleReset() {
    setFilterGroup(""); setFilterClient(""); setFilterAccount("");
    setRows([]); setEdits(new Map()); setEditingRows(new Set()); setTableVisible(false);
    setApproveFlag(false); setErrorsOnly(false); setExpandedCtx(new Set());
  }

  // â”€â”€ Inline edit helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  function getCell(row: RpmtValRow, field: keyof RowEdits): string {
    const edit = edits.get(row.int_id);
    if (edit && field in edit) return String((edit as any)[field] ?? "");
    if (field === "delete_flag") return String(row.delete_flag ?? false);
    if (field === "due_date") return formatDate(row.due_date) ?? "";
    const v = (row as any)[field];
    return v !== null && v !== undefined ? String(v) : "";
  }

  function setCell(int_id: string, field: keyof RowEdits, value: string | boolean) {
    setEdits((prev) => {
      const next = new Map(prev);
      const existing = next.get(int_id) ?? {};
      next.set(int_id, { ...existing, [field]: value });
      return next;
    });
  }

  function revertRow(int_id: string) {
    setEdits((prev) => {
      const next = new Map(prev);
      next.delete(int_id);
      return next;
    });
  }

  // â”€â”€ Save / Approve â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  async function handleSave() {
    if (edits.size === 0) { showToast("info", "No changes to save."); return; }
    setSaving(true);
    try {
      const userId = (session?.user as any)?.userId;
      if (!userId) { refreshSession(); showToast("error", "Session expired. Please try again."); return; }
      const now = nowTimestamp();
      const updates = Array.from(edits.entries()).map(([int_id, changed]) => {
        const _set: Record<string, unknown> = { updated_by: userId, updated_at: now };
        if ("schedule_line_no" in changed && changed.schedule_line_no !== undefined)
          _set.schedule_line_no = Number(changed.schedule_line_no);
        if ("page_no" in changed && changed.page_no !== undefined)
          _set.page_no = Number(changed.page_no);
        if ("due_date" in changed && changed.due_date) _set.due_date = toISODate(changed.due_date);
        if ("principal_amount" in changed) _set.principal_amount = toNumStr(changed.principal_amount);
        if ("interest_amount" in changed) _set.interest_amount = toNumStr(changed.interest_amount);
        if ("installment_amount" in changed) _set.installment_amount = toNumStr(changed.installment_amount);
        if ("outstanding_principal" in changed) _set.outstanding_principal = toNumStr(changed.outstanding_principal);
        if ("delete_flag" in changed) _set.delete_flag = changed.delete_flag;
        return { where: { int_id: { _eq: int_id } }, _set };
      });
      await gql(MUTATION_RPMT_UPT, { updates });
      showToast("success", `${updates.length} row(s) saved.`);
      setEdits(new Map());
      setEditingRows(new Set());
      await loadValData(Number(filterAccount));
    } catch (e: any) {
      showToast("error", e.message || "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  async function handleApprove() {
    if (!attachmentId) { showToast("error", "No attachment found to approve."); return; }
    if (!canApprove) {
      showToast("warning", "Cannot approve: some rows still have validation errors.");
      setApproveFlag(false);
      return;
    }
    setApproving(true);
    try {
      const userId = (session?.user as any)?.userId;
      if (!userId) { refreshSession(); showToast("error", "Session expired. Please try again."); return; }
      const now = nowTimestamp();
      // Step 1: save pending edits
      if (edits.size > 0) await handleSave();
      // Step 2: approve the attachment
      const res = await gql(MUTATION_APPROVE, {
        attachment_id: attachmentId,
        _set: {
          approved_flag: true,
          approved_by: userId,
          approved_at: now,
          last_updated_by: userId,
          last_updated_date: now,
        },
      });
      if (!res?.update_common_attachment_t_by_pk?.attachment_id) {
        throw new Error("Approve mutation returned no records.");
      }
      showToast("success", "Repayment schedule approved successfully.");
      setApproveFlag(false);
      setRows([]); setEdits(new Map()); setTableVisible(false);
      setFilterAccount("");
      await fetchLov();
    } catch (e: any) {
      showToast("error", e.message || "Approval failed.");
    } finally {
      setApproving(false);
    }
  }

  function handleApproveToggle(on: boolean) {
    if (on && !canApprove) {
      showToast("warning", "Cannot approve: some rows have validation errors > 1.");
      return;
    }
    setApproveFlag(on);
  }

  // ── Context expansion ─────────────────────────────────────────────
  function toggleContext(int_id: string) {
    setExpandedCtx((prev) => {
      const next = new Set(prev);
      if (next.has(int_id)) next.delete(int_id);
      else next.add(int_id);
      return next;
    });
  }

  // â”€â”€ Add Row â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  function openAddRow() {
    setNewRow({
      page_no: "", schedule_line_no: "", due_date: "",
      principal_amount: "0", interest_amount: "0",
      installment_amount: "0", outstanding_principal: "0",
    });
    setAddRowOpen(true);
  }

  async function handleAddRow() {
    if (!attachmentId) { showToast("error", "No attachment found for this account."); return; }
    const requiredFields: Array<[string, string]> = [
      ["page_no", "Page No"],
      ["schedule_line_no", "Schedule Line No"],
      ["due_date", "Due Date"],
      ["principal_amount", "Principal Amount"],
      ["interest_amount", "Interest Amount"],
      ["installment_amount", "Installment Amount"],
      ["outstanding_principal", "Outstanding Principal"],
    ];
    for (const [key, label] of requiredFields) {
      if (!newRow[key]?.trim()) { showToast("error", `"${label}" is required.`); return; }
    }
    setAddRowSaving(true);
    try {
      const userId = (session?.user as any)?.userId;
      if (!userId) { refreshSession(); showToast("error", "Session expired. Please try again."); return; }
      const row = {
        attachment_id: attachmentId,
        page_no: Number(newRow.page_no),
        schedule_line_no: Number(newRow.schedule_line_no),
        due_date: toISODate(newRow.due_date),
        principal_amount: toNumStr(newRow.principal_amount),
        interest_amount: toNumStr(newRow.interest_amount),
        installment_amount: toNumStr(newRow.installment_amount),
        outstanding_principal: toNumStr(newRow.outstanding_principal),
        created_by: userId,
      };
      const res = await gql(MUTATION_CALL_FN, {
        object: {
          user_id: userId,
          obj_name: "fins.add_rpmt_ln",
          request: { row },
        },
      });
      const response = res?.action?.returning?.[0]?.response;
      if (!response?.ok) {
        throw new Error(response?.msg || "Add row failed.");
      }
      showToast("success", response.msg || "Row added successfully.");
      setAddRowOpen(false);
      await loadValData(Number(filterAccount));
    } catch (e: any) {
      showToast("error", e.message || "Failed to add row.");
    } finally {
      setAddRowSaving(false);
    }
  }

  // â”€â”€ Toggle errorsOnly and reload â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  function handleErrorsOnlyToggle() {
    setErrorsOnly((prev) => !prev);
  }

  // â”€â”€ PDF viewer â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  async function openPdfPage() {
    const firstRow = rows.find((r) => r.fk_attachment_t?.attach_path);
    if (blobUrlRef.current) { URL.revokeObjectURL(blobUrlRef.current); blobUrlRef.current = null; }
    setPdfOpen(true);
    setPdfUrl(null);
    setPdfError(null);
    const path = firstRow?.fk_attachment_t?.attach_path;
    const bkt = firstRow?.fk_attachment_t?.attach_bkt;
    if (!path) {
      setPdfError("No document path available for this schedule.");
      return;
    }
    setPdfLoading(true);
    try {
      const res = await fetch("/api/finance/extract-pdf-page-aspdf", {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: await encrypt(JSON.stringify({
          bucket_name: bkt ?? "loan-documents",
          file_path: path,
          page_no: 1,
        })),
      });
      const ct = res.headers.get("content-type") ?? "";
      if (!res.ok) {
        const errText = ct.includes("text/plain")
          ? await res.text().then(async (t) => { try { return JSON.stringify(JSON.parse(await decrypt(t))); } catch { return t; } })
          : await res.text();
        throw new Error(`API error ${res.status}${errText ? ` â€” ${errText.slice(0, 200)}` : ""}`);
      }
      if (ct.includes("application/pdf") || ct.includes("octet-stream")) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        blobUrlRef.current = url;
        setPdfUrl(url);
      } else {
        const data = JSON.parse(await decrypt(await res.text()));
        const url = data?.url || data?.signedUrl || (Array.isArray(data) && data[0]?.signedUrl);
        if (url) setPdfUrl(url);
        else throw new Error("No URL in PDF response");
      }
    } catch (e: any) {
      setPdfError(e.message || "Failed to load PDF page");
    } finally {
      setPdfLoading(false);
    }
  }

  function closePdfModal() {
    if (blobUrlRef.current) { URL.revokeObjectURL(blobUrlRef.current); blobUrlRef.current = null; }
    setPdfOpen(false);
    setPdfUrl(null);
    setPdfError(null);
  }

  // â”€â”€ Row highlight logic â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  function rowClass(row: RpmtValRow, idx: number, isCtx = false): string {
    if (isCtx) return "border-b border-slate-50 bg-sky-50/40 border-l-2 border-l-transparent transition";
    const del = edits.get(row.int_id)?.delete_flag !== undefined
      ? edits.get(row.int_id)!.delete_flag
      : row.delete_flag;
    const isEdited = edits.has(row.int_id);
    const iErr = valAbs(row.installment_validation);
    const oErr = valAbs(row.outstanding_validation);

    let base = "";
    if (del) base = "opacity-40 bg-rose-50/40";
    else if (isEdited) base = "bg-amber-50/40";
    else if (idx % 2 === 0) base = "bg-white";
    else base = "bg-slate-50/40";

    const borderColor = (iErr > 1 || oErr > 1) && !del
      ? "border-l-2 border-l-red-400"
      : (iErr > 0 || oErr > 0) && !del
        ? "border-l-2 border-l-amber-400"
        : "border-l-2 border-l-transparent";

    return `border-b border-slate-50 transition ${base} ${borderColor}`;
  }

  // â”€â”€â”€ Render â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  return (
    <div className="h-full flex flex-col overflow-hidden bg-slate-50">

      {/* â”€â”€ Toast â”€â”€ */}
      {toast && (
        <div className={`fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-lg text-sm font-medium
          ${toast.type === "success" ? "bg-emerald-500 text-white"
            : toast.type === "error" ? "bg-red-500 text-white"
            : toast.type === "warning" ? "bg-amber-500 text-white"
            : "bg-sky-500 text-white"}`}>
          {toast.message}
          <button onClick={() => setToast(null)} className="ml-1 opacity-70 hover:opacity-100">&#x2715;</button>
        </div>
      )}

      {/* â”€â”€ Error Check Modal â”€â”€ */}
      {errModalOpen && (
        <div className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center shrink-0">
                <svg className="w-5 h-5 text-red-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
                </svg>
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800">Repayment Schedule Errors Found</h3>
                <p className="text-xs text-slate-500 mt-1">
                  There are <span className="font-bold text-red-600">{errCount}</span> uncorrected error(s) for this account&apos;s
                  repayment schedule. Please correct them before validating.
                </p>
                <p className="text-xs text-slate-500 mt-1 font-medium">Go to the Error Management page now?</p>
              </div>
            </div>
            <div className="flex gap-3 pt-1">
              <button onClick={() => setErrModalOpen(false)}
                className="flex-1 px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition">
                No, Stay Here
              </button>
              <button onClick={() => {
                setErrModalOpen(false);
                const params = new URLSearchParams({ account_id: filterAccount });
                if (selectedAccount?.group_name) params.set("group", String(selectedAccount.group_id));
                if (filterClient) params.set("client", filterClient);
                router.push(`/finance/rpmt-errors?${params.toString()}`);
              }}
                className="flex-1 px-4 py-2 text-xs font-semibold text-white bg-red-500 hover:bg-red-600 rounded-xl transition">
                Yes, Fix Errors
              </button>
            </div>
          </div>
        </div>
      )}

      {/* â”€â”€ PDF Page Modal â”€â”€ */}
      {pdfOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl flex flex-col" style={{ width: "90vw", height: "90vh" }}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
              <div className="text-xs font-semibold text-slate-700">
                Repayment Schedule Document
              </div>
              <button onClick={closePdfModal} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="flex-1 overflow-hidden flex items-center justify-center">
              {pdfLoading && (
                <div className="text-center">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600 mx-auto mb-3"></div>
                  <p className="text-slate-500 text-xs">Loading PDF pageâ€¦</p>
                </div>
              )}
              {pdfError && !pdfLoading && (
                <p className="text-xs text-red-600 font-medium px-6 text-center">{pdfError}</p>
              )}
              {pdfUrl && !pdfLoading && (
                <iframe src={pdfUrl} className="w-full h-full rounded-b-2xl" title="PDF Page" />
              )}
            </div>
          </div>
        </div>
      )}

      {/* â”€â”€ Add Row Modal â”€â”€ */}
      {addRowOpen && (
        <div className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-slate-800">Add Repayment Schedule Line</h3>
              <button onClick={() => setAddRowOpen(false)} className="p-1 text-slate-400 hover:text-slate-600 rounded">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              {([
                { key: "schedule_line_no", label: "Schedule Line No *", type: "number" },
                { key: "page_no", label: "Page No *", type: "number" },
                { key: "due_date", label: "Due Date * (DD-MM-YYYY)" },
                { key: "principal_amount", label: "Principal Amount", type: "number" },
                { key: "interest_amount", label: "Interest Amount", type: "number" },
                { key: "installment_amount", label: "Installment Amount", type: "number" },
                { key: "outstanding_principal", label: "Outstanding Principal", type: "number" },
              ] as { key: string; label: string; type?: string }[]).map(({ key, label, type }) => (
                <div key={key}>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">{label}</label>
                  <InlineInput
                    value={newRow[key] ?? ""}
                    onChange={(v) => setNewRow((p) => ({ ...p, [key]: v }))}
                    type={type ?? "text"}
                    className="w-full"
                  />
                </div>
              ))}
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={() => setAddRowOpen(false)}
                className="flex-1 px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition">
                Cancel
              </button>
              <button onClick={handleAddRow} disabled={addRowSaving}
                className="flex-1 px-4 py-2 text-xs font-semibold text-white bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 rounded-xl transition">
                {addRowSaving ? "Addingâ€¦" : "Add Row"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* â”€â”€ Top Header â”€â”€ */}
      <PageHeader category="Finance" title="Repayment Schedule Validation" />

      {/* â”€â”€ Filter Bar â”€â”€ */}
      <div className="shrink-0 bg-white border-b border-slate-100 px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-36">
            <label className="block text-[10px] font-semibold text-slate-500 mb-1">Group <span className="text-red-500">*</span></label>
            <SearchSelect value={filterGroup} options={groupOptions} loading={lovLoading}
              onChange={(v) => { setFilterGroup(v); setFilterClient(""); setFilterAccount(""); }}
              placeholder="Select group" />
          </div>
          <div className="w-48">
            <label className="block text-[10px] font-semibold text-slate-500 mb-1">Client</label>
            <SearchSelect value={filterClient} options={clientOptions}
              onChange={(v) => { setFilterClient(v); setFilterAccount(""); }}
              disabled={!filterGroup} placeholder="All clients" />
          </div>
          <div className="w-52">
            <label className="block text-[10px] font-semibold text-slate-500 mb-1">Account <span className="text-red-500">*</span></label>
            <SearchSelect value={filterAccount} options={accountOptions}
              onChange={setFilterAccount}
              disabled={!filterClient} placeholder="Select account" />
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2 pb-0.5">
            <button onClick={handleSearch} disabled={!filterAccount || lovLoading || tableLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-500 hover:bg-indigo-600 disabled:bg-indigo-300 rounded-lg transition">
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <circle cx="11" cy="11" r="8" /><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35" />
              </svg>
              Load
            </button>
            <button onClick={handleReset}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition">
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
              </svg>
              Reset
            </button>
            <button onClick={fetchLov} disabled={lovLoading}
              className="px-2.5 py-1.5 text-[11px] text-slate-400 hover:text-indigo-600 disabled:opacity-40 rounded-lg hover:bg-slate-100 transition" title="Refresh list">
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
              </svg>
            </button>
          </div>

          {/* Summary pills */}
          {tableVisible && (
            <div className="ml-auto flex items-center gap-2 flex-wrap">
              {selectedAccount && (
                <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-semibold">
                  {selectedAccount.client_name} &middot; {selectedAccount.account_number}
                </span>
              )}
              <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">
                {rows.length} rows
              </span>
              {errorRowCount > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-red-50 text-red-600 text-[10px] font-bold">
                  {errorRowCount} errors
                </span>
              )}
              {editedCount > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-600 text-[10px] font-bold">
                  {editedCount} unsaved
                </span>
              )}
              {canApprove && rows.length > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                  Ready to approve
                </span>
              )}
            </div>
          )}
        </div>

        {/* Errors-only toggle */}
        {tableVisible && (
          <div className="flex items-center gap-4 mt-2.5">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <div onClick={handleErrorsOnlyToggle}
                className={`relative w-8 h-4 rounded-full transition ${errorsOnly ? "bg-red-500" : "bg-slate-200"}`}>
                <span className="absolute top-0.5 w-3 h-3 bg-white rounded-full shadow transition-all"
                  style={{ left: errorsOnly ? "17px" : "2px" }} />
              </div>
              <span className="text-[11px] font-semibold text-slate-500">Errors Only</span>
              {errorsOnly && <span className="text-[10px] text-red-500 font-bold">({displayRows.length} shown)</span>}
            </label>
            {instErrCount > 0 && (
              <span className="text-[10px] text-red-600 font-semibold">Instalment errors: {instErrCount}</span>
            )}
            {outstandErrCount > 0 && (
              <span className="text-[10px] text-red-600 font-semibold">Outstanding errors: {outstandErrCount}</span>
            )}
          </div>
        )}
      </div>

      {/* â”€â”€ Main Table Area â”€â”€ */}
      <div className="flex-1 overflow-hidden flex flex-col m-3">
        <div className="flex-1 overflow-hidden bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col">

          {tableLoading ? (
            <Spinner text="Loading repayment data..." />
          ) : !tableVisible ? (
            <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-3 py-20">
              <svg className="w-12 h-12 opacity-20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
              </svg>
              <p className="text-sm font-medium">Select an account and click Load</p>
              <p className="text-xs opacity-60">Only unapproved repayment schedules are shown</p>
            </div>
          ) : displayRows.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-3 py-20">
              <svg className="w-10 h-10 opacity-20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <p className="text-sm font-medium">{errorsOnly ? "No error records" : "No records found"}</p>
            </div>
          ) : (
            <div className="flex-1 overflow-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
                    <th className="px-2 py-2 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider w-10">Line</th>
                    <th className="px-2 py-2 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider w-10">Page</th>
                    <th className="px-2 py-2 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider w-24">Due Date</th>
                    <th className="px-2 py-2 text-right text-[10px] font-bold text-slate-500 uppercase tracking-wider">Principal</th>
                    <th className="px-2 py-2 text-right text-[10px] font-bold text-slate-500 uppercase tracking-wider">Interest</th>
                    <th className="px-2 py-2 text-right text-[10px] font-bold text-slate-500 uppercase tracking-wider">Instalment</th>
                    <th className="px-2 py-2 text-right text-[10px] font-bold text-slate-500 uppercase tracking-wider">Outstanding</th>
                    <th className="px-2 py-2 text-center text-[10px] font-bold text-slate-500 uppercase tracking-wider w-20">Inst. Val.</th>
                    <th className="px-2 py-2 text-center text-[10px] font-bold text-slate-500 uppercase tracking-wider w-20">Out. Val.</th>
                    <th className="px-2 py-2 w-8"></th>
                  </tr>
                </thead>
                <tbody>
                  {renderItems.map((item, idx) => {
                    const { row } = item;
                    const editedDel = edits.get(row.int_id)?.delete_flag;
                    const isDeleted = editedDel !== undefined ? editedDel : row.delete_flag;
                    const isEdited = !item.isCtx && edits.has(row.int_id);
                    const rowKey = item.isCtx ? `ctx-${item.ctxFor}-${row.int_id}` : row.int_id;

                    return (
                      <tr key={rowKey} className={rowClass(row, idx, item.isCtx)}>
                        {/* Schedule Line No */}
                        <td className="px-2 py-1">
                          {editingRows.has(row.int_id) && !item.isCtx
                            ? <InlineInput value={getCell(row, "schedule_line_no")} onChange={(v) => setCell(row.int_id, "schedule_line_no", v)} type="number" className="w-14" />
                            : <span className="font-mono text-slate-600">{getCell(row, "schedule_line_no")}</span>}
                        </td>
                        {/* Page No */}
                        <td className="px-2 py-1">
                          {editingRows.has(row.int_id) && !item.isCtx
                            ? <InlineInput value={getCell(row, "page_no")} onChange={(v) => setCell(row.int_id, "page_no", v)} type="number" className="w-12" />
                            : <span className="font-mono text-slate-500">{getCell(row, "page_no")}</span>}
                        </td>
                        {/* Due Date */}
                        <td className="px-2 py-1 whitespace-nowrap">
                          {editingRows.has(row.int_id) && !item.isCtx
                            ? <input type="date" value={edits.get(row.int_id)?.due_date ?? row.due_date?.substring(0, 10) ?? ""} onChange={(e) => setCell(row.int_id, "due_date", e.target.value)} className="px-1.5 py-1 text-xs text-slate-800 border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-indigo-400 w-32" />
                            : <span className="text-slate-700">{getCell(row, "due_date")}</span>}
                        </td>
                        {/* Principal */}
                        <td className="px-2 py-1 text-right">
                          {editingRows.has(row.int_id) && !item.isCtx
                            ? <InlineInput value={getCell(row, "principal_amount")} onChange={(v) => setCell(row.int_id, "principal_amount", v)} type="number" className="w-28 text-right" />
                            : <span className="font-mono text-slate-700">{getCell(row, "principal_amount")}</span>}
                        </td>
                        {/* Interest */}
                        <td className="px-2 py-1 text-right">
                          {editingRows.has(row.int_id) && !item.isCtx
                            ? <InlineInput value={getCell(row, "interest_amount")} onChange={(v) => setCell(row.int_id, "interest_amount", v)} type="number" className="w-28 text-right" />
                            : <span className="font-mono text-slate-700">{getCell(row, "interest_amount")}</span>}
                        </td>
                        {/* Instalment */}
                        <td className="px-2 py-1 text-right">
                          {editingRows.has(row.int_id) && !item.isCtx
                            ? <InlineInput value={getCell(row, "installment_amount")} onChange={(v) => setCell(row.int_id, "installment_amount", v)} type="number" className="w-28 text-right" />
                            : <span className="font-mono text-slate-700">{getCell(row, "installment_amount")}</span>}
                        </td>
                        {/* Outstanding */}
                        <td className="px-2 py-1 text-right">
                          {editingRows.has(row.int_id) && !item.isCtx
                            ? <InlineInput value={getCell(row, "outstanding_principal")} onChange={(v) => setCell(row.int_id, "outstanding_principal", v)} type="number" className="w-28 text-right" />
                            : <span className="font-mono text-slate-700">{getCell(row, "outstanding_principal")}</span>}
                        </td>
                        {/* Installment Validation */}
                        <td className="px-2 py-1 text-center">
                          <ValidationBadge value={row.installment_validation} />
                        </td>
                        {/* Outstanding Validation */}
                        <td className="px-2 py-1 text-center">
                          <ValidationBadge value={row.outstanding_validation} />
                        </td>
                        {/* Actions: edit/done, delete, context toggle, revert */}
                        <td className="px-1 py-1">
                          <div className="flex items-center gap-0.5">
                            {!item.isCtx && (editingRows.has(row.int_id) ? (
                              <button
                                onClick={() => setEditingRows(prev => { const s = new Set(prev); s.delete(row.int_id); return s; })}
                                title="Done editing"
                                className="p-1 rounded text-emerald-500 hover:text-emerald-700 hover:bg-emerald-50 transition">
                                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                </svg>
                              </button>
                            ) : (
                              <button
                                onClick={() => setEditingRows(prev => new Set(prev).add(row.int_id))}
                                title="Edit row"
                                className="p-1 rounded text-slate-300 hover:text-indigo-500 transition">
                                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                </svg>
                              </button>
                            ))}
                            {editingRows.has(row.int_id) && !item.isCtx && (
                              <button
                                onClick={() => setCell(row.int_id, "delete_flag", !isDeleted)}
                                title={isDeleted ? "Restore row" : "Mark for deletion"}
                                className={`p-1 rounded transition ${isDeleted ? "text-red-500 hover:text-red-700 bg-red-50" : "text-slate-300 hover:text-red-500"}`}>
                                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                              </button>
                            )}
                            {/* Context toggle (errors-only mode) */}
                            {errorsOnly && !item.isCtx && (
                              <button onClick={() => toggleContext(row.int_id)}
                                title={expandedCtx.has(row.int_id) ? "Hide context rows" : "Show prev & next rows"}
                                className={`p-1 rounded transition ${
                                  expandedCtx.has(row.int_id)
                                    ? "text-indigo-500 bg-indigo-50"
                                    : "text-slate-300 hover:text-indigo-500"
                                }`}>
                                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h7" />
                                </svg>
                              </button>
                            )}
                            {isEdited && (
                              <button onClick={() => revertRow(row.int_id)} title="Revert changes"
                                className="p-1 rounded text-slate-300 hover:text-amber-500 transition">
                                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
                                </svg>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* â”€â”€ Table Footer / Action Bar â”€â”€ */}
          {tableVisible && (
            <div className="shrink-0 border-t border-slate-100 px-4 py-2.5 bg-white flex items-center gap-3 flex-wrap">

              {/* Add row */}
              <button onClick={openAddRow}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition">
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                </svg>
                Add Row
              </button>

              {/* View Document */}
              {rows.some((r) => r.fk_attachment_t?.attach_path) && (
                <button onClick={openPdfPage}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition">
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                  View Document
                </button>
              )}

              {/* Reload */}
              <button onClick={() => loadValData(Number(filterAccount))} disabled={tableLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-500 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg transition">
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
                </svg>
                Reload
              </button>

              <div className="flex-1" />

              {/* Validation summary */}
              <div className="flex items-center gap-3 text-[10px]">
                {instErrCount === 0 && outstandErrCount === 0 ? (
                  <span className="flex items-center gap-1 text-emerald-600 font-semibold">
                    <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                    </svg>
                    All validations passed
                  </span>
                ) : (
                  <>
                    {instErrCount > 0 && (
                      <span className="text-red-600 font-semibold">Inst: {instErrCount} err</span>
                    )}
                    {outstandErrCount > 0 && (
                      <span className="text-red-600 font-semibold">Out: {outstandErrCount} err</span>
                    )}
                  </>
                )}
              </div>

              {/* I have verified toggle */}
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <div onClick={() => handleApproveToggle(!approveFlag)}
                  className={`relative w-9 h-5 rounded-full transition ${approveFlag ? "bg-emerald-500" : "bg-slate-200"}`}>
                  <span className="absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-all"
                    style={{ left: approveFlag ? "17px" : "2px" }} />
                </div>
                <span className={`text-xs font-semibold ${approveFlag ? "text-emerald-600" : "text-slate-400"}`}>
                  I have verified
                </span>
              </label>

              {/* Save / Approve button */}
              <button
                onClick={approveFlag ? handleApprove : handleSave}
                disabled={saving || approving || (!approveFlag && edits.size === 0)}
                className={`flex items-center gap-2 px-4 py-1.5 text-xs font-bold rounded-xl transition disabled:opacity-50
                  ${approveFlag
                    ? "bg-emerald-500 hover:bg-emerald-600 text-white shadow-md shadow-emerald-200"
                    : "bg-amber-500 hover:bg-amber-600 text-white"
                  }`}>
                {(saving || approving) && (
                  <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white" />
                )}
                {approveFlag
                  ? (approving ? "Approving..." : "Approve Schedule")
                  : (saving ? "Saving..." : `Save${edits.size > 0 ? ` (${edits.size})` : ""}`)
                }
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// â”€â”€â”€ Wrapper with Suspense (for useSearchParams) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export default function RpmtValidationPageWrapper() {
  return (
    <Suspense fallback={
      <div className="h-full flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
      </div>
    }>
      <RpmtValidationPage />
    </Suspense>
  );
}


