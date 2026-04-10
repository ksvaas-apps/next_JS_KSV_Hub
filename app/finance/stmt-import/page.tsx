
"use client";


import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { decrypt } from "@/app/lib/crypto";
import { formatDate, nowTimestamp } from "@/app/lib/utils";
import { useLOV } from "@/app/hooks/useLOV";
import PageHeader from "../../components/PageHeader";
import SearchSelect from "@/app/components/SearchSelect";

// --- GraphQL table / field names ----------------------------------------------
// Verified against Hasura introspection (dev-gql.ksvca.com).
const MUTATION_CALL_FN = `
  mutation call_fn($object: sysadmin_hasura_obj_exe_t_insert_input!) {
    action: insert_sysadmin_hasura_obj_exe_t(objects: [$object]) {
      returning { response }
    }
  }
`;

const GQL = {
  /** Main statement upload / document header table */
  stmtTable: "file_file_upload_t",
  /** Relationship name: file_file_upload_t ? fins_account_t */
  acctRel: "account_t",
  /** Relationship name: file_file_upload_t ? party_client_t */
  clientRel: "client_t",
  /** Relationship name: file_file_upload_t ? common_lov_t (doc type) */
  lovRel: "lov_t",
} as const;

// --- Types --------------------------------------------------------------------

interface StatementRow {
  doc_id: string | number;
  computax_code: string;
  legal_name: string;
  client_name: string;
  institution: string;
  account_number: string;
  document_type: string;
  stmt_frm: string;
  stmt_to: string;
  processed: boolean;
  approved_flag: boolean;
  op_bal: number | null;
  cl_bal: number | null;
  credit_total: number | null;
  debit_total: number | null;
  input_pdf_path: string;
  input_xl_path: string;
  client_id: number;
  group_id: number;
  document_typ_id: number;
}

interface Client {
  client_id: number;
  legal_name: string;
}

interface Account {
  account_id: number;
  account_number: string;
  ins_id: number;
  stmt_pwd: string | null;
  fin_ins_t: { ins_short_name: string };
}


// --- Helpers ------------------------------------------------------------------

function generateFinYears() {
  return Array.from({ length: 8 }, (_, i) => {
    const startYear = new Date().getFullYear() - i - 1;
    const endShort = (startYear + 1).toString().slice(-2);
    return { label: `${startYear}-${endShort}`, value: `${startYear}-${endShort}` };
  });
}


function formatINR(val: number | null | undefined): string {
  if (val === null || val === undefined || isNaN(Number(val))) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(val));
}

function finYearToDates(fy: string): { from: string; to: string } {
  const [startYearStr] = fy.split("-");
  const startYear = parseInt(startYearStr, 10);
  if (isNaN(startYear)) return { from: "", to: "" };
  return {
    from: `${startYear}-04-01`,
    to: `${startYear + 1}-03-31`,
  };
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

function EmptyState({ message }: { message: string }) {
  return <p className="text-xs text-slate-400 text-center py-8">{message}</p>;
}

function Badge({ color, text }: { color: "emerald" | "red" | "indigo" | "slate" | "amber"; text: string }) {
  const cls: Record<string, string> = {
    emerald: "bg-emerald-50 text-emerald-700",
    red: "bg-red-50 text-red-600",
    indigo: "bg-indigo-50 text-indigo-700",
    slate: "bg-slate-100 text-slate-500",
    amber: "bg-amber-50 text-amber-700",
  };
  return <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${cls[color]}`}>{text}</span>;
}

function Dialog({
  children,
  onClose,
  className,
}: {
  children: React.ReactNode;
  onClose: () => void;
  className?: string;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className={`bg-white rounded-2xl shadow-xl border border-slate-200 w-full p-6 relative ${className ?? "max-w-md"}`}>
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 transition"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
        {children}
      </div>
    </div>
  );
}

function DialogHeader({
  icon,
  title,
  iconColor = "amber",
}: {
  icon: React.ReactNode;
  title: string;
  iconColor?: string;
}) {
  const colors: Record<string, string> = {
    amber: "bg-amber-50 text-amber-600",
    red: "bg-red-50 text-red-600",
    indigo: "bg-indigo-50 text-indigo-600",
  };
  return (
    <div className="flex items-center gap-3 mb-5 pr-6">
      <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${colors[iconColor] ?? colors.amber}`}>
        {icon}
      </div>
      <h3 className="text-sm font-bold text-slate-800">{title}</h3>
    </div>
  );
}

function DialogFooter({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex justify-end gap-2 mt-5 pt-4 border-t border-slate-100">
      {children}
    </div>
  );
}

function FField({
  label,
  required,
  error,
  children,
  span,
}: {
  label: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
  span?: 2;
}) {
  return (
    <div className={span === 2 ? "col-span-2" : ""}>
      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
        {label}
        {required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
      {error && <p className="text-[10px] text-red-500 mt-0.5">{error}</p>}
    </div>
  );
}

function FInput({
  value,
  onChange,
  placeholder,
  type = "text",
  hasError,
  readOnly,
  disabled,
}: {
  value: string;
  onChange?: (v: string) => void;
  placeholder?: string;
  type?: string;
  hasError?: boolean;
  readOnly?: boolean;
  disabled?: boolean;
}) {
  return (
    <input
      type={type}
      value={value ?? ""}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      readOnly={readOnly}
      disabled={disabled}
      className={`w-full px-3 py-1.5 text-xs text-slate-800 border rounded-lg transition
        focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400
        disabled:bg-slate-50 disabled:text-slate-400
        ${hasError ? "border-red-400 bg-red-50" : "border-slate-200 bg-white"}`}
    />
  );
}

function CompactFileInput({
  label,
  accept,
  file,
  onChange,
  required,
}: {
  label: string;
  accept: string;
  file: File | null;
  onChange: (f: File | null) => void;
  required?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div
      onClick={() => inputRef.current?.click()}
      className={`flex items-center justify-between cursor-pointer rounded-lg border px-3 py-2 transition
        ${file
          ? "border-emerald-300 bg-emerald-50"
          : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/30"
        }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => onChange(e.target.files?.[0] ?? null)}
      />
      <div className="flex items-center gap-2 min-w-0">
        {file ? (
          <svg className="w-3.5 h-3.5 shrink-0 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        ) : (
          <svg className="w-3.5 h-3.5 shrink-0 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
          </svg>
        )}
        <span className={`truncate text-xs ${file ? "text-emerald-700 font-medium" : "text-slate-500"}`}>
          {file ? file.name : `${label}${required ? " *" : " (optional)"}`}
        </span>
      </div>
      {file && (
        <button
          onClick={(e) => { e.stopPropagation(); onChange(null); }}
          className="ml-2 shrink-0 text-slate-400 hover:text-red-500 transition"
        >
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      )}
    </div>
  );
}

// --- Main Page ----------------------------------------------------------------

export default function StmtImportPage() {
  const { data: session } = useSession();

  // -- LOV ------------------------------------------------------------
  const { data: lovData, loading: lovLoading } = useLOV(["Group", "Doc Type"]);

  // -- Form State -----------------------------------------------------
  const finYears = useMemo(() => generateFinYears(), []);
  const [finYear, setFinYear] = useState("");
  const [group, setGroup] = useState("");
  const [client, setClient] = useState("");
  const [account, setAccount] = useState("");
  const [docType, setDocType] = useState("");
  const [stmtFrom, setStmtFrom] = useState("");
  const [stmtTo, setStmtTo] = useState("");
  const [totalDebit, setTotalDebit] = useState("");
  const [closingBal, setClosingBal] = useState("");
  const [opBal, setOpBal] = useState("");
  const [totalCredit, setTotalCredit] = useState("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [fileResetKey, setFileResetKey] = useState(0);

  // -- Dropdown Data --------------------------------------------------
  const [clients, setClients] = useState<Client[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);
  const [accountsLoading, setAccountsLoading] = useState(false);

  // -- Statement List -------------------------------------------------
  const [stmtList, setStmtList] = useState<StatementRow[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [showList, setShowList] = useState(false);

  // -- Inline Edit -----------------------------------------------------
  const [editingIdx, setEditingIdx] = useState<number>(-1);
  const [editOpBal, setEditOpBal] = useState("");
  const [editClBal, setEditClBal] = useState("");
  const [editDebitTotal, setEditDebitTotal] = useState("");
  const [editCreditTotal, setEditCreditTotal] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [selectedRowIdx, setSelectedRowIdx] = useState<number>(-1);
  const [rowXlUploading, setRowXlUploading] = useState(false);
  const rowXlRef = useRef<HTMLInputElement>(null);

  // -- Submission ------------------------------------------------------
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // -- Modals ---------------------------------------------------------
  const [showDupModal, setShowDupModal] = useState(false);
  const [dupMessage, setDupMessage] = useState("");
  const [showVerifyModal, setShowVerifyModal] = useState(false);

  // -- PDF Validation (extract-bank-statement) ------------------------
  const [extracting, setExtracting] = useState(false);
  const [showMismatchModal, setShowMismatchModal] = useState(false);
  const [apiExtractedData, setApiExtractedData] = useState<any>(null);
  const [mismatchRows, setMismatchRows] = useState<{ field: string; entered: string; pdf: string; mismatch: boolean }[]>([]);
  const [warningMode, setWarningMode] = useState(false);
  const [warningDescription, setWarningDescription] = useState("");

  // -- Toast ---------------------------------------------------------
  const [toast, setToast] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // -- Sort Order (stored in DB — indicates transaction order in the uploaded file)
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");

  // --- LOV options --------------------------------------------------
  const groupOptions = useMemo(
    () => (lovData["Group"] || []).map((g) => ({ label: g.label, value: g.value })),
    [lovData]
  );
  const docTypeOptions = useMemo(
    () => (lovData["Doc Type"] || []).map((d) => ({ label: d.label, value: d.value })),
    [lovData]
  );

  // --- Effects ------------------------------------------------------
  useEffect(() => {
    setFinYear(finYears[0]?.value ?? "");
  }, []);

  useEffect(() => {
    if (group) {
      fetchClients();
    } else {
      setClients([]);
      setClient("");
      setAccounts([]);
      setAccount("");
    }
  }, [group]);

  useEffect(() => {
    if (client && docType) {
      // Clear immediately (sync) so validation never sees a stale account
      setAccount("");
      setAccounts([]);
      fetchAccounts();
    } else {
      setAccounts([]);
      setAccount("");
    }
  }, [client, docType]);

  // Auto-populate stmt dates when fin year changes or is defaulted
  useEffect(() => {
    if (!finYear) return;
    const { from, to } = finYearToDates(finYear);
    setStmtFrom(from);
    setStmtTo(to);
  }, [finYear]);

  // --- Fetch Clients ------------------------------------------------
  const fetchClients = async () => {
    setClientsLoading(true);
    try {
      const data = await gql(
        `query Clients($group: Int!) {
          party_client_t(
            where: { group_id: { _eq: $group }, active_flag: { _eq: true }, is_register: { _eq: true } }
            order_by: { legal_name: asc }
          ) {
            client_id
            legal_name
          }
        }`,
        { group: parseInt(group) }
      );
      setClients(data?.party_client_t ?? []);
      setClient("");
      setAccounts([]);
      setAccount("");
    } catch (err) {
      console.error("fetchClients:", err);
    } finally {
      setClientsLoading(false);
    }
  };

  // --- Fetch Accounts -----------------------------------------------
  const fetchAccounts = async () => {
    if (!client || !docType) return;
    setAccountsLoading(true);
    try {
      const docTypeAddl = (lovData["Doc Type"] ?? []).find((d) => String(d.value) === docType)?.addl_value1 ?? null;

      const data = await gql(
        `query Accounts($clientId: Int!, $addlValue1: String) {
          fins_account_t(
            where: {
              client_id: { _eq: $clientId },
              active_flag: { _eq: true },
              lov_t: { addl_value1: { _eq: $addlValue1 } }
            }
            order_by: { account_id: asc }
          ) {
            account_id
            account_number
            ins_id
            stmt_pwd
            fin_ins_t { ins_short_name }
          }
        }`,
        { clientId: parseInt(client), addlValue1: docTypeAddl }
      );
      setAccounts(data.fins_account_t ?? []);
    } catch (err) {
      console.error("fetchAccounts:", err);
    } finally {
      setAccountsLoading(false);
    }
  };

  // --- Toast --------------------------------------------------------
  const showToast = useCallback((type: "success" | "error", message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4500);
  }, []);

  // --- File ? Base64 ------------------------------------------------
  const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        resolve(result.split(",")[1]);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  // --- Format date as DD/MM/YYYY for API comparison -----------------
  const fmtDMY = (iso: string): string => {
    if (!iso) return "";
    const d = new Date(iso);
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    return `${dd}/${mm}/${d.getFullYear()}`;
  };

  // --- Build mismatch rows from API response -------------------------
  const buildMismatchRows = useCallback(
    (apiData: any) => {
      const selAcct = accounts.find((a) => a.account_id.toString() === account);
      const enteredAcct = (selAcct?.account_number ?? "").trim().toLowerCase();
      const apiAcct = (apiData?.account_no ?? "").trim().toLowerCase();
      const enteredFrom = fmtDMY(stmtFrom);
      const enteredTo = fmtDMY(stmtTo);
      const enteredOp = opBal !== "" ? Number(opBal) : null;
      const enteredCl = closingBal !== "" ? Number(closingBal) : null;
      const apiOp = apiData?.opening_balance !== "NA" ? Number(apiData?.opening_balance) : null;
      const apiCl = apiData?.closing_balance !== "NA" ? Number(apiData?.closing_balance) : null;

      return [
        {
          field: "Account No",
          entered: selAcct?.account_number ?? "—",
          pdf: apiData?.account_no ?? "NA",
          mismatch: !!apiData?.account_no && enteredAcct !== apiAcct,
        },
        {
          field: "Statement From",
          entered: enteredFrom || "—",
          pdf: apiData?.statement_from ?? "NA",
          mismatch: apiData?.statement_from !== "NA" && enteredFrom !== apiData?.statement_from,
        },
        {
          field: "Statement To",
          entered: enteredTo || "—",
          pdf: apiData?.statement_to ?? "NA",
          mismatch: apiData?.statement_to !== "NA" && enteredTo !== apiData?.statement_to,
        },
        {
          field: "Opening Balance",
          entered: opBal !== "" ? opBal : "—",
          pdf: apiData?.opening_balance ?? "NA",
          mismatch: apiData?.opening_balance !== "NA" && enteredOp !== apiOp,
        },
        {
          field: "Closing Balance",
          entered: closingBal !== "" ? closingBal : "—",
          pdf: apiData?.closing_balance ?? "NA",
          mismatch: apiData?.closing_balance !== "NA" && enteredCl !== apiCl,
        },
      ];
    },
    [accounts, account, stmtFrom, stmtTo, opBal, closingBal]
  );

  // --- Reset --------------------------------------------------------
  const handleReset = () => {
    setFinYear(finYears[0]?.value ?? "");
    setGroup("");
    setClient("");
    setAccount("");
    setDocType("");
    // stmtFrom / stmtTo are auto-filled by the finYear useEffect
    setTotalDebit("");
    setClosingBal("");
    setOpBal("");
    setTotalCredit("");
    setPdfFile(null);
    setExcelFile(null);
    setFileResetKey((k) => k + 1);
    setSortOrder("asc");
    setFormError(null);
    setClients([]);
    setAccounts([]);
    setStmtList([]);
    setShowList(false);
    setSelectedRowIdx(-1);
    setEditingIdx(-1);
    setWarningMode(false);
    setWarningDescription("");
    setApiExtractedData(null);
    setMismatchRows([]);
  };

  // --- Validation ---------------------------------------------------
  const validateForm = (): string[] => {
    const missing: string[] = [];
    if (!finYear) missing.push("Financial Year");
    if (!group) missing.push("Group");
    if (!client) missing.push("Client");
    if (!account) missing.push("Account");
    if (!docType) missing.push("Document Type");
    if (!stmtFrom) missing.push("Statement From");
    if (!stmtTo) missing.push("Statement To");
    if (opBal === "") missing.push("Opening Balance");
    if (closingBal === "") missing.push("Closing Balance");
    if (!pdfFile) missing.push("PDF File");
    // Total Debit, Total Credit, and Excel File are optional
    return missing;
  };

  // --- Step 1: Submit click ? validate & optionally extract PDF data -
  const handleSubmitClick = async () => {
    const missing = validateForm();
    if (missing.length > 0) {
      setFormError(`Please fill required fields: ${missing.join(", ")}`);
      return;
    }
    setFormError(null);

    // If PDF present, extract and compare with entered values
    if (pdfFile) {
      setExtracting(true);
      try {
        const selAcct = accounts.find((a) => a.account_id.toString() === account);
        const password = selAcct?.stmt_pwd ?? "";
        const extractFd = new FormData();
        extractFd.append("file", pdfFile);
        if (password) extractFd.append("password", password);
        const extractRes = await fetch("/api/finance/extract-bank-statement", { method: "POST", body: extractFd });
        const extractBody: any = await extractRes.text().then(async (t) => JSON.parse(await decrypt(t))).catch(() => null);
        if (!extractRes.ok) {
          console.warn("PDF extraction HTTP error:", extractRes.status, extractBody);
          showToast("error", `PDF extraction failed (${extractRes.status}): ${extractBody?.error ?? extractBody?.detail ?? "Unknown error"}`);
        }
        const apiData = extractRes.ok ? extractBody : null;

        if (apiData) {
          setApiExtractedData(apiData);
          const rows = buildMismatchRows(apiData);
          const hasMismatch = rows.some((r) => r.mismatch);

          if (hasMismatch) {
            setMismatchRows(rows);
            setShowMismatchModal(true);
            return; // wait for user decision
          }
        }
      } catch (err) {
        // If extraction/comparison fails, proceed without blocking
        console.warn("PDF extraction check failed:", err);
        showToast("error", `PDF extraction error: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setExtracting(false);
      }
    }

    proceedToConfirm();
  };

  // --- Internal: show dup confirm modal -----------------------------
  const proceedToConfirm = () => {
    const acct = accounts.find((a) => a.account_id.toString() === account);
    const acctLabel = acct
      ? `${acct.fin_ins_t?.ins_short_name} – ${acct.account_number}`
      : account;
    setDupMessage(
      `You are about to upload a statement for Account: ${acctLabel}\nPeriod: ${stmtFrom} to ${stmtTo} (${finYear})\n\nPlease verify this is correct before proceeding.`
    );
    setShowDupModal(true);
  };

  // --- Mismatch modal: user chose to proceed anyway -----------------
  const handleMismatchProceed = () => {
    const desc = mismatchRows
      .filter((r) => r.mismatch)
      .map((r) => `${r.field}: entered="${r.entered}" pdf="${r.pdf}"`)
      .join(" | ");
    setWarningMode(true);
    setWarningDescription(`PDF data mismatch accepted by user. ${desc}`);
    setShowMismatchModal(false);
    proceedToConfirm();
  };

  // --- Step 2: Dup modal ? Yes ? show account verification modal ----
  const handleDupYes = () => {
    setShowDupModal(false);
    setShowVerifyModal(true);
  };

  // --- Step 3: Final confirm ? full upload pipeline ------------------
  const handleFinalConfirm = async () => {
    setShowVerifyModal(false);
    setSubmitting(true);
    setFormError(null);

    try {
      const currentUserId = (session?.user as any)?.userId ?? null;
      let pdfHash: string | null = null;
      let xlHash: string | null = null;

      // -- 1. PDF hash check (duplicate PDF detection) --------------
      if (pdfFile) {
        try {
          const pdfFd = new FormData();
          pdfFd.append("file", pdfFile);
          const pdfCheckRes = await fetch("/api/finance/check-pdf-upload-statement", { method: "POST", body: pdfFd });
          const checkResult: any = pdfCheckRes.ok ? await pdfCheckRes.text().then(async (t) => JSON.parse(await decrypt(t))).catch(() => null) : null;

          if (checkResult?.status === false) {
            const docId = checkResult?.statements?.[0]?.doc_id;
            if (docId) {
              const dupData = await gql(
                `query DupPdf($doc_id: uuid!) {
                  file_file_upload_t_by_pk(doc_id: $doc_id) {
                    client_t { legal_name }
                    account_t { account_number }
                  }
                }`,
                { doc_id: docId }
              );
              const clientName = dupData?.file_file_upload_t_by_pk?.client_t?.legal_name ?? "Unknown Client";
              const acctNo = dupData?.file_file_upload_t_by_pk?.account_t?.account_number ?? "Unknown Account";
              throw new Error(
                `PDF already uploaded for client "${clientName}", account ${acctNo}. Please check Doc ID: ${docId}`
              );
            }
            throw new Error("This PDF file has already been uploaded (duplicate detected).");
          }

          pdfHash = checkResult?.sha256_hash ?? null;
        } catch (err) {
          if ((err as Error).message?.includes("already uploaded") || (err as Error).message?.includes("duplicate")) {
            throw err; // re-throw duplicate errors
          }
          console.warn("PDF hash check failed:", err); // non-blocking for other errors
        }
      }

      // -- 2. Excel hash check (mandatory — also serves as duplicate guard) -----
      if (excelFile) {
        const xlFd = new FormData();
        xlFd.append("file", excelFile);
        const xlCheckRes = await fetch("/api/finance/check-excel-upload-statement", { method: "POST", body: xlFd });
        if (!xlCheckRes.ok) throw new Error("Excel hash check failed. Please try again.");
        const xlCheckResult: any = await xlCheckRes.text().then(async (t) => JSON.parse(await decrypt(t))).catch(() => null);
        if (!xlCheckResult) throw new Error("Excel hash check returned an invalid response. Please try again.");

        if (xlCheckResult?.status === false) {
          const docId = xlCheckResult?.statements?.[0]?.doc_id;
          if (docId) {
            const dupData = await gql(
              `query DupXl($doc_id: uuid!) {
                file_file_upload_t_by_pk(doc_id: $doc_id) {
                  client_t { legal_name }
                  account_t { account_number }
                }
              }`,
              { doc_id: docId }
            );
            const clientName = dupData?.file_file_upload_t_by_pk?.client_t?.legal_name ?? "Unknown Client";
            const acctNo = dupData?.file_file_upload_t_by_pk?.account_t?.account_number ?? "Unknown Account";
            throw new Error(
              `Excel already uploaded for client "${clientName}", account ${acctNo}. Please check Doc ID: ${docId}`
            );
          }
          throw new Error("This Excel file has already been uploaded (duplicate detected).");
        }

        xlHash = xlCheckResult?.sha256_hash ?? null;
        if (!xlHash) throw new Error("Excel hash could not be computed. Please try again.");
      }

      // -- 3. Duplicate statement check (same or overlapping period) -
      const stmtFrmDate = stmtFrom;
      const stmtToDate = stmtTo;

      // Case 1: exact match
      const case1Data = await gql(
        `query DupCase1($clientId: Int!, $accountId: Int!, $docTypeId: Int!, $stmtFrm: date!, $stmtTo: date!) {
          file_file_upload_t(where: {_and: [
            {client_id: {_eq: $clientId}},
            {account_id: {_eq: $accountId}},
            {document_typ_id: {_eq: $docTypeId}},
            {stmt_frm: {_eq: $stmtFrm}},
            {stmt_to: {_eq: $stmtTo}}
          ]}) {
            doc_id
            stmt_frm
            stmt_to
            client_t { legal_name }
            account_t { account_number fin_ins_t { ins_short_name } }
          }
        }`,
        {
          clientId: parseInt(client),
          accountId: parseInt(account),
          docTypeId: parseInt(docType),
          stmtFrm: stmtFrmDate,
          stmtTo: stmtToDate,
        }
      );
      const case1Row = case1Data?.file_file_upload_t?.[0];
      if (case1Row) {
        const g = groupOptions.find((o) => o.value.toString() === group)?.label ?? "—";
        const c = case1Row.client_t?.legal_name ?? "—";
        const b = case1Row.account_t?.fin_ins_t?.ins_short_name ?? "—";
        const a = case1Row.account_t?.account_number ?? "—";
        const p = `${formatDate(case1Row.stmt_frm)} to ${formatDate(case1Row.stmt_to)}`;
        throw new Error(
          `A statement for the same account and period already exists.\nGroup: ${g}\nClient: ${c}\nBank: ${b}\nAccount: ${a}\nPeriod: ${p}`
        );
      }

      // Case 2: overlapping range
      const case2Data = await gql(
        `query DupCase2($clientId: Int!, $accountId: Int!, $docTypeId: Int!, $stmtFrm: date!, $stmtTo: date!) {
          file_file_upload_t(where: {_and: [
            {client_id: {_eq: $clientId}},
            {account_id: {_eq: $accountId}},
            {document_typ_id: {_eq: $docTypeId}},
            {_or: [
              {_and: [{stmt_frm: {_lte: $stmtFrm}}, {stmt_to: {_gte: $stmtFrm}}]},
              {_and: [{stmt_frm: {_lte: $stmtTo}}, {stmt_to: {_gte: $stmtTo}}]}
            ]}
          ]}) {
            doc_id
            stmt_frm
            stmt_to
            client_t { legal_name }
            account_t { account_number fin_ins_t { ins_short_name } }
          }
        }`,
        {
          clientId: parseInt(client),
          accountId: parseInt(account),
          docTypeId: parseInt(docType),
          stmtFrm: stmtFrmDate,
          stmtTo: stmtToDate,
        }
      );
      const case2Row = case2Data?.file_file_upload_t?.[0];
      if (case2Row) {
        const g = groupOptions.find((o) => o.value.toString() === group)?.label ?? "—";
        const c = case2Row.client_t?.legal_name ?? "—";
        const b = case2Row.account_t?.fin_ins_t?.ins_short_name ?? "—";
        const a = case2Row.account_t?.account_number ?? "—";
        const p = `${formatDate(case2Row.stmt_frm)} to ${formatDate(case2Row.stmt_to)}`;
        throw new Error(
          `The selected period overlaps with an existing statement.\nGroup: ${g}\nClient: ${c}\nBank: ${b}\nAccount: ${a}\nPeriod: ${p}`
        );
      }

      // -- 4. Upload PDF --------------------------------------------
      // Resolve account number (needed for filename) before uploads
      const selAcct = accounts.find((a) => a.account_id.toString() === account);
      const cleanAcct = (selAcct?.account_number ?? "").replace(/\D/g, "");
      const timestamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "");
      const fromStr = stmtFrom.replace(/-/g, "");  // YYYYMMDD
      const toStr   = stmtTo.replace(/-/g, "");
      const folderPath = `${group}/${client}/${docType}`;

      let pdfPath = "";
      if (pdfFile) {
        const ext = pdfFile.name.split(".").pop() ?? "pdf";
        const fileName = `${cleanAcct}-${fromStr}to${toStr}-${timestamp}.${ext}`;
        const fd = new FormData();
        fd.append("file", pdfFile);
        fd.append("bucket", "bank-statements");
        fd.append("filePath", folderPath);
        fd.append("fileName", fileName);
        const r = await fetch("/api/files/upload", { method: "POST", body: fd });
        const d = JSON.parse(await decrypt(await r.text()));
        if (!d.success) throw new Error("PDF upload failed: " + (d.error ?? ""));
        pdfPath = d.filePath ? `${d.filePath}/${d.fileName}` : d.fileName;
      }

      // -- 5. Upload Excel ------------------------------------------
      let xlPath = "";
      if (excelFile) {
        const ext = excelFile.name.split(".").pop() ?? "xlsx";
        const fileName = `${cleanAcct}-${fromStr}to${toStr}-${timestamp}.${ext}`;
        const fd = new FormData();
        fd.append("file", excelFile);
        fd.append("bucket", "bank-statements");
        fd.append("filePath", folderPath);
        fd.append("fileName", fileName);
        const r = await fetch("/api/files/upload", { method: "POST", body: fd });
        const d = JSON.parse(await decrypt(await r.text()));
        if (!d.success) throw new Error("Excel upload failed: " + (d.error ?? ""));
        xlPath = d.filePath ? `${d.filePath}/${d.fileName}` : d.fileName;
      }

      // -- 6. Insert DB record --------------------------------------
      const insertResult = await gql(
        `mutation InsertStmt($objects: [file_file_upload_t_insert_input!]!) {
          insert_file_file_upload_t(objects: $objects) {
            returning { doc_id }
          }
        }`,
        {
          objects: [{
            fin_year: finYear,
            client_id: parseInt(client),
            account_id: parseInt(account),
            ins_id: selAcct?.ins_id ?? null,
            document_typ_id: parseInt(docType),
            stmt_frm: stmtFrom,
            stmt_to: stmtTo,
            op_bal: opBal ? parseFloat(opBal) : null,
            debit_total: totalDebit ? parseFloat(totalDebit) : null,
            credit_total: totalCredit ? parseFloat(totalCredit) : null,
            cl_bal: closingBal ? parseFloat(closingBal) : null,
            input_pdf_path: pdfPath,
            input_xl_path: xlPath || null,
            input_bucket: "bank-statements",
            sort_order: sortOrder,
            pdf_hash: pdfHash || null,
            xl_hash: xlHash || null,
            created_by: currentUserId,
            last_updated_by: currentUserId,
          }],
        }
      );

      const docId = insertResult?.insert_file_file_upload_t?.returning?.[0]?.doc_id;

      // -- 7. Insert warning log if user ignored mismatch -----------
      if (warningMode && docId) {
        await gql(
          `mutation InsertWarningLog($objects: [sysadmin_warninglog_insert_input!] = {}) {
            insert_sysadmin_warninglog(objects: $objects) {
              returning { log_id }
            }
          }`,
          {
            objects: [{
              ref_table: "file_upload_t",
              collide_id: docId,
              description: warningDescription,
              created_by: currentUserId,
              approve_flag: false,
            }],
          }
        );
      }

      showToast("success", `Statement uploaded successfully! ${docId ? `Doc ID: ${docId}` : ""}`);
      handleReset();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Upload failed";
      showToast("error", msg);
      setFormError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  // --- View Uploaded Statements (GraphQL — direct DB read) ----------------
  const handleViewStatements = async () => {
    // Fin Year and Group are mandatory for search
    if (!finYear || !group) {
      showToast("error", "Please select Financial Year and Group before searching.");
      return;
    }

    setListLoading(true);
    setShowList(false);
    try {
      // Build dynamic _and conditions
      const andConditions: string[] = [
        `{ fin_year: { _eq: $finYear } }`,
        `{ ${GQL.clientRel}: { group_id: { _eq: $groupId } } }`,
      ];
      if (client) andConditions.push(`{ client_id: { _eq: $clientId } }`);
      if (account) andConditions.push(`{ account_id: { _eq: $accountId } }`);
      if (docType) andConditions.push(`{ document_typ_id: { _eq: $docTypeId } }`);
      if (stmtFrom) andConditions.push(`{ stmt_frm: { _gte: $stmtFrom } }`);
      if (stmtTo) andConditions.push(`{ stmt_to: { _lte: $stmtTo } }`);

      const query = `
        query StmtList($finYear: String!, $groupId: Int!, $clientId: Int, $accountId: Int, $docTypeId: Int, $stmtFrom: date, $stmtTo: date) {
          ${GQL.stmtTable}(
            where: { _and: [${andConditions.join(", ")}] }
            order_by: { stmt_frm: asc }
          ) {
            doc_id
            stmt_frm
            stmt_to
            pdf_processed
            approved_flag
            op_bal
            cl_bal
            credit_total
            debit_total
            input_pdf_path
            input_xl_path
            client_id
            document_typ_id
            loaded_to_interface
            ${GQL.acctRel} {
              account_number
              fin_ins_t { ins_short_name }
            }
            ${GQL.clientRel} {
              computax_code
              legal_name
              trade_name
              group_id
            }
            ${GQL.lovRel} { value }
          }
        }
      `;

      const data = await gql(query, {
        finYear,
        groupId: parseInt(group),
        clientId: client ? parseInt(client) : undefined,
        accountId: account ? parseInt(account) : undefined,
        docTypeId: docType ? parseInt(docType) : undefined,
        stmtFrom: stmtFrom || undefined,
        stmtTo: stmtTo || undefined,
      });

      const raw: any[] = data?.[GQL.stmtTable] ?? [];

      const rows: StatementRow[] = raw.map((r) => ({
        doc_id: r.doc_id,
        computax_code: r[GQL.clientRel]?.computax_code ?? "",
        legal_name: r[GQL.clientRel]?.legal_name ?? "",
        client_name: r[GQL.clientRel]?.trade_name ?? r[GQL.clientRel]?.legal_name ?? "",
        institution: r[GQL.acctRel]?.fin_ins_t?.ins_short_name ?? "",
        account_number: r[GQL.acctRel]?.account_number ?? "",
        document_type: r[GQL.lovRel]?.value ?? "",
        stmt_frm: r.stmt_frm,
        stmt_to: r.stmt_to,
        processed: !!r.loaded_to_interface,
        approved_flag: !!r.approved_flag,
        op_bal: r.op_bal,
        cl_bal: r.cl_bal,
        credit_total: r.credit_total ?? null,
        debit_total: r.debit_total ?? null,
        input_pdf_path: r.input_pdf_path ?? "",
        input_xl_path: r.input_xl_path ?? "",
        client_id: r.client_id,
        group_id: r[GQL.clientRel]?.group_id ?? 0,
        document_typ_id: r.document_typ_id ?? 0,
      }));

      setStmtList(rows);
      setShowList(true);
      setSelectedRowIdx(-1);
      setEditingIdx(-1);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to fetch statements";
      showToast("error", msg);
    } finally {
      setListLoading(false);
    }
  };

  // --- Inline Edit --------------------------------------------------
  const startEdit = (idx: number) => {
    const row = stmtList[idx];
    setEditingIdx(idx);
    setEditOpBal(row.op_bal?.toString() ?? "");
    setEditClBal(row.cl_bal?.toString() ?? "");
    setEditDebitTotal(row.debit_total?.toString() ?? "");
    setEditCreditTotal(row.credit_total?.toString() ?? "");
  };

  const discardEdit = () => {
    setEditingIdx(-1);
    setEditOpBal("");
    setEditClBal("");
    setEditDebitTotal("");
    setEditCreditTotal("");
  };

  const saveEdit = async (idx: number) => {
    const row = stmtList[idx];
    const currentUserId = (session?.user as any)?.userId ?? null;
    setEditSaving(true);
    try {
      await gql(
        `mutation UpdateStmtBal($doc_id: uuid!, $_set: file_file_upload_t_set_input!) {
          update_file_file_upload_t_by_pk(pk_columns: {doc_id: $doc_id}, _set: $_set) {
            doc_id
          }
        }`,
        {
          doc_id: row.doc_id,
          _set: {
            op_bal: editOpBal ? parseFloat(editOpBal) : null,
            cl_bal: editClBal ? parseFloat(editClBal) : null,
            debit_total: editDebitTotal ? parseFloat(editDebitTotal) : null,
            credit_total: editCreditTotal ? parseFloat(editCreditTotal) : null,
            last_updated_by:   currentUserId,
            last_updated_date: nowTimestamp(),
          },
        }
      );
      const updated = stmtList.map((r, i) =>
        i === idx
          ? {
              ...r,
              op_bal: editOpBal ? parseFloat(editOpBal) : null,
              cl_bal: editClBal ? parseFloat(editClBal) : null,
              debit_total: editDebitTotal ? parseFloat(editDebitTotal) : null,
              credit_total: editCreditTotal ? parseFloat(editCreditTotal) : null,
            }
          : r
      );
      setStmtList(updated);
      showToast("success", "Balances updated");
      setEditingIdx(-1);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Save failed");
    } finally {
      setEditSaving(false);
    }
  };

  // --- Row Excel Re-upload ------------------------------------------
  const handleRowXlUpload = async (idx: number, file: File) => {
    const row = stmtList[idx];
    const currentUserId = (session?.user as any)?.userId ?? null;
    setRowXlUploading(true);
    try {
      console.log("[handleRowXlUpload] START — doc_id:", row.doc_id, "file:", file.name, "size:", file.size);

      // 1. Compute xl_hash via the same check endpoint used on initial upload
      let xlHash: string | null = null;
      try {
        console.log("[handleRowXlUpload] Step 1: hash check");
        const xlFd = new FormData();
        xlFd.append("file", file);
        const xlCheckRes = await fetch("/api/finance/check-excel-upload-statement", { method: "POST", body: xlFd });
        console.log("[handleRowXlUpload] hash check HTTP status:", xlCheckRes.status);
        const xlCheckResult: any = xlCheckRes.ok
          ? await xlCheckRes.text().then(async (t) => JSON.parse(await decrypt(t))).catch(() => null)
          : null;
        console.log("[handleRowXlUpload] hash check result:", xlCheckResult);

        if (xlCheckResult?.status === false) {
          const dupDocId = xlCheckResult?.statements?.[0]?.doc_id;
          // Allow if the duplicate is the same document (re-uploading same file to same record)
          if (!dupDocId || dupDocId !== row.doc_id) {
            if (dupDocId) {
              const dupData = await gql(
                `query DupXl($doc_id: uuid!) {
                  file_file_upload_t_by_pk(doc_id: $doc_id) {
                    client_t { legal_name }
                    account_t { account_number }
                  }
                }`,
                { doc_id: dupDocId }
              );
              const clientName = dupData?.file_file_upload_t_by_pk?.client_t?.legal_name ?? "Unknown Client";
              const acctNo = dupData?.file_file_upload_t_by_pk?.account_t?.account_number ?? "Unknown Account";
              throw new Error(`Excel already uploaded for client "${clientName}", account ${acctNo}. Please check Doc ID: ${dupDocId}`);
            }
            throw new Error("This Excel file has already been uploaded (duplicate detected).");
          }
        }

        xlHash = xlCheckResult?.sha256_hash ?? null;
        console.log("[handleRowXlUpload] xl_hash:", xlHash);
      } catch (err) {
        if ((err as Error).message?.includes("already uploaded") || (err as Error).message?.includes("duplicate")) {
          throw err;
        }
        console.warn("[handleRowXlUpload] hash check failed (non-blocking):", err);
      }

      // 2. Upload file to storage
      console.log("[handleRowXlUpload] Step 2: S3 upload");
      const fd = new FormData();
      fd.append("file", file);
      fd.append("bucket", "bank-statements");
      const reuploadExt         = file.name.split(".").pop() ?? "xlsx";
      const reuploadTs          = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "");
      const reuploadCleanAcct   = (row.account_number ?? "").replace(/\D/g, "");
      const reuploadFrom        = (row.stmt_frm ?? "").replace(/-/g, "");
      const reuploadTo          = (row.stmt_to   ?? "").replace(/-/g, "");
      const reuploadFileName    = `${reuploadCleanAcct}-${reuploadFrom}to${reuploadTo}-${reuploadTs}.${reuploadExt}`;
      // Derive folder from existing pdf or xl path: first 3 segments = group/client/docType
      const reuploadFolder = (row.input_pdf_path || row.input_xl_path)
        ? (row.input_pdf_path || row.input_xl_path).split("/").slice(0, 3).join("/")
        : `${row.group_id}/${row.client_id}/${row.document_typ_id}`;
      console.log("[handleRowXlUpload] folder:", reuploadFolder, "fileName:", reuploadFileName);
      fd.append("filePath", reuploadFolder);
      fd.append("fileName", reuploadFileName);
      const r = await fetch("/api/files/upload", { method: "POST", body: fd });
      console.log("[handleRowXlUpload] S3 upload HTTP status:", r.status);
      const d = JSON.parse(await decrypt(await r.text()));
      console.log("[handleRowXlUpload] S3 upload result:", d);
      if (!d.success) throw new Error("Excel upload failed: " + (d.error ?? ""));
      const xlPath = d.filePath ? `${d.filePath}/${d.fileName}` : d.fileName;
      console.log("[handleRowXlUpload] xlPath:", xlPath);

      // 3. Call backend function fins.fin_xl_mgt (mirrors Appsmith call_fn pattern)
      console.log("[handleRowXlUpload] Step 3: fins.fin_xl_mgt — payload:", { user_id: currentUserId, doc_id: row.doc_id, xlPath, xlHash });
      const result = await gql(MUTATION_CALL_FN, {
        object: {
          user_id: currentUserId,
          obj_name: "fins.fin_xl_mgt",
          request: {
            set: {
              input_xl_path:       xlPath,
              xl_hash:             xlHash,
              loaded_to_interface: false,
              processed_count:     0,
              doc_id:              row.doc_id,
            },
          },
        },
      });

      console.log("[handleRowXlUpload] fins.fin_xl_mgt result:", JSON.stringify(result));
      const res = result?.action?.returning?.[0]?.response;
      if (!res || res.status !== "success") {
        throw new Error(res?.message || "Upload Excel Failed");
      }

      setStmtList((prev) =>
        prev.map((r, i) =>
          i === idx
            ? { ...r, input_xl_path: xlPath, xl_hash: xlHash, loaded_to_interface: false, processed_count: 0 }
            : r
        )
      );
      showToast("success", "Excel file updated");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Excel upload failed");
    } finally {
      setRowXlUploading(false);
    }
  };

  // --- View File (PDF / Excel) --------------------------------------
  const viewFile = (path: string) => {
    if (!path) return;
    const url = `/api/files/download?key=${encodeURIComponent(path)}&bucket=bank-statements`;
    window.open(url, "_blank");
  };

  const selectedRow = selectedRowIdx >= 0 ? stmtList[selectedRowIdx] : null;

  // -- Maximize results panel ----------------------------------------
  const [resultsMaximized, setResultsMaximized] = useState(false);



  // -----------------------------------------------------------------
  // Render
  // -----------------------------------------------------------------
  return (
    <div className="h-full bg-slate-100 flex flex-col">

      {/* -- Toast ---------------------------------------------------- */}
      {toast && (
        <div
          className={`fixed right-5 top-5 z-[200] flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-lg transition-all ${
            toast.type === "success" ? "bg-emerald-600" : "bg-red-600"
          }`}
        >
          {toast.type === "success" ? (
            <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          ) : (
            <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01" />
            </svg>
          )}
          {toast.message}
        </div>
      )}

      {/* -- Header --------------------------------------------------- */}
      <PageHeader category="Finance" title="Bank Statement Import" />

      {/* -- Main ----------------------------------------------------- */}
      <main className="flex-1 overflow-hidden p-4">
        <div className="h-full flex gap-4 items-stretch">

          {/* -- LEFT PANEL: Upload Form -------------------------------- */}
          <div className={`w-[620px] shrink-0 flex flex-col gap-3 h-full overflow-y-auto${resultsMaximized ? " hidden" : ""}`}>

            {/* Upload Statement Card */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-visible">
              {/* Card Header */}
              <div className="px-5 py-3 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600 uppercase tracking-wide">Upload Statement</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleViewStatements}
                    disabled={listLoading}
                    className="flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 disabled:opacity-60 transition min-w-[80px] justify-center"
                  >
                    {listLoading ? (
                      <>
                        <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-indigo-600" />
                        <span>Search</span>
                      </>
                    ) : (
                      <>
                        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11A6 6 0 105 11a6 6 0 0012 0z" />
                        </svg>
                        <span>Search</span>
                      </>
                    )}
                  </button>
                  <span className="text-slate-200">|</span>
                  <button
                    onClick={handleReset}
                    className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-slate-600 transition"
                  >
                    <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                    </svg>
                    Reset
                  </button>
                </div>
              </div>

              <div className="p-4 space-y-3">

                {/* Row 1: Fin Year (1 col) + Group (2 cols) */}
                <div className="grid grid-cols-3 gap-3">
                  <FField label="Financial Year" required>
                    <SearchSelect value={finYear} options={finYears} onChange={setFinYear} placeholder="Select year..." />
                  </FField>
                  <div className="col-span-2">
                    <FField label="Group" required>
                      <SearchSelect value={group} options={groupOptions} onChange={setGroup} loading={lovLoading} placeholder="Select group..." />
                    </FField>
                  </div>
                </div>

                {/* Row 2: Client (full width) */}
                <FField label="Client" required>
                  <SearchSelect
                    value={client}
                    options={clients.map((c) => ({ label: c.legal_name, value: c.client_id }))}
                    onChange={setClient}
                    loading={clientsLoading}
                    disabled={!group}
                    placeholder={!group ? "Select group first" : "Select client..."}
                  />
                </FField>

                {/* Row 3: Doc Type (1 col) + Account (2 cols) */}
                <div className="grid grid-cols-3 gap-3">
                  <FField label="Document Type" required>
                    <SearchSelect value={docType} options={docTypeOptions} onChange={setDocType} loading={lovLoading} placeholder="Select type..." />
                  </FField>
                  <div className="col-span-2">
                    <FField label="Account" required>
                      <SearchSelect
                        value={account}
                        options={accounts.map((a) => ({
                          label: `${a.fin_ins_t?.ins_short_name ?? "—"} – ${a.account_number}`,
                          value: a.account_id,
                        }))}
                        onChange={setAccount}
                        loading={accountsLoading}
                        disabled={!client || accountsLoading}
                        placeholder={!client ? "Select client first" : "Select account..."}
                      />
                    </FField>
                  </div>
                </div>

                {/* Row 4: Stmt From + Stmt To + Sort Order */}
                <div className="grid grid-cols-3 gap-3">
                  <FField label="Statement From" required>
                    <FInput value={stmtFrom} onChange={setStmtFrom} type="date" />
                  </FField>
                  <FField label="Statement To" required>
                    <FInput value={stmtTo} onChange={setStmtTo} type="date" />
                  </FField>
                  <FField label="Sort Order" required>
                    <SearchSelect
                      value={sortOrder}
                      options={[
                        { label: "Asc (oldest first)", value: "asc" },
                        { label: "Desc (newest first)", value: "desc" },
                      ]}
                      onChange={(v) => setSortOrder(v as "asc" | "desc")}
                    />
                  </FField>
                </div>

                {/* Row 5: Op Bal + Total Debit + Total Credit + Closing Bal */}
                <div className="grid grid-cols-4 gap-3">
                  <FField label="Op Bal (₹)" required>
                    <FInput value={opBal} onChange={setOpBal} type="number" placeholder="0.00" />
                  </FField>
                  <FField label="Total Dr (₹)">
                    <FInput value={totalDebit} onChange={setTotalDebit} type="number" placeholder="0.00" />
                  </FField>
                  <FField label="Total Cr (₹)">
                    <FInput value={totalCredit} onChange={setTotalCredit} type="number" placeholder="0.00" />
                  </FField>
                  <FField label="Cl Bal (₹)" required>
                    <FInput value={closingBal} onChange={setClosingBal} type="number" placeholder="0.00" />
                  </FField>
                </div>

                {/* Row 6: Files */}
                <div className="grid grid-cols-2 gap-2">
                  <CompactFileInput key={`pdf-${fileResetKey}`} label="PDF Statement" accept=".pdf,.PDF" file={pdfFile} onChange={setPdfFile} required />
                  <CompactFileInput key={`xl-${fileResetKey}`} label="Excel Statement" accept=".csv,.xlsx,.CSV,.XLSX" file={excelFile} onChange={setExcelFile} />
                </div>

                {/* Form Error */}
                {formError && (
                  <div className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                    <svg className="mt-0.5 h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                      <circle cx="12" cy="12" r="10" />
                      <path strokeLinecap="round" d="M12 8v4m0 4h.01" />
                    </svg>
                    {formError}
                  </div>
                )}

                {/* Submit */}
                <button
                  onClick={handleSubmitClick}
                  disabled={submitting || extracting}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-bold text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 disabled:cursor-not-allowed transition"
                >
                  {submitting ? (
                    <>
                      <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white" />
                      UpLoading...
                    </>
                  ) : extracting ? (
                    <>
                      <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white" />
                      Validating PDF...
                    </>
                  ) : (
                    <>
                      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                      </svg>
                      Submit Statement
                    </>
                  )}
                </button>
              </div>
            </div>

          </div>

          {/* -- RIGHT PANEL: Statement List ---------------------------- */}
          <div className="flex-1 min-w-0 overflow-y-auto">
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">

              {/* Card Header */}
              <div className="px-5 py-3 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-slate-600 uppercase tracking-wide">Uploaded Statements</span>
                  {showList && (
                    <Badge color="indigo" text={`${stmtList.length} record${stmtList.length !== 1 ? "s" : ""}`} />
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {/* Row action buttons when a row is selected */}
                  {selectedRow && (
                    <>
                      {selectedRow.input_pdf_path && (
                        <button
                          onClick={() => viewFile(selectedRow.input_pdf_path)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 transition"
                        >
                          <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                          </svg>
                          PDF
                        </button>
                      )}
                      {selectedRow.input_xl_path && (
                        <button
                          onClick={() => viewFile(selectedRow.input_xl_path)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 transition"
                        >
                          <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                          </svg>
                          Excel
                        </button>
                      )}
                      {!selectedRow.approved_flag && !selectedRow.input_xl_path && (
                        <label
                          className={`flex cursor-pointer items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition ${
                            rowXlUploading ? "opacity-60 cursor-not-allowed" : ""
                          }`}
                        >
                          {rowXlUploading ? (
                          <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-indigo-600" />
                          ) : (
                            <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                            </svg>
                          )}
                          Upload Excel
                          <input
                            type="file"
                            accept=".csv,.xlsx,.CSV,.XLSX"
                            className="hidden"
                            disabled={rowXlUploading}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleRowXlUpload(selectedRowIdx, f);
                            }}
                          />
                        </label>
                      )}
                    </>
                  )}

                  {/* Maximize / Restore button */}
                  <button
                    onClick={() => setResultsMaximized((v) => !v)}
                    title={resultsMaximized ? "Restore" : "Maximize"}
                    className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-slate-700 transition"
                  >
                    {resultsMaximized ? (
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 9L4 4m0 0v5m0-5h5M15 9l5-5m0 0v5m0-5h-5M9 15l-5 5m0 0v-5m0 5h5M15 15l5 5m0 0v-5m0 5h-5" />
                      </svg>
                    ) : (
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4 8V4m0 0h4M4 4l5 5M20 8V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5M20 16v4m0 0h-4m4 0l-5-5" />
                      </svg>
                    )}
                    {resultsMaximized ? "Restore" : "Maximize"}
                  </button>
                </div>
              </div>

              {/* Content */}
              {listLoading ? (
                <Spinner text="Loading statements..." />
              ) : !showList ? (
                <EmptyState message="Select filters and click 'View Uploaded Statements' to load records." />
              ) : stmtList.length === 0 ? (
                <EmptyState message="No statements found for the selected criteria." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50">
                        {[
                          "Computax Code", "Legal Name", "Client Name", "Bank / Inst.",
                          "Account #", "Doc Type", "Stmt From", "Stmt To",
                          "Processed", "Approved", "Opening Bal", "Total Debit", "Total Credit", "Closing Bal", "Actions",
                        ].map((h) => (
                          <th
                            key={h}
                            className="whitespace-nowrap px-4 py-3 text-[10px] font-bold text-slate-500 uppercase tracking-wide"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {stmtList.map((row, idx) => {
                        const isSelected = selectedRowIdx === idx;
                        const isEditing = editingIdx === idx;
                        return (
                          <tr
                            key={`${row.doc_id}-${idx}`}
                            onClick={() => { if (!isEditing) setSelectedRowIdx(isSelected ? -1 : idx); }}
                            className={`transition-colors cursor-pointer border-l-4 ${
                              isSelected
                                ? "bg-indigo-50/60 border-l-indigo-500"
                                : "hover:bg-slate-50/60 border-l-transparent"
                            }`}
                          >
                            <td className="px-4 py-3 font-mono text-slate-700">{row.computax_code || "—"}</td>
                            <td className="px-4 py-3 text-slate-700">{row.legal_name || "—"}</td>
                            <td className="px-4 py-3 text-slate-600">{row.client_name || "—"}</td>
                            <td className="px-4 py-3 text-slate-700">{row.institution || "—"}</td>
                            <td className="px-4 py-3 font-mono text-slate-700">{row.account_number || "—"}</td>
                            <td className="px-4 py-3">
                              <Badge color="indigo" text={row.document_type || "—"} />
                            </td>
                            <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{formatDate(row.stmt_frm)}</td>
                            <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{formatDate(row.stmt_to)}</td>
                            <td className="px-4 py-3">
                              {row.processed ? <Badge color="emerald" text="Yes" /> : <Badge color="slate" text="No" />}
                            </td>
                            <td className="px-4 py-3">
                              {row.approved_flag ? <Badge color="emerald" text="Yes" /> : <Badge color="amber" text="Pending" />}
                            </td>
                            {/* Opening Balance */}
                            <td className="px-4 py-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              {isEditing ? (
                                <input
                                  type="number"
                                  value={editOpBal}
                                  onChange={(e) => setEditOpBal(e.target.value)}
                                  className="w-24 rounded-lg border border-indigo-300 px-2 py-1 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                                />
                              ) : (
                                <span className="font-medium text-slate-800">{formatINR(row.op_bal)}</span>
                              )}
                            </td>
                            {/* Total Debit */}
                            <td className="px-4 py-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              {isEditing ? (
                                <input
                                  type="number"
                                  value={editDebitTotal}
                                  onChange={(e) => setEditDebitTotal(e.target.value)}
                                  className="w-24 rounded-lg border border-indigo-300 px-2 py-1 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                                />
                              ) : (
                                <span className="font-medium text-red-700">{formatINR(row.debit_total)}</span>
                              )}
                            </td>
                            {/* Total Credit */}
                            <td className="px-4 py-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              {isEditing ? (
                                <input
                                  type="number"
                                  value={editCreditTotal}
                                  onChange={(e) => setEditCreditTotal(e.target.value)}
                                  className="w-24 rounded-lg border border-indigo-300 px-2 py-1 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                                />
                              ) : (
                                <span className="font-medium text-emerald-700">{formatINR(row.credit_total)}</span>
                              )}
                            </td>
                            {/* Closing Balance */}
                            <td className="px-4 py-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              {isEditing ? (
                                <input
                                  type="number"
                                  value={editClBal}
                                  onChange={(e) => setEditClBal(e.target.value)}
                                  className="w-24 rounded-lg border border-indigo-300 px-2 py-1 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                                />
                              ) : (
                                <span className="font-medium text-slate-800">{formatINR(row.cl_bal)}</span>
                              )}
                            </td>
                            {/* Actions */}
                            <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                              {isEditing ? (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    onClick={() => saveEdit(idx)}
                                    disabled={editSaving}
                                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 transition"
                                  >
                                    {editSaving ? "Saving..." : "Save"}
                                  </button>
                                  <button
                                    onClick={discardEdit}
                                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition"
                                  >
                                    Discard
                                  </button>
                                </div>
                              ) : !row.approved_flag ? (
                                <button
                                  onClick={() => startEdit(idx)}
                                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition"
                                >
                                  <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                                  </svg>
                                  Edit
                                </button>
                              ) : (
                                <span className="text-slate-300 text-[11px]">Locked</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* -- Confirm Upload Modal ------------------------------------ */}
      {showDupModal && (
        <Dialog onClose={() => setShowDupModal(false)}>
          <DialogHeader
            iconColor="amber"
            title="Confirm Upload"
            icon={
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              </svg>
            }
          />
          <p className="whitespace-pre-line text-xs text-slate-700 leading-relaxed">{dupMessage}</p>
          <p className="mt-3 text-xs font-semibold text-amber-700">Do you want to continue?</p>
          <DialogFooter>
            <button
              onClick={() => setShowDupModal(false)}
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition"
            >
              No
            </button>
            <button
              onClick={handleDupYes}
              className="px-5 py-1.5 rounded-lg text-xs font-bold text-white bg-indigo-700 hover:bg-indigo-800 transition"
            >
              Yes, Continue
            </button>
          </DialogFooter>
        </Dialog>
      )}

      {/* -- Account Verification Modal ------------------------------ */}
      {showVerifyModal && (
        <Dialog onClose={() => setShowVerifyModal(false)}>
          <DialogHeader
            iconColor="red"
            title="Important Verification"
            icon={
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              </svg>
            }
          />
          <div className="space-y-3">
            {warningMode && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-2 text-xs text-amber-700 font-semibold">
                ⚠ You are proceeding despite PDF data mismatches. A warning log will be stored.
              </div>
            )}
            <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3">
              <p className="text-xs font-bold text-red-700">⚠ Please Verify Account Number Carefully!</p>
              <p className="mt-1 text-xs text-red-600">We will charge a PENALTY if your information is incorrect.</p>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-100 px-4 py-3 text-xs text-slate-700 space-y-1">
              <p><span className="font-semibold text-slate-500">Fin Year:</span> {finYear}</p>
              <p>
                <span className="font-semibold text-slate-500">Account:</span>{" "}
                {(() => {
                  const a = accounts.find((ac) => ac.account_id.toString() === account);
                  return a ? `${a.fin_ins_t?.ins_short_name} – ${a.account_number}` : account;
                })()}
              </p>
              <p><span className="font-semibold text-slate-500">Period:</span> {stmtFrom} ? {stmtTo}</p>
            </div>
          </div>
          <DialogFooter>
            <button
              onClick={() => setShowVerifyModal(false)}
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition"
            >
              Close
            </button>
            <button
              onClick={handleFinalConfirm}
              className="px-5 py-1.5 rounded-lg text-xs font-bold text-white bg-indigo-700 hover:bg-indigo-800 transition"
            >
              Confirm &amp; Upload
            </button>
          </DialogFooter>
        </Dialog>
      )}

      {/* -- PDF Data Mismatch Warning Modal ───────────────────────── */}
      {showMismatchModal && (
        <Dialog onClose={() => setShowMismatchModal(false)} className="max-w-2xl">
          <DialogHeader
            iconColor="amber"
            title="PDF Data Mismatch Detected"
            icon={
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              </svg>
            }
          />
          <p className="text-xs text-slate-600 mb-3">
            The values extracted from the PDF do not match the values you entered. Please review the differences below.
          </p>
          <div className="rounded-lg border border-slate-200 overflow-hidden mb-3">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="px-3 py-2 text-left font-semibold text-slate-500">Field</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-500">Entered Value</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-500">PDF Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {mismatchRows.map((row) => (
                  <tr key={row.field} className={row.mismatch ? "bg-red-50" : ""}>
                    <td className="px-3 py-2 font-semibold text-slate-700">{row.field}</td>
                    <td className={`px-3 py-2 ${row.mismatch ? "text-red-700 font-bold" : "text-slate-600"}`}>{row.entered}</td>
                    <td className={`px-3 py-2 ${row.mismatch ? "text-emerald-700 font-bold" : "text-slate-600"}`}>
                      {row.pdf === "NA" ? <span className="text-slate-400 italic">Not extracted</span> : row.pdf}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-amber-700 font-semibold">
            If you proceed, a warning log will be stored for audit purposes.
          </p>
          <DialogFooter>
            <button
              onClick={() => setShowMismatchModal(false)}
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition"
            >
              Cancel
            </button>
            <button
              onClick={handleMismatchProceed}
              className="px-5 py-1.5 rounded-lg text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 transition"
            >
              Proceed Anyway
            </button>
          </DialogFooter>
        </Dialog>
      )}
    </div>
  );
}
