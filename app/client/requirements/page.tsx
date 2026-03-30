"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";

// --- GraphQL Helper -----------------------------------------------------------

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

// --- Queries ------------------------------------------------------------------

const Q_CLIENTS = `
  query req_clients($group: Int) {
    party_client_t(
      where: { group_id: { _eq: $group }, active_flag: { _eq: true }, is_register: { _eq: true } }
      order_by: [{ legal_name: asc }]
    ) { client_id legal_name }
  }
`;

const Q_LOV = `
  query req_lov {
    common_lov_t(
      where: { field_name: { _in: ["Group","Payment Type","Asset Type","Attachment Type","Client Party Type","Investment Type","Business Type","CV Loan","Reasons"] }, active_flag: { _eq: true } }
    ) { field_name lov_id value }
  }
`;

const Q_BUSINESS_TYPES = `
  query biz_types($client_id: Int!) {
    party_business_t(where: { client_id: { _eq: $client_id } }) {
      busisness_id lov_t { value lov_id } active_flag
    }
  }
`;

const Q_DOC_REQS = `
  query doc_reqs($b_ids: [Int!]) {
    party_doc_business_t(
      where: { b_id: { _in: $b_ids }, active_flag: { _eq: true } }
      distinct_on: doc_id
    ) { doc_id lov_t { lov_id value } }
  }
`;

const Q_ALL_DOC_TYPES = `
  query all_doc_types {
    party_doc_business_t(distinct_on: doc_id, where: { active_flag: { _eq: true } }) {
      doc_id lov_t { lov_id value }
    }
  }
`;

const M_INSERT_DOC_REQ = `
  mutation ins_doc_req($objects: [party_doc_business_t_insert_input!]!) {
    insert_party_doc_business_t(objects: $objects) { affected_rows }
  }
`;

const Q_ASSETS = `
  query assets($where: party_client_asset_t_bool_exp = {}) {
    party_client_asset_t(where: $where, order_by: [{ asset_name: asc }]) {
      asset_id asset_name asset_type_id purchase_date sold_date active_flag purchase_from gstn
      lov_asset_type: lov_t { value }
    }
  }
`;

const Q_ACCOUNTS = `
  query accounts($where: fins_account_t_bool_exp = {}) {
    fins_account_t(where: $where, order_by: [{ account_number: asc }]) {
      account_id account_number acct_email stmt_pwd active_flag
      fin_ins_t { ins_name } fin_ins_branch_t { branch_name } lov_t { value }
    }
  }
`;

const Q_PARTY_LEDGER = `
  query party_ledger($where: party_client_party_ledger_t_bool_exp = {}) {
    party_client_party_ledger_t(where: $where, order_by: [{ balance_date: desc }]) {
      balance_id party_id detail_id balance_date amount
      client_party_t { name pan_no gst_no start_date end_date active_flag }
      lov_t { value }
    }
  }
`;

const Q_PARTY_CLIENTS = `
  query party_clients($client_id: Int!) {
    party_client_party_t(where: { client_id: { _eq: $client_id }, active_flag: { _eq: true } }, order_by: [{ name: asc }]) {
      party_id name pan_no
    }
  }
`;

const Q_INVESTMENTS = `
  query investments($where: party_client_investment_t_bool_exp = {}) {
    party_client_investment_t(where: $where, order_by: [{ start_date: desc }]) {
      investment_id investment_type_id invst_name invst_pan account_no amount
      bank_name_id branch_name_id start_date end_date active_flag
      fin_ins_t { ins_name } fin_ins_branch_t { branch_name } lov_t { value }
    }
  }
`;

const Q_STOCKS = `
  query stocks($client_id: Int!) {
    party_stock_t(where: { client_id: { _eq: $client_id }, active_flag: { _eq: true } }, order_by: [{ stock_date: desc }]) {
      stock_id name quantity value stock_date
    }
  }
`;

const Q_ATTACHMENTS = `
  query attachments($ref_table: String, $ref_id: Int) {
    common_attachment_t(
      where: { ref_table: { _eq: $ref_table }, ref_id: { _eq: $ref_id }, removed_flag: { _eq: false } }
    ) { attachment_id attachment_type_id attach_path attach_url ref_id ref_table attach_bkt processed }
  }
`;

const Q_FIN_INST = `
  query fin_inst {
    fins_fin_ins_t(where: { active_flag: { _eq: true } }, order_by: [{ ins_name: asc }]) {
      ins_id ins_name lov_t { value }
    }
  }
`;

const Q_BRANCHES = `
  query branches($ins_id: Int!) {
    fins_fin_ins_branch_t(where: { ins_id: { _eq: $ins_id }, active_flag: { _eq: true } }, order_by: [{ branch_name: asc }]) {
      ins_branch_id branch_name
    }
  }
`;

// --- Mutations ----------------------------------------------------------------

const M_UPDATE_BIZ_MANY = `
  mutation update_biz_many($updates: [party_business_t_updates!]!) {
    update_party_business_t_many(updates: $updates) { returning { busisness_id } }
  }
`;

const M_INSERT_BIZ_MANY = `
  mutation insert_biz_many($objects: [party_business_t_insert_input!] = {}) {
    insert_party_business_t(objects: $objects) { returning { busisness_id } }
  }
`;

const M_INSERT_ASSET = `
  mutation ins_asset($objects: [party_client_asset_t_insert_input!]!) {
    insert_party_client_asset_t(objects: $objects) { returning { asset_id } }
  }
`;

const M_UPDATE_ASSET = `
  mutation upd_asset($asset_id: Int!, $_set: party_client_asset_t_set_input = {}) {
    update_party_client_asset_t_by_pk(pk_columns: { asset_id: $asset_id }, _set: $_set) { asset_id }
  }
`;

const M_INSERT_INVEST = `
  mutation ins_invest($object: party_client_investment_t_insert_input = {}) {
    insert_party_client_investment_t_one(object: $object) { investment_id }
  }
`;

const M_UPDATE_INVEST = `
  mutation upd_invest($investment_id: Int!, $_set: party_client_investment_t_set_input = {}) {
    update_party_client_investment_t_by_pk(pk_columns: { investment_id: $investment_id }, _set: $_set) { investment_id }
  }
`;

const M_INSERT_STOCK = `
  mutation ins_stock($object: party_stock_t_insert_input = {}) {
    insert_party_stock_t_one(object: $object) { stock_id }
  }
`;

const M_UPDATE_STOCK = `
  mutation upd_stock($stock_id: Int!, $_set: party_stock_t_set_input = {}) {
    update_party_stock_t_by_pk(pk_columns: { stock_id: $stock_id }, _set: $_set) { stock_id }
  }
`;

const M_INSERT_PARTY_CLIENT = `
  mutation ins_party_client($object: party_client_party_t_insert_input = {}) {
    insert_party_client_party_t_one(object: $object) { party_id }
  }
`;

const M_UPDATE_PARTY_CLIENT = `
  mutation upd_party_client($party_id: Int!, $_set: party_client_party_t_set_input = {}) {
    update_party_client_party_t_by_pk(pk_columns: { party_id: $party_id }, _set: $_set) { party_id }
  }
`;

const M_INSERT_PARTY_LEDGER = `
  mutation ins_party_ledger($object: party_client_party_ledger_t_insert_input = {}) {
    insert_party_client_party_ledger_t_one(object: $object) { balance_id }
  }
`;

const M_UPDATE_PARTY_LEDGER = `
  mutation upd_party_ledger($balance_id: Int!, $_set: party_client_party_ledger_t_set_input = {}) {
    update_party_client_party_ledger_t_by_pk(pk_columns: { balance_id: $balance_id }, _set: $_set) { balance_id }
  }
`;

const M_INSERT_ACCOUNT = `
  mutation ins_account($objects: [fins_account_t_insert_input!] = {}) {
    insert_fins_account_t(objects: $objects) { returning { account_id account_number ins_id } }
  }
`;

const M_INSERT_ATTACHMENT = `
  mutation ins_attach($object: common_attachment_t_insert_input!) {
    insert_common_attachment_t(objects: [$object]) { returning { attachment_id } }
  }
`;

const M_INSERT_OTHER_DOC = `
  mutation ins_other_doc($object: party_other_document_t_insert_input = {}) {
    insert_party_other_document_t_one(object: $object) { od_id doc_type_id client_id }
  }
`;

const Q_PAYMENTS = `
  query payments($asset_id: Int!) {
    party_asset_payment_t(
      where: { asset_id: { _eq: $asset_id }, active_flag: { _eq: true } }
      order_by: [{ payment_date: desc }]
    ) {
      payment_id account_no amount payment_date ref_no payment_mode_id ins_id ins_branch_id
      fin_ins_t { ins_name } fin_ins_branch_t { branch_name } lov_t { value }
      fins_account_t { cv_loan_typ }
    }
  }
`;

const M_INSERT_PAYMENT = `
  mutation ins_payment($objects: [party_asset_payment_t_insert_input!]!) {
    insert_party_asset_payment_t(objects: $objects) { returning { payment_id } }
  }
`;

const M_UPDATE_PAYMENT_MANY = `
  mutation upd_payment_many($updates: [party_asset_payment_t_updates!]!) {
    update_party_asset_payment_t_many(updates: $updates) { returning { payment_id } }
  }
`;

const M_INSERT_LOAN_COLLATERAL = `
  mutation ins_loan_collateral($objects: [fins_loan_collateral_t_insert_input!]!) {
    insert_fins_loan_collateral_t(objects: $objects) { returning { map_id } }
  }
`;

const M_WARNING_LOG = `
  mutation ins_warn_log($objects: [sysadmin_warninglog_insert_input!]!) {
    insert_sysadmin_warninglog(objects: $objects) { returning { log_id } }
  }
`;

const Q_DUP_ASSET = `
  query dup_asset($where: party_client_asset_t_bool_exp!) {
    party_client_asset_t(where: $where) { asset_id }
  }
`;

const Q_DUP_INVEST = `
  query dup_invest($client_id: Int!, $bank_name_id: Int!, $account_no: String!) {
    party_client_investment_t(
      where: { client_id: { _eq: $client_id }, bank_name_id: { _eq: $bank_name_id }, account_no: { _eq: $account_no }, active_flag: { _eq: true } }
    ) { investment_id }
  }
`;

const Q_DUP_STOCK = `
  query dup_stock($normalized_name: String!, $client_id: Int!) {
    party_stock_t(
      where: { normalized_name: { _eq: $normalized_name }, active_flag: { _eq: true }, client_id: { _eq: $client_id } }
    ) { stock_id }
  }
`;

const Q_DUP_PARTY_CLIENT = `
  query dup_party_client($client_id: Int!, $pan_no: String!, $gst_no: String!) {
    party_client_party_t(
      where: {
        client_id: { _eq: $client_id }, active_flag: { _eq: true }
        _or: [
          { pan_no: { _eq: $pan_no, _is_null: false } }
          { gst_no: { _eq: $gst_no, _is_null: false } }
        ]
      }
    ) { party_id }
  }
`;

const Q_DUP_PAYMENT = `
  query dup_payment($where: party_asset_payment_t_bool_exp = {}) {
    party_asset_payment_t(where: $where) { payment_id }
  }
`;

// --- Types --------------------------------------------------------------------

interface LovItem { lov_id: number; value: string; field_name?: string; }
interface ClientRow { client_id: number; legal_name: string; }
interface BizType { busisness_id: number; lov_t: { value: string; lov_id: number }; active_flag: boolean; }
interface DocReq { doc_id: number; lov_t: { lov_id: number; value: string }; }
interface AssetRow { asset_id: number; asset_name: string; asset_type_id: number; purchase_date: string | null; sold_date: string | null; active_flag: boolean; lov_asset_type?: { value: string } | null; purchase_from?: string | null; gstn?: string | null; }
interface AccountRow { account_id: number; account_number: string; acct_email: string | null; stmt_pwd: string | null; active_flag: boolean; fin_ins_t?: { ins_name: string } | null; fin_ins_branch_t?: { branch_name: string } | null; lov_t?: { value: string } | null; }
interface LedgerRow { balance_id: number; party_id: number; detail_id: number; balance_date: string; amount: number; client_party_t?: { name: string; pan_no: string | null; gst_no: string | null; start_date: string | null; end_date: string | null; active_flag: boolean } | null; lov_t?: { value: string } | null; }
interface InvestRow { investment_id: number; investment_type_id: number; invst_name: string | null; invst_pan: string | null; account_no: string | null; amount: number; bank_name_id: number | null; branch_name_id: number | null; start_date: string | null; end_date: string | null; active_flag: boolean; fin_ins_t?: { ins_name: string } | null; fin_ins_branch_t?: { branch_name: string } | null; lov_t?: { value: string } | null; }
interface StockRow { stock_id: number; name: string; quantity: number; value: number; stock_date: string; }
interface AttachRow { attachment_id: number; attachment_type_id: number; attach_path: string; attach_url: string; ref_id: number; ref_table: string; attach_bkt: string; processed: boolean | null; }
interface FinInst { ins_id: number; ins_name: string; lov_t?: { value: string } | null; }
interface Branch { ins_branch_id: number; branch_name: string; }
interface PartyClientRow { party_id: number; name: string; pan_no: string | null; }
interface PaymentRow {
  payment_id: number; account_no: string | null; amount: number; payment_date: string;
  ref_no: string | null; payment_mode_id: number | null; ins_id: number | null; ins_branch_id: number | null;
  fin_ins_t?: { ins_name: string } | null; fin_ins_branch_t?: { branch_name: string } | null;
  lov_t?: { value: string } | null; fins_account_t?: { cv_loan_typ: string | null } | null;
}

type ActivePanel = "assets" | "accounts" | "ledger" | "investments" | "stocks" | "direct-upload" | null;

// --- Attachment type filter map -----------------------------------------------

const ATTACH_TYPE_FILTER: Record<string, string[]> = {
  A: ["TaxInv/PurchaseDeed", "RC Proof"],
  P: ["Payment Proof"],
  L: ["Ledger Report", "Loan Report"],
  I: ["Investment Proof"],
  Part: ["Partnership Deed"],
  Other: ["Other"],
};

const ASSET_MODE_MAP: Record<string, string> = {
  "Commercial Vehicle": "C",
  "List of Machines": "M",
  "List Of Other Assets": "OA",
};

const ACCOUNT_MODE_MAP: Record<string, string> = {
  "Bank Account": "A",
  "Fastag Account": "F",
  "Power and Fuel Account": "P",
  "List of Loans /OD/CC": "All",
  "List of credit cards": "CC",
};

const LEDGER_MODE_MAP: Record<string, string> = {
  "List of loans & Advances": "L&A",
  "List of Creditor & Debtors": "CD",
};

const INVEST_MODE_MAP: Record<string, string> = {
  "List of Other Investment": "O",
  "Fixed Deposits": "FD",
};

// Asset type LOV ids used for filtering
const ASSET_TYPE_LABELS: Record<string, string[]> = {
  C: ["Vehicle", "Commercial Vehicle"],
  M: ["Machine"],
  OA: ["Other Asset"],
};

// Account type labels for filtering
const ACCOUNT_TYPE_LABELS: Record<string, string[]> = {
  A: ["Current Account", "Savings Account"],
  F: ["Fastag"],
  P: ["Fuel Account", "Power and Fuel"],
  All: ["Jewel Loan", "Personal Loan", "Term Loan", "CV Loan", "OD Account", "CC Account"],
  CC: ["Credit Card"],
};

// Ledger detail type labels
const LEDGER_TYPE_LABELS: Record<string, string[]> = {
  "L&A": ["Loan", "Advance"],
  CD: ["Debitor", "Creditor"],
};

// Investment type labels
const INVEST_TYPE_LABELS: Record<string, string[]> = {
  O: ["Other Investment"],
  FD: ["FD", "Fixed Deposit"],
};

// --- Toast --------------------------------------------------------------------

type ToastType = "success" | "error" | "warning" | "info";
interface Toast { id: number; msg: string; type: ToastType; }

function useToast() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const counter = useRef(0);
  const show = useCallback((msg: string, type: ToastType = "info") => {
    const id = ++counter.current;
    setToasts(p => [...p, { id, msg, type }]);
    setTimeout(() => setToasts(p => p.filter(t => t.id !== id)), 4000);
  }, []);
  return { toasts, show };
}

const TOAST_BG: Record<ToastType, string> = {
  success: "bg-emerald-600",
  error: "bg-red-600",
  warning: "bg-amber-500",
  info: "bg-indigo-600",
};

function ToastContainer({ toasts }: { toasts: Toast[] }) {
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
      {toasts.map(t => (
        <div key={t.id} className={`${TOAST_BG[t.type]} text-white px-4 py-2 rounded-lg shadow-lg text-sm max-w-xs`}>
          {t.msg}
        </div>
      ))}
    </div>
  );
}

// --- FSelect -----------------------------------------------------------------

interface FSelectProps {
  label: string; value: number | string | null;
  options: { label: string; value: number | string }[];
  onChange: (v: number | string | null) => void;
  placeholder?: string; disabled?: boolean; required?: boolean;
}

function FSelect({ label, value, options, onChange, placeholder = "Select...", disabled = false, required = false }: FSelectProps) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
        {label}{required && <span className="text-red-500 ml-1">*</span>}
      </label>
      <select
        value={value ?? ""}
        onChange={e => onChange(e.target.value === "" ? null : (isNaN(Number(e.target.value)) ? e.target.value : Number(e.target.value)))}
        disabled={disabled}
        className="border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white disabled:bg-gray-50 disabled:text-gray-400"
      >
        <option value="">{placeholder}</option>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

// --- FInput -------------------------------------------------------------------

function FInput({ label, value, onChange, placeholder = "", type = "text", disabled = false, required = false }: {
  label: string; value: string; onChange: (v: string) => void;
  placeholder?: string; type?: string; disabled?: boolean; required?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
        {label}{required && <span className="text-red-500 ml-1">*</span>}
      </label>
      <input
        type={type} value={value} onChange={e => onChange(e.target.value)}
        placeholder={placeholder} disabled={disabled}
        className="border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white disabled:bg-gray-50 disabled:text-gray-400"
      />
    </div>
  );
}

// --- Modal --------------------------------------------------------------------

function Modal({ open, onClose, title, children, size = "md" }: {
  open: boolean; onClose: () => void; title: string;
  children: React.ReactNode; size?: "sm" | "md" | "lg" | "xl";
}) {
  if (!open) return null;
  const widths = { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl" };
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className={`bg-white rounded-2xl shadow-2xl w-full ${widths[size]} max-h-[92vh] flex flex-col`}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h3 className="text-base font-bold text-gray-800">{title}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 transition-colors text-xl leading-none">&times;</button>
        </div>
        <div className="overflow-y-auto flex-1 px-6 py-4">{children}</div>
      </div>
    </div>
  );
}

// --- Helpers ------------------------------------------------------------------

function fmtDate(d: string | null | undefined) {
  if (!d) return "â€”";
  return new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function fmtAmt(n: number | null | undefined) {
  if (n === null || n === undefined) return "â€”";
  return new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n));
}

function normalizeStr(s: string) {
  return s.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
}

function todayStr() {
  return new Date().toISOString().split("T")[0];
}

function nowStr() {
  return new Date().toISOString().replace("T", " ").slice(0, 19);
}

async function hashFile(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, "0")).join("");
}

// --- Main Page ----------------------------------------------------------------

export default function RequirementsPage() {
  const { data: session, status } = useSession();
  const { toasts, show: toast } = useToast();

  // -- Filter state --
  const [selectedGroup, setSelectedGroup] = useState<number | null>(null);
  const [selectedClient, setSelectedClient] = useState<number | null>(null);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [loadingClients, setLoadingClients] = useState(false);

  // -- LOV data --
  const [allLov, setAllLov] = useState<LovItem[]>([]);
  const [lovLoaded, setLovLoaded] = useState(false);
  const [finInsts, setFinInsts] = useState<FinInst[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);

  // -- Business type state --
  const [bizTypes, setBizTypes] = useState<BizType[]>([]);
  const [selectedBizIds, setSelectedBizIds] = useState<number[]>([]);
  const [savingBiz, setSavingBiz] = useState(false);

  // -- Document requirement --
  const [docReqs, setDocReqs] = useState<DocReq[]>([]);
  const [selectedDocReq, setSelectedDocReq] = useState<number | null>(null);
  const [activePanel, setActivePanel] = useState<ActivePanel>(null);
  const [panelMode, setPanelMode] = useState<string>("");

  // -- Add requirement modal --
  const [allDocTypes, setAllDocTypes] = useState<DocReq[]>([]);
  const [showAddReqModal, setShowAddReqModal] = useState(false);
  const [addReqBizId, setAddReqBizId] = useState<number | null>(null);
  const [addReqDocId, setAddReqDocId] = useState<number | null>(null);
  const [addReqSaving, setAddReqSaving] = useState(false);

  // -- Payments modal (for assets) --
  const [paymentsModal, setPaymentsModal] = useState(false);
  const [paymentAssetId, setPaymentAssetId] = useState<number | null>(null);
  const [paymentAssetName, setPaymentAssetName] = useState("");
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [payEditId, setPayEditId] = useState<number | null>(null);
  const [payAccNo, setPayAccNo] = useState("");
  const [payBankId, setPayBankId] = useState<number | null>(null);
  const [payBranchId, setPayBranchId] = useState<number | null>(null);
  const [payBranches, setPayBranches] = useState<Branch[]>([]);
  const [payAmount, setPayAmount] = useState("");
  const [payModeId, setPayModeId] = useState<number | null>(null);
  const [payRefNo, setPayRefNo] = useState("");
  const [payDate, setPayDate] = useState("");
  const [payCvLoan, setPayCvLoan] = useState<number | null>(null);
  const [payFile, setPayFile] = useState<File | null>(null);
  const [savingPayment, setSavingPayment] = useState(false);

  // -- Data panels --
  const [assets, setAssets] = useState<AssetRow[]>([]);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [investments, setInvestments] = useState<InvestRow[]>([]);
  const [stocks, setStocks] = useState<StockRow[]>([]);
  const [partyClients, setPartyClients] = useState<PartyClientRow[]>([]);
  const [loadingPanel, setLoadingPanel] = useState(false);

  // -- Attachment modal --
  const [attachModal, setAttachModal] = useState<{ open: boolean; refTable: string; refId: number; attachMode: string }>({ open: false, refTable: "", refId: 0, attachMode: "" });
  const [attachments, setAttachments] = useState<AttachRow[]>([]);
  const [loadingAttach, setLoadingAttach] = useState(false);
  const [attachFile, setAttachFile] = useState<File | null>(null);
  const [attachTypeId, setAttachTypeId] = useState<number | null>(null);
  const [uploadingAttach, setUploadingAttach] = useState(false);

  // -- Asset modal --
  const [assetModal, setAssetModal] = useState(false);
  const [assetEditId, setAssetEditId] = useState<number | null>(null);
  const [assetName, setAssetName] = useState("");
  const [assetTypeId, setAssetTypeId] = useState<number | null>(null);
  const [assetPurchaseDate, setAssetPurchaseDate] = useState("");
  const [assetSoldDate, setAssetSoldDate] = useState("");
  const [assetPurchaseFrom, setAssetPurchaseFrom] = useState("");
  const [assetGstn, setAssetGstn] = useState("");
  const [savingAsset, setSavingAsset] = useState(false);

  // -- Investment modal --
  const [investModal, setInvestModal] = useState(false);
  const [investEditId, setInvestEditId] = useState<number | null>(null);
  const [investTypeId, setInvestTypeId] = useState<number | null>(null);
  const [investName, setInvestName] = useState("");
  const [investPan, setInvestPan] = useState("");
  const [investAccNo, setInvestAccNo] = useState("");
  const [investAmount, setInvestAmount] = useState("");
  const [investBankId, setInvestBankId] = useState<number | null>(null);
  const [investBranchId, setInvestBranchId] = useState<number | null>(null);
  const [investStartDate, setInvestStartDate] = useState("");
  const [investEndDate, setInvestEndDate] = useState("");
  const [investBranches, setInvestBranches] = useState<Branch[]>([]);
  const [savingInvest, setSavingInvest] = useState(false);

  // -- Stock modal --
  const [stockModal, setStockModal] = useState(false);
  const [stockEditId, setStockEditId] = useState<number | null>(null);
  const [stockName, setStockName] = useState("");
  const [stockQty, setStockQty] = useState("");
  const [stockValue, setStockValue] = useState("");
  const [stockDate, setStockDate] = useState("");
  const [savingStock, setSavingStock] = useState(false);

  // -- Ledger modal --
  const [ledgerModal, setLedgerModal] = useState(false);
  const [ledgerEditId, setLedgerEditId] = useState<number | null>(null);
  const [ledgerPartyId, setLedgerPartyId] = useState<number | null>(null);
  const [ledgerDetailId, setLedgerDetailId] = useState<number | null>(null);
  const [ledgerDate, setLedgerDate] = useState("");
  const [ledgerAmount, setLedgerAmount] = useState("");
  const [ledgerPartyName, setLedgerPartyName] = useState("");
  const [ledgerPartyPan, setLedgerPartyPan] = useState("");
  const [ledgerPartyGst, setLedgerPartyGst] = useState("");
  const [ledgerPartyType, setLedgerPartyType] = useState<number | null>(null);
  const [ledgerPartyStart, setLedgerPartyStart] = useState("");
  const [ledgerPartyEnd, setLedgerPartyEnd] = useState("");
  const [savingLedger, setSavingLedger] = useState(false);

  // -- Direct upload modal --
  const [directUploadModal, setDirectUploadModal] = useState(false);
  const [directDocType, setDirectDocType] = useState("");
  const [directFile, setDirectFile] = useState<File | null>(null);
  const [directDocTypeId, setDirectDocTypeId] = useState<number | null>(null);
  const [uploadingDirect, setUploadingDirect] = useState(false);

  // -----------------------------------------------------------------------------
  // Load all LOVs + financial institutions on auth
  // -----------------------------------------------------------------------------

  useEffect(() => {
    if (status !== "authenticated" || lovLoaded) return;
    (async () => {
      try {
        const [lovRes, instRes] = await Promise.all([
          gql(Q_LOV),
          gql(Q_FIN_INST),
        ]);
        setAllLov(lovRes.common_lov_t ?? []);
        setFinInsts(instRes.fins_fin_ins_t ?? []);
        setLovLoaded(true);
      } catch {
        toast("Failed to load LOVs", "error");
      }
    })();
  }, [status, lovLoaded]);

  // --- LOV helpers -------------------------------------------------------------

  function getLov(fieldName: string) {
    return allLov.filter(l => l.field_name === fieldName).map(l => ({ label: l.value, value: l.lov_id }));
  }

  function getLovLabel(fieldName: string, id: number | null | undefined) {
    if (!id) return "â€”";
    return allLov.find(l => l.field_name === fieldName && l.lov_id === id)?.value ?? String(id);
  }

  const groupOptions = getLov("Group");
  const assetTypeOptions = getLov("Asset Type");
  const attachTypeOptions = getLov("Attachment Type");
  const investTypeOptions = getLov("Investment Type");
  const paymentTypeOptions = getLov("Payment Type");
  const clientPartyTypeOptions = getLov("Client Party Type");

  // --- Load clients on group change -----------------------------------------

  useEffect(() => {
    setSelectedClient(null);
    setClients([]);
    setBizTypes([]);
    setSelectedBizIds([]);
    setDocReqs([]);
    setSelectedDocReq(null);
    setActivePanel(null);
    if (!selectedGroup || status !== "authenticated") return;
    setLoadingClients(true);
    gql(Q_CLIENTS, { group: selectedGroup })
      .then(d => setClients(d.party_client_t ?? []))
      .catch(() => toast("Failed to load clients", "error"))
      .finally(() => setLoadingClients(false));
  }, [selectedGroup, status]);

  // --- Load business types on client change ---------------------------------

  useEffect(() => {
    setBizTypes([]);
    setSelectedBizIds([]);
    setDocReqs([]);
    setSelectedDocReq(null);
    setActivePanel(null);
    if (!selectedClient) return;
    gql(Q_BUSINESS_TYPES, { client_id: selectedClient })
      .then(d => {
        const rows: BizType[] = d.party_business_t ?? [];
        setBizTypes(rows);
        setSelectedBizIds(rows.filter(r => r.active_flag).map(r => r.lov_t.lov_id));
      })
      .catch(() => toast("Failed to load business types", "error"));
  }, [selectedClient]);

  // --- Derive doc requirements from selected biz types ---------------------

  useEffect(() => {
    setDocReqs([]);
    setSelectedDocReq(null);
    setActivePanel(null);
    const activeBizIds = bizTypes.filter(b => selectedBizIds.includes(b.lov_t.lov_id)).map(b => b.busisness_id);
    if (!activeBizIds.length) return;
    gql(Q_DOC_REQS, { b_ids: activeBizIds })
      .then(d => setDocReqs(d.party_doc_business_t ?? []))
      .catch(() => toast("Failed to load document requirements", "error"));
  }, [selectedBizIds, bizTypes]);

  // --- Save business types ---------------------------------------------------

  async function saveBizTypes() {
    if (!selectedClient) return;
    setSavingBiz(true);
    try {
      const bizLov = getLov("Business Type");
      const updateRows: { where: object; _set: object }[] = [];
      const insertObjects: object[] = [];

      for (const lovId of bizLov.map(o => Number(o.value))) {
        const existing = bizTypes.find(b => b.lov_t.lov_id === lovId);
        const nowSelected = selectedBizIds.includes(lovId);

        if (existing) {
          if (existing.active_flag && !nowSelected) {
            updateRows.push({ where: { busisness_id: { _eq: existing.busisness_id } }, _set: { active_flag: false, end_date: todayStr() } });
          } else if (!existing.active_flag && nowSelected) {
            updateRows.push({ where: { busisness_id: { _eq: existing.busisness_id } }, _set: { active_flag: true, end_date: null } });
          }
        } else if (nowSelected) {
          insertObjects.push({ client_id: selectedClient, busisness_lov_id: lovId, active_flag: true, created_by: session?.user?.userId ?? null });
        }
      }

      if (updateRows.length) await gql(M_UPDATE_BIZ_MANY, { updates: updateRows });
      if (insertObjects.length) await gql(M_INSERT_BIZ_MANY, { objects: insertObjects });

      // Refresh
      const d = await gql(Q_BUSINESS_TYPES, { client_id: selectedClient });
      const rows: BizType[] = d.party_business_t ?? [];
      setBizTypes(rows);
      setSelectedBizIds(rows.filter(r => r.active_flag).map(r => r.lov_t.lov_id));
      toast("Business types saved", "success");
    } catch (e: any) {
      toast(e.message || "Save failed", "error");
    } finally {
      setSavingBiz(false);
    }
  }

  // --- Add document requirement --------------------------------------------

  async function addDocReq() {
    if (!addReqBizId || !addReqDocId) { toast("Select a business type and document type", "warning"); return; }
    setAddReqSaving(true);
    try {
      await gql(M_INSERT_DOC_REQ, {
        objects: [{ b_id: addReqBizId, doc_id: addReqDocId, active_flag: true, created_by: session?.user?.userId ?? null }],
      });
      toast("Requirement added", "success");
      setShowAddReqModal(false);
      setAddReqBizId(null);
      setAddReqDocId(null);
      // Refresh doc reqs for current selection
      const activeBizIds = bizTypes.filter(b => selectedBizIds.includes(b.lov_t.lov_id)).map(b => b.busisness_id);
      if (activeBizIds.length) {
        const d = await gql(Q_DOC_REQS, { b_ids: activeBizIds });
        setDocReqs(d.party_doc_business_t ?? []);
      }
    } catch (e: any) {
      toast(e.message || "Failed to add requirement", "error");
    } finally {
      setAddReqSaving(false);
    }
  }

  // --- Load data panel ------------------------------------------------------

  async function loadPanel(docLabel: string) {
    if (!selectedClient) return;
    setLoadingPanel(true);
    setActivePanel(null);
    try {
      if (ASSET_MODE_MAP[docLabel]) {
        const mode = ASSET_MODE_MAP[docLabel];
        const typeLabels = ASSET_TYPE_LABELS[mode] ?? [];
        const typeIds = allLov.filter(l => l.field_name === "Asset Type" && typeLabels.some(tl => l.value.toLowerCase().includes(tl.toLowerCase()))).map(l => l.lov_id);
        const where = { client_id: { _eq: selectedClient }, active_flag: { _eq: true }, ...(typeIds.length ? { asset_type_id: { _in: typeIds } } : {}) };
        const d = await gql(Q_ASSETS, { where });
        setAssets(d.party_client_asset_t ?? []);
        setPanelMode(mode);
        setActivePanel("assets");
      } else if (ACCOUNT_MODE_MAP[docLabel]) {
        const mode = ACCOUNT_MODE_MAP[docLabel];
        const typeLabels = ACCOUNT_TYPE_LABELS[mode] ?? [];
        const typeIds = allLov.filter(l => l.field_name === "Payment Type" && typeLabels.some(tl => l.value.toLowerCase().includes(tl.toLowerCase()))).map(l => l.lov_id);
        const where = { client_id: { _eq: selectedClient }, active_flag: { _eq: true }, ...(typeIds.length ? { account_type_id: { _in: typeIds } } : {}) };
        const d = await gql(Q_ACCOUNTS, { where });
        setAccounts(d.fins_account_t ?? []);
        setPanelMode(mode);
        setActivePanel("accounts");
      } else if (LEDGER_MODE_MAP[docLabel]) {
        const mode = LEDGER_MODE_MAP[docLabel];
        const typeLabels = LEDGER_TYPE_LABELS[mode] ?? [];
        const typeIds = allLov.filter(l => l.field_name === "Client Party Type" && typeLabels.some(tl => l.value.toLowerCase().includes(tl.toLowerCase()))).map(l => l.lov_id);
        const where = {
          client_party_t: { client_id: { _eq: selectedClient } },
          active_flag: { _eq: true },
          ...(typeIds.length ? { detail_id: { _in: typeIds } } : {}),
        };
        const [ledgerRes, partyRes] = await Promise.all([
          gql(Q_PARTY_LEDGER, { where }),
          gql(Q_PARTY_CLIENTS, { client_id: selectedClient }),
        ]);
        setLedger(ledgerRes.party_client_party_ledger_t ?? []);
        setPartyClients(partyRes.party_client_party_t ?? []);
        setPanelMode(mode);
        setActivePanel("ledger");
      } else if (INVEST_MODE_MAP[docLabel]) {
        const mode = INVEST_MODE_MAP[docLabel];
        const typeLabels = INVEST_TYPE_LABELS[mode] ?? [];
        const typeIds = allLov.filter(l => l.field_name === "Investment Type" && typeLabels.some(tl => l.value.toLowerCase().includes(tl.toLowerCase()))).map(l => l.lov_id);
        const where = { client_id: { _eq: selectedClient }, active_flag: { _eq: true }, ...(typeIds.length ? { investment_type_id: { _in: typeIds } } : {}) };
        const d = await gql(Q_INVESTMENTS, { where });
        setInvestments(d.party_client_investment_t ?? []);
        setPanelMode(mode);
        setActivePanel("investments");
      } else if (docLabel === "Closing Stock") {
        const d = await gql(Q_STOCKS, { client_id: selectedClient });
        setStocks(d.party_stock_t ?? []);
        setActivePanel("stocks");
      } else if (docLabel === "Partnership Deed") {
        setDirectDocType("Partnership Deed");
        setPanelMode("Part");
        setActivePanel("direct-upload");
      } else if (docLabel === "Other Document (Pdf)") {
        setDirectDocType("Other Document");
        setPanelMode("Other");
        setActivePanel("direct-upload");
      }
    } catch (e: any) {
      toast(e.message || "Failed to load data", "error");
    } finally {
      setLoadingPanel(false);
    }
  }

  // --- Open attachment modal ------------------------------------------------

  async function openAttachments(refTable: string, refId: number, attachMode: string) {
    setAttachModal({ open: true, refTable, refId, attachMode });
    setAttachFile(null);
    setAttachTypeId(null);
    setLoadingAttach(true);
    try {
      const d = await gql(Q_ATTACHMENTS, { ref_table: refTable, ref_id: refId });
      setAttachments(d.common_attachment_t ?? []);
    } catch {
      toast("Failed to load attachments", "error");
    } finally {
      setLoadingAttach(false);
    }
  }

  // --- Upload attachment ----------------------------------------------------

  async function uploadAttachment() {
    if (!attachFile || !attachTypeId || !attachModal.refId) {
      toast("Select file and attachment type", "warning");
      return;
    }
    setUploadingAttach(true);
    try {
      const attachTypeName = getLovLabel("Attachment Type", attachTypeId);
      const fd = new FormData();
      fd.append("file", attachFile);
      fd.append("ref_id", String(attachModal.refId));
      fd.append("ref_table", attachModal.refTable);
      fd.append("attachment_type", attachTypeName);
      fd.append("bucket", "attachments");
      const res = await fetch("/api/files/attach", { method: "POST", body: fd });
      const j = await res.json();
      if (!res.ok || !j.success) throw new Error(j.error || "Upload failed");
      const d = await gql(Q_ATTACHMENTS, { ref_table: attachModal.refTable, ref_id: attachModal.refId });
      setAttachments(d.common_attachment_t ?? []);
      setAttachFile(null);
      setAttachTypeId(null);
      toast("Attachment uploaded", "success");
    } catch (e: any) {
      toast(e.message || "Upload failed", "error");
    } finally {
      setUploadingAttach(false);
    }
  }

  // --- Payments (for assets) ------------------------------------------------

  async function openPayments(assetId: number, assetName: string) {
    setPaymentAssetId(assetId);
    setPaymentAssetName(assetName);
    setPayments([]);
    resetPayForm();
    setPaymentsModal(true);
    setLoadingPayments(true);
    try {
      const d = await gql(Q_PAYMENTS, { asset_id: assetId });
      setPayments(d.party_asset_payment_t ?? []);
    } catch (e: any) {
      toast(e.message || "Failed to load payments", "error");
    } finally {
      setLoadingPayments(false);
    }
  }

  function resetPayForm() {
    setPayEditId(null); setPayAccNo(""); setPayBankId(null); setPayBranchId(null);
    setPayBranches([]); setPayAmount(""); setPayModeId(null); setPayRefNo("");
    setPayDate(""); setPayCvLoan(null); setPayFile(null);
  }

  function openEditPayment(row: PaymentRow) {
    setPayEditId(row.payment_id);
    setPayAccNo(row.account_no ?? "");
    setPayBankId(row.ins_id);
    setPayBranchId(row.ins_branch_id);
    setPayAmount(String(row.amount));
    setPayModeId(row.payment_mode_id);
    setPayRefNo(row.ref_no ?? "");
    setPayDate(row.payment_date?.split("T")[0] ?? "");
    setPayCvLoan(null);
    if (row.ins_id) loadPayBranches(row.ins_id);
  }

  async function loadPayBranches(insId: number) {
    try {
      const d = await gql(Q_BRANCHES, { ins_id: insId });
      setPayBranches(d.fins_fin_ins_branch_t ?? []);
    } catch { setPayBranches([]); }
  }

  async function savePayment() {
    if (!payAmount || !payModeId || !payDate || !paymentAssetId) {
      toast("Amount, mode and date are required", "warning");
      return;
    }
    const pmLabel = getLovLabel("Payment Type", payModeId).toLowerCase();
    const isCash = pmLabel.includes("cash");
    if (!isCash && !payBankId) {
      toast("Bank is required for non-cash payments", "warning");
      return;
    }
    setSavingPayment(true);
    try {
      // Duplicate check
      if (!payEditId && payAccNo.trim()) {
        const norm = normalizeStr(payAccNo);
        const dup = await gql(Q_DUP_PAYMENT, {
          where: { asset_id: { _eq: paymentAssetId }, account_no: { _eq: norm }, active_flag: { _eq: true } },
        });
        if ((dup.party_asset_payment_t ?? []).length > 0) {
          await gql(M_WARNING_LOG, { objects: [{ client_id: selectedClient, message: `Duplicate payment for account ${payAccNo} on asset ${paymentAssetName}`, created_by: session?.user?.userId ?? null }] }).catch(() => null);
          toast("Warning: A payment with this account number already exists for this asset", "warning");
          setSavingPayment(false);
          return;
        }
      }
      const base = {
        asset_id: paymentAssetId,
        account_no: payAccNo.trim() ? normalizeStr(payAccNo).toUpperCase() : null,
        ins_id: payBankId,
        ins_branch_id: payBranchId,
        amount: Number(payAmount),
        payment_mode_id: payModeId,
        ref_no: payRefNo.trim() || null,
        payment_date: payDate,
        updated_by: session?.user?.userId ?? null,
        updated_at: nowStr(),
      };
      if (payEditId) {
        await gql(M_UPDATE_PAYMENT_MANY, { updates: [{ where: { payment_id: { _eq: payEditId } }, _set: base }] });
        toast("Payment updated", "success");
      } else {
        await gql(M_INSERT_PAYMENT, { objects: [{ ...base, active_flag: true, created_by: session?.user?.userId ?? null, created_at: nowStr() }] });
        toast("Payment saved", "success");
      }
      resetPayForm();
      const d = await gql(Q_PAYMENTS, { asset_id: paymentAssetId });
      setPayments(d.party_asset_payment_t ?? []);
    } catch (e: any) {
      toast(e.message || "Save failed", "error");
    } finally {
      setSavingPayment(false);
    }
  }

  // --- Save Asset -----------------------------------------------------------

  async function saveAsset() {
    if (!assetName.trim() || !assetTypeId || !assetPurchaseDate) {
      toast("Asset name, type and purchase date are required", "warning");
      return;
    }
    if (!selectedClient) return;
    setSavingAsset(true);
    try {
      const normalized = normalizeStr(assetName);
      if (!assetEditId) {
        const dup = await gql(Q_DUP_ASSET, {
          where: { normalized_asset_name: { _eq: normalized }, client_id: { _eq: selectedClient }, active_flag: { _eq: true } },
        });
        if ((dup.party_client_asset_t ?? []).length > 0) {
          await gql(M_WARNING_LOG, { objects: [{ client_id: selectedClient, message: `Duplicate asset: ${assetName}`, created_by: session?.user?.userId ?? null }] }).catch(() => null);
          toast("Warning: An asset with this name already exists for this client", "warning");
          setSavingAsset(false);
          return;
        }
      }

      let savedAssetId: number;
      if (assetEditId) {
        await gql(M_UPDATE_ASSET, {
          asset_id: assetEditId,
          _set: {
            asset_name: assetName.trim(),
            normalized_asset_name: normalized,
            asset_type_id: assetTypeId,
            purchase_date: assetPurchaseDate,
            sold_date: assetSoldDate || null,
            purchase_from: assetPurchaseFrom.trim() || null,
            gstn: assetGstn.trim().toUpperCase() || null,
            updated_by: session?.user?.userId ?? null,
            updated_at: nowStr(),
          },
        });
        savedAssetId = assetEditId;
        toast("Asset updated", "success");
      } else {
        const r = await gql(M_INSERT_ASSET, {
          objects: [{
            asset_name: assetName.trim(),
            normalized_asset_name: normalized,
            asset_type_id: assetTypeId,
            purchase_date: assetPurchaseDate,
            sold_date: assetSoldDate || null,
            purchase_from: assetPurchaseFrom.trim() || null,
            gstn: assetGstn.trim().toUpperCase() || null,
            client_id: selectedClient,
            active_flag: true,
            created_by: session?.user?.userId ?? null,
            updated_by: session?.user?.userId ?? null,
          }],
        });
        savedAssetId = r.insert_party_client_asset_t.returning[0].asset_id;
        toast("Asset saved", "success");
      }

      closeAssetModal();
      await refreshCurrentPanel();
    } catch (e: any) {
      toast(e.message || "Save failed", "error");
    } finally {
      setSavingAsset(false);
    }
  }

  function openAddAsset() {
    setAssetEditId(null); setAssetName("");
    // Default to Vehicle type when panel is Commercial Vehicle
    const vehicleLovId = panelMode === "C"
      ? allLov.find(l => l.field_name === "Asset Type" && l.value.toLowerCase().includes("vehicle"))?.lov_id ?? null
      : null;
    setAssetTypeId(vehicleLovId);
    setAssetPurchaseDate(""); setAssetSoldDate("");
    setAssetPurchaseFrom(""); setAssetGstn("");
    setAssetModal(true);
  }

  function openEditAsset(row: AssetRow) {
    setAssetEditId(row.asset_id); setAssetName(row.asset_name);
    setAssetTypeId(row.asset_type_id);
    setAssetPurchaseDate(row.purchase_date?.split("T")[0] ?? "");
    setAssetSoldDate(row.sold_date?.split("T")[0] ?? "");
    setAssetPurchaseFrom(row.purchase_from ?? "");
    setAssetGstn(row.gstn ?? "");
    setAssetModal(true);
  }

  function closeAssetModal() {
    setAssetModal(false); setAssetEditId(null); setAssetName("");
    setAssetTypeId(null); setAssetPurchaseDate(""); setAssetSoldDate("");
    setAssetPurchaseFrom(""); setAssetGstn("");
  }

  // --- Save Investment ------------------------------------------------------

  async function saveInvestment() {
    if (!investTypeId || !investAmount || !investStartDate) {
      toast("Investment type, amount and start date are required", "warning");
      return;
    }
    if (!selectedClient) return;
    const isFD = getLovLabel("Investment Type", investTypeId).toLowerCase().includes("fd") || getLovLabel("Investment Type", investTypeId).toLowerCase().includes("fixed");
    if (isFD && (!investBankId || !investAccNo)) { toast("Bank and account number required for FD", "warning"); return; }
    if (!isFD && (!investName || !investPan)) { toast("Investment name and PAN required", "warning"); return; }

    setSavingInvest(true);
    try {
      // Duplicate check for FD by bank + account number
      if (!investEditId && isFD && investBankId && investAccNo.trim()) {
        const norm = normalizeStr(investAccNo).toUpperCase();
        const dup = await gql(Q_DUP_INVEST, { client_id: selectedClient, bank_name_id: investBankId, account_no: norm });
        if ((dup.party_client_investment_t ?? []).length > 0) {
          await gql(M_WARNING_LOG, { objects: [{ client_id: selectedClient, message: `Duplicate FD account: ${investAccNo}`, created_by: session?.user?.userId ?? null }] }).catch(() => null);
          toast("Warning: An FD with this account number already exists", "warning");
          setSavingInvest(false);
          return;
        }
      }
      const base = {
        investment_type_id: investTypeId,
        amount: Number(investAmount),
        start_date: investStartDate,
        end_date: investEndDate || null,
        client_id: selectedClient,
        updated_by: session?.user?.userId ?? null,
        updated_at: nowStr(),
        ...(isFD ? { bank_name_id: investBankId, branch_name_id: investBranchId, account_no: normalizeStr(investAccNo).toUpperCase(), invst_name: null, invst_pan: null }
                 : { invst_name: investName.trim(), invst_pan: investPan.trim().toUpperCase(), bank_name_id: null, branch_name_id: null, account_no: null }),
      };

      if (investEditId) {
        await gql(M_UPDATE_INVEST, { investment_id: investEditId, _set: base });
        toast("Investment updated", "success");
      } else {
        await gql(M_INSERT_INVEST, { object: { ...base, active_flag: true, created_by: session?.user?.userId ?? null, created_at: nowStr() } });
        toast("Investment saved", "success");
      }
      closeInvestModal();
      await refreshCurrentPanel();
    } catch (e: any) {
      toast(e.message || "Save failed", "error");
    } finally {
      setSavingInvest(false);
    }
  }

  function closeInvestModal() {
    setInvestModal(false); setInvestEditId(null); setInvestTypeId(null);
    setInvestName(""); setInvestPan(""); setInvestAccNo(""); setInvestAmount("");
    setInvestBankId(null); setInvestBranchId(null); setInvestStartDate(""); setInvestEndDate("");
    setInvestBranches([]);
  }

  function openEditInvest(row: InvestRow) {
    setInvestEditId(row.investment_id); setInvestTypeId(row.investment_type_id);
    setInvestName(row.invst_name ?? ""); setInvestPan(row.invst_pan ?? "");
    setInvestAccNo(row.account_no ?? ""); setInvestAmount(String(row.amount));
    setInvestBankId(row.bank_name_id); setInvestBranchId(row.branch_name_id);
    setInvestStartDate(row.start_date?.split("T")[0] ?? ""); setInvestEndDate(row.end_date?.split("T")[0] ?? "");
    if (row.bank_name_id) loadInvestBranches(row.bank_name_id);
    setInvestModal(true);
  }

  async function loadInvestBranches(insId: number) {
    try {
      const d = await gql(Q_BRANCHES, { ins_id: insId });
      setInvestBranches(d.fins_fin_ins_branch_t ?? []);
    } catch { setInvestBranches([]); }
  }

  // --- Save Stock -----------------------------------------------------------

  async function saveStock() {
    if (!stockName.trim() || !stockQty || !stockValue || !stockDate) {
      toast("All stock fields are required", "warning");
      return;
    }
    if (!selectedClient) return;
    setSavingStock(true);
    try {
      const base = {
        name: stockName.trim().replace(/\b\w/g, c => c.toUpperCase()),
        normalized_name: normalizeStr(stockName),
        quantity: Number(stockQty),
        value: Number(stockValue),
        stock_date: stockDate,
        updated_by: session?.user?.userId ?? null,
        updated_at: nowStr(),
      };
      if (!stockEditId) {
        const dup = await gql(Q_DUP_STOCK, { normalized_name: base.normalized_name, client_id: selectedClient });
        if ((dup.party_stock_t ?? []).length > 0) {
          await gql(M_WARNING_LOG, { objects: [{ client_id: selectedClient, message: `Duplicate stock: ${stockName}`, created_by: session?.user?.userId ?? null }] }).catch(() => null);
          toast("Warning: A stock entry with this name already exists", "warning");
          setSavingStock(false);
          return;
        }
      }
      if (stockEditId) {
        await gql(M_UPDATE_STOCK, { stock_id: stockEditId, _set: base });
        toast("Stock updated", "success");
      } else {
        await gql(M_INSERT_STOCK, { object: { ...base, client_id: selectedClient, active_flag: true, created_by: session?.user?.userId ?? null, created_at: nowStr() } });
        toast("Stock saved", "success");
      }
      closeStockModal();
      const d = await gql(Q_STOCKS, { client_id: selectedClient });
      setStocks(d.party_stock_t ?? []);
    } catch (e: any) {
      toast(e.message || "Save failed", "error");
    } finally {
      setSavingStock(false);
    }
  }

  function closeStockModal() {
    setStockModal(false); setStockEditId(null); setStockName("");
    setStockQty(""); setStockValue(""); setStockDate("");
  }

  function openEditStock(row: StockRow) {
    setStockEditId(row.stock_id); setStockName(row.name);
    setStockQty(String(row.quantity)); setStockValue(String(row.value));
    setStockDate(row.stock_date?.split("T")[0] ?? "");
    setStockModal(true);
  }

  // --- Save Ledger ----------------------------------------------------------

  async function saveLedger() {
    if (!ledgerPartyId && !ledgerPartyName.trim()) { toast("Party is required", "warning"); return; }
    if (!ledgerDetailId || !ledgerDate || !ledgerAmount) { toast("Type, date and amount are required", "warning"); return; }
    if (!selectedClient) return;
    setSavingLedger(true);
    try {
      let partyId = ledgerPartyId;
      if (!partyId && ledgerPartyName.trim()) {
        // Duplicate check for party client by PAN/GST
        if (ledgerPartyPan.trim() || ledgerPartyGst.trim()) {
          const dup = await gql(Q_DUP_PARTY_CLIENT, {
            client_id: selectedClient,
            pan_no: ledgerPartyPan.trim().toUpperCase() || "___NO_PAN___",
            gst_no: ledgerPartyGst.trim().toUpperCase() || "___NO_GST___",
          });
          if ((dup.party_client_party_t ?? []).length > 0) {
            await gql(M_WARNING_LOG, { objects: [{ client_id: selectedClient, message: `Duplicate party: PAN ${ledgerPartyPan} GST ${ledgerPartyGst}`, created_by: session?.user?.userId ?? null }] }).catch(() => null);
            toast("Warning: A party with this PAN/GST already exists — select from 'Existing Party' instead", "warning");
            setSavingLedger(false);
            return;
          }
        }
        const res = await gql(M_INSERT_PARTY_CLIENT, {
          object: {
            client_id: selectedClient, name: ledgerPartyName.trim(),
            pan_no: ledgerPartyPan.trim().toUpperCase() || null,
            gst_no: ledgerPartyGst.trim().toUpperCase() || null,
            detail_id: ledgerPartyType ?? null,
            start_date: ledgerPartyStart || null,
            end_date: ledgerPartyEnd || null,
            active_flag: true,
            created_by: session?.user?.userId ?? null, updated_by: session?.user?.userId ?? null,
          },
        });
        partyId = res.insert_party_client_party_t_one?.party_id;
      }
      const base = {
        party_id: partyId!, detail_id: ledgerDetailId,
        balance_date: ledgerDate, amount: Number(ledgerAmount),
        client_id: selectedClient, updated_by: session?.user?.userId ?? null, updated_at: nowStr(),
      };
      if (ledgerEditId) {
        await gql(M_UPDATE_PARTY_LEDGER, { balance_id: ledgerEditId, _set: base });
        toast("Ledger entry updated", "success");
      } else {
        await gql(M_INSERT_PARTY_LEDGER, { object: { ...base, created_by: session?.user?.userId ?? null, created_at: nowStr() } });
        toast("Ledger entry saved", "success");
      }
      closeLedgerModal();
      await refreshCurrentPanel();
    } catch (e: any) {
      toast(e.message || "Save failed", "error");
    } finally {
      setSavingLedger(false);
    }
  }

  function closeLedgerModal() {
    setLedgerModal(false); setLedgerEditId(null); setLedgerPartyId(null);
    setLedgerDetailId(null); setLedgerDate(""); setLedgerAmount("");
    setLedgerPartyName(""); setLedgerPartyPan(""); setLedgerPartyGst("");
    setLedgerPartyType(null); setLedgerPartyStart(""); setLedgerPartyEnd("");
  }

  function openEditLedger(row: LedgerRow) {
    setLedgerEditId(row.balance_id); setLedgerPartyId(row.party_id);
    setLedgerDetailId(row.detail_id); setLedgerDate(row.balance_date?.split("T")[0] ?? "");
    setLedgerAmount(String(row.amount));
    setLedgerPartyName(row.client_party_t?.name ?? "");
    setLedgerPartyPan(row.client_party_t?.pan_no ?? "");
    setLedgerPartyGst(row.client_party_t?.gst_no ?? "");
    setLedgerPartyType(null);
    setLedgerPartyStart(row.client_party_t?.start_date?.split("T")[0] ?? "");
    setLedgerPartyEnd(row.client_party_t?.end_date?.split("T")[0] ?? "");
    setLedgerModal(true);
  }

  // --- Direct upload --------------------------------------------------------

  async function saveDirectUpload() {
    if (!directFile) { toast("Select a file to upload", "warning"); return; }
    if (!selectedClient) return;
    setUploadingDirect(true);
    try {
      const ext = directFile.name.split(".").pop() ?? "pdf";
      const bucket = "client-assets";
      const filePath = `client_other_doc/${selectedClient}/${panelMode}_${Date.now()}.${ext}`;
      const docTypeId = allLov.find(l => l.field_name === "Attachment Type" && l.value.toLowerCase().includes(panelMode === "Part" ? "partner" : "other"))?.lov_id ?? null;

      // 1. Upload file to MinIO
      const fd = new FormData();
      fd.append("file", directFile);
      fd.append("fileName", filePath);
      fd.append("bucket", bucket);
      const uploadRes = await fetch("/api/files/upload", { method: "POST", body: fd });
      const uploadJ = await uploadRes.json();
      if (!uploadRes.ok || !uploadJ.success) throw new Error(uploadJ.error || "File upload failed");

      // 2. Insert record into party_other_document_t
      const odRes = await gql(M_INSERT_OTHER_DOC, {
        object: {
          client_id: selectedClient,
          doc_type_id: directDocTypeId ?? docTypeId,
          created_by: session?.user?.userId ?? null,
        },
      });
      const odId = odRes.insert_party_other_document_t_one?.od_id ?? selectedClient;

      // 3. Insert attachment record linked to the other_document row
      await gql(M_INSERT_ATTACHMENT, {
        object: {
          attachment_type_id: docTypeId,
          attach_path: filePath,
          attach_url: uploadJ.url,
          ref_table: "party_other_document_t",
          ref_id: odId,
          attach_bkt: bucket,
          removed_flag: false,
          created_by: session?.user?.userId ?? null,
        },
      });

      toast("Document uploaded successfully", "success");
      setDirectFile(null);
      setDirectUploadModal(false);
    } catch (e: any) {
      toast(e.message || "Upload failed", "error");
    } finally {
      setUploadingDirect(false);
    }
  }

  // --- Refresh current panel ------------------------------------------------

  async function refreshCurrentPanel() {
    if (!selectedDocReq) return;
    const docLabel = docReqs.find(d => d.doc_id === selectedDocReq)?.lov_t.value ?? "";
    await loadPanel(docLabel);
  }

  // --- Derived filtered attachment type options for modal -------------------

  function filteredAttachTypes() {
    const allowedLabels = ATTACH_TYPE_FILTER[attachModal.attachMode] ?? [];
    return attachTypeOptions.filter(o => allowedLabels.some(al => o.label.toLowerCase().includes(al.toLowerCase())));
  }

  // -------------------------------------------------------------------------
  // RENDER
  // -------------------------------------------------------------------------

  const bizLovOptions = getLov("Business Type");

  if (status === "loading" || !lovLoaded) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-100 flex items-center justify-center">
        <div className="text-gray-500 text-sm animate-pulse">Loading...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-100">
      {/* -- Sticky Header -- */}
      <div className="sticky top-0 z-20 backdrop-blur-xl bg-white/80 border-b border-gray-200/60 shadow-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold bg-gradient-to-r from-indigo-900 to-indigo-600 bg-clip-text text-transparent">
              Document Requirements
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">Manage client business types and document requirements</p>
          </div>
          {selectedClient && (
            <span className="text-xs bg-indigo-50 text-indigo-700 px-3 py-1 rounded-full font-medium border border-indigo-100">
              {clients.find(c => c.client_id === selectedClient)?.legal_name}
            </span>
          )}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6 space-y-6">

        {/* -- Filter Card -- */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
          <div className="grid grid-cols-2 gap-4">
            <FSelect label="Group" value={selectedGroup} options={groupOptions} onChange={v => setSelectedGroup(v as number | null)} placeholder="Select Group" />
            <FSelect
              label="Client" value={selectedClient}
              options={clients.map(c => ({ label: c.legal_name, value: c.client_id }))}
              onChange={v => setSelectedClient(v as number | null)}
              placeholder={loadingClients ? "Loading..." : "Select Client"}
              disabled={!selectedGroup || loadingClients}
            />
          </div>
        </div>

        {selectedClient && (
          <>
            {/* -- Step Indicators -- */}
            <div className="flex items-center gap-2 text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-indigo-700">
                <span className="w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center text-[10px]">1</span>
                Select business types &amp; save
              </span>
              <span className="flex-1 border-t border-dashed border-gray-300" />
              <span className={docReqs.length > 0 ? "flex items-center gap-1.5 font-semibold text-indigo-700" : "flex items-center gap-1.5 font-semibold text-gray-400"}>
                <span className={docReqs.length > 0 ? "w-5 h-5 rounded-full flex items-center justify-center text-[10px] bg-indigo-600 text-white" : "w-5 h-5 rounded-full flex items-center justify-center text-[10px] bg-gray-200 text-gray-500"}>2</span>
                Pick a document requirement
              </span>
              <span className="flex-1 border-t border-dashed border-gray-300" />
              <span className={activePanel ? "flex items-center gap-1.5 font-semibold text-indigo-700" : "flex items-center gap-1.5 font-semibold text-gray-400"}>
                <span className={activePanel ? "w-5 h-5 rounded-full flex items-center justify-center text-[10px] bg-indigo-600 text-white" : "w-5 h-5 rounded-full flex items-center justify-center text-[10px] bg-gray-200 text-gray-500"}>3</span>
                Manage data &amp; attachments
              </span>
            </div>

            {/* -- Business Types Card -- */}
            <div className="bg-gradient-to-br from-indigo-900 to-indigo-700 rounded-2xl shadow-lg p-5 text-white">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-semibold text-sm">Step 1 - Business Types</h2>
                  <p className="text-indigo-300 text-xs mt-0.5">Select all applicable types then click Save</p>
                </div>
                <button
                  onClick={saveBizTypes}
                  disabled={savingBiz}
                  className="bg-white text-indigo-700 text-xs font-semibold px-4 py-1.5 rounded-lg hover:bg-indigo-50 transition-colors disabled:opacity-60"
                >
                  {savingBiz ? "Saving..." : "Save"}
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {bizLovOptions.map(opt => {
                  const checked = selectedBizIds.includes(Number(opt.value));
                  return (
                    <label key={opt.value} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${checked ? "bg-white text-indigo-900" : "bg-indigo-800/50 text-indigo-200 hover:bg-indigo-800"}`}>
                      <input
                        type="checkbox" checked={checked}
                        onChange={e => setSelectedBizIds(prev => e.target.checked ? [...prev, Number(opt.value)] : prev.filter(id => id !== Number(opt.value)))}
                        className="rounded"
                      />
                      {opt.label}
                    </label>
                  );
                })}
              </div>
            </div>

            {/* -- Document Requirement Selector -- */}
            {selectedBizIds.length > 0 && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Step 2 - Document Requirement</p>
                  <button
                    onClick={() => {
                      setAddReqBizId(null);
                      setAddReqDocId(null);
                      setShowAddReqModal(true);
                      if (allDocTypes.length === 0) {
                        gql(Q_ALL_DOC_TYPES)
                          .then(d => setAllDocTypes(d.party_doc_business_t ?? []))
                          .catch((e: any) => toast(e.message || "Failed to load document types", "error"));
                      }
                    }}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 border border-indigo-200 hover:border-indigo-400 px-3 py-1 rounded-lg transition-colors"
                  >
                    + Add Requirement
                  </button>
                </div>
                {docReqs.length === 0 ? (
                  <p className="text-sm text-amber-700 bg-amber-50 border border-amber-100 rounded-xl px-4 py-3">
                    No document requirements found. Save your business type selection first, then use &ldquo;+ Add Requirement&rdquo; to configure one.
                  </p>
                ) : (
                  <div className="flex items-end gap-4">
                    <div className="flex-1">
                      <FSelect
                        label="Select Requirement"
                        value={selectedDocReq}
                        options={docReqs.map(d => ({ label: d.lov_t.value, value: d.doc_id }))}
                        onChange={v => setSelectedDocReq(v as number | null)}
                        placeholder="Choose a document requirement..."
                      />
                    </div>
                    <button
                      onClick={() => {
                        if (!selectedDocReq) { toast("Select a document requirement", "warning"); return; }
                        const label = docReqs.find(d => d.doc_id === selectedDocReq)?.lov_t.value ?? "";
                        loadPanel(label);
                      }}
                      disabled={loadingPanel || !selectedDocReq}
                      className="px-5 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50 flex items-center gap-2"
                    >
                      {loadingPanel ? <span className="animate-spin">Loading...</span> : "Load Data"}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* -- Assets Panel -- */}
            {activePanel === "assets" && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
                  <h2 className="font-bold text-gray-800 text-sm">Assets</h2>
                  <button onClick={openAddAsset} className="bg-indigo-600 text-white text-xs font-semibold px-3 py-1.5 rounded-lg hover:bg-indigo-700 transition-colors">
                    + Add Asset
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 border-b border-gray-100">
                      <tr>
                        {["Asset Name", "Type", "Purchase Date", "Sold Date", "Status", "Actions"].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {assets.length === 0 ? (
                        <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400 text-sm">No assets found</td></tr>
                      ) : assets.map(row => (
                        <tr key={row.asset_id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3 font-medium text-gray-800">{row.asset_name}</td>
                          <td className="px-4 py-3 text-gray-600">{row.lov_asset_type?.value ?? getLovLabel("Asset Type", row.asset_type_id)}</td>
                          <td className="px-4 py-3 text-gray-600">{fmtDate(row.purchase_date)}</td>
                          <td className="px-4 py-3 text-gray-600">{row.sold_date ? fmtDate(row.sold_date) : <span className="text-gray-300">â€”</span>}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${row.active_flag ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-600"}`}>
                              {row.active_flag ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <button onClick={() => openEditAsset(row)} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium">Edit</button>
                              <button onClick={() => openPayments(row.asset_id, row.asset_name)} className="text-xs text-emerald-600 hover:text-emerald-800 font-medium">Payments</button>
                              <button onClick={() => openAttachments("client_asset_t", row.asset_id, "A")} className="text-xs text-gray-500 hover:text-gray-700 font-medium">Attachments</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* -- Accounts Panel -- */}
            {activePanel === "accounts" && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-100">
                  <h2 className="font-bold text-gray-800 text-sm">Accounts</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 border-b border-gray-100">
                      <tr>
                        {["Account Number", "Type", "Institution", "Branch", "Email", "Status", "Actions"].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {accounts.length === 0 ? (
                        <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">No accounts found</td></tr>
                      ) : accounts.map(row => (
                        <tr key={row.account_id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3 font-medium text-gray-800 font-mono text-xs">{row.account_number}</td>
                          <td className="px-4 py-3 text-gray-600">{row.lov_t?.value ?? "â€”"}</td>
                          <td className="px-4 py-3 text-gray-600">{row.fin_ins_t?.ins_name ?? "â€”"}</td>
                          <td className="px-4 py-3 text-gray-600">{row.fin_ins_branch_t?.branch_name ?? "â€”"}</td>
                          <td className="px-4 py-3 text-gray-500 text-xs">{row.acct_email ?? "â€”"}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${row.active_flag ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-600"}`}>
                              {row.active_flag ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <button onClick={() => openAttachments("account_t", row.account_id, "L")} className="text-xs text-gray-500 hover:text-gray-700 font-medium">Attachments</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* -- Ledger Panel -- */}
            {activePanel === "ledger" && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
                  <h2 className="font-bold text-gray-800 text-sm">Party Ledger</h2>
                  <button
                    onClick={() => { closeLedgerModal(); setLedgerModal(true); }}
                    className="bg-indigo-600 text-white text-xs font-semibold px-3 py-1.5 rounded-lg hover:bg-indigo-700 transition-colors"
                  >
                    + Add Entry
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 border-b border-gray-100">
                      <tr>
                        {["Party Name", "PAN", "GST", "Type", "Balance Date", "Amount", "Actions"].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {ledger.length === 0 ? (
                        <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">No ledger entries found</td></tr>
                      ) : ledger.map(row => (
                        <tr key={row.balance_id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3 font-medium text-gray-800">{row.client_party_t?.name ?? "â€”"}</td>
                          <td className="px-4 py-3 text-gray-600 text-xs font-mono">{row.client_party_t?.pan_no ?? "â€”"}</td>
                          <td className="px-4 py-3 text-gray-600 text-xs font-mono">{row.client_party_t?.gst_no ?? "â€”"}</td>
                          <td className="px-4 py-3 text-gray-600">{row.lov_t?.value ?? "â€”"}</td>
                          <td className="px-4 py-3 text-gray-600">{fmtDate(row.balance_date)}</td>
                          <td className="px-4 py-3 text-right font-medium text-gray-800">{fmtAmt(row.amount)}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <button onClick={() => openEditLedger(row)} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium">Edit</button>
                              <button onClick={() => openAttachments("client_party_ledger_t", row.balance_id, "L")} className="text-xs text-gray-500 hover:text-gray-700 font-medium">Attachments</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* -- Investments Panel -- */}
            {activePanel === "investments" && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
                  <h2 className="font-bold text-gray-800 text-sm">Investments</h2>
                  <button
                    onClick={() => { closeInvestModal(); setInvestModal(true); }}
                    className="bg-indigo-600 text-white text-xs font-semibold px-3 py-1.5 rounded-lg hover:bg-indigo-700 transition-colors"
                  >
                    + Add Investment
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 border-b border-gray-100">
                      <tr>
                        {["Type", "Name / Account", "PAN", "Bank", "Amount", "Start Date", "End Date", "Status", "Actions"].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {investments.length === 0 ? (
                        <tr><td colSpan={9} className="px-4 py-10 text-center text-gray-400">No investments found</td></tr>
                      ) : investments.map(row => (
                        <tr key={row.investment_id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3 text-gray-600">{row.lov_t?.value ?? "â€”"}</td>
                          <td className="px-4 py-3 font-medium text-gray-800">{row.invst_name || row.account_no || "â€”"}</td>
                          <td className="px-4 py-3 text-gray-600 text-xs font-mono">{row.invst_pan ?? "â€”"}</td>
                          <td className="px-4 py-3 text-gray-600">{row.fin_ins_t?.ins_name ?? "â€”"}</td>
                          <td className="px-4 py-3 text-right font-medium text-gray-800">{fmtAmt(row.amount)}</td>
                          <td className="px-4 py-3 text-gray-600">{fmtDate(row.start_date)}</td>
                          <td className="px-4 py-3 text-gray-600">{row.end_date ? fmtDate(row.end_date) : <span className="text-gray-300">â€”</span>}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${row.active_flag ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-600"}`}>
                              {row.active_flag ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <button onClick={() => openEditInvest(row)} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium">Edit</button>
                              <button onClick={() => openAttachments("client_investment_t", row.investment_id, "I")} className="text-xs text-gray-500 hover:text-gray-700 font-medium">Attachments</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* -- Stocks Panel -- */}
            {activePanel === "stocks" && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
                  <h2 className="font-bold text-gray-800 text-sm">Closing Stock</h2>
                  <button
                    onClick={() => { closeStockModal(); setStockModal(true); }}
                    className="bg-indigo-600 text-white text-xs font-semibold px-3 py-1.5 rounded-lg hover:bg-indigo-700 transition-colors"
                  >
                    + Add Stock
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 border-b border-gray-100">
                      <tr>
                        {["Stock Name", "Quantity", "Value (â‚¹)", "Stock Date", "Actions"].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {stocks.length === 0 ? (
                        <tr><td colSpan={5} className="px-4 py-10 text-center text-gray-400">No stock entries found</td></tr>
                      ) : stocks.map(row => (
                        <tr key={row.stock_id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3 font-medium text-gray-800">{row.name}</td>
                          <td className="px-4 py-3 text-gray-600">{row.quantity}</td>
                          <td className="px-4 py-3 text-right font-medium text-gray-800">{fmtAmt(row.value)}</td>
                          <td className="px-4 py-3 text-gray-600">{fmtDate(row.stock_date)}</td>
                          <td className="px-4 py-3">
                            <button onClick={() => openEditStock(row)} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium">Edit</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* -- Direct Upload Panel -- */}
            {activePanel === "direct-upload" && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
                <h2 className="font-bold text-gray-800 text-sm mb-4">{directDocType} â€” Upload Document</h2>
                <div className="flex items-end gap-4">
                  <div className="flex-1">
                    <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide block mb-1">File</label>
                    <input
                      type="file" accept=".pdf,.jpg,.jpeg,.png"
                      onChange={e => setDirectFile(e.target.files?.[0] ?? null)}
                      className="border border-gray-200 rounded-lg px-3 py-2 text-sm w-full"
                    />
                  </div>
                  <button
                    onClick={() => setDirectUploadModal(true)}
                    disabled={!directFile}
                    className="px-5 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
                  >
                    Upload
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* ----------------------------------------------------------------------
          MODALS
      ---------------------------------------------------------------------- */}

      {/* -- Attachment Modal -- */}
      <Modal open={attachModal.open} onClose={() => setAttachModal(p => ({ ...p, open: false }))} title="Attachments" size="lg">
        {loadingAttach ? (
          <div className="text-center py-8 text-gray-400 animate-pulse">Loading...</div>
        ) : (
          <div className="space-y-5">
            {/* Existing attachments */}
            {attachments.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Uploaded Files</p>
                {attachments.map(att => (
                  <div key={att.attachment_id} className="flex items-center justify-between p-3 bg-gray-50 rounded-xl">
                    <div className="flex items-center gap-3">
                      <span className="text-2xl">ðŸ“Ž</span>
                      <div>
                        <p className="text-sm font-medium text-gray-700">{getLovLabel("Attachment Type", att.attachment_type_id)}</p>
                        <p className="text-xs text-gray-400 truncate max-w-xs">{att.attach_path}</p>
                      </div>
                    </div>
                    <a href={att.attach_url} target="_blank" rel="noreferrer" className="text-xs text-indigo-600 hover:underline">View</a>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-400 text-center py-4">No attachments uploaded yet</p>
            )}

            {/* Upload new */}
            <div className="border-t border-gray-100 pt-4 space-y-3">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Add New Attachment</p>
              <FSelect label="Attachment Type" value={attachTypeId}
                options={filteredAttachTypes()}
                onChange={v => setAttachTypeId(v as number | null)}
              />
              <div>
                <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide block mb-1">File</label>
                <input type="file" onChange={e => setAttachFile(e.target.files?.[0] ?? null)} className="border border-gray-200 rounded-lg px-3 py-2 text-sm w-full text-gray-900" />
              </div>
              <button
                onClick={uploadAttachment}
                disabled={uploadingAttach || !attachFile || !attachTypeId}
                className="w-full py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
              >
                {uploadingAttach ? "Uploading..." : "Upload Attachment"}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* -- Asset Modal -- */}
      <Modal open={assetModal} onClose={closeAssetModal} title={assetEditId ? "Edit Asset" : "Add Asset"} size="md">
        {(() => {
          const isCV = panelMode === "C";
          const isVehicle = isCV || getLovLabel("Asset Type", assetTypeId).toLowerCase().includes("vehicle");
          const assetNameLabel = isVehicle ? "Vehicle Reg No" : "Asset Name";
          const assetNamePlaceholder = isVehicle ? "e.g. MH12AB1234" : "Enter asset name";
          return (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <FInput label="Purchase Date" value={assetPurchaseDate} onChange={setAssetPurchaseDate} type="date" required />
                {isCV ? (
                  <div>
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Asset Type</p>
                    <p className="text-sm font-medium text-gray-700 py-2 px-3 bg-gray-50 rounded-lg border border-gray-200">Commercial Vehicle</p>
                  </div>
                ) : (
                  <FSelect label="Asset Type" value={assetTypeId} options={assetTypeOptions} onChange={v => setAssetTypeId(v as number | null)} required />
                )}
              </div>
              <FInput label={assetNameLabel} value={assetName} onChange={setAssetName} placeholder={assetNamePlaceholder} required />
              <div className="grid grid-cols-2 gap-3">
                <FInput label="Purchase From Party" value={assetPurchaseFrom} onChange={setAssetPurchaseFrom} placeholder="Seller / dealer name" />
                <FInput label="Seller GSTN" value={assetGstn} onChange={setAssetGstn} placeholder="e.g. 27AAAAA0000A1Z5" />
              </div>
              <FInput label="Sold Date (if sold)" value={assetSoldDate} onChange={setAssetSoldDate} type="date" />
              <div className="flex gap-3 pt-2">
                <button onClick={closeAssetModal} className="flex-1 py-2 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50 transition-colors">Cancel</button>
                <button onClick={saveAsset} disabled={savingAsset} className="flex-1 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50">
                  {savingAsset ? "Saving..." : assetEditId ? "Update" : "Save"}
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* -- Investment Modal -- */}
      <Modal open={investModal} onClose={closeInvestModal} title={investEditId ? "Edit Investment" : "Add Investment"} size="lg">
        <div className="space-y-4">
          <FSelect label="Investment Type" value={investTypeId} options={investTypeOptions} onChange={v => setInvestTypeId(v as number | null)} required />
          {investTypeId && (
            <>
              {(getLovLabel("Investment Type", investTypeId).toLowerCase().includes("fd") || getLovLabel("Investment Type", investTypeId).toLowerCase().includes("fixed")) ? (
                <>
                  <FSelect
                    label="Bank" value={investBankId}
                    options={finInsts.map(i => ({ label: i.ins_name, value: i.ins_id }))}
                    onChange={v => { setInvestBankId(v as number | null); if (v) loadInvestBranches(Number(v)); setInvestBranchId(null); }}
                    required
                  />
                  <FSelect label="Branch" value={investBranchId} options={investBranches.map(b => ({ label: b.branch_name, value: b.ins_branch_id }))} onChange={v => setInvestBranchId(v as number | null)} />
                  <FInput label="Account Number" value={investAccNo} onChange={setInvestAccNo} placeholder="FD Account Number" required />
                </>
              ) : (
                <>
                  <FInput label="Investment Name" value={investName} onChange={setInvestName} placeholder="Name of investment" required />
                  <FInput label="PAN / ID Proof" value={investPan} onChange={setInvestPan} placeholder="PAN Number" required />
                </>
              )}
              <FInput label="Amount" value={investAmount} onChange={setInvestAmount} type="number" placeholder="0.00" required />
              <div className="grid grid-cols-2 gap-4">
                <FInput label="Start Date" value={investStartDate} onChange={setInvestStartDate} type="date" required />
                <FInput label="End Date" value={investEndDate} onChange={setInvestEndDate} type="date" />
              </div>
            </>
          )}
          <div className="flex gap-3 pt-2">
            <button onClick={closeInvestModal} className="flex-1 py-2 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50 transition-colors">Cancel</button>
            <button onClick={saveInvestment} disabled={savingInvest} className="flex-1 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50">
              {savingInvest ? "Saving..." : investEditId ? "Update" : "Save"}
            </button>
          </div>
        </div>
      </Modal>

      {/* -- Stock Modal -- */}
      <Modal open={stockModal} onClose={closeStockModal} title={stockEditId ? "Edit Stock" : "Add Stock"} size="md">
        <div className="space-y-4">
          <FInput label="Stock Name" value={stockName} onChange={setStockName} placeholder="Stock name" required />
          <div className="grid grid-cols-2 gap-4">
            <FInput label="Quantity" value={stockQty} onChange={setStockQty} type="number" placeholder="0" required />
            <FInput label="Value (â‚¹)" value={stockValue} onChange={setStockValue} type="number" placeholder="0.00" required />
          </div>
          <FInput label="Stock Date" value={stockDate} onChange={setStockDate} type="date" required />
          <div className="flex gap-3 pt-2">
            <button onClick={closeStockModal} className="flex-1 py-2 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50 transition-colors">Cancel</button>
            <button onClick={saveStock} disabled={savingStock} className="flex-1 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50">
              {savingStock ? "Saving..." : stockEditId ? "Update" : "Save"}
            </button>
          </div>
        </div>
      </Modal>

      {/* -- Ledger Modal -- */}
      <Modal open={ledgerModal} onClose={closeLedgerModal} title={ledgerEditId ? "Edit Ledger Entry" : "Add Ledger Entry"} size="lg">
        <div className="space-y-4">
          <div className="bg-indigo-50 rounded-xl p-4 space-y-3">
            <p className="text-xs font-semibold text-indigo-700 uppercase tracking-wide">
              {ledgerEditId ? "Party Details" : "Select or Add Party"}
            </p>
            {!ledgerEditId && (
              <FSelect
                label="Existing Party"
                value={ledgerPartyId}
                options={partyClients.map(p => ({ label: `${p.name}${p.pan_no ? ` (${p.pan_no})` : ""}`, value: p.party_id }))}
                onChange={v => setLedgerPartyId(v as number | null)}
                placeholder="Select existing party or fill below to create new..."
              />
            )}
            {!ledgerPartyId && (
              <div className="space-y-3">
                <FInput label="Party Name" value={ledgerPartyName} onChange={setLedgerPartyName} placeholder="Full party name" required />
                <div className="grid grid-cols-2 gap-3">
                  <FInput label="PAN" value={ledgerPartyPan} onChange={setLedgerPartyPan} placeholder="ABCDE1234F" />
                  <FInput label="GST No." value={ledgerPartyGst} onChange={setLedgerPartyGst} placeholder="GST Number" />
                </div>
                <FSelect label="Party Type" value={ledgerPartyType} options={clientPartyTypeOptions} onChange={v => setLedgerPartyType(v as number | null)} />
                <div className="grid grid-cols-2 gap-3">
                  <FInput label="Start Date" value={ledgerPartyStart} onChange={setLedgerPartyStart} type="date" />
                  <FInput label="End Date" value={ledgerPartyEnd} onChange={setLedgerPartyEnd} type="date" />
                </div>
              </div>
            )}
          </div>
          <FSelect label="Ledger Type" value={ledgerDetailId} options={clientPartyTypeOptions} onChange={v => setLedgerDetailId(v as number | null)} required />
          <div className="grid grid-cols-2 gap-4">
            <FInput label="Balance Date" value={ledgerDate} onChange={setLedgerDate} type="date" required />
            <FInput label="Amount (â‚¹)" value={ledgerAmount} onChange={setLedgerAmount} type="number" placeholder="0.00" required />
          </div>
          <div className="flex gap-3 pt-2">
            <button onClick={closeLedgerModal} className="flex-1 py-2 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50 transition-colors">Cancel</button>
            <button onClick={saveLedger} disabled={savingLedger} className="flex-1 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50">
              {savingLedger ? "Saving..." : ledgerEditId ? "Update" : "Save"}
            </button>
          </div>
        </div>
      </Modal>

      {/* -- Direct Upload Confirm Modal -- */}
      <Modal open={directUploadModal} onClose={() => setDirectUploadModal(false)} title={`Upload ${directDocType}`} size="sm">
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Upload <strong>{directFile?.name}</strong> as <em>{directDocType}</em> for this client?
          </p>
          <div className="flex gap-3">
            <button onClick={() => setDirectUploadModal(false)} className="flex-1 py-2 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50">Cancel</button>
            <button onClick={saveDirectUpload} disabled={uploadingDirect} className="flex-1 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 disabled:opacity-50">
              {uploadingDirect ? "Uploading..." : "Confirm Upload"}
            </button>
          </div>
        </div>
      </Modal>

      {/* -- Payments Modal (per Asset) -- */}
      <Modal open={paymentsModal} onClose={() => { setPaymentsModal(false); resetPayForm(); }} title={`Payments — ${paymentAssetName}`} size="xl">
        <div className="space-y-5">
          {/* Payment history */}
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Payment History</p>
            {loadingPayments ? (
              <p className="text-sm text-gray-400 py-4 text-center animate-pulse">Loading...</p>
            ) : payments.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-4">No payments recorded yet</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-gray-100">
                <table className="w-full text-xs">
                  <thead className="bg-gray-50">
                    <tr>
                      {["Date", "Bank", "Branch", "Account No", "Mode", "Loan Type", "Ref No", "Amount"].map(h => (
                        <th key={h} className="px-3 py-2 text-left font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
                      ))}
                      <th className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {payments.map(p => (
                      <tr key={p.payment_id} className="hover:bg-gray-50">
                        <td className="px-3 py-2 text-gray-700">{fmtDate(p.payment_date)}</td>
                        <td className="px-3 py-2 text-gray-600">{p.fin_ins_t?.ins_name ?? "--"}</td>
                        <td className="px-3 py-2 text-gray-600">{p.fin_ins_branch_t?.branch_name ?? "--"}</td>
                        <td className="px-3 py-2 font-mono text-gray-700">{p.account_no ?? "--"}</td>
                        <td className="px-3 py-2 text-gray-600">{p.lov_t?.value ?? "--"}</td>
                        <td className="px-3 py-2 text-gray-600">{p.fins_account_t?.cv_loan_typ ?? "--"}</td>
                        <td className="px-3 py-2 text-gray-600">{p.ref_no ?? "--"}</td>
                        <td className="px-3 py-2 text-right font-semibold text-gray-800">{fmtAmt(p.amount)}</td>
                        <td className="px-3 py-2">
                          <button onClick={() => openEditPayment(p)} className="text-indigo-600 hover:text-indigo-800 font-medium">Edit</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Add / Edit payment form */}
          <div className="border-t border-gray-100 pt-4">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">{payEditId ? "Edit Payment" : "Add Payment"}</p>
            {(() => {
              const modeLabel = payModeId ? getLovLabel("Payment Type", payModeId).toLowerCase() : "";
              const isCash = modeLabel.includes("cash");
              const isLoan = modeLabel.includes("loan") || modeLabel.includes("emi") || modeLabel.includes("mortgage");
              const showBank = Boolean(payModeId) && !isCash;
              return (
                <div className="space-y-3">
                  {/* Row 1: Date | Mode | Amount | File — always 4 cols, no layout shift */}
                  <div className="grid grid-cols-4 gap-3 items-end">
                    <FInput label="Payment Date" value={payDate} onChange={setPayDate} type="date" required />
                    <FSelect label="Payment Mode" value={payModeId} options={getLov("Payment Type")} onChange={v => { setPayModeId(v as number | null); if (!v) { setPayBankId(null); setPayBranchId(null); } }} required />
                    <FInput label="Amount (Rs.)" value={payAmount} onChange={setPayAmount} type="number" placeholder="0.00" required />
                    <div>
                      <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-1">
                        {isLoan ? "Repayment Schedule" : "Payment Proof"}
                      </p>
                      <label className={`cursor-pointer inline-flex items-center gap-1 text-xs font-semibold px-3 py-2.5 rounded-xl transition-colors whitespace-nowrap w-full justify-center ${payModeId ? "bg-indigo-700 hover:bg-indigo-800 text-white" : "bg-gray-100 text-gray-300 cursor-not-allowed pointer-events-none"}`}>
                        {payFile ? `✓ ${payFile.name.slice(0, 12)}…` : "Select Files"}
                        {payModeId && <input type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png" onChange={e => setPayFile(e.target.files?.[0] ?? null)} />}
                      </label>
                    </div>
                  </div>

                  {/* Bank fields — only for non-cash */}
                  {showBank && (
                    <div className="grid grid-cols-4 gap-3">
                      <FSelect
                        label="Bank Name" value={payBankId}
                        options={finInsts.map(i => ({ label: i.ins_name, value: i.ins_id }))}
                        onChange={v => { setPayBankId(v as number | null); setPayBranchId(null); if (v) loadPayBranches(Number(v)); }}
                        required
                      />
                      <FSelect
                        label="Branch Name" value={payBranchId}
                        options={payBranches.map(b => ({ label: b.branch_name, value: b.ins_branch_id }))}
                        onChange={v => setPayBranchId(v as number | null)}
                      />
                      <FInput label="Account No" value={payAccNo} onChange={setPayAccNo} placeholder="Loan / Account No" />
                      <FInput label="Ref No" value={payRefNo} onChange={setPayRefNo} placeholder="Cheque / Ref No" />
                    </div>
                  )}

                  {/* Loan-specific: CV Loan type */}
                  {isLoan && (
                    <FSelect label="CV Loan Type" value={payCvLoan} options={getLov("CV Loan")} onChange={v => setPayCvLoan(v as number | null)} placeholder="If CV loan, select type..." />
                  )}
                </div>
              );
            })()}
          </div>

          <div className="flex gap-3 pt-1">
            {payEditId && <button onClick={resetPayForm} className="py-2 px-4 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50">Clear</button>}
            <button onClick={() => { setPaymentsModal(false); resetPayForm(); }} className="flex-1 py-2 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50">Close</button>
            <button onClick={savePayment} disabled={savingPayment} className="flex-1 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 disabled:opacity-50">
              {savingPayment ? "Saving..." : payEditId ? "Update Payment" : "Save Payment"}
            </button>
          </div>
        </div>
      </Modal>

      {/* -- Add Requirement Modal -- */}      <Modal open={showAddReqModal} onClose={() => setShowAddReqModal(false)} title="Add Document Requirement" size="sm">
        <div className="space-y-4">
          <FSelect
            label="Business Type"
            value={addReqBizId}
            options={bizTypes.filter(b => b.active_flag).map(b => ({ label: b.lov_t.value, value: b.busisness_id }))}
            onChange={v => setAddReqBizId(v as number | null)}
            placeholder="Select a business type..."
          />
          <FSelect
            label="Document Type"
            value={addReqDocId}
            options={allDocTypes.map(d => ({ label: d.lov_t.value, value: d.doc_id }))}
            onChange={v => setAddReqDocId(v as number | null)}
            placeholder="Select a document type..."
          />
          {allDocTypes.length === 0 && (
            <p className="text-xs text-gray-400">No document types configured yet. Add LOV entries under the relevant field first.</p>
          )}
          <div className="flex gap-3 pt-1">
            <button onClick={() => setShowAddReqModal(false)} className="flex-1 py-2 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50">Cancel</button>
            <button onClick={addDocReq} disabled={addReqSaving || !addReqBizId || !addReqDocId} className="flex-1 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 disabled:opacity-50">
              {addReqSaving ? "Saving..." : "Add Requirement"}
            </button>
          </div>
        </div>
      </Modal>

      <ToastContainer toasts={toasts} />
    </div>
  );
}
