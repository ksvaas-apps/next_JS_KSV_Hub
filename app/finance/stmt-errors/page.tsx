"use client";

import { useState, useEffect, useMemo, useCallback, useRef, Suspense } from "react";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { encrypt, decrypt } from "@/app/lib/crypto";
import { formatDate } from "@/app/lib/utils";
import { useSearchParams } from "next/navigation";
import PageHeader from "../../components/PageHeader";

// --- Constants ----------------------------------------------------------------

const PDF_API = "/api/finance/extract-pdf-page-aspdf";


// --- Queries ------------------------------------------------------------------

const QUERY_ERROR_LOV = `
  query error_lov {
    file_file_upload_t(
      where: {
        stmt_conversion_error_ts: {
          corrected_flag: { _eq: false }
          deleted_flag: { _eq: false }
        }
        loaded_to_interface: { _eq: true }
        client_t: { is_register: { _eq: true }, active_flag: { _eq: true } }
      }
    ) {
      client_t { client_id legal_name lov_t { lov_id value } }
      doc_id
      stmt_frm
      stmt_to
      account_t { account_id account_number }
      fin_ins_t { ins_short_name }
    }
  }
`;

const QUERY_FETCH_ERRORS = `
  query fetchErrors($doc_id: uuid) {
    fins_stmt_conversion_error_t(
      where: {
        corrected_flag: { _eq: false }
        stmt_line_no: { _is_null: false }
        doc_id: { _eq: $doc_id }
        deleted_flag: { _eq: false }
      }
      order_by: { doc_id: asc, stmt_line_no: asc }
    ) {
      int_id stmt_line_no description corrected_flag doc_id
      deposit withdrawal value_date trx_date updated_at updated_by
      balance ref_no_org page_no
      file_upload_t { account_id input_bucket input_pdf_path }
    }
  }
`;

const QUERY_FETCH_UPDATED = `
  query fetchUpdated($doc_id: uuid) {
    fins_stmt_conversion_error_t(
      where: {
        corrected_flag: { _eq: true }
        stmt_line_no: { _is_null: false }
        doc_id: { _eq: $doc_id }
      }
      order_by: { updated_at: desc }
    ) {
      int_id stmt_line_no description corrected_flag doc_id
      deposit withdrawal value_date trx_date updated_at updated_by
      balance ref_no_org page_no
      file_upload_t { input_pdf_path input_bucket account_id }
    }
  }
`;

const MUTATION_UPDATE_ERROR = `
  mutation updateError($int_id: uuid = "", $_set: fins_stmt_conversion_error_t_set_input = {}) {
    update_fins_stmt_conversion_error_t(where: { int_id: { _eq: $int_id } }, _set: $_set) {
      returning { int_id }
    }
  }
`;

const MUTATION_INSERT_INT = `
  mutation insertStmtInt($object: fins_stmt_int_t_insert_input = {}) {
    insert_fins_stmt_int_t_one(object: $object) { int_id }
  }
`;

const MUTATION_UPDATE_INT = `
  mutation updateStmtInt($int_id: uuid = "", $_set: fins_stmt_int_t_set_input = {}) {
    update_fins_stmt_int_t_by_pk(pk_columns: { int_id: $int_id }, _set: $_set) { int_id }
  }
`;

const QUERY_FETCH_FULL_PAGE_ERRORS = `
  query fetchFullPageErrors($doc_id: uuid) {
    fins_stmt_conversion_error_t(
      where: {
        doc_id: { _eq: $doc_id }
        stmt_line_no: { _is_null: true }
      }
      order_by: { page_no: asc }
    ) {
      doc_id
      page_no
      file_upload_t { input_bucket input_pdf_path }
    }
  }
`;

const QUERY_GET_UPDATED_ROW = `
  query getUpdatedRow($int_id: uuid = "") {
    fins_stmt_conversion_error_t_by_pk(int_id: $int_id) {
      int_id trx_date value_date ref_no_org doc_id
      description deposit balance page_no stmt_line_no
      withdrawal updated_by created_by
    }
  }
`;

// --- Types --------------------------------------------------------------------

interface ErrorRow {
  int_id: string;
  stmt_line_no: number | null;
  description: string | null;
  corrected_flag: boolean;
  doc_id: string;
  deposit: string | number | null;
  withdrawal: string | number | null;
  value_date: string | null;
  trx_date: string | null;
  updated_at: string | null;
  updated_by: string | null;
  balance: string | number | null;
  ref_no_org: string | null;
  page_no: number | null;
  file_upload_t: { account_id: number | null; input_bucket: string | null; input_pdf_path: string | null } | null;
}

interface StmtLovEntry {
  doc_id: string;
  group_name: string;
  client_id: number;
  client_name: string;
  account_number: string;
  stmt_frm: string;
  stmt_to: string;
  ins_short_name: string;
}

interface FullPageRow {
  doc_id: string;
  page_no: number | null;
  file_upload_t: { input_bucket: string | null; input_pdf_path: string | null } | null;
}

// --- Helpers ------------------------------------------------------------------


function formatINR(val: string | number | null | undefined): string {
  if (val === null || val === undefined || val === "" || val === "NA") return "—";
  const n = parseFloat(String(val).replace(/,/g, ""));
  if (isNaN(n)) return "—";
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(n);
}

function normalizeDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const ddmm = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (ddmm) return `${ddmm[3]}-${ddmm[2]}-${ddmm[1]}`;
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.substring(0, 10);
  return null;
}

function parseToFloat(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === "NA") return 0;
  const n = parseFloat(String(value).replace(/,/g, "").trim());
  return isNaN(n) ? 0 : n;
}

function nowISO(): string {
  return new Date().toISOString().replace("T", " ").substring(0, 19);
}

// --- Micro-components ---------------------------------------------------------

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

function FField({ label, required, children, span }: {
  label: string; required?: boolean; children: React.ReactNode; span?: 2 | 3;
}) {
  const spanCls = span === 3 ? "col-span-3" : span === 2 ? "col-span-2" : "";
  return (
    <div className={spanCls}>
      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
    </div>
  );
}

function FSelect({ value, options, onChange, placeholder, hasError, disabled, loading }: {
  value: string; options: { label: string; value: string | number }[];
  onChange: (v: string) => void; placeholder?: string;
  hasError?: boolean; disabled?: boolean; loading?: boolean;
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled || loading}
      className={`w-full px-2.5 py-1.5 text-xs text-slate-800 border rounded-lg bg-white
        focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition
        disabled:bg-slate-50 disabled:text-slate-400
        ${hasError ? "border-red-400 bg-red-50" : "border-slate-200"}`}>
      <option value="">{loading ? "Loading..." : (placeholder ?? "Select...")}</option>
      {options.map((o) => <option key={o.value} value={String(o.value)}>{o.label}</option>)}
    </select>
  );
}

function FInput({ value, onChange, placeholder, type = "text", readOnly }: {
  value: string; onChange?: (v: string) => void; placeholder?: string; type?: string; readOnly?: boolean;
}) {
  return (
    <input type={type} value={value ?? ""} onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder} readOnly={readOnly}
      className="w-full px-2.5 py-1.5 text-xs text-slate-800 border border-slate-200 bg-white rounded-lg transition
        focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400
        read-only:bg-slate-50 read-only:text-slate-500" />
  );
}

function FTextarea({ value, onChange, placeholder, rows = 3 }: {
  value: string; onChange?: (v: string) => void; placeholder?: string; rows?: number;
}) {
  return (
    <textarea value={value ?? ""} onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder} rows={rows}
      className="w-full px-2.5 py-1.5 text-xs text-slate-800 border border-slate-200 bg-white rounded-lg transition
        focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 resize-none" />
  );
}

// --- Main Page ----------------------------------------------------------------

function StmtErrorMgtPage() {
  const { data: session } = useSession();
  const searchParams = useSearchParams();

  // Tracks a doc_id auto-fetch initiated from URL params
  const pendingAutoFetch = useRef<string | null>(null);

  // LOV / filter
  const [stmtLovList, setStmtLovList] = useState<StmtLovEntry[]>([]);
  const [stmtLovLoading, setStmtLovLoading] = useState(false);
  const [filterGroup, setFilterGroup] = useState("");
  const [filterClient, setFilterClient] = useState("");
  const [filterAccount, setFilterAccount] = useState("");
  const [filterDocId, setFilterDocId] = useState("");

  // View mode: "search" = filter+table, "edit" = split pane (form + PDF), "full-page-view" = full-page error PDF viewer
  const [viewMode, setViewMode] = useState<"search" | "edit" | "full-page-view">("search");
  const [activeTab, setActiveTab] = useState<"errors" | "corrected" | "full-page">("errors");
  const [errorRows, setErrorRows] = useState<ErrorRow[]>([]);
  const [correctedRows, setCorrectedRows] = useState<ErrorRow[]>([]);
  const [tableLoading, setTableLoading] = useState(false);
  const [tableVisible, setTableVisible] = useState(false);
  const [fullPageErrorCount, setFullPageErrorCount] = useState(0);
  const [fullPageRows, setFullPageRows] = useState<FullPageRow[]>([]);
  const [fullPageViewRow, setFullPageViewRow] = useState<FullPageRow | null>(null);

  // Current row index (for Update & Next navigation)
  const [currentRowIndex, setCurrentRowIndex] = useState<number>(-1);

  // Edit state
  const [editRow, setEditRow] = useState<ErrorRow | null>(null);
  const [editTrxDate, setEditTrxDate] = useState("");
  const [editValueDate, setEditValueDate] = useState("");
  const [editRefNo, setEditRefNo] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editDeposit, setEditDeposit] = useState("");
  const [editWithdrawal, setEditWithdrawal] = useState("");
  const [editBalance, setEditBalance] = useState("");
  const [editDeleteFlag, setEditDeleteFlag] = useState(false);
  const [editSaving, setEditSaving] = useState(false);

  // Row opening state (gives immediate visual feedback on click)
  const [openingRow, setOpeningRow] = useState<{ row: ErrorRow; idx: number } | null>(null);

  // PDF state
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  // Toast
  const [toast, setToast] = useState<{ type: "success" | "error" | "info"; message: string } | null>(null);
  const showToast = useCallback((type: "success" | "error" | "info", message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  }, []);

  // -- Derived filter options ----------------------------------------
  const groupOptions = useMemo(() => {
    const seen = new Set<string>();
    return stmtLovList
      .filter((s) => { if (seen.has(s.group_name)) return false; seen.add(s.group_name); return true; })
      .map((s) => ({ label: s.group_name, value: s.group_name }));
  }, [stmtLovList]);

  const clientOptions = useMemo(() => {
    const seen = new Set<number>();
    return stmtLovList
      .filter((s) => {
        if (filterGroup && s.group_name !== filterGroup) return false;
        if (seen.has(s.client_id)) return false;
        seen.add(s.client_id);
        return true;
      })
      .map((s) => ({ label: s.client_name, value: String(s.client_id) }));
  }, [stmtLovList, filterGroup]);

  const accountOptions = useMemo(() => {
    const seen = new Set<string>();
    return stmtLovList
      .filter((s) => {
        if (filterGroup && s.group_name !== filterGroup) return false;
        if (filterClient && String(s.client_id) !== filterClient) return false;
        if (seen.has(s.account_number)) return false;
        seen.add(s.account_number);
        return true;
      })
      .map((s) => ({ label: `${s.account_number} (${s.ins_short_name})`, value: s.account_number }));
  }, [stmtLovList, filterGroup, filterClient]);

  const statementOptions = useMemo(() => {
    return stmtLovList
      .filter((s) => {
        if (filterGroup && s.group_name !== filterGroup) return false;
        if (filterClient && String(s.client_id) !== filterClient) return false;
        if (filterAccount && s.account_number !== filterAccount) return false;
        return true;
      })
      .map((s) => ({
        label: `${s.stmt_frm} \u2192 ${s.stmt_to}  |  ${s.account_number} (${s.ins_short_name})`,
        value: s.doc_id,
      }));
  }, [stmtLovList, filterGroup, filterClient, filterAccount]);

  // -- Selected statement metadata -----------------------------------
  const selectedStmt = useMemo(
    () => stmtLovList.find((s) => s.doc_id === filterDocId) ?? null,
    [stmtLovList, filterDocId]
  );

  // -- Effects -------------------------------------------------------
  useEffect(() => {
    fetchErrorLov();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Revoke blob URLs on unmount
  useEffect(() => {
    return () => { if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current); };
  }, []);

  // -- Apply URL params once LOV is loaded ---------------------------
  useEffect(() => {
    const autoDocId = searchParams.get("doc_id");
    if (!autoDocId || stmtLovList.length === 0 || pendingAutoFetch.current !== null) return;
    pendingAutoFetch.current = autoDocId;
    const autoGroup = searchParams.get("group") ?? "";
    const autoClient = searchParams.get("client") ?? "";
    const autoAccount = searchParams.get("account") ?? "";
    if (autoGroup) setFilterGroup(autoGroup);
    if (autoClient) setFilterClient(autoClient);
    if (autoAccount) setFilterAccount(autoAccount);
    setFilterDocId(autoDocId);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stmtLovList, searchParams]);

  // -- Auto-fetch once filterDocId has been set from URL params ------
  useEffect(() => {
    if (pendingAutoFetch.current && filterDocId === pendingAutoFetch.current) {
      pendingAutoFetch.current = null;
      handleFetchErrors();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterDocId]);

  // -- Open edit panel after row click renders the loading indicator --
  useEffect(() => {
    if (!openingRow) return;
    openEditPanel(openingRow.row, openingRow.idx);
    setOpeningRow(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openingRow]);

  // -- Fetch helpers -------------------------------------------------
  async function fetchErrorLov() {
    setStmtLovLoading(true);
    try {
      const data = await gql(QUERY_ERROR_LOV);
      const raw = (data?.file_file_upload_t ?? []) as any[];
      const entries: StmtLovEntry[] = raw.map((r) => ({
        doc_id: r.doc_id,
        group_name: r.client_t?.lov_t?.value ?? "—",
        client_id: r.client_t?.client_id ?? 0,
        client_name: r.client_t?.legal_name ?? "—",
        account_number: r.account_t?.account_number ?? "—",
        stmt_frm: r.stmt_frm ?? "",
        stmt_to: r.stmt_to ?? "",
        ins_short_name: r.fin_ins_t?.ins_short_name ?? "—",
      }));
      setStmtLovList(entries);
    } catch (e: any) {
      showToast("error", e.message || "Failed to load statements list");
    } finally {
      setStmtLovLoading(false);
    }
  }

  async function handleFetchErrors() {
    if (!filterDocId) { showToast("error", "Please select a statement first."); return; }
    setTableLoading(true);
    setTableVisible(false);
    setViewMode("search");
    try {
      const [errData, updData] = await Promise.all([
        gql(QUERY_FETCH_ERRORS, { doc_id: filterDocId }),
        gql(QUERY_FETCH_UPDATED, { doc_id: filterDocId }),
      ]);
      const errs: ErrorRow[] = errData?.fins_stmt_conversion_error_t ?? [];
      const upd: ErrorRow[] = updData?.fins_stmt_conversion_error_t ?? [];
      setErrorRows(errs);
      setCorrectedRows(upd);
      setTableVisible(true);
      if (errs.length === 0) {
        const nullData = await gql(QUERY_FETCH_FULL_PAGE_ERRORS, { doc_id: filterDocId });
        const fullPageErrs: FullPageRow[] = nullData?.fins_stmt_conversion_error_t ?? [];
        setFullPageRows(fullPageErrs);
        setFullPageErrorCount(fullPageErrs.length);
        if (fullPageErrs.length > 0) {
          showToast("info", `No line-level errors found. ${fullPageErrs.length} full-page error(s) require manual review.`);
        } else {
          showToast("info", "No pending errors for this statement.");
        }
      } else {
        setFullPageErrorCount(0);
      }
    } catch (e: any) {
      showToast("error", e.message || "Failed to fetch error data.");
    } finally {
      setTableLoading(false);
    }
  }

  // -- PDF loading ---------------------------------------------------
  async function loadPdfPage(row: ErrorRow) {
    if (blobUrlRef.current) { URL.revokeObjectURL(blobUrlRef.current); blobUrlRef.current = null; }
    setPdfUrl(null);
    setPdfError(null);

    if (!row.file_upload_t?.input_pdf_path || row.page_no === null || row.page_no === undefined) {
      setPdfError("No PDF path or page number available for this record.");
      return;
    }
    setPdfLoading(true);
    try {
      const res = await fetch(PDF_API, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: await encrypt(JSON.stringify({
          bucket_name: row.file_upload_t.input_bucket ?? "bank-statements",
          file_path: row.file_upload_t.input_pdf_path,
          page_no: row.page_no,
        })),
      });
      const ct = res.headers.get("content-type") ?? "";
      if (!res.ok) {
        const errText = ct.includes("text/plain")
          ? await res.text().then(async (t) => { try { return JSON.stringify(JSON.parse(await decrypt(t))); } catch { return t; } })
          : await res.text();
        throw new Error(`API responded with ${res.status}${errText ? ` — ${errText.slice(0, 300)}` : ""}`);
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
        else throw new Error("No URL in JSON response");
      }
    } catch (e: any) {
      setPdfError(e.message || "Failed to load PDF page");
    } finally {
      setPdfLoading(false);
    }
  }

  async function openFullPageRow(row: FullPageRow) {
    setFullPageViewRow(row);
    setViewMode("full-page-view");
    if (blobUrlRef.current) { URL.revokeObjectURL(blobUrlRef.current); blobUrlRef.current = null; }
    setPdfUrl(null);
    setPdfError(null);
    if (!row.file_upload_t?.input_pdf_path || row.page_no === null || row.page_no === undefined) {
      setPdfError("No PDF path or page number available for this record.");
      return;
    }
    setPdfLoading(true);
    try {
      const res = await fetch(PDF_API, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: await encrypt(JSON.stringify({
          bucket_name: row.file_upload_t.input_bucket ?? "bank-statements",
          file_path: row.file_upload_t.input_pdf_path,
          page_no: row.page_no,
        })),
      });
      const ct = res.headers.get("content-type") ?? "";
      if (!res.ok) {
        const errText = ct.includes("text/plain")
          ? await res.text().then(async (t) => { try { return JSON.stringify(JSON.parse(await decrypt(t))); } catch { return t; } })
          : await res.text();
        throw new Error(`API responded with ${res.status}${errText ? ` — ${errText.slice(0, 300)}` : ""}`);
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
        else throw new Error("No URL in JSON response");
      }
    } catch (e: any) {
      setPdfError(e.message || "Failed to load PDF page");
    } finally {
      setPdfLoading(false);
    }
  }

  // -- Edit panel open/close -----------------------------------------
  function openEditPanel(row: ErrorRow, rowIndex: number) {
    setEditRow(row);
    setCurrentRowIndex(rowIndex);
    setEditTrxDate(row.trx_date ?? "");
    setEditValueDate(row.value_date ?? "");
    setEditRefNo(row.ref_no_org ?? "");
    setEditDescription(row.description ?? "");
    setEditDeposit(row.deposit !== null && row.deposit !== undefined ? String(row.deposit) : "");
    setEditWithdrawal(row.withdrawal !== null && row.withdrawal !== undefined ? String(row.withdrawal) : "");
    setEditBalance(row.balance !== null && row.balance !== undefined ? String(row.balance) : "");
    setEditDeleteFlag(false);
    setViewMode("edit");
    loadPdfPage(row);
  }

  function closeEditPanel() {
    setViewMode("search");
    setEditRow(null);
    setCurrentRowIndex(-1);
    setFullPageViewRow(null);
    if (blobUrlRef.current) { URL.revokeObjectURL(blobUrlRef.current); blobUrlRef.current = null; }
    setPdfUrl(null);
    setPdfError(null);
  }

  // -- Save ----------------------------------------------------------
  async function handleSave(mode: "close" | "next") {
    if (!editRow) return;
    setEditSaving(true);
    try {
      const userId = (session?.user as any)?.userId ?? 1;
      const now = nowISO();

      const errorSet: Record<string, unknown> = { updated_by: userId, updated_at: now };

      if (editDeleteFlag) {
        errorSet.deleted_flag = true;
      } else {
        errorSet.corrected_flag = true;
        if (editTrxDate !== (editRow.trx_date ?? "")) errorSet.trx_date = normalizeDate(editTrxDate);
        if (editValueDate !== (editRow.value_date ?? "")) errorSet.value_date = normalizeDate(editValueDate);
        if (editRefNo !== (editRow.ref_no_org ?? "")) errorSet.ref_no_org = editRefNo;
        if (editDescription !== (editRow.description ?? "")) errorSet.description = editDescription;
        if (editDeposit !== String(editRow.deposit ?? "")) errorSet.deposit = String(parseToFloat(editDeposit));
        if (editWithdrawal !== String(editRow.withdrawal ?? "")) errorSet.withdrawal = String(parseToFloat(editWithdrawal));
        if (editBalance !== String(editRow.balance ?? "")) errorSet.balance = String(parseToFloat(editBalance));
      }

      const hasChanges = Object.keys(errorSet).some((k) => k !== "updated_by" && k !== "updated_at");
      if (!hasChanges) {
        showToast("info", "No changes detected.");
        setEditSaving(false);
        if (mode === "close") closeEditPanel();
        return;
      }

      await gql(MUTATION_UPDATE_ERROR, { int_id: editRow.int_id, _set: errorSet });

      if (!editDeleteFlag) {
        // Re-fetch the DB-confirmed row so stmt_int gets the same values the DB stored
        const fetchResult = await gql(QUERY_GET_UPDATED_ROW, { int_id: editRow.int_id });
        const confirmed = fetchResult?.fins_stmt_conversion_error_t_by_pk ?? null;

        const intObject = confirmed
          ? {
              int_id: confirmed.int_id,
              withdrawal: String(parseToFloat(confirmed.withdrawal)),
              value_date: normalizeDate(confirmed.value_date),
              updated_by: userId, updated_at: now,
              trx_date: normalizeDate(confirmed.trx_date),
              stmt_line_no: confirmed.stmt_line_no,
              ref_no_org: confirmed.ref_no_org || "",
              page_no: confirmed.page_no,
              doc_id: confirmed.doc_id || "",
              description: confirmed.description || "",
              deposit: String(parseToFloat(confirmed.deposit)),
              created_by: confirmed.created_by ?? userId, created_at: now,
              balance: String(parseToFloat(confirmed.balance)),
            }
          : {
              // fallback to local form state if re-fetch fails
              int_id: editRow.int_id,
              withdrawal: String(parseToFloat(editWithdrawal)),
              value_date: normalizeDate(editValueDate),
              updated_by: userId, updated_at: now,
              trx_date: normalizeDate(editTrxDate),
              stmt_line_no: editRow.stmt_line_no,
              ref_no_org: editRefNo || "",
              page_no: editRow.page_no,
              doc_id: editRow.doc_id || "",
              description: editDescription || "",
              deposit: String(parseToFloat(editDeposit)),
              created_by: userId, created_at: now,
              balance: String(parseToFloat(editBalance)),
            };

        try {
          await gql(MUTATION_INSERT_INT, { object: intObject });
        } catch {
          await gql(MUTATION_UPDATE_INT, {
            int_id: editRow.int_id,
            _set: {
              withdrawal: intObject.withdrawal,
              value_date: intObject.value_date,
              updated_by: userId, updated_at: now,
              trx_date: intObject.trx_date,
              ref_no_org: intObject.ref_no_org,
              description: intObject.description,
              deposit: intObject.deposit,
              balance: intObject.balance,
            },
          });
        }
      }

      showToast("success", editDeleteFlag ? "Row marked as deleted." : "Updated successfully.");

      const [errData, updData] = await Promise.all([
        gql(QUERY_FETCH_ERRORS, { doc_id: filterDocId }),
        gql(QUERY_FETCH_UPDATED, { doc_id: filterDocId }),
      ]);
      const newErrors: ErrorRow[] = errData?.fins_stmt_conversion_error_t ?? [];
      const newCorrected: ErrorRow[] = updData?.fins_stmt_conversion_error_t ?? [];
      setErrorRows(newErrors);
      setCorrectedRows(newCorrected);

      if (mode === "close") {
        closeEditPanel();
      } else {
        const sourceList = activeTab === "errors" ? newErrors : newCorrected;
        // After saving a pending error, the row is removed from the list so the
        // next row slides into currentRowIndex. For the corrected tab (rows only
        // appended), advance by 1 as normal.
        const nextIndex = activeTab === "errors" ? currentRowIndex : currentRowIndex + 1;
        if (nextIndex < sourceList.length) {
          openEditPanel(sourceList[nextIndex], nextIndex);
          showToast("success", `Row ${nextIndex + 1} of ${sourceList.length} loaded.`);
        } else {
          showToast("info", "All records processed.");
          closeEditPanel();
        }
      }
    } catch (e: any) {
      showToast("error", e.message || "Update failed.");
    } finally {
      setEditSaving(false);
    }
  }

  function handleReset() {
    setFilterGroup(""); setFilterClient(""); setFilterAccount(""); setFilterDocId("");
    setErrorRows([]); setCorrectedRows([]);
    setFullPageErrorCount(0);
    setFullPageRows([]);
    setTableVisible(false);
    closeEditPanel();
  }

  // --- Render -------------------------------------------------------
  const activeRows = activeTab === "errors" ? errorRows : correctedRows;

  const [filterText, setFilterText] = useState("");

  const filteredRows = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return activeRows;
    return activeRows.filter((r) =>
      (r.description ?? "").toLowerCase().includes(q) ||
      (r.ref_no_org ?? "").toLowerCase().includes(q) ||
      (r.trx_date ?? "").toLowerCase().includes(q) ||
      (r.value_date ?? "").toLowerCase().includes(q) ||
      String(r.stmt_line_no ?? "").includes(q)
    );
  }, [activeRows, filterText]);

  return (
    <div className="h-full flex flex-col overflow-hidden bg-slate-50">

      {/* -- Toast -- */}
      {toast && (
        <div className={`fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-lg text-sm font-medium
          ${toast.type === "success" ? "bg-emerald-500 text-white" : toast.type === "error" ? "bg-red-500 text-white" : "bg-indigo-500 text-white"}`}>
          {toast.message}
          <button onClick={() => setToast(null)} className="ml-1 opacity-70 hover:opacity-100">&#x2715;</button>
        </div>
      )}

      {/* -- Top header -- */}
      <PageHeader category="Finance" title="Bank Statement Error Management" />

      {/* -- SEARCH / TABLE VIEW -- */}
      {viewMode === "search" && (
        <div className="flex flex-col flex-1 overflow-hidden">

          {/* Filter bar */}
          <div className="shrink-0 bg-white border-b border-slate-100 px-4 py-3 shadow-sm">
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-36">
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">Group <span className="text-red-500">*</span></label>
                <FSelect value={filterGroup} options={groupOptions}
                  onChange={(v) => { setFilterGroup(v); setFilterClient(""); setFilterAccount(""); setFilterDocId(""); }}
                  placeholder="Select group" loading={stmtLovLoading} />
              </div>
              <div className="w-48">
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">Client</label>
                <FSelect value={filterClient} options={clientOptions}
                  onChange={(v) => { setFilterClient(v); setFilterAccount(""); setFilterDocId(""); }}
                  placeholder="All clients" disabled={!filterGroup} />
              </div>
              <div className="w-48">
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">Account</label>
                <FSelect value={filterAccount} options={accountOptions}
                  onChange={(v) => { setFilterAccount(v); setFilterDocId(""); }}
                  placeholder="All accounts" disabled={!filterClient} />
              </div>
              <div className="w-64">
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">Statement <span className="text-red-500">*</span></label>
                <FSelect value={filterDocId} options={statementOptions}
                  onChange={setFilterDocId}
                  placeholder="Select statement" disabled={!filterGroup} />
              </div>

              {/* Action buttons */}
              <div className="flex items-center gap-2 pb-0.5">
                <button onClick={handleFetchErrors} disabled={!filterDocId || stmtLovLoading}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-500 hover:bg-indigo-600 disabled:bg-indigo-300 rounded-lg transition">
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <circle cx="11" cy="11" r="8" /><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35" />
                  </svg>
                  Search
                </button>
                <button onClick={handleReset}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition">
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 3v5h5" />
                  </svg>
                  Reset
                </button>
                <button onClick={fetchErrorLov} disabled={stmtLovLoading}
                  className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] text-slate-500 hover:text-indigo-600 disabled:opacity-40 rounded-lg hover:bg-slate-100 transition"
                  title="Refresh statements list">
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
                  </svg>
                  {stmtLovLoading ? "Refreshing..." : "Refresh"}
                </button>
              </div>

              {/* Summary pills */}
              {tableVisible && (
                <div className="ml-auto flex items-center gap-2">
                  <span className="px-3 py-1 rounded-full bg-red-50 text-red-600 text-xs font-bold">
                    {errorRows.length} Errors
                  </span>
                  <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-600 text-xs font-bold">
                    {correctedRows.length} Corrected
                  </span>
                  {fullPageErrorCount > 0 && (
                    <span className="px-3 py-1 rounded-full bg-amber-50 text-amber-600 text-xs font-bold" title="Full-page errors have no line number and cannot be corrected here">
                      {fullPageErrorCount} Full-Page
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Table */}
          <div className="flex-1 overflow-hidden bg-white m-3 rounded-2xl border border-slate-200 shadow-sm flex flex-col">
            {/* Tabs */}
            <div className="shrink-0 flex items-center gap-1 px-4 pt-3 border-b border-slate-100">
              {(["errors", "corrected"] as const).map((tab) => {
                const count = tab === "errors" ? errorRows.length : correctedRows.length;
                const isActive = activeTab === tab;
                return (
                  <button key={tab} onClick={() => { setActiveTab(tab); setFilterText(""); }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-t-lg transition flex items-center gap-1.5
                      ${isActive
                        ? tab === "errors" ? "bg-red-50 text-red-600 border-b-2 border-red-400" : "bg-emerald-50 text-emerald-600 border-b-2 border-emerald-400"
                        : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"}`}>
                    {tab === "errors" ? "Pending Errors" : "Corrected"}
                    {tableVisible && count > 0 && (
                      <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-full text-white
                        ${tab === "errors" ? "bg-red-500" : "bg-emerald-500"}`}>
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
              {tableVisible && fullPageErrorCount > 0 && (
                <button onClick={() => { setActiveTab("full-page"); setFilterText(""); }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-t-lg transition flex items-center gap-1.5
                    ${activeTab === "full-page"
                      ? "bg-amber-50 text-amber-600 border-b-2 border-amber-400"
                      : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"}`}>
                  Full-Page Errors
                  <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full text-white bg-amber-500">
                    {fullPageErrorCount}
                  </span>
                </button>
              )}
              {tableVisible && (
                <div className="ml-auto flex items-center gap-2">
                  <div className="relative">
                    <svg className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                      <circle cx="11" cy="11" r="8" /><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35" />
                    </svg>
                    <input
                      type="text"
                      value={filterText}
                      onChange={(e) => setFilterText(e.target.value)}
                      placeholder="Filter records..."
                      className="pl-6 pr-6 py-1 text-[11px] border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-indigo-400 focus:border-indigo-400 w-44 text-slate-700 placeholder-slate-400"
                    />
                    {filterText && (
                      <button onClick={() => setFilterText("")} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-300 hover:text-slate-500">
                        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    )}
                  </div>
                  <button onClick={handleFetchErrors} disabled={tableLoading}
                    className="flex items-center gap-1 px-2.5 py-1 text-[11px] text-slate-400 hover:text-indigo-500 hover:bg-indigo-50 rounded-lg transition disabled:opacity-40">
                    <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
                    </svg>
                    Reload
                  </button>
                </div>
              )}
            </div>

            {/* Table content */}
            <div className="flex-1 overflow-auto">
              {tableLoading ? (
                <Spinner text="Loading statement errors..." />
              ) : !tableVisible ? (
                <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-3 py-20">
                  <svg className="w-12 h-12 opacity-20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-3-3v6M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0z" />
                  </svg>
                  <p className="text-sm font-medium">Select a statement and click Search</p>
                  <p className="text-xs opacity-60">Showing errors pending correction</p>
                </div>
              ) : activeTab === "full-page" ? (
                <div className="p-4">
                  <p className="text-xs text-slate-400 mb-3">These pages could not be parsed to individual lines. Click a page number to view its PDF.</p>
                  <div className="grid grid-cols-2 gap-2">
                    {fullPageRows.map((row) => (
                      <button key={`${row.doc_id}-${row.page_no}`}
                        onClick={() => openFullPageRow(row)}
                        className="flex items-center gap-3 px-4 py-3 bg-white border border-amber-200 hover:border-amber-400 hover:bg-amber-50 rounded-xl transition text-left">
                        <div className="w-8 h-8 rounded-lg bg-amber-100 flex items-center justify-center text-amber-600 shrink-0">
                          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                          </svg>
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-700">Page {row.page_no ?? "—"}</p>
                          <p className="text-[10px] text-slate-400 truncate max-w-[200px]">{row.file_upload_t?.input_pdf_path ?? "No path"}</p>
                        </div>
                        <svg className="w-3.5 h-3.5 text-amber-400 ml-auto shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                        </svg>
                      </button>
                    ))}
                  </div>
                </div>
              ) : filteredRows.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-3 py-20">
                  <svg className="w-10 h-10 opacity-20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <p className="text-sm font-medium">
                    {filterText.trim() ? "No records match the filter" : activeTab === "errors" ? "No pending errors" : "No corrected records"}
                  </p>
                  {filterText.trim() && (
                    <button onClick={() => setFilterText("")} className="text-xs text-indigo-500 hover:underline">Clear filter</button>
                  )}
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="sticky top-0 bg-slate-50 border-b border-slate-100">
                      <th className="text-left px-3 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider w-12">Line</th>
                      <th className="text-left px-3 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider w-8">Pg</th>
                      <th className="text-left px-3 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Trx Date</th>
                      <th className="text-left px-3 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Val Date</th>
                      <th className="text-left px-3 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Ref No</th>
                      <th className="text-left px-3 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Description</th>
                      <th className="text-right px-3 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Credit</th>
                      <th className="text-right px-3 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Debit</th>
                      <th className="text-right px-3 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Balance</th>
                      <th className="w-10 px-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.map((row, idx) => {
                      const isOpening = openingRow?.row.int_id === row.int_id;
                      const isBlocked = !!openingRow && !isOpening;
                      return (
                        <tr key={row.int_id}
                          onClick={() => { if (openingRow) return; setOpeningRow({ row, idx }); }}
                          className={`border-b border-slate-50 transition group
                            ${isOpening ? "bg-indigo-100 cursor-wait" : isBlocked ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}
                            ${!isOpening && !isBlocked ? (idx % 2 === 0 ? "bg-white hover:bg-indigo-50/40" : "bg-slate-50/50 hover:bg-indigo-50/40") : ""}`}>
                          <td className="px-3 py-2 text-slate-400 font-mono">{row.stmt_line_no ?? idx + 1}</td>
                          <td className="px-3 py-2 text-slate-400 font-mono">{row.page_no ?? "—"}</td>
                          <td className="px-3 py-2 text-slate-700 whitespace-nowrap">{formatDate(row.trx_date)}</td>
                          <td className="px-3 py-2 text-slate-700 whitespace-nowrap">{formatDate(row.value_date)}</td>
                          <td className="px-3 py-2 text-slate-600 max-w-[100px] truncate">{row.ref_no_org ?? "—"}</td>
                          <td className="px-3 py-2 text-slate-600 max-w-[240px] truncate" title={row.description ?? ""}>
                            {row.description ?? "—"}
                          </td>
                          <td className="px-3 py-2 text-right text-emerald-700 font-mono whitespace-nowrap">{formatINR(row.deposit)}</td>
                          <td className="px-3 py-2 text-right text-red-600 font-mono whitespace-nowrap">{formatINR(row.withdrawal)}</td>
                          <td className="px-3 py-2 text-right text-slate-700 font-mono whitespace-nowrap">{formatINR(row.balance)}</td>
                          <td className="px-2 py-2">
                            {isOpening ? (
                              <div className="p-1 flex items-center justify-center">
                                <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-indigo-600" />
                              </div>
                            ) : (
                              <button onClick={(e) => { e.stopPropagation(); if (openingRow) return; setOpeningRow({ row, idx }); }}
                                disabled={!!openingRow}
                                className="p-1 rounded-lg text-slate-300 group-hover:text-indigo-500 group-hover:bg-indigo-50 transition disabled:opacity-30"
                                title="Open for correction">
                                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                </svg>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* -- EDIT / PDF SPLIT VIEW -- */}
      {viewMode === "edit" && editRow && (
        <div className="flex flex-1 overflow-hidden min-h-0">

          {/* -- Left pane: Edit form -- */}
          <div className="w-[420px] shrink-0 flex flex-col bg-white border-r border-slate-200 overflow-hidden">

            {/* Pane header */}
            <div className="shrink-0 flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-amber-50 to-white border-b border-slate-100">
              <button onClick={closeEditPanel}
                className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-indigo-600 transition shrink-0">
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                </svg>
                Back to list
              </button>
              <span className="text-slate-300 mx-1">|</span>
              <div className="flex items-center gap-1.5 min-w-0">
                <svg className="w-3.5 h-3.5 text-amber-500 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
                <p className="text-xs font-bold text-slate-700 truncate">
                  Line {editRow.stmt_line_no ?? "—"}
                  <span className="text-slate-400 font-normal ml-1">&middot; Page {editRow.page_no ?? "—"}</span>
                </p>
              </div>
              {activeRows.length > 0 && (
                <span className="ml-auto text-[10px] text-slate-400 whitespace-nowrap shrink-0">
                  {currentRowIndex + 1} / {activeRows.length}
                </span>
              )}
            </div>

            {/* Scrollable form body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">

              {/* Client / Account info */}
              {selectedStmt && (
                <div className="bg-indigo-50 rounded-xl px-3 py-2 text-[10px] text-indigo-700 space-y-0.5">
                  <p className="font-bold">{selectedStmt.client_name}</p>
                  <p>{selectedStmt.account_number} &middot; {selectedStmt.ins_short_name}</p>
                  <p className="text-indigo-500">{selectedStmt.stmt_frm} &#8594; {selectedStmt.stmt_to}</p>
                </div>
              )}

              {/* Section: Transaction Details */}
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Transaction Details</p>
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <FField label="Transaction Date">
                      <FInput value={editTrxDate} onChange={setEditTrxDate} placeholder="YYYY-MM-DD" />
                    </FField>
                    <FField label="Value Date">
                      <FInput value={editValueDate} onChange={setEditValueDate} placeholder="YYYY-MM-DD" />
                    </FField>
                  </div>
                  <FField label="Ref. No. (Original)">
                    <FInput value={editRefNo} onChange={setEditRefNo} placeholder="Reference number" />
                  </FField>
                  <FField label="Description">
                    <FTextarea value={editDescription} onChange={setEditDescription} placeholder="Transaction description" rows={3} />
                  </FField>
                  <div className="grid grid-cols-3 gap-2">
                    <FField label="Credit">
                      <FInput value={editDeposit} onChange={setEditDeposit} placeholder="0.00" />
                    </FField>
                    <FField label="Debit">
                      <FInput value={editWithdrawal} onChange={setEditWithdrawal} placeholder="0.00" />
                    </FField>
                    <FField label="Balance">
                      <FInput value={editBalance} onChange={setEditBalance} placeholder="0.00" />
                    </FField>
                  </div>
                </div>
              </div>

              {/* Section: Original (read-only) */}
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Original Values</p>
                <div className="bg-slate-50 rounded-xl p-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[10px]">
                  <div className="flex justify-between"><span className="text-slate-400">Trx Date</span><span className="text-slate-600 font-medium">{formatDate(editRow.trx_date)}</span></div>
                  <div className="flex justify-between"><span className="text-slate-400">Value Date</span><span className="text-slate-600 font-medium">{formatDate(editRow.value_date)}</span></div>
                  <div className="flex justify-between"><span className="text-slate-400">Credit</span><span className="text-emerald-600 font-medium">{formatINR(editRow.deposit)}</span></div>
                  <div className="flex justify-between"><span className="text-slate-400">Debit</span><span className="text-red-600 font-medium">{formatINR(editRow.withdrawal)}</span></div>
                  <div className="col-span-2 flex justify-between"><span className="text-slate-400">Balance</span><span className="text-slate-600 font-medium">{formatINR(editRow.balance)}</span></div>
                  {editRow.ref_no_org && (
                    <div className="col-span-2 flex justify-between"><span className="text-slate-400">Ref No</span><span className="text-slate-600 font-medium truncate ml-2">{editRow.ref_no_org}</span></div>
                  )}
                  {editRow.updated_by && (
                    <div className="col-span-2 pt-1 border-t border-slate-200 text-slate-400">
                      Updated by <span className="text-slate-500">{editRow.updated_by}</span> on {formatDate(editRow.updated_at)}
                    </div>
                  )}
                </div>
              </div>

              {/* Delete toggle (pending errors only) */}
              {!editRow.corrected_flag && (
                <label className="flex items-center gap-2.5 cursor-pointer select-none py-1">
                  <div onClick={() => setEditDeleteFlag(!editDeleteFlag)}
                    className={`relative w-9 h-5 rounded-full transition ${editDeleteFlag ? "bg-red-500" : "bg-slate-200"}`}>
                    <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-all ${editDeleteFlag ? "left-4" : "left-0.5"}`} />
                  </div>
                  <span className={`text-xs font-semibold ${editDeleteFlag ? "text-red-600" : "text-slate-500"}`}>
                    {editDeleteFlag ? "Will be marked as deleted" : "Mark as Deleted"}
                  </span>
                </label>
              )}
            </div>

            {/* Action buttons — fixed at bottom */}
            <div className="shrink-0 px-4 py-3 border-t border-slate-100 bg-white flex gap-2">
              <button onClick={closeEditPanel}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition">
                Close
              </button>
              <button onClick={() => handleSave("close")} disabled={editSaving}
                className="flex-1 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 rounded-lg transition">
                {editSaving ? "Saving..." : "Update & Close"}
              </button>
              <button onClick={() => handleSave("next")} disabled={editSaving}
                className="flex-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 rounded-lg transition">
                {editSaving ? "—" : "Update & Next"}
              </button>
            </div>
          </div>

          {/* -- Right pane: PDF viewer -- */}
          <div className="flex-1 flex flex-col overflow-hidden bg-slate-100">

            {/* PDF header bar */}
            <div className="shrink-0 flex items-center justify-between px-4 py-2 bg-slate-800 text-slate-200">
              <div className="flex items-center gap-2 text-xs">
                <svg className="w-4 h-4 text-red-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                </svg>
                <span className="font-medium">Statement Page</span>
                <span className="text-slate-400">&middot;</span>
                <span className="font-bold text-white">Page {editRow.page_no ?? "—"}</span>
                {editRow.file_upload_t?.input_pdf_path && (
                  <>
                    <span className="text-slate-400">&middot;</span>
                    <span className="text-slate-400 truncate max-w-[300px] text-[10px]">{editRow.file_upload_t.input_pdf_path}</span>
                  </>
                )}
              </div>
              {pdfUrl && (
                <a href={pdfUrl} target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-1 text-[11px] text-slate-300 hover:text-white transition px-2 py-1 rounded hover:bg-slate-700">
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                  </svg>
                  Open in new tab
                </a>
              )}
            </div>

            {/* PDF area */}
            <div className="flex-1 overflow-hidden relative">
              {pdfLoading && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-100 z-10 gap-3">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
                  <p className="text-sm text-slate-500 font-medium">Loading page {editRow.page_no}&#8230;</p>
                </div>
              )}
              {!pdfLoading && pdfError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-100 gap-3 p-8">
                  <svg className="w-10 h-10 text-red-400 opacity-60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
                  </svg>
                  <p className="text-sm text-slate-600 font-medium text-center">{pdfError}</p>
                  <button onClick={() => loadPdfPage(editRow)}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-indigo-500 hover:bg-indigo-600 rounded-lg transition">
                    Retry
                  </button>
                </div>
              )}
              {!pdfLoading && !pdfError && !pdfUrl && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-100 gap-3">
                  <svg className="w-10 h-10 text-slate-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                  </svg>
                  <p className="text-sm text-slate-400">No PDF available</p>
                </div>
              )}
              {pdfUrl && !pdfLoading && (
                <iframe
                  src={pdfUrl}
                  className="w-full h-full border-0"
                  title={`Statement page ${editRow.page_no}`}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* -- FULL-PAGE VIEW -- */}
      {viewMode === "full-page-view" && fullPageViewRow && (
        <div className="flex flex-1 overflow-hidden min-h-0">

          {/* Left pane: page navigator */}
          <div className="w-[280px] shrink-0 flex flex-col bg-white border-r border-slate-200 overflow-hidden">
            <div className="shrink-0 flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-amber-50 to-white border-b border-slate-100">
              <button onClick={closeEditPanel}
                className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-indigo-600 transition shrink-0">
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                </svg>
                Back to list
              </button>
              <span className="text-slate-300 mx-1">|</span>
              <div className="flex items-center gap-1.5 min-w-0">
                <svg className="w-3.5 h-3.5 text-amber-500 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                </svg>
                <p className="text-xs font-bold text-slate-700 truncate">Full-Page Errors
                  <span className="text-slate-400 font-normal ml-1">&middot; {fullPageRows.length} pages</span>
                </p>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-3 space-y-1.5">
              <p className="text-[10px] text-slate-400 px-1 mb-2">Click a page to view its PDF</p>
              {fullPageRows.map((row) => {
                const isSelected = row.page_no === fullPageViewRow.page_no && row.doc_id === fullPageViewRow.doc_id;
                return (
                  <button key={`${row.doc_id}-${row.page_no}`}
                    onClick={() => openFullPageRow(row)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border transition text-left
                      ${isSelected
                        ? "border-amber-400 bg-amber-50 shadow-sm"
                        : "border-slate-100 bg-white hover:border-amber-300 hover:bg-amber-50/50"}`}>
                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0
                      ${isSelected ? "bg-amber-500 text-white" : "bg-amber-100 text-amber-600"}`}>
                      {row.page_no ?? "?"}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-700">Page {row.page_no ?? "—"}</p>
                      <p className="text-[10px] text-slate-400 truncate">{row.file_upload_t?.input_pdf_path ?? "No path"}</p>
                    </div>
                    {isSelected && (
                      <div className="ml-auto w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right pane: PDF viewer */}
          <div className="flex-1 flex flex-col overflow-hidden bg-slate-100">
            <div className="shrink-0 flex items-center justify-between px-4 py-2 bg-slate-800 text-slate-200">
              <div className="flex items-center gap-2 text-xs">
                <svg className="w-4 h-4 text-red-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                </svg>
                <span className="font-medium">Statement Page</span>
                <span className="text-slate-400">&middot;</span>
                <span className="font-bold text-white">Page {fullPageViewRow.page_no ?? "—"}</span>
                {fullPageViewRow.file_upload_t?.input_pdf_path && (
                  <>
                    <span className="text-slate-400">&middot;</span>
                    <span className="text-slate-400 truncate max-w-[300px] text-[10px]">{fullPageViewRow.file_upload_t.input_pdf_path}</span>
                  </>
                )}
              </div>
              {pdfUrl && (
                <a href={pdfUrl} target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-1 text-[11px] text-slate-300 hover:text-white transition px-2 py-1 rounded hover:bg-slate-700">
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                  </svg>
                  Open in new tab
                </a>
              )}
            </div>
            <div className="flex-1 overflow-hidden relative">
              {pdfLoading && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-100 z-10 gap-3">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
                  <p className="text-sm text-slate-500 font-medium">Loading page {fullPageViewRow.page_no}…</p>
                </div>
              )}
              {!pdfLoading && pdfError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-100 gap-3 p-8">
                  <svg className="w-10 h-10 text-red-400 opacity-60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
                  </svg>
                  <p className="text-sm text-slate-600 font-medium text-center">{pdfError}</p>
                  <button onClick={() => openFullPageRow(fullPageViewRow)}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-indigo-500 hover:bg-indigo-600 rounded-lg transition">
                    Retry
                  </button>
                </div>
              )}
              {!pdfLoading && !pdfError && !pdfUrl && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-100 gap-3">
                  <svg className="w-10 h-10 text-slate-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                  </svg>
                  <p className="text-sm text-slate-400">No PDF available</p>
                </div>
              )}
              {pdfUrl && !pdfLoading && (
                <iframe
                  src={pdfUrl}
                  className="w-full h-full border-0"
                  title={`Statement page ${fullPageViewRow.page_no}`}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function StmtErrorsPage() {
  return (
    <Suspense>
      <StmtErrorMgtPage />
    </Suspense>
  );
}
