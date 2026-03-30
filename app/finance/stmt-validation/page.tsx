"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import PageHeader from "../../components/PageHeader";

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

const QUERY_STMT_LOV = `
  query stmt_lov {
    file_file_upload_t(where: {
      _and: [
        { interface_processed: { _eq: false } }
        { loaded_to_interface: { _eq: true } }
        { approved_flag: { _eq: false } }
        { document_typ_id: { _eq: 168 } }
      ]
      client_t: { is_register: { _eq: true }, active_flag: { _eq: true } }
    }) {
      client_t { client_id legal_name lov_t { lov_id value } }
      doc_id stmt_frm stmt_to
      account_t { account_id account_number }
      fin_ins_t { ins_short_name }
    }
  }
`;

const QUERY_ERR_CHK = `
  query err_chk($doc_id: uuid) {
    fins_stmt_conversion_error_t(where: {
      doc_id: { _eq: $doc_id }
      corrected_flag: { _eq: false }
      deleted_flag: { _eq: false }
    }) { int_id }
  }
`;

const QUERY_STMT_INT = `
  query stmt_int($where: fins_stmt_int_val_v_bool_exp = {}) {
    fins_stmt_int_val_v(where: $where, order_by: { stmt_line_no: asc }) {
      balance deposit description doc_id int_id page_no
      ref_no_org stmt_line_no trx_date validation value_date withdrawal
      deleted_flag input_bucket input_pdf_path input_xl_path
    }
  }
`;

const MUTATION_STMT_INT_UPT = `
  mutation stmt_int_upt($updates: [fins_stmt_int_t_updates!]!) {
    update_fins_stmt_int_t_many(updates: $updates) {
      returning { int_id }
    }
  }
`;

const MUTATION_APPROVE = `
  mutation approve_stmt($doc_id: uuid, $set: file_file_upload_t_set_input = {}) {
    update_file_file_upload_t(where: { doc_id: { _eq: $doc_id } }, _set: $set) {
      returning { doc_id }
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

// ─── Types ────────────────────────────────────────────────────────────────────

interface IntRow {
  int_id: string;
  stmt_line_no: number | null;
  ref_no_org: string | null;
  description: string | null;
  page_no: number | null;
  trx_date: string | null;
  value_date: string | null;
  deposit: string | number | null;
  withdrawal: string | number | null;
  balance: string | number | null;
  validation: number | string | null;
  doc_id: string;
  deleted_flag: boolean;
  input_bucket: string | null;
  input_pdf_path: string | null;
  input_xl_path: string | null;
}

interface StmtLovEntry {
  doc_id: string;
  group_id: number;
  group_name: string;
  client_id: number;
  client_name: string;
  account_id: number;
  account_number: string;
  ins_short_name: string;
  stmt_frm: string;
  stmt_to: string;
}

// Tracked edits per row
type RowEdits = Partial<{
  stmt_line_no: string;
  ref_no_org: string;
  description: string;
  page_no: string;
  trx_date: string;
  value_date: string;
  deposit: string;
  withdrawal: string;
  balance: string;
  deleted_flag: boolean;
}>;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(str: string | null | undefined): string {
  if (!str) return "";
  const parts = str.split(/[-/]/);
  if (parts.length === 3 && parts[0].length === 4) return `${parts[2]}-${parts[1]}-${parts[0]}`;
  return str;
}

function toISODate(val: string): string | null {
  if (!val) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(val)) return val.substring(0, 10);
  const ddmm = val.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (ddmm) return `${ddmm[3]}-${ddmm[2]}-${ddmm[1]}`;
  return val;
}

function formatINR(val: string | number | null | undefined): string {
  if (val === null || val === undefined || val === "" || val === "NA") return "—";
  const n = parseFloat(String(val).replace(/,/g, ""));
  if (isNaN(n)) return "—";
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n);
}

function toNumStr(val: string | number | null | undefined): string {
  if (val === null || val === undefined || val === "" || val === "NA") return "0";
  const n = parseFloat(String(val).replace(/,/g, "").trim());
  return isNaN(n) ? "0" : String(n);
}

function nowISO(): string {
  return new Date().toISOString();
}

function validationAbs(v: string | number | null | undefined): number {
  if (v === null || v === undefined || v === "") return 0;
  return Math.abs(Number(v));
}

// ─── Micro-components ─────────────────────────────────────────────────────────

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

function SmallSpinner() {
  return (
    <span className="inline-block align-middle">
      <span className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white block" />
    </span>
  );
}

function ValidationBadge({ value }: { value: string | number | null | undefined }) {
  const abs = validationAbs(value);
  const num = Number(value ?? 0);
  if (abs === 0) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-600 text-[10px] font-bold">
        <svg className="w-3 h-3" viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
        </svg>
        OK
      </span>
    );
  }
  if (abs <= 1) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 text-amber-600 text-[10px] font-bold">
        ±{abs.toFixed(2)}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-red-50 text-red-600 text-[10px] font-bold">
      {num > 0 ? "+" : ""}{Number(num).toFixed(2)}
    </span>
  );
}

function FSelect({ value, options, onChange, placeholder, disabled, loading }: {
  value: string;
  options: { label: string; value: string | number }[];
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled || loading}
      className="w-full px-2.5 py-1.5 text-xs text-slate-800 border border-slate-200 rounded-lg bg-white
        focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition
        disabled:bg-slate-50 disabled:text-slate-400">
      <option value="">{loading ? "Loading…" : (placeholder ?? "Select…")}</option>
      {options.map((o) => <option key={o.value} value={String(o.value)}>{o.label}</option>)}
    </select>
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
      className={`w-full px-1.5 py-1 text-xs text-slate-800 border border-slate-200 rounded bg-white
        focus:outline-none focus:ring-1 focus:ring-indigo-400 focus:border-indigo-400 transition ${className}`} />
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StmtValidationPage() {
  const { data: session } = useSession();
  const router = useRouter();

  // LOV / filters
  const [stmtLovList, setStmtLovList] = useState<StmtLovEntry[]>([]);
  const [lovLoading, setLovLoading] = useState(false);
  const [filterGroup, setFilterGroup] = useState("");
  const [filterClient, setFilterClient] = useState("");
  const [filterAccount, setFilterAccount] = useState("");
  const [filterDocId, setFilterDocId] = useState("");

  // Table data
  const [rows, setRows] = useState<IntRow[]>([]);
  const [tableLoading, setTableLoading] = useState(false);
  const [tableVisible, setTableVisible] = useState(false);

  // Inline edits: int_id → changed fields
  const [edits, setEdits] = useState<Map<string, RowEdits>>(new Map());

  // Filters on loaded data
  const [errorsOnly, setErrorsOnly] = useState(false);

  // Approve toggle
  const [approveFlag, setApproveFlag] = useState(false);

  // Loading states
  const [saving, setSaving] = useState(false);
  const [approving, setApproving] = useState(false);

  // Error check modal
  const [errModalOpen, setErrModalOpen] = useState(false);
  const [errCount, setErrCount] = useState(0);

  // Add row modal
  const [addRowOpen, setAddRowOpen] = useState(false);
  const [newRow, setNewRow] = useState<Record<string, string>>({});
  const [addRowSaving, setAddRowSaving] = useState(false);

  // Toast
  const [toast, setToast] = useState<{ type: "success" | "error" | "info" | "warning"; message: string } | null>(null);
  const showToast = useCallback((type: "success" | "error" | "info" | "warning", message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  }, []);

  // ── Derived LOV options ───────────────────────────────────────────
  const groupOptions = useMemo(() => {
    const seen = new Set<number>();
    return stmtLovList
      .filter((s) => { if (seen.has(s.group_id)) return false; seen.add(s.group_id); return true; })
      .map((s) => ({ label: s.group_name, value: String(s.group_id) }));
  }, [stmtLovList]);

  const clientOptions = useMemo(() => {
    const seen = new Set<number>();
    return stmtLovList
      .filter((s) => {
        if (filterGroup && String(s.group_id) !== filterGroup) return false;
        if (seen.has(s.client_id)) return false;
        seen.add(s.client_id); return true;
      })
      .map((s) => ({ label: s.client_name, value: String(s.client_id) }));
  }, [stmtLovList, filterGroup]);

  const accountOptions = useMemo(() => {
    const seen = new Set<number>();
    return stmtLovList
      .filter((s) => {
        if (filterGroup && String(s.group_id) !== filterGroup) return false;
        if (filterClient && String(s.client_id) !== filterClient) return false;
        if (seen.has(s.account_id)) return false;
        seen.add(s.account_id); return true;
      })
      .map((s) => ({ label: `${s.ins_short_name} - ${s.account_number}`, value: String(s.account_id) }));
  }, [stmtLovList, filterGroup, filterClient]);

  const statementOptions = useMemo(() => {
    return stmtLovList
      .filter((s) => {
        if (filterGroup && String(s.group_id) !== filterGroup) return false;
        if (filterClient && String(s.client_id) !== filterClient) return false;
        if (filterAccount && String(s.account_id) !== filterAccount) return false;
        return true;
      })
      .map((s) => ({
        label: `${formatDate(s.stmt_frm)} \u2192 ${formatDate(s.stmt_to)}`,
        value: s.doc_id,
      }));
  }, [stmtLovList, filterGroup, filterClient, filterAccount]);

  const selectedStmt = useMemo(
    () => stmtLovList.find((s) => s.doc_id === filterDocId) ?? null,
    [stmtLovList, filterDocId]
  );

  // Filtered view of rows
  const displayRows = useMemo(() => {
    if (!errorsOnly) return rows;
    return rows.filter((r) => validationAbs(r.validation) !== 0);
  }, [rows, errorsOnly]);

  // Count for badges
  const errorRowCount = useMemo(() => rows.filter((r) => validationAbs(r.validation) > 1).length, [rows]);
  const okRowCount = useMemo(() => rows.filter((r) => validationAbs(r.validation) <= 1).length, [rows]);
  const editedCount = edits.size;

  // Can approve: no rows with abs(validation) > 1 (after deletes accounted for in view)
  const canApprove = useMemo(() => {
    return rows.every((r) => r.deleted_flag || validationAbs(r.validation) <= 1);
  }, [rows]);

  // ── Effects ───────────────────────────────────────────────────────
  useEffect(() => {
    fetchLov();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function fetchLov() {
    setLovLoading(true);
    try {
      const data = await gql(QUERY_STMT_LOV);
      const raw: any[] = data?.file_file_upload_t ?? [];
      const entries: StmtLovEntry[] = raw.map((r) => ({
        doc_id: r.doc_id,
        group_id: r.client_t?.lov_t?.lov_id ?? 0,
        group_name: r.client_t?.lov_t?.value ?? "—",
        client_id: r.client_t?.client_id ?? 0,
        client_name: r.client_t?.legal_name ?? "—",
        account_id: r.account_t?.account_id ?? 0,
        account_number: r.account_t?.account_number ?? "—",
        ins_short_name: r.fin_ins_t?.ins_short_name ?? "—",
        stmt_frm: r.stmt_frm ?? "",
        stmt_to: r.stmt_to ?? "",
      }));
      setStmtLovList(entries);
    } catch (e: any) {
      showToast("error", e.message || "Failed to load statements list");
    } finally {
      setLovLoading(false);
    }
  }

  async function handleSearch() {
    if (!filterDocId) { showToast("error", "Please select a statement first."); return; }

    // Step 1: check for pending conversion errors
    try {
      const errData = await gql(QUERY_ERR_CHK, { doc_id: filterDocId });
      const count = errData?.fins_stmt_conversion_error_t?.length ?? 0;
      if (count > 0) {
        setErrCount(count);
        setErrModalOpen(true);
        return;
      }
    } catch (e: any) {
      showToast("error", "Error check failed: " + (e.message || "unknown"));
      return;
    }

    // Step 2: load validation data
    await loadStmtData(false);
  }

  async function loadStmtData(errorsOnlyFilter: boolean) {
    setTableLoading(true);
    setEdits(new Map());
    setApproveFlag(false);
    try {
      const andClauses: any[] = [{ doc_id: { _eq: filterDocId } }];
      if (errorsOnlyFilter) andClauses.push({ validation: { _neq: 0 } });
      const data = await gql(QUERY_STMT_INT, { where: { _and: andClauses } });
      const loaded: IntRow[] = data?.fins_stmt_int_val_v ?? [];
      setRows(loaded);
      setTableVisible(true);
      if (loaded.length === 0) showToast("info", "No records found for this statement.");
    } catch (e: any) {
      showToast("error", e.message || "Failed to load statement data.");
    } finally {
      setTableLoading(false);
    }
  }

  function handleReset() {
    setFilterGroup(""); setFilterClient(""); setFilterAccount(""); setFilterDocId("");
    setRows([]); setEdits(new Map()); setTableVisible(false);
    setApproveFlag(false); setErrorsOnly(false);
  }

  // ── Inline edit helpers ───────────────────────────────────────────
  function getCell(row: IntRow, field: keyof RowEdits): string {
    const edit = edits.get(row.int_id);
    if (edit && field in edit) return String((edit as any)[field] ?? "");
    if (field === "deleted_flag") return String(row.deleted_flag ?? false);
    const v = (row as any)[field];
    if (field === "trx_date" || field === "value_date") return formatDate(v) ?? "";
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

  // ── Save / Approve ────────────────────────────────────────────────
  async function handleSave() {
    if (edits.size === 0) { showToast("info", "No changes to save."); return; }
    setSaving(true);
    try {
      const userId = (session?.user as any)?.userId ?? 1;
      const now = nowISO();
      const updates = Array.from(edits.entries()).map(([int_id, changed]) => {
        const _set: Record<string, unknown> = { updated_by: userId, updated_at: now };
        if ("stmt_line_no" in changed && changed.stmt_line_no !== undefined)
          _set.stmt_line_no = Number(changed.stmt_line_no);
        if ("ref_no_org" in changed) _set.ref_no_org = changed.ref_no_org ?? "";
        if ("description" in changed) _set.description = changed.description ?? "";
        if ("page_no" in changed && changed.page_no !== undefined)
          _set.page_no = Number(changed.page_no);
        if ("trx_date" in changed) _set.trx_date = toISODate(changed.trx_date ?? "");
        if ("value_date" in changed) _set.value_date = toISODate(changed.value_date ?? "") || null;
        if ("deposit" in changed) _set.deposit = toNumStr(changed.deposit);
        if ("withdrawal" in changed) _set.withdrawal = toNumStr(changed.withdrawal);
        if ("balance" in changed) _set.balance = toNumStr(changed.balance);
        if ("deleted_flag" in changed) _set.deleted_flag = changed.deleted_flag;
        return { where: { int_id: { _eq: int_id } }, _set };
      });

      await gql(MUTATION_STMT_INT_UPT, { updates });
      showToast("success", `${updates.length} row(s) saved successfully.`);
      setEdits(new Map());
      // Reload to get fresh validation values
      await loadStmtData(errorsOnly);
    } catch (e: any) {
      showToast("error", e.message || "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  async function handleApprove() {
    if (!filterDocId) return;
    if (!canApprove) {
      showToast("warning", "Validation not complete. Please correct all balance errors first.");
      setApproveFlag(false);
      return;
    }

    setApproving(true);
    try {
      const userId = (session?.user as any)?.userId ?? 1;
      const now = nowISO();

      // Step 1: save any pending edits first
      if (edits.size > 0) {
        await handleSave();
      }

      // Step 2: approve the statement
      const approveRes = await gql(MUTATION_APPROVE, {
        doc_id: filterDocId,
        set: {
          approved_flag: true,
          approved_by: userId,
          approved_at: now,
          last_updated_by: userId,
          last_updated_date: now,
        },
      });

      const returning = approveRes?.update_file_file_upload_t?.returning;
      if (!returning || returning.length === 0) {
        throw new Error("Approve mutation returned no records.");
      }

      // Step 3: call the processing function
      await gql(MUTATION_CALL_FN, {
        object: {
          user_id: userId,
          obj_name: "fins.fin_stmt_mgt",
          request: { DocId: filterDocId },
        },
      });

      showToast("success", "Bank Statement approved and processed successfully.");
      setApproveFlag(false);
      setRows([]);
      setEdits(new Map());
      setTableVisible(false);
      setFilterDocId("");
      await fetchLov(); // Refresh — approved statement disappears from LOV
    } catch (e: any) {
      showToast("error", e.message || "Approval failed.");
    } finally {
      setApproving(false);
    }
  }

  // ── Add Row ───────────────────────────────────────────────────────
  function openAddRow() {
    setNewRow({ stmt_line_no: "", trx_date: "", value_date: "", ref_no_org: "", description: "", deposit: "0", withdrawal: "0", balance: "0", page_no: "" });
    setAddRowOpen(true);
  }

  async function handleAddRow() {
    const required = ["stmt_line_no", "trx_date", "description", "balance", "page_no"];
    for (const f of required) {
      if (!newRow[f]?.trim()) { showToast("error", `"${f}" is required.`); return; }
    }
    const docId = rows[0]?.doc_id ?? filterDocId;
    if (!docId) { showToast("error", "No statement selected."); return; }

    setAddRowSaving(true);
    try {
      const userId = (session?.user as any)?.userId ?? 1;
      const now = nowISO();
      const row = {
        doc_id: docId,
        stmt_line_no: Number(newRow.stmt_line_no),
        trx_date: toISODate(newRow.trx_date),
        value_date: newRow.value_date ? toISODate(newRow.value_date) : null,
        ref_no_org: newRow.ref_no_org?.trim() || "NA",
        description: newRow.description,
        deposit: toNumStr(newRow.deposit),
        withdrawal: toNumStr(newRow.withdrawal),
        balance: toNumStr(newRow.balance),
        page_no: Number(newRow.page_no),
        created_by: userId,
        created_at: now,
        updated_by: userId,
        updated_at: now,
      };

      const res = await gql(MUTATION_CALL_FN, {
        object: {
          user_id: userId,
          obj_name: "fins.add_stmt_ln",
          request: { row },
        },
      });

      const response = res?.action?.returning?.[0]?.response;
      if (response?.ok === false) {
        throw new Error(response.msg || "Add row failed.");
      }

      showToast("success", response?.msg || "Row added successfully.");
      setAddRowOpen(false);
      await loadStmtData(errorsOnly);
    } catch (e: any) {
      showToast("error", e.message || "Failed to add row.");
    } finally {
      setAddRowSaving(false);
    }
  }

  // ── Approve toggle handler ────────────────────────────────────────
  function handleApproveToggle(on: boolean) {
    if (on && !canApprove) {
      showToast("warning", "Cannot approve: some rows still have balance errors.");
      return;
    }
    setApproveFlag(on);
  }

  // ─── Render ───────────────────────────────────────────────────────

  return (
    <div className="h-full flex flex-col overflow-hidden bg-slate-50">

      {/* ── Toast ── */}
      {toast && (
        <div className={`fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-lg text-sm font-medium
          ${toast.type === "success" ? "bg-emerald-500 text-white"
            : toast.type === "error" ? "bg-red-500 text-white"
            : toast.type === "warning" ? "bg-amber-500 text-white"
            : "bg-indigo-500 text-white"}`}>
          {toast.message}
          <button onClick={() => setToast(null)} className="ml-1 opacity-70 hover:opacity-100">&#x2715;</button>
        </div>
      )}

      {/* ── Error Check Modal ── */}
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
                <h3 className="text-sm font-bold text-slate-800">Statement Conversion Errors</h3>
                <p className="text-xs text-slate-500 mt-1">
                  There are <span className="font-bold text-red-600">{errCount}</span> uncorrected conversion error(s) for this statement.
                  Please correct them before validating.
                </p>
                <p className="text-xs text-slate-500 mt-1 font-medium">Do you want to go to the Error Management page now?</p>
              </div>
            </div>
            <div className="flex gap-3 pt-1">
              <button onClick={() => setErrModalOpen(false)}
                className="flex-1 px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition">
                No, Stay Here
              </button>
              <button onClick={() => {
                setErrModalOpen(false);
                const params = new URLSearchParams({ doc_id: filterDocId });
                if (selectedStmt?.group_name) params.set("group", selectedStmt.group_name);
                if (filterClient) params.set("client", filterClient);
                if (selectedStmt?.account_number) params.set("account", selectedStmt.account_number);
                router.push(`/finance/stmt-errors?${params.toString()}`);
              }}
                className="flex-1 px-4 py-2 text-xs font-semibold text-white bg-red-500 hover:bg-red-600 rounded-xl transition">
                Yes, Fix Errors
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Add Row Modal ── */}
      {addRowOpen && (
        <div className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-slate-800">Add Statement Line (Tax Correction)</h3>
              <button onClick={() => setAddRowOpen(false)} className="p-1 text-slate-400 hover:text-slate-600 rounded">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              {[
                { key: "stmt_line_no", label: "Line No *", type: "number" },
                { key: "page_no", label: "Page No *", type: "number" },
                { key: "trx_date", label: "Trx Date * (DD-MM-YYYY)" },
                { key: "value_date", label: "Value Date (DD-MM-YYYY)" },
                { key: "ref_no_org", label: "Ref No" },
              ].map(({ key, label, type }) => (
                <div key={key} className={key === "ref_no_org" ? "col-span-2" : ""}>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">{label}</label>
                  <InlineInput value={newRow[key] ?? ""} onChange={(v) => setNewRow((p) => ({ ...p, [key]: v }))} type={type ?? "text"} />
                </div>
              ))}
              <div className="col-span-2">
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">Description *</label>
                <textarea value={newRow.description ?? ""} onChange={(e) => setNewRow((p) => ({ ...p, description: e.target.value }))}
                  rows={2} className="w-full px-1.5 py-1 text-xs border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-indigo-400 resize-none" />
              </div>
              {["deposit", "withdrawal", "balance"].map((key) => (
                <div key={key}>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1 capitalize">{key} *</label>
                  <InlineInput value={newRow[key] ?? ""} onChange={(v) => setNewRow((p) => ({ ...p, [key]: v }))} type="number" />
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
                {addRowSaving ? "Adding…" : "Add Row"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Top Header ── */}
      <PageHeader category="Finance" title="Bank Statement Validation" />

      {/* ── Filter Bar ── */}
      <div className="shrink-0 bg-white border-b border-slate-100 px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-36">
            <label className="block text-[10px] font-semibold text-slate-500 mb-1">Group <span className="text-red-500">*</span></label>
            <FSelect value={filterGroup} options={groupOptions} loading={lovLoading}
              onChange={(v) => { setFilterGroup(v); setFilterClient(""); setFilterAccount(""); setFilterDocId(""); }}
              placeholder="Select group" />
          </div>
          <div className="w-48">
            <label className="block text-[10px] font-semibold text-slate-500 mb-1">Client</label>
            <FSelect value={filterClient} options={clientOptions}
              onChange={(v) => { setFilterClient(v); setFilterAccount(""); setFilterDocId(""); }}
              disabled={!filterGroup} placeholder="All clients" />
          </div>
          <div className="w-48">
            <label className="block text-[10px] font-semibold text-slate-500 mb-1">Account</label>
            <FSelect value={filterAccount} options={accountOptions}
              onChange={(v) => { setFilterAccount(v); setFilterDocId(""); }}
              disabled={!filterClient} placeholder="All accounts" />
          </div>
          <div className="w-56">
            <label className="block text-[10px] font-semibold text-slate-500 mb-1">Statement Period <span className="text-red-500">*</span></label>
            <FSelect value={filterDocId} options={statementOptions}
              onChange={setFilterDocId}
              disabled={!filterGroup} placeholder="Select period" />
          </div>

          {/* Buttons */}
          <div className="flex items-center gap-2 pb-0.5">
            <button onClick={handleSearch} disabled={!filterDocId || lovLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-500 hover:bg-indigo-600 disabled:bg-indigo-300 rounded-lg transition min-w-[90px] justify-center">
              {tableLoading ? (
                <>
                  <SmallSpinner />
                  <span>Load</span>
                </>
              ) : (
                <>
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <circle cx="11" cy="11" r="8" /><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35" />
                  </svg>
                  <span>Load</span>
                </>
              )}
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
              {selectedStmt && (
                <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-600 text-[10px] font-semibold">
                  {selectedStmt.client_name} &middot; {selectedStmt.ins_short_name}-{selectedStmt.account_number}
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
            </div>
          )}
        </div>

        {/* Filter toggles row */}
        {tableVisible && (
          <div className="flex items-center gap-4 mt-2.5">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <div onClick={() => setErrorsOnly(!errorsOnly)}
                className={`relative w-8 h-4 rounded-full transition ${errorsOnly ? "bg-red-500" : "bg-slate-200"}`}>
                <span className={`absolute top-0.5 w-3 h-3 bg-white rounded-full shadow transition-all ${errorsOnly ? "left-4.5" : "left-0.5"}`}
                  style={{ left: errorsOnly ? "17px" : "2px" }} />
              </div>
              <span className="text-[11px] font-semibold text-slate-500">Error Records Only</span>
              {errorsOnly && <span className="text-[10px] text-red-500 font-bold">({displayRows.length} shown)</span>}
            </label>
          </div>
        )}
      </div>

      {/* ── Main Table Area ── */}
      <div className="flex-1 overflow-hidden flex flex-col m-3">
        <div className="flex-1 overflow-hidden bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col">

          {tableLoading ? (
            <Spinner text="Loading statements..." />
          ) : !tableVisible ? (
            <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-3 py-20">
              <svg className="w-12 h-12 opacity-20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
              <p className="text-sm font-medium">Select a statement period and click Load</p>
              <p className="text-xs opacity-60">Only unapproved statements are shown</p>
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
                    <th className="px-2 py-2 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider w-12">Line</th>
                    <th className="px-2 py-2 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider">Trx Date</th>
                    <th className="px-2 py-2 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider">Val Date</th>
                    <th className="px-2 py-2 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider w-20">Ref No</th>
                    <th className="px-2 py-2 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider">Description</th>
                    <th className="px-2 py-2 text-right text-[10px] font-bold text-slate-500 uppercase tracking-wider w-24">Credit</th>
                    <th className="px-2 py-2 text-right text-[10px] font-bold text-slate-500 uppercase tracking-wider w-24">Debit</th>
                    <th className="px-2 py-2 text-right text-[10px] font-bold text-slate-500 uppercase tracking-wider w-28">Balance</th>
                    <th className="px-2 py-2 text-center text-[10px] font-bold text-slate-500 uppercase tracking-wider w-8">Pg</th>
                    <th className="px-2 py-2 text-center text-[10px] font-bold text-slate-500 uppercase tracking-wider w-14">Valid.</th>
                    <th className="px-2 py-2 text-center text-[10px] font-bold text-slate-500 uppercase tracking-wider w-10">Del</th>
                    <th className="px-2 py-2 w-8"></th>
                  </tr>
                </thead>
                <tbody>
                  {displayRows.map((row, idx) => {
                    const isEdited = edits.has(row.int_id);
                    const editedDel = edits.get(row.int_id)?.deleted_flag;
                    const isDeleted = editedDel !== undefined ? editedDel : row.deleted_flag;
                    const valAbs = validationAbs(row.validation);

                    return (
                      <tr key={row.int_id}
                        className={`border-b border-slate-50 transition
                          ${isDeleted ? "opacity-40 bg-rose-50/30" : isEdited ? "bg-amber-50/40" : idx % 2 === 0 ? "bg-white" : "bg-slate-50/40"}
                          ${valAbs > 1 && !isDeleted ? "border-l-2 border-l-red-400" : valAbs > 0 && valAbs <= 1 ? "border-l-2 border-l-amber-400" : "border-l-2 border-l-transparent"}`}>
                        {/* Line No */}
                        <td className="px-2 py-1">
                          <InlineInput value={getCell(row, "stmt_line_no")}
                            onChange={(v) => setCell(row.int_id, "stmt_line_no", v)}
                            type="number" className="w-12" />
                        </td>
                        {/* Trx Date */}
                        <td className="px-2 py-1">
                          <InlineInput value={getCell(row, "trx_date")}
                            onChange={(v) => setCell(row.int_id, "trx_date", v)}
                            className="w-24" />
                        </td>
                        {/* Val Date */}
                        <td className="px-2 py-1">
                          <InlineInput value={getCell(row, "value_date")}
                            onChange={(v) => setCell(row.int_id, "value_date", v)}
                            className="w-24" />
                        </td>
                        {/* Ref No */}
                        <td className="px-2 py-1">
                          <InlineInput value={getCell(row, "ref_no_org")}
                            onChange={(v) => setCell(row.int_id, "ref_no_org", v)}
                            className="w-20" />
                        </td>
                        {/* Description */}
                        <td className="px-2 py-1 min-w-[200px]">
                          <InlineInput value={getCell(row, "description")}
                            onChange={(v) => setCell(row.int_id, "description", v)}
                            className="w-full min-w-[200px]" />
                        </td>
                        {/* Deposit / Credit */}
                        <td className="px-2 py-1 text-right">
                          <InlineInput value={getCell(row, "deposit")}
                            onChange={(v) => setCell(row.int_id, "deposit", v)}
                            type="number" className="w-24 text-right" />
                        </td>
                        {/* Withdrawal / Debit */}
                        <td className="px-2 py-1 text-right">
                          <InlineInput value={getCell(row, "withdrawal")}
                            onChange={(v) => setCell(row.int_id, "withdrawal", v)}
                            type="number" className="w-24 text-right" />
                        </td>
                        {/* Balance */}
                        <td className="px-2 py-1 text-right">
                          <InlineInput value={getCell(row, "balance")}
                            onChange={(v) => setCell(row.int_id, "balance", v)}
                            type="number" className="w-28 text-right" />
                        </td>
                        {/* Page No */}
                        <td className="px-2 py-1 text-center">
                          <InlineInput value={getCell(row, "page_no")}
                            onChange={(v) => setCell(row.int_id, "page_no", v)}
                            type="number" className="w-10 text-center" />
                        </td>
                        {/* Validation */}
                        <td className="px-2 py-1 text-center">
                          <ValidationBadge value={row.validation} />
                        </td>
                        {/* Delete toggle */}
                        <td className="px-2 py-1 text-center">
                          <button onClick={() => setCell(row.int_id, "deleted_flag", !isDeleted)}
                            className={`w-8 h-4 rounded-full transition relative ${isDeleted ? "bg-red-500" : "bg-slate-200"}`}>
                            <span className={`absolute top-0.5 w-3 h-3 bg-white rounded-full shadow transition-all`}
                              style={{ left: isDeleted ? "17px" : "2px" }} />
                          </button>
                        </td>
                        {/* Revert */}
                        <td className="px-1 py-1">
                          {isEdited && (
                            <button onClick={() => revertRow(row.int_id)}
                              title="Revert changes"
                              className="p-1 rounded text-slate-300 hover:text-amber-500 transition">
                              <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
                              </svg>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* ── Table Footer / Action Bar ── */}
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

              {/* Reload */}
              <button onClick={() => loadStmtData(errorsOnly)} disabled={tableLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-500 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg transition">
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
                </svg>
                Reload
              </button>

              <div className="flex-1" />

              {/* Validation summary */}
              <div className="flex items-center gap-2 text-[10px]">
                <span className="flex items-center gap-1 text-emerald-600 font-semibold">
                  <svg className="w-3 h-3" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                  {okRowCount} OK
                </span>
                {errorRowCount > 0 && (
                  <span className="text-red-600 font-semibold">{errorRowCount} errors</span>
                )}
              </div>

              {/* "I have verified" toggle */}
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
                    : "bg-indigo-500 hover:bg-indigo-600 text-white"}`}>
                {approving ? (
                  <><div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white" />Approving…</>
                ) : saving ? (
                  <><div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white" />Saving…</>
                ) : approveFlag ? (
                  <><svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>Approve Statement</>
                ) : (
                  <><svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M17 16v2a2 2 0 01-2 2H5a2 2 0 01-2-2v-7a2 2 0 012-2h2m3-4H9a2 2 0 00-2 2v7a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-1" />
                  </svg>Save Changes ({editedCount})</>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
