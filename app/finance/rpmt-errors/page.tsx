"use client";

import { useState, useEffect, useMemo, useCallback, useRef, Suspense } from "react";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { encrypt, decrypt } from "@/app/lib/crypto";
import { formatDate, nowTimestamp } from "@/app/lib/utils";
import { useSearchParams } from "next/navigation";
import PageHeader from "../../components/PageHeader";
import SearchSelect from "@/app/components/SearchSelect";

// â”€â”€â”€ Constants â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const PDF_API = "/api/finance/extract-pdf-page-aspdf";


// â”€â”€â”€ Queries & Mutations â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const QUERY_LOV = `
  query rpmt_error_lov {
    fins_account_t(
      distinct_on: normalized_account_number
      where: {
        fk_attachments: {
          fins_rpmt_schedule_error_t: { corrected_flag: { _eq: false } }
          removed_flag: { _eq: false }
        }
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

const QUERY_FETCH_ERRORS = `
  query fetchRpmtErrors($account_id: Int, $corrected: Boolean = false, $line_null: Boolean = false) {
    fins_rpmt_schedule_error_t(
      where: {
        corrected_flag: { _eq: $corrected }
        delete_flag: { _eq: false }
        fk_attachment_t: { ref_id: { _eq: $account_id } }
        schedule_line_no: { _is_null: $line_null }
      }
      order_by: { updated_at: asc }
    ) {
      int_id
      attachment_id
      installment_amount
      due_date
      interest_amount
      issue
      outstanding_principal
      page_no
      principal_amount
      schedule_line_no
      corrected_flag
      attachment_t { attach_bkt attach_path }
    }
  }
`;

const QUERY_GET_UPDATED_ROW = `
  query getUpdatedRpmtRow($int_id: uuid = "") {
    fins_rpmt_schedule_error_t_by_pk(int_id: $int_id) {
      schedule_line_no
      principal_amount
      page_no
      outstanding_principal
      installment_amount
      int_id
      interest_amount
      due_date
      attachment_id
    }
  }
`;

const MUTATION_UPDATE_ERROR = `
  mutation updateRpmtError($int_id: uuid = "", $_set: fins_rpmt_schedule_error_t_set_input = {}) {
    update_fins_rpmt_schedule_error_t(where: { int_id: { _eq: $int_id } }, _set: $_set) {
      returning { int_id }
    }
  }
`;

const MUTATION_INSERT_RPMT = `
  mutation insertRpmtSchedule($object: fins_rpmt_schedule_t_insert_input = {}) {
    insert_fins_rpmt_schedule_t_one(object: $object) { int_id }
  }
`;

const MUTATION_UPDATE_RPMT = `
  mutation updateRpmtSchedule($int_id: uuid = "", $_set: fins_rpmt_schedule_t_set_input = {}) {
    update_fins_rpmt_schedule_t_by_pk(pk_columns: { int_id: $int_id }, _set: $_set) { int_id }
  }
`;

// â”€â”€â”€ Types â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

interface RpmtLovEntry {
  account_id: number;
  account_number: string;
  group_id: number;
  group_name: string;
  client_id: number;
  client_name: string;
}

interface ErrorRow {
  int_id: string;
  attachment_id: string | null;
  installment_amount: string | number | null;
  due_date: string | null;
  interest_amount: string | number | null;
  issue: string | null;
  outstanding_principal: string | number | null;
  page_no: number | null;
  principal_amount: string | number | null;
  schedule_line_no: number | null;
  corrected_flag: boolean;
  attachment_t: { attach_bkt: string | null; attach_path: string | null } | null;
}

// â”€â”€â”€ Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€


function normalizeDate(value: string | null | undefined): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.substring(0, 10);
  const ddmm = value.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
  if (ddmm) return `${ddmm[3]}-${ddmm[2]}-${ddmm[1]}`;
  return null;
}

function formatINR(val: string | number | null | undefined): string {
  if (val === null || val === undefined || val === "" || val === "NA") return "â€”";
  const n = parseFloat(String(val).replace(/,/g, ""));
  if (isNaN(n)) return "â€”";
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n);
}

function parseNum(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = parseFloat(String(val).replace(/,/g, "").trim());
  return isNaN(n) ? null : n;
}

function toISODate(val: string | null | undefined): string {
  if (!val) return "";
  // Already YYYY-MM-DD or YYYY-MM-DDTHH:mm
  if (/^\d{4}-\d{2}-\d{2}/.test(val)) return val.substring(0, 10);
  // DD-MM-YYYY
  const ddmm = val.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (ddmm) return `${ddmm[3]}-${ddmm[2]}-${ddmm[1]}`;
  return val.substring(0, 10);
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

// â”€â”€â”€ Main Page â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function RpmtErrorMgtPage() {
  const { data: session } = useSession();
  const searchParams = useSearchParams();
  const pendingAutoFetch = useRef<number | null>(null);

  // LOV / filter
  const [lovList, setLovList] = useState<RpmtLovEntry[]>([]);
  const [lovLoading, setLovLoading] = useState(false);
  const [filterGroup, setFilterGroup] = useState("");
  const [filterClient, setFilterClient] = useState("");
  const [filterAccount, setFilterAccount] = useState("");   // account_id

  // View mode
  const [viewMode, setViewMode] = useState<"search" | "edit">("search");
  const [activeTab, setActiveTab] = useState<"errors" | "corrected">("errors");

  // Data
  const [errorRows, setErrorRows] = useState<ErrorRow[]>([]);
  const [correctedRows, setCorrectedRows] = useState<ErrorRow[]>([]);
  const [fullPageErrCount, setFullPageErrCount] = useState(0);
  const [tableLoading, setTableLoading] = useState(false);
  const [tableVisible, setTableVisible] = useState(false);

  // Row-click loading (immediate feedback)
  const [openingRow, setOpeningRow] = useState<{ row: ErrorRow; idx: number } | null>(null);

  // Edit state
  const [editRow, setEditRow] = useState<ErrorRow | null>(null);
  const [currentRowIndex, setCurrentRowIndex] = useState(-1);
  const [editDueDate, setEditDueDate] = useState("");
  const [editPrincipal, setEditPrincipal] = useState("");
  const [editInterest, setEditInterest] = useState("");
  const [editInstallment, setEditInstallment] = useState("");
  const [editOutstanding, setEditOutstanding] = useState("");
  const [editDeleteFlag, setEditDeleteFlag] = useState(false);
  const [editSaving, setEditSaving] = useState(false);

  // Filter text for table
  const [filterText, setFilterText] = useState("");

  // PDF state
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  // Toast
  const [toast, setToast] = useState<{ type: "success" | "error" | "info" | "warning"; message: string } | null>(null);
  const showToast = useCallback((type: "success" | "error" | "info" | "warning", message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  }, []);

  // â”€â”€ Derived LOV options â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const groupOptions = useMemo(() => {
    const seen = new Map<number, string>();
    lovList.forEach((s) => { if (!seen.has(s.group_id)) seen.set(s.group_id, s.group_name); });
    return [...seen.entries()].map(([id, name]) => ({ label: name, value: String(id) }));
  }, [lovList]);

  const clientOptions = useMemo(() => {
    const seen = new Map<number, string>();
    lovList
      .filter((s) => !filterGroup || String(s.group_id) === filterGroup)
      .forEach((s) => { if (!seen.has(s.client_id)) seen.set(s.client_id, s.client_name); });
    return [...seen.entries()].map(([id, name]) => ({ label: name, value: String(id) }));
  }, [lovList, filterGroup]);

  const accountOptions = useMemo(() => {
    const seen = new Map<number, string>();
    lovList
      .filter((s) =>
        (!filterGroup || String(s.group_id) === filterGroup) &&
        (!filterClient || String(s.client_id) === filterClient)
      )
      .forEach((s) => { if (!seen.has(s.account_id)) seen.set(s.account_id, s.account_number); });
    return [...seen.entries()].map(([id, num]) => ({ label: num, value: String(id) }));
  }, [lovList, filterGroup, filterClient]);

  const selectedAccount = useMemo(
    () => lovList.find((s) => String(s.account_id) === filterAccount) ?? null,
    [lovList, filterAccount]
  );

  // Active rows + filtered rows
  const activeRows = useMemo(
    () => (activeTab === "errors" ? errorRows : correctedRows),
    [activeTab, errorRows, correctedRows]
  );

  const filteredRows = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return activeRows;
    return activeRows.filter((r) =>
      (r.issue ?? "").toLowerCase().includes(q) ||
      (r.due_date ?? "").toLowerCase().includes(q) ||
      String(r.schedule_line_no ?? "").includes(q)
    );
  }, [activeRows, filterText]);

  // â”€â”€ Effects â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  useEffect(() => {
    fetchLov();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => { if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current); };
  }, []);

  // Apply URL params once LOV loads
  useEffect(() => {
    const autoAccount = searchParams.get("account_id");
    if (!autoAccount || lovList.length === 0 || pendingAutoFetch.current !== null) return;
    pendingAutoFetch.current = Number(autoAccount);
    const autoGroup = searchParams.get("group") ?? "";
    const autoClient = searchParams.get("client") ?? "";
    if (autoGroup) setFilterGroup(autoGroup);
    if (autoClient) setFilterClient(autoClient);
    setFilterAccount(autoAccount);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lovList, searchParams]);

  // Auto-fetch once filterAccount is set from URL
  useEffect(() => {
    if (pendingAutoFetch.current !== null && String(pendingAutoFetch.current) === filterAccount) {
      pendingAutoFetch.current = null;
      handleFetchErrors();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterAccount]);

  // Open edit panel after openingRow renders loading indicator
  useEffect(() => {
    if (!openingRow) return;
    openEditPanel(openingRow.row, openingRow.idx);
    setOpeningRow(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openingRow]);

  // â”€â”€ Fetchers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  async function fetchLov() {
    setLovLoading(true);
    try {
      const data = await gql(QUERY_LOV);
      const raw = (data?.fins_account_t ?? []) as any[];
      const entries: RpmtLovEntry[] = raw.map((r) => ({
        account_id: r.account_id,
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

  async function handleFetchErrors() {
    if (!filterAccount) { showToast("error", "Please select an account first."); return; }
    setTableLoading(true);
    setTableVisible(false);
    setViewMode("search");
    try {
      const accountId = Number(filterAccount);
      const [errData, updData, fullPageData] = await Promise.all([
        gql(QUERY_FETCH_ERRORS, { account_id: accountId, corrected: false, line_null: false }),
        gql(QUERY_FETCH_ERRORS, { account_id: accountId, corrected: true, line_null: false }),
        gql(QUERY_FETCH_ERRORS, { account_id: accountId, corrected: false, line_null: true }),
      ]);
      const errs: ErrorRow[] = errData?.fins_rpmt_schedule_error_t ?? [];
      const upd: ErrorRow[] = updData?.fins_rpmt_schedule_error_t ?? [];
      const fullPg: ErrorRow[] = fullPageData?.fins_rpmt_schedule_error_t ?? [];
      setErrorRows(errs);
      setCorrectedRows(upd);
      setFullPageErrCount(fullPg.length);
      setTableVisible(true);
      if (errs.length === 0 && fullPg.length === 0) {
        showToast("info", "No pending errors for this account.");
      }
    } catch (e: any) {
      showToast("error", e.message || "Failed to fetch error data.");
    } finally {
      setTableLoading(false);
    }
  }

  // â”€â”€ PDF loading â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  async function loadPdfPage(row: ErrorRow) {
    if (blobUrlRef.current) { URL.revokeObjectURL(blobUrlRef.current); blobUrlRef.current = null; }
    setPdfUrl(null);
    setPdfError(null);
    if (!row.attachment_t?.attach_path || row.page_no === null || row.page_no === undefined) {
      setPdfError("No PDF path or page number available.");
      return;
    }
    setPdfLoading(true);
    try {
      const res = await fetch(PDF_API, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: await encrypt(JSON.stringify({
          bucket_name: row.attachment_t.attach_bkt,
          file_path: row.attachment_t.attach_path,
          page_no: row.page_no,
        })),
      });
      if (!res.ok) throw new Error(`API responded with ${res.status}`);
      const contentType = res.headers.get("content-type") ?? "";
      if (contentType.includes("application/pdf") || contentType.includes("octet-stream")) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        blobUrlRef.current = url;
        setPdfUrl(url);
      } else {
        const data = JSON.parse(await decrypt(await res.text()));
        const url = data.url || data.signedUrl || (Array.isArray(data) && data[0]?.signedUrl);
        if (url) setPdfUrl(url);
        else throw new Error("No URL in response");
      }
    } catch (e: any) {
      setPdfError(e.message || "Failed to load PDF page");
    } finally {
      setPdfLoading(false);
    }
  }

  // â”€â”€ Edit panel â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  function openEditPanel(row: ErrorRow, rowIndex: number) {
    setEditRow(row);
    setCurrentRowIndex(rowIndex);
    setEditDueDate(toISODate(row.due_date));
    setEditPrincipal(row.principal_amount !== null && row.principal_amount !== undefined ? String(row.principal_amount) : "");
    setEditInterest(row.interest_amount !== null && row.interest_amount !== undefined ? String(row.interest_amount) : "");
    setEditInstallment(row.installment_amount !== null && row.installment_amount !== undefined ? String(row.installment_amount) : "");
    setEditOutstanding(row.outstanding_principal !== null && row.outstanding_principal !== undefined ? String(row.outstanding_principal) : "");
    setEditDeleteFlag(false);
    setViewMode("edit");
    loadPdfPage(row);
  }

  function closeEditPanel() {
    setViewMode("search");
    setEditRow(null);
    setCurrentRowIndex(-1);
    if (blobUrlRef.current) { URL.revokeObjectURL(blobUrlRef.current); blobUrlRef.current = null; }
    setPdfUrl(null);
    setPdfError(null);
  }

  // â”€â”€ Save â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  async function handleSave(mode: "close" | "next") {
    if (!editRow) return;

    // Mandatory field validation (skip when deleting)
    if (!editDeleteFlag) {
      if (!editDueDate) { showToast("error", "Due Date is required."); return; }
      if (editPrincipal === "" || editPrincipal === null) { showToast("error", "Principal Amount is required."); return; }
      if (editInterest === "" || editInterest === null) { showToast("error", "Interest Amount is required."); return; }
      if (editInstallment === "" || editInstallment === null) { showToast("error", "Installment Amount is required."); return; }
      if (editOutstanding === "" || editOutstanding === null) { showToast("error", "Outstanding Principal is required."); return; }
    }

    setEditSaving(true);
    try {
      const userId = (session?.user as any)?.userId ?? null;
      const now = nowTimestamp();

      const errSet: Record<string, unknown> = { updated_by: userId, updated_at: now };

      if (editDeleteFlag) {
        errSet.delete_flag = true;
      } else {
        errSet.corrected_flag = true;
        if (editDueDate !== (editRow.due_date?.substring(0, 10) ?? ""))
          errSet.due_date = normalizeDate(editDueDate);
        if (editPrincipal !== String(editRow.principal_amount ?? ""))
          errSet.principal_amount = editPrincipal;
        if (editInterest !== String(editRow.interest_amount ?? ""))
          errSet.interest_amount = editInterest;
        if (editInstallment !== String(editRow.installment_amount ?? ""))
          errSet.installment_amount = editInstallment;
        if (editOutstanding !== String(editRow.outstanding_principal ?? ""))
          errSet.outstanding_principal = editOutstanding;
      }

      const hasChanges = Object.keys(errSet).some((k) => k !== "updated_by" && k !== "updated_at");
      if (!hasChanges && !editDeleteFlag) {
        showToast("info", "No changes detected.");
        setEditSaving(false);
        if (mode === "close") closeEditPanel();
        return;
      }

      // 1. Update error record
      const errResp = await gql(MUTATION_UPDATE_ERROR, { int_id: editRow.int_id, _set: errSet });
      const returning = errResp?.update_fins_rpmt_schedule_error_t?.returning ?? [];
      if (returning.length === 0) throw new Error("Error update returned no rows.");

      // 2. If corrected (not deleted), sync to schedule table
      if (!editDeleteFlag) {
        const updatedIntId = returning[0].int_id;
        const fetchResult = await gql(QUERY_GET_UPDATED_ROW, { int_id: updatedIntId });
        const updatedRow = fetchResult?.fins_rpmt_schedule_error_t_by_pk;

        if (updatedRow) {
          const schedulePayload = {
            int_id: updatedRow.int_id,
            attachment_id: updatedRow.attachment_id,
            due_date: normalizeDate(updatedRow.due_date),
            principal_amount: parseNum(editPrincipal !== "" ? editPrincipal : updatedRow.principal_amount),
            interest_amount: parseNum(editInterest !== "" ? editInterest : updatedRow.interest_amount),
            installment_amount: parseNum(editInstallment !== "" ? editInstallment : updatedRow.installment_amount),
            outstanding_principal: parseNum(editOutstanding !== "" ? editOutstanding : updatedRow.outstanding_principal),
            schedule_line_no: updatedRow.schedule_line_no,
            page_no: updatedRow.page_no,
            created_by: userId,
            created_at: now,
            updated_by: userId,
            updated_at: now,
          };
          try {
            await gql(MUTATION_INSERT_RPMT, { object: schedulePayload });
          } catch {
            // Row may already exist â€” try update instead
            await gql(MUTATION_UPDATE_RPMT, {
              int_id: updatedRow.int_id,
              _set: {
                due_date: schedulePayload.due_date,
                principal_amount: schedulePayload.principal_amount,
                interest_amount: schedulePayload.interest_amount,
                installment_amount: schedulePayload.installment_amount,
                outstanding_principal: schedulePayload.outstanding_principal,
                updated_by: userId,
                updated_at: now,
              },
            });
          }
        }
      }

      showToast("success", editDeleteFlag ? "Record deleted." : "Correction saved successfully.");

      // Reload both tabs
      const accountId = Number(filterAccount);
      const [errData, updData] = await Promise.all([
        gql(QUERY_FETCH_ERRORS, { account_id: accountId, corrected: false, line_null: false }),
        gql(QUERY_FETCH_ERRORS, { account_id: accountId, corrected: true, line_null: false }),
      ]);
      const newErrors: ErrorRow[] = errData?.fins_rpmt_schedule_error_t ?? [];
      const newCorrected: ErrorRow[] = updData?.fins_rpmt_schedule_error_t ?? [];
      setErrorRows(newErrors);
      setCorrectedRows(newCorrected);

      if (mode === "close") {
        closeEditPanel();
      } else {
        const sourceList = activeTab === "errors" ? newErrors : newCorrected;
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
    setFilterGroup(""); setFilterClient(""); setFilterAccount("");
    setErrorRows([]); setCorrectedRows([]);
    setFullPageErrCount(0);
    setTableVisible(false);
    setFilterText("");
    closeEditPanel();
  }

  // â”€â”€â”€ Render â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  const toastColors: Record<string, string> = {
    success: "bg-emerald-500 text-white",
    error: "bg-red-500 text-white",
    warning: "bg-amber-500 text-white",
    info: "bg-indigo-500 text-white",
  };

  return (
    <div className="h-full flex flex-col overflow-hidden bg-slate-50">

      {/* â”€â”€ Toast â”€â”€ */}
      {toast && (
        <div className={`fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-lg text-sm font-medium ${toastColors[toast.type]}`}>
          {toast.message}
          <button onClick={() => setToast(null)} className="ml-1 opacity-70 hover:opacity-100">&#x2715;</button>
        </div>
      )}

      {/* â”€â”€ Header â”€â”€ */}
      <PageHeader category="Finance" title="Repayment Schedule Error Management" />

      {/* â”€â”€ SEARCH / TABLE VIEW â”€â”€ */}
      {viewMode === "search" && (
        <div className="flex flex-col flex-1 overflow-hidden">

          {/* Filter bar */}
          <div className="shrink-0 bg-white border-b border-slate-100 px-4 py-3 shadow-sm">
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-36">
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">Group <span className="text-red-500">*</span></label>
                <SearchSelect value={filterGroup} options={groupOptions}
                  onChange={(v) => { setFilterGroup(v); setFilterClient(""); setFilterAccount(""); }}
                  placeholder="Select group" loading={lovLoading} />
              </div>
              <div className="w-52">
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">Client</label>
                <SearchSelect value={filterClient} options={clientOptions}
                  onChange={(v) => { setFilterClient(v); setFilterAccount(""); }}
                  placeholder="All clients" disabled={!filterGroup} />
              </div>
              <div className="w-52">
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">Account <span className="text-red-500">*</span></label>
                <SearchSelect value={filterAccount} options={accountOptions}
                  onChange={setFilterAccount}
                  placeholder="Select account" disabled={!filterGroup} />
              </div>

              {/* Action buttons */}
              <div className="flex items-center gap-2 pb-0.5">
                <button onClick={handleFetchErrors} disabled={!filterAccount || lovLoading}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-violet-500 hover:bg-violet-600 disabled:bg-violet-300 rounded-lg transition">
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <circle cx="11" cy="11" r="8" /><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35" />
                  </svg>
                  Search
                </button>
                <button onClick={handleReset}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition">
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
                  </svg>
                  Reset
                </button>
                <button onClick={fetchLov} disabled={lovLoading}
                  className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] text-slate-500 hover:text-violet-600 disabled:opacity-40 rounded-lg hover:bg-slate-100 transition"
                  title="Refresh list">
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
                  </svg>
                  {lovLoading ? "..." : "Refresh"}
                </button>
              </div>

              {/* Summary pills */}
              {tableVisible && (
                <div className="ml-auto flex items-center gap-2">
                  {fullPageErrCount > 0 && (
                    <span className="px-3 py-1 rounded-full bg-orange-50 text-orange-600 text-xs font-bold flex items-center gap-1">
                      <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9.303 3.376c.866 1.5-.217 3.374-1.948 3.374H4.645c-1.73 0-2.813-1.874-1.948-3.374l7.426-12.748c.866-1.5 3.032-1.5 3.898 0l6.13 10.545zM12 15.75h.007v.008H12v-.008z" />
                      </svg>
                      {fullPageErrCount} Full-Page
                    </span>
                  )}
                  <span className="px-3 py-1 rounded-full bg-red-50 text-red-600 text-xs font-bold">
                    {errorRows.length} Errors
                  </span>
                  <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-600 text-xs font-bold">
                    {correctedRows.length} Corrected
                  </span>
                </div>
              )}
            </div>

            {/* Account info strip */}
            {tableVisible && selectedAccount && (
              <div className="mt-2 flex items-center gap-2 px-3 py-1.5 bg-violet-50 rounded-lg border border-violet-100 w-fit">
                <svg className="w-3.5 h-3.5 text-violet-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 21h16.5M4.5 3h15M5.25 3v18m13.5-18v18M9 6.75h1.5m-1.5 3h1.5m-1.5 3h1.5m3-6H15m-1.5 3H15m-1.5 3H15M9 21v-3.375c0-.621.504-1.125 1.125-1.125h3.75c.621 0 1.125.504 1.125 1.125V21" />
                </svg>
                <span className="text-[11px] text-violet-700 font-semibold">{selectedAccount.client_name}</span>
                <span className="text-slate-300">Â·</span>
                <span className="text-[11px] text-violet-600">{selectedAccount.account_number}</span>
                <span className="text-slate-300">Â·</span>
                <span className="text-[11px] text-violet-500">{selectedAccount.group_name}</span>
              </div>
            )}
          </div>

          {/* Table card */}
          <div className="flex-1 overflow-hidden bg-white m-3 rounded-2xl border border-slate-200 shadow-sm flex flex-col">

            {/* Tabs + filter */}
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

              {tableVisible && (
                <div className="ml-auto flex items-center gap-2">
                  <div className="relative">
                    <svg className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                      <circle cx="11" cy="11" r="8" /><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35" />
                    </svg>
                    <input type="text" value={filterText} onChange={(e) => setFilterText(e.target.value)}
                      placeholder="Filter recordsâ€¦"
                      className="pl-6 pr-6 py-1 text-[11px] border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-violet-400 focus:border-violet-400 w-44 text-slate-700 placeholder-slate-400" />
                    {filterText && (
                      <button onClick={() => setFilterText("")} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-300 hover:text-slate-500">
                        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    )}
                  </div>
                  <button onClick={handleFetchErrors} disabled={tableLoading}
                    className="flex items-center gap-1 px-2.5 py-1 text-[11px] text-slate-400 hover:text-violet-500 hover:bg-violet-50 rounded-lg transition disabled:opacity-40">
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
                <Spinner text="Loading repayment errors..." />
              ) : !tableVisible ? (
                <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-3 py-20">
                  <svg className="w-12 h-12 opacity-20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-3-3v6M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0z" />
                  </svg>
                  <p className="text-sm font-medium">Select an account and click Search</p>
                  <p className="text-xs opacity-60">Showing repayment schedule errors pending correction</p>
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
                    <button onClick={() => setFilterText("")} className="text-xs text-violet-500 hover:underline">Clear filter</button>
                  )}
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="sticky top-0 bg-slate-50 border-b border-slate-100">
                      <th className="text-left px-3 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider w-12">Line</th>
                      <th className="text-left px-3 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider w-8">Pg</th>
                      <th className="text-left px-3 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Due Date</th>
                      <th className="text-right px-3 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Principal</th>
                      <th className="text-right px-3 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Interest</th>
                      <th className="text-right px-3 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Installment</th>
                      <th className="text-right px-3 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Outstanding</th>
                      <th className="text-left px-3 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Issue</th>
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
                            ${isOpening ? "bg-violet-100 cursor-wait"
                              : isBlocked ? "opacity-50 cursor-not-allowed"
                              : "cursor-pointer " + (idx % 2 === 0 ? "bg-white hover:bg-violet-50/40" : "bg-slate-50/50 hover:bg-violet-50/40")}`}>
                          <td className="px-3 py-2 text-slate-400 font-mono">{row.schedule_line_no ?? idx + 1}</td>
                          <td className="px-3 py-2 text-slate-400 font-mono">{row.page_no ?? "â€”"}</td>
                          <td className="px-3 py-2 text-slate-700 whitespace-nowrap">{formatDate(row.due_date)}</td>
                          <td className="px-3 py-2 text-right text-slate-700 font-mono whitespace-nowrap">{formatINR(row.principal_amount)}</td>
                          <td className="px-3 py-2 text-right text-slate-700 font-mono whitespace-nowrap">{formatINR(row.interest_amount)}</td>
                          <td className="px-3 py-2 text-right text-indigo-600 font-mono whitespace-nowrap font-medium">{formatINR(row.installment_amount)}</td>
                          <td className="px-3 py-2 text-right text-slate-700 font-mono whitespace-nowrap">{formatINR(row.outstanding_principal)}</td>
                          <td className="px-3 py-2 text-red-500 max-w-[220px] truncate text-[10px]" title={row.issue ?? ""}>
                            {row.issue ?? "â€”"}
                          </td>
                          <td className="px-2 py-2">
                            {isOpening ? (
                              <div className="p-1 flex items-center justify-center">
                                <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-indigo-600" />
                              </div>
                            ) : (
                              <button
                                onClick={(e) => { e.stopPropagation(); if (openingRow) return; setOpeningRow({ row, idx }); }}
                                disabled={!!openingRow}
                                className="p-1 rounded-lg text-slate-300 group-hover:text-violet-500 group-hover:bg-violet-50 transition disabled:opacity-30"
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

      {/* â”€â”€ EDIT / PDF SPLIT VIEW â”€â”€ */}
      {viewMode === "edit" && editRow && (
        <div className="flex flex-1 overflow-hidden min-h-0">

          {/* â”€â”€ Left pane: Edit form â”€â”€ */}
          <div className="w-[420px] shrink-0 flex flex-col bg-white border-r border-slate-200 overflow-hidden">

            {/* Pane header */}
            <div className="shrink-0 flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-violet-50 to-white border-b border-slate-100">
              <button onClick={closeEditPanel}
                className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-violet-600 transition shrink-0">
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                </svg>
                Back to list
              </button>
              <span className="text-slate-300 mx-1">|</span>
              <div className="flex items-center gap-1.5 min-w-0">
                <svg className="w-3.5 h-3.5 text-violet-500 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
                <p className="text-xs font-bold text-slate-700 truncate">
                  Line {editRow.schedule_line_no ?? "â€”"}
                  <span className="text-slate-400 font-normal ml-1">Â· Page {editRow.page_no ?? "â€”"}</span>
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

              {/* Account info strip */}
              {selectedAccount && (
                <div className="bg-violet-50 rounded-xl px-3 py-2 text-[10px] text-violet-700 space-y-0.5">
                  <p className="font-bold">{selectedAccount.client_name}</p>
                  <p>{selectedAccount.account_number}</p>
                  <p className="text-violet-500">{selectedAccount.group_name}</p>
                </div>
              )}

              {/* Issue (read-only) */}
              {editRow.issue && (
                <div className="bg-red-50 border border-red-100 rounded-xl px-3 py-2 flex gap-2">
                  <svg className="w-4 h-4 text-red-400 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
                  </svg>
                  <div>
                    <p className="text-[10px] font-bold text-red-500 uppercase tracking-wider mb-0.5">Error / Issue</p>
                    <p className="text-[11px] text-red-700">{editRow.issue}</p>
                  </div>
                </div>
              )}

              {/* Section: Schedule Details */}
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Schedule Details</p>
                <div className="space-y-3">
                  <FField label="Due Date" required>
                    <FInput value={editDueDate} onChange={setEditDueDate} placeholder="YYYY-MM-DD" type="date" />
                  </FField>
                  <div className="grid grid-cols-2 gap-3">
                    <FField label="Principal Amount" required>
                      <FInput value={editPrincipal} onChange={setEditPrincipal} placeholder="0.00" />
                    </FField>
                    <FField label="Interest Amount" required>
                      <FInput value={editInterest} onChange={setEditInterest} placeholder="0.00" />
                    </FField>
                    <FField label="Installment Amount" required>
                      <FInput value={editInstallment} onChange={setEditInstallment} placeholder="0.00" />
                    </FField>
                    <FField label="Outstanding Principal" required>
                      <FInput value={editOutstanding} onChange={setEditOutstanding} placeholder="0.00" />
                    </FField>
                  </div>
                </div>
              </div>

              {/* Section: Original values */}
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Original Values</p>
                <div className="bg-slate-50 rounded-xl p-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[10px]">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Due Date</span>
                    <span className="text-slate-600 font-medium">{formatDate(editRow.due_date)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Principal</span>
                    <span className="text-slate-600 font-medium">{formatINR(editRow.principal_amount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Interest</span>
                    <span className="text-slate-600 font-medium">{formatINR(editRow.interest_amount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Installment</span>
                    <span className="text-indigo-600 font-medium">{formatINR(editRow.installment_amount)}</span>
                  </div>
                  <div className="col-span-2 flex justify-between">
                    <span className="text-slate-400">Outstanding</span>
                    <span className="text-slate-600 font-medium">{formatINR(editRow.outstanding_principal)}</span>
                  </div>
                </div>
              </div>

              {/* Delete toggle (pending errors only) */}
              {!editRow.corrected_flag && (
                <label className="flex items-center gap-2.5 cursor-pointer select-none py-1">
                  <div onClick={() => setEditDeleteFlag(!editDeleteFlag)}
                    className={`relative w-9 h-5 rounded-full transition ${editDeleteFlag ? "bg-red-500" : "bg-slate-200"}`}>
                    <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-all`}
                      style={{ left: editDeleteFlag ? "17px" : "2px" }} />
                  </div>
                  <span className={`text-xs font-semibold ${editDeleteFlag ? "text-red-600" : "text-slate-500"}`}>
                    {editDeleteFlag ? "Will be marked as deleted" : "Mark as Deleted"}
                  </span>
                </label>
              )}
            </div>

            {/* Action buttons */}
            <div className="shrink-0 px-4 py-3 border-t border-slate-100 bg-white flex gap-2">
              <button onClick={closeEditPanel}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition">
                Close
              </button>
              <button onClick={() => handleSave("close")} disabled={editSaving}
                className="flex-1 px-3 py-1.5 text-xs font-semibold text-white bg-violet-500 hover:bg-violet-600 disabled:opacity-50 rounded-lg transition">
                {editSaving ? "Saving..." : "Update & Close"}
              </button>
              <button onClick={() => handleSave("next")} disabled={editSaving}
                className="flex-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 rounded-lg transition">
                {editSaving ? "Saving..." : "Update & Next"}
              </button>
            </div>
          </div>

          {/* â”€â”€ Right pane: PDF viewer â”€â”€ */}
          <div className="flex-1 flex flex-col overflow-hidden bg-slate-100">

            {/* PDF toolbar */}
            <div className="shrink-0 flex items-center justify-between px-4 py-2 bg-slate-800 text-slate-200">
              <div className="flex items-center gap-2 text-xs">
                <svg className="w-4 h-4 text-red-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                </svg>
                <span className="font-medium">Repayment Schedule Document</span>
                <span className="text-slate-400">Â·</span>
                <span className="font-bold text-white">Page {editRow.page_no ?? "â€”"}</span>
                {editRow.attachment_t?.attach_path && (
                  <>
                    <span className="text-slate-400">Â·</span>
                    {editRow.attachment_t.attach_bkt && (
                      <span className="text-sky-400 text-[10px] font-semibold">{editRow.attachment_t.attach_bkt}</span>
                    )}
                    {editRow.attachment_t.attach_bkt && <span className="text-slate-500 text-[10px]">/</span>}
                    <span className="text-slate-400 truncate max-w-[280px] text-[10px]">{editRow.attachment_t.attach_path}</span>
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
                  <p className="text-sm text-slate-500 font-medium">Loading page {editRow.page_no}â€¦</p>
                </div>
              )}
              {!pdfLoading && pdfError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-100 gap-3 p-8">
                  <svg className="w-10 h-10 text-red-400 opacity-60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
                  </svg>
                  <p className="text-sm text-slate-600 font-medium text-center">{pdfError}</p>
                  <button onClick={() => loadPdfPage(editRow)}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-violet-500 hover:bg-violet-600 rounded-lg transition">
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
                <iframe src={pdfUrl} className="w-full h-full border-0" title="Repayment Schedule PDF" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function RpmtErrorsPage() {
  return (
    <Suspense>
      <RpmtErrorMgtPage />
    </Suspense>
  );
}


