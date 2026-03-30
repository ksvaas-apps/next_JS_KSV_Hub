"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useSession } from "next-auth/react";
import { useLOV } from "@/app/hooks/useLOV";
import PageHeader from "../../components/PageHeader";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function generateMonthOptions() {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
                  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const options: { label: string; value: string }[] = [];
  const now = new Date();
  // Start from previous month (index 1) for last 24 months
  for (let i = 1; i <= 24; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const label = `${months[d.getMonth()]}-${d.getFullYear().toString().slice(-2)}`;
    options.push({ label, value: label });
  }
  return options;
}

const MONTH_OPTIONS = generateMonthOptions();

/**
 * Parse "MMM-YY" (e.g. "Mar-25") into { month: "Mar", financialYear: "2024-25" }.
 * India GST FY: Apr–Mar. Jan/Feb/Mar belong to the previous calendar year's FY.
 */
function parseMonthYear(mmYY: string): { month: string; financialYear: string } {
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const [mon, yyStr] = mmYY.split("-");
  const yy = parseInt(yyStr, 10);
  const fullYear = yy + 2000;
  const monthIdx = months.indexOf(mon); // 0-based

  let fyStart: number;
  if (monthIdx >= 3) {
    // Apr–Dec: FY starts this year
    fyStart = fullYear;
  } else {
    // Jan–Mar: FY started the previous year
    fyStart = fullYear - 1;
  }
  return {
    month: mon,
    financialYear: `${fyStart}-${String(fyStart + 1).slice(-2)}`,
  };
}

function fmt(n: number | null | undefined): string {
  if (n === null || n === undefined || isNaN(Number(n))) return "—";
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(n));
}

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
  query gst_clients_credit_ledger {
    party_client_t(
      where: {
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
      }
      order_by: [{ trade_name: asc }]
    ) {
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

/** Step 1: get the gst_rec_id for the selected client/GSTN/period */
const QUERY_GST_REC = `
  query fetch_gst_rec(
    $where: inv_processing_gst_reconciliation_t_bool_exp = {}
  ) {
    inv_processing_gst_reconciliation_t(
      where: $where
      limit: 1
      order_by: [{ gst_rec_id: desc }]
    ) {
      gst_rec_id
    }
  }
`;

/** Step 2: fetch challans + ledger history using gst_rec_id */
const QUERY_CREDIT_LEDGER = `
  query fetch_credit_ledger(
    $where1: inv_processing_ledger_history_t_bool_exp = {}
  ) {
    inv_processing_ledger_history_t(where: $where1) {
      ledger_id
      credit_ledger
      disable_flag
      manual_validation
      gst_rec_id
    }
  }
`;

const MUTATION_SET_VALIDATED = `
  mutation set_manual_validation(
    $ledger_id: Int!
    $_set: inv_processing_ledger_history_t_set_input = {}
  ) {
    update_inv_processing_ledger_history_t_by_pk(
      pk_columns: { ledger_id: $ledger_id }
      _set: $_set
    ) {
      ledger_id
      manual_validation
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

interface TaxValues {
  igst: number;
  cgst: number;
  sgst: number;
}

/** Shape of `credit_ledger` JSONB column */
interface CreditLedgerJson {
  prev_cash_ledger_balance:    TaxValues; // Opening Cash Balance
  closing_cash_credit_final:   TaxValues; // Net Cash Balance
  previous_balance:            TaxValues; // Opening Credit Balance
  purchase_summary:            TaxValues; // Current Purchase Credit Balance
  credit_available:            TaxValues; // Available Credit Balance (opening + purchase)
  sales_summary:               TaxValues; // Current Month Sales
  balance_to_be_adjusted:      TaxValues; // Final Sales (balance to be adjusted)
  one_percent_tax:             TaxValues; // Less 1%
  closing_credit_final:        TaxValues; // Net Credit Balance
  late_fee_division:           TaxValues; // Late Fee
}

interface LedgerRow {
  ledger_id: number;
  credit_ledger: CreditLedgerJson;
  disable_flag: boolean;
  manual_validation: boolean;
  gst_rec_id: number;
}

// ─── Micro-components ─────────────────────────────────────────────────────────

function Spinner({ sm }: { sm?: boolean }) {
  const h = sm ? "h-3.5 w-3.5" : "h-5 w-5";
  return <div className={`animate-spin rounded-full ${h} border-b-2 border-white`} />;
}

function LoadingCenter({ text = "Loading…" }: { text?: string }) {
  return (
    <div className="flex items-center justify-center py-20">
      <div className="text-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600 mx-auto mb-3" />
        <p className="text-slate-500 text-xs">{text}</p>
      </div>
    </div>
  );
}

function FSelect({
  label,
  value,
  options,
  onChange,
  placeholder,
  disabled,
  loading,
}: {
  label: string;
  value: string;
  options: { label: string; value: string | number }[];
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
        {label}
      </label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled || loading}
        className="px-2.5 py-1.5 text-xs text-slate-800 border border-slate-200 rounded-lg bg-white
          focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition
          disabled:bg-slate-50 disabled:text-slate-400"
      >
        <option value="">{loading ? "Loading…" : (placeholder ?? `Select ${label}…`)}</option>
        {options.map((o) => (
          <option key={o.value} value={String(o.value)}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

function Toast({
  type,
  msg,
  onClose,
}: {
  type: "success" | "error" | "info" | "warning";
  msg: string;
  onClose: () => void;
}) {
  const styles: Record<string, string> = {
    success: "bg-emerald-50 border-emerald-200 text-emerald-800",
    error:   "bg-red-50 border-red-200 text-red-800",
    info:    "bg-blue-50 border-blue-200 text-blue-800",
    warning: "bg-amber-50 border-amber-200 text-amber-800",
  };
  const icons: Record<string, string> = { success: "✓", error: "✕", info: "ℹ", warning: "⚠" };
  return (
    <div className={`fixed bottom-4 right-4 z-[9999] flex items-center gap-3 px-4 py-3 rounded-xl
      border shadow-lg text-xs font-medium max-w-sm ${styles[type]}`}>
      <span className="font-bold text-base leading-none">{icons[type]}</span>
      <span className="flex-1">{msg}</span>
      <button onClick={onClose} className="opacity-60 hover:opacity-100 transition ml-2 text-sm leading-none">×</button>
    </div>
  );
}

function Modal({
  children,
  onClose,
  size = "md",
}: {
  children: React.ReactNode;
  onClose: () => void;
  size?: "sm" | "md" | "lg";
}) {
  const widths = { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl" };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className={`bg-white rounded-2xl shadow-2xl border border-slate-200 w-full ${widths[size]} relative overflow-hidden`}>
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 transition z-10"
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

function ModalHeader({
  icon,
  title,
  subtitle,
  colorClass = "bg-indigo-50 text-indigo-600",
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  colorClass?: string;
}) {
  return (
    <div className="px-6 pt-6 pb-4 border-b border-slate-100 pr-12">
      <div className="flex items-center gap-3">
        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${colorClass}`}>
          {icon}
        </div>
        <div>
          <h3 className="text-sm font-bold text-slate-800">{title}</h3>
          {subtitle && <p className="text-[10px] text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
      </div>
    </div>
  );
}

function ModalFooter({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
      {children}
    </div>
  );
}

function TaxRow({
  label,
  vals,
  highlight = false,
  bold = false,
  dimmed = false,
}: {
  label: string;
  vals: TaxValues;
  highlight?: boolean;
  bold?: boolean;
  dimmed?: boolean;
}) {
  const rowCls = highlight ? "bg-indigo-50/60" : dimmed ? "bg-slate-50/50" : "bg-white";
  const labelCls = bold
    ? "text-xs font-bold text-indigo-900"
    : dimmed ? "text-xs text-slate-500" : "text-xs text-slate-700";
  const valCls = bold
    ? "text-xs font-bold text-right text-indigo-900"
    : "text-xs text-right text-slate-700 tabular-nums";
  return (
    <tr className={`${rowCls} border-b border-slate-100`}>
      <td className={`px-4 py-2.5 ${labelCls}`}>{label}</td>
      <td className={`px-4 py-2.5 ${valCls}`}>{fmt(vals.igst)}</td>
      <td className={`px-4 py-2.5 ${valCls}`}>{fmt(vals.cgst)}</td>
      <td className={`px-4 py-2.5 ${valCls}`}>{fmt(vals.sgst)}</td>
    </tr>
  );
}

function SectionHeader({ label }: { label: string }) {
  return (
    <tr>
      <td colSpan={4} className="px-4 py-1.5 bg-slate-50 text-[9px] font-bold text-slate-400 uppercase tracking-widest">
        {label}
      </td>
    </tr>
  );
}

function Divider() {
  return (
    <tr>
      <td colSpan={4} className="px-4 py-px">
        <div className="h-px bg-indigo-200/50" />
      </td>
    </tr>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CreditLedgerPage() {
  const { data: session, status } = useSession();
  const { data: lovData, loading: lovLoading } = useLOV(["Group"]);

  // ── Client list ────────────────────────────────────────────────────────────
  const [clients, setClients] = useState<GstClient[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);

  // ── Filters ────────────────────────────────────────────────────────────────
  const [fGroup,  setFGroup]  = useState("");
  const [fClient, setFClient] = useState("");
  const [fGstn,   setFGstn]   = useState(""); // reg_typ_id (for display), but we use reg_no for query
  const [fPeriod, setFPeriod] = useState(MONTH_OPTIONS[0]?.value ?? "");

  // ── Ledger data ────────────────────────────────────────────────────────────
  const [ledger,      setLedger]      = useState<LedgerRow | null>(null);
  const [gstRecId,    setGstRecId]    = useState<number | null>(null);
  const [fetching,    setFetching]    = useState(false);
  const [fetched,     setFetched]     = useState(false);

  // ── Verify ─────────────────────────────────────────────────────────────────
  const [verifying, setVerifying] = useState(false);

  // ── Modals ─────────────────────────────────────────────────────────────────
  const [showGenModal, setShowGenModal] = useState(false);
  const [genLateFee,   setGenLateFee]   = useState("0");
  const [generating,   setGenerating]   = useState(false);

  // ── Toast ──────────────────────────────────────────────────────────────────
  const [toast, setToast] = useState<{ type: "success" | "error" | "info" | "warning"; msg: string } | null>(null);
  const showToast = useCallback((type: "success" | "error" | "info" | "warning", msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 5000);
  }, []);

  // ── Derived options ────────────────────────────────────────────────────────
  const groupOptions = useMemo(() => {
    const inClients = new Set(clients.map((c) => String(c.group_id)));
    return (lovData["Group"] ?? [])
      .filter((g) => inClients.has(String(g.value)))
      .map((g) => ({ label: g.label, value: String(g.value) }));
  }, [lovData, clients]);

  const clientOptions = useMemo(
    () =>
      clients
        .filter((c) => !fGroup || String(c.group_id) === fGroup)
        .map((c) => ({ label: c.trade_name, value: String(c.client_id) })),
    [clients, fGroup]
  );

  const gstnOptions = useMemo(() => {
    const c = clients.find((x) => String(x.client_id) === fClient);
    return (c?.reg_nos ?? []).map((r) => ({ label: r.reg_no, value: String(r.reg_typ_id) }));
  }, [clients, fClient]);

  const selectedClient = useMemo(
    () => clients.find((c) => String(c.client_id) === fClient) ?? null,
    [clients, fClient]
  );

  /** The actual GSTN string (reg_no) — used as the filter value in queries */
  const selectedGstnNo = useMemo(() => {
    const c = clients.find((x) => String(x.client_id) === fClient);
    return c?.reg_nos.find((r) => String(r.reg_typ_id) === fGstn)?.reg_no ?? null;
  }, [clients, fClient, fGstn]);

  const canFetch = !!(fClient && fGstn && fPeriod);

  const isLocked = ledger?.disable_flag || ledger?.manual_validation;

  // ── Effects ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (status !== "authenticated") return;
    fetchClients();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  useEffect(() => {
    setFClient(""); setFGstn(""); resetState();
  }, [fGroup]);

  useEffect(() => {
    setFGstn(""); resetState();
  }, [fClient]);

  useEffect(() => {
    resetState();
  }, [fGstn, fPeriod]);

  useEffect(() => {
    if (gstnOptions.length === 1) setFGstn(String(gstnOptions[0].value));
  }, [gstnOptions]);

  function resetState() {
    setLedger(null);
    setGstRecId(null);
    setFetched(false);
  }

  // ── Fetchers ───────────────────────────────────────────────────────────────
  async function fetchClients() {
    setClientsLoading(true);
    try {
      const data = await gql(QUERY_GST_CLIENTS);
      setClients(
        (data?.party_client_t ?? []).map((r: any) => ({
          client_id:  r.client_id,
          trade_name: r.trade_name ?? "—",
          group_id:   r.group_id ?? 0,
          reg_nos:    r.reg_typ_ts ?? [],
        }))
      );
    } catch (e: any) {
      showToast("error", e.message || "Failed to load clients");
    } finally {
      setClientsLoading(false);
    }
  }

  async function handleFetch() {
    if (!canFetch || !selectedGstnNo) {
      showToast("warning", "Please select Group, Client, GSTN and Period.");
      return;
    }
    setFetching(true);
    resetState();
    try {
      // Step 1: get gst_rec_id
      const { month, financialYear } = parseMonthYear(fPeriod);
      const recData = await gql(QUERY_GST_REC, {
        where: {
          client_id:      { _eq: Number(fClient) },
          gst_no:         { _eq: selectedGstnNo },
          financial_year: { _eq: financialYear },
          month:          { _eq: month },
        },
      });
      const recs: any[] = recData?.inv_processing_gst_reconciliation_t ?? [];
      if (recs.length === 0) {
        showToast("warning", "No GST reconciliation found for this period. Please upload GSTR1 and GST2B JSON first.");
        setFetched(true);
        return;
      }
      const recId = Number(recs[0].gst_rec_id);
      setGstRecId(recId);

      // Step 2: fetch ledger
      const ledgerData = await gql(QUERY_CREDIT_LEDGER, {
        where1: {
          gst_rec_id: { _eq: recId },
        },
      });
      const rows: any[] = ledgerData?.inv_processing_ledger_history_t ?? [];
      if (rows.length === 0) {
        showToast("info", "Credit Ledger doesn't exist for this period. Click Generate to create it.");
        setLedger(null);
      } else {
        setLedger(rows[0] as LedgerRow);
      }
      setFetched(true);
    } catch (e: any) {
      showToast("error", e.message || "Fetch failed");
    } finally {
      setFetching(false);
    }
  }

  // ── Generate Ledger ────────────────────────────────────────────────────────
  function openGenModal() {
    if (!canFetch) {
      showToast("warning", "Please select Client, GSTN and Period first.");
      return;
    }
    setGenLateFee("0");
    setShowGenModal(true);
  }

  async function handleGenerate() {
    if (!gstRecId) {
      showToast("error", "No GST reconciliation record found. Fetch data first.");
      return;
    }
    setGenerating(true);
    try {
      const res = await fetch("/api/process-ledger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          old_gst_rec_id: ledger?.gst_rec_id ?? null,
          new_gst_rec_id: gstRecId,
          late_fee: parseFloat(genLateFee) || 0,
        }),
      });
      const result = await res.json();
      if (!res.ok || result.status !== "success") {
        throw new Error(result.message || result.error || "Generate failed");
      }
      showToast("success", "Credit Ledger generated successfully.");
      setShowGenModal(false);
      // Reload using the returned ledger_id if available
      if (result.ledger_id) {
        const ledgerData = await gql(QUERY_CREDIT_LEDGER, {
          where1: { ledger_id: { _eq: result.ledger_id } },
        });
        const rows: any[] = ledgerData?.inv_processing_ledger_history_t ?? [];
        if (rows.length > 0) setLedger(rows[0] as LedgerRow);
      } else {
        await handleFetch();
      }
    } catch (e: any) {
      showToast("error", e.message || "Generation failed");
    } finally {
      setGenerating(false);
    }
  }

  // ── Verify Ledger ──────────────────────────────────────────────────────────
  async function handleVerify() {
    if (!ledger) return;
    setVerifying(true);
    try {
      await gql(MUTATION_SET_VALIDATED, {
        ledger_id: ledger.ledger_id,
        _set: { manual_validation: true },
      });
      setLedger((prev) => prev ? { ...prev, manual_validation: true } : prev);
      showToast("success", "Credit Ledger marked as verified.");
    } catch (e: any) {
      showToast("error", e.message || "Verification failed");
    } finally {
      setVerifying(false);
    }
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  const cl = ledger?.credit_ledger ?? null;

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-100">

      {/* ── Sticky Header ── */}
      <PageHeader category="GST" title="Credit Ledger" sticky>
        <div className="flex items-end gap-3 flex-wrap">
          <div className="w-36">
            <FSelect label="Group" value={fGroup} options={groupOptions}
              onChange={setFGroup} loading={lovLoading || clientsLoading} />
          </div>
          <div className="w-44">
            <FSelect label="Client" value={fClient} options={clientOptions}
              onChange={setFClient} disabled={!fGroup} loading={clientsLoading} />
          </div>
          <div className="w-44">
            <FSelect label="GSTN" value={fGstn} options={gstnOptions}
              onChange={setFGstn} disabled={!fClient} placeholder="Select GSTN…" />
          </div>
          <div className="w-28">
            <FSelect label="GST Period" value={fPeriod} options={MONTH_OPTIONS}
              onChange={setFPeriod} placeholder="Select…" />
          </div>

          <button
            onClick={handleFetch}
            disabled={!canFetch || fetching}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold text-white
              bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800
              disabled:opacity-50 disabled:cursor-not-allowed shadow-sm shadow-indigo-200 transition"
          >
            {fetching ? <Spinner sm /> : (
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round"
                  d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
              </svg>
            )}
            Fetch
          </button>

          {fetched && (
            <button
              onClick={() => {
                setFGroup(""); setFClient(""); setFGstn("");
                setFPeriod(MONTH_OPTIONS[0]?.value ?? "");
                resetState();
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-100 transition"
            >
              Clear
            </button>
          )}
        </div>
      </PageHeader>

      {/* ── Body ── */}
      <div className="p-6">

        {/* Empty state */}
        {!fetched && !fetching && (
          <div className="flex flex-col items-center justify-center py-24 text-slate-400 gap-4">
            <div className="p-5 bg-white rounded-full border border-slate-200 shadow-sm">
              <svg className="w-12 h-12 opacity-30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.2}>
                <path strokeLinecap="round" strokeLinejoin="round"
                  d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z" />
              </svg>
            </div>
            <div className="text-center">
              <p className="text-sm font-semibold text-slate-600">Select filters and click Fetch</p>
              <p className="text-xs text-slate-400 mt-1">Choose Group, Client, GSTN and Period to view the ITC credit ledger</p>
            </div>
          </div>
        )}

        {fetching && <LoadingCenter text="Fetching credit ledger…" />}

        {fetched && !fetching && (
          <div className="max-w-4xl mx-auto space-y-4">

            {/* Info badges */}
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-2 px-3 py-1.5 bg-white rounded-lg border border-slate-200 shadow-sm">
                <svg className="w-3.5 h-3.5 text-indigo-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
                </svg>
                <span className="text-xs font-semibold text-slate-700">{selectedClient?.trade_name ?? "—"}</span>
              </div>
              {selectedGstnNo && (
                <div className="flex items-center gap-2 px-3 py-1.5 bg-white rounded-lg border border-slate-200 shadow-sm">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">GSTN</span>
                  <span className="text-xs font-mono font-semibold text-indigo-700">{selectedGstnNo}</span>
                </div>
              )}
              <div className="flex items-center gap-2 px-3 py-1.5 bg-white rounded-lg border border-slate-200 shadow-sm">
                <svg className="w-3.5 h-3.5 text-indigo-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
                </svg>
                <span className="text-xs font-semibold text-slate-700">{fPeriod}</span>
              </div>
              {ledger?.manual_validation && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                  <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Verified
                </span>
              )}
              {ledger?.disable_flag && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-500 text-[10px] font-bold">
                  Locked
                </span>
              )}
            </div>

            {/* Main ledger card */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">

              {/* Card header */}
              <div className="px-5 py-3 bg-gradient-to-r from-indigo-900 to-indigo-800 flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <svg className="w-4 h-4 text-indigo-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round"
                      d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z" />
                  </svg>
                  <h2 className="text-sm font-bold text-white">ITC Credit Ledger Summary</h2>
                  {!cl && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 text-[10px] font-bold border border-amber-400/30">
                      No data — click Generate
                    </span>
                  )}
                </div>

                {!isLocked && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={openGenModal}
                      disabled={!gstRecId}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold
                        bg-white/10 text-white hover:bg-white/20 border border-white/20 transition
                        disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" />
                      </svg>
                      {cl ? "Regenerate" : "Generate Ledger"}
                    </button>
                  </div>
                )}
              </div>

              {/* Ledger table */}
              {cl ? (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="bg-indigo-50 border-b border-indigo-100">
                        <th className="px-4 py-2.5 text-left text-[10px] font-bold text-indigo-600 uppercase tracking-wider w-1/2">Description</th>
                        <th className="px-4 py-2.5 text-right text-[10px] font-bold text-indigo-600 uppercase tracking-wider">IGST</th>
                        <th className="px-4 py-2.5 text-right text-[10px] font-bold text-indigo-600 uppercase tracking-wider">CGST</th>
                        <th className="px-4 py-2.5 text-right text-[10px] font-bold text-indigo-600 uppercase tracking-wider">SGST</th>
                      </tr>
                    </thead>
                    <tbody>

                      <SectionHeader label="Cash Ledger" />
                      <TaxRow label="Opening Cash Balance"
                        vals={cl.prev_cash_ledger_balance} />
                      <TaxRow label="Net Cash Balance"
                        vals={cl.closing_cash_credit_final} bold highlight />

                      <SectionHeader label="ITC Credit Ledger" />
                      <TaxRow label="Opening Credit Balance"
                        vals={cl.previous_balance} />
                      <TaxRow label="Current Purchase Credit Balance"
                        vals={cl.purchase_summary} />
                      <TaxRow label="Available Credit Balance"
                        vals={cl.credit_available} bold highlight />

                      <Divider />

                      <TaxRow label="Current Month Sales"
                        vals={cl.sales_summary} />
                      <TaxRow label="Final Sales"
                        vals={cl.balance_to_be_adjusted} />
                      <TaxRow label="Less 1%"
                        vals={cl.one_percent_tax} dimmed />
                      <TaxRow label="Net Credit Balance"
                        vals={cl.closing_credit_final} bold highlight />

                      <Divider />

                      <TaxRow label="Late Fee"
                        vals={cl.late_fee_division} />

                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="px-5 py-14 flex flex-col items-center gap-3 text-slate-400">
                  <svg className="w-10 h-10 opacity-20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.2}>
                    <path strokeLinecap="round" strokeLinejoin="round"
                      d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z" />
                  </svg>
                  {gstRecId ? (
                    <>
                      <p className="text-sm font-semibold text-slate-500">No ledger for this period</p>
                      <p className="text-[11px] text-slate-400">
                        Click <span className="font-bold text-indigo-600">Generate Ledger</span> to compute the ITC credit ledger
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-sm font-semibold text-slate-500">No GST reconciliation data found</p>
                      <p className="text-[11px] text-slate-400">Upload GSTR1 and GST2B JSON first, then try again</p>
                    </>
                  )}
                </div>
              )}

              {/* Verify footer — only show when ledger exists and not yet verified */}
              {cl && !ledger?.manual_validation && !ledger?.disable_flag && (
                <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
                  <label className="flex items-center gap-3 cursor-pointer select-none">
                    <div
                      role="checkbox"
                      aria-checked={false}
                      onClick={verifying ? undefined : handleVerify}
                      className={`w-5 h-5 rounded flex items-center justify-center border-2 transition cursor-pointer
                        border-slate-300 bg-white hover:border-indigo-400
                        ${verifying ? "opacity-50 cursor-wait" : ""}`}
                    />
                    <span className="text-xs font-semibold text-slate-700">I verify the Credit Ledger</span>
                    {verifying && (
                      <div className="w-3.5 h-3.5 rounded-full border-b-2 border-indigo-500 animate-spin" />
                    )}
                  </label>
                  <span className="text-[10px] text-slate-400">
                    Check to confirm ledger has been reviewed and is correct
                  </span>
                </div>
              )}
              {cl && ledger?.manual_validation && (
                <div className="px-5 py-3 bg-emerald-50 border-t border-emerald-100 flex items-center gap-3">
                  <svg className="w-4 h-4 text-emerald-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <span className="text-xs font-semibold text-emerald-800">
                    Credit Ledger has been verified and locked.
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ═══════════════════════════════════════════════════
          MODAL: Generate / Regenerate Credit Ledger
      ═══════════════════════════════════════════════════ */}
      {showGenModal && (
        <Modal onClose={() => setShowGenModal(false)} size="md">
          <ModalHeader
            icon={
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" />
              </svg>
            }
            title={cl ? "Regenerate Credit Ledger" : "Generate Credit Ledger"}
            subtitle={`${selectedClient?.trade_name ?? ""} · ${selectedGstnNo ?? ""} · ${fPeriod}`}
          />

          <div className="px-6 py-5 space-y-4">
            <div className="flex items-start gap-3 p-3 bg-amber-50 border border-amber-100 rounded-xl">
              <svg className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
              </svg>
              <p className="text-xs text-amber-800 leading-relaxed">
                {cl
                  ? "This will recalculate and overwrite the existing credit ledger for this period."
                  : "This will generate a new ITC credit ledger for this period based on the uploaded GSTR1 and GST2B data."}
              </p>
            </div>

            {/* Current net balances if regenerating */}
            {cl && (
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="px-3 py-2 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider">Balance</th>
                      <th className="px-3 py-2 text-right text-[10px] font-bold text-slate-500 uppercase">IGST</th>
                      <th className="px-3 py-2 text-right text-[10px] font-bold text-slate-500 uppercase">CGST</th>
                      <th className="px-3 py-2 text-right text-[10px] font-bold text-slate-500 uppercase">SGST</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-slate-100">
                      <td className="px-3 py-2 text-xs text-slate-600">Net Cash Balance</td>
                      <td className="px-3 py-2 text-xs text-right tabular-nums">{fmt(cl.closing_cash_credit_final.igst)}</td>
                      <td className="px-3 py-2 text-xs text-right tabular-nums">{fmt(cl.closing_cash_credit_final.cgst)}</td>
                      <td className="px-3 py-2 text-xs text-right tabular-nums">{fmt(cl.closing_cash_credit_final.sgst)}</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 text-xs text-slate-600">Net Credit Balance</td>
                      <td className="px-3 py-2 text-xs text-right tabular-nums">{fmt(cl.closing_credit_final.igst)}</td>
                      <td className="px-3 py-2 text-xs text-right tabular-nums">{fmt(cl.closing_credit_final.cgst)}</td>
                      <td className="px-3 py-2 text-xs text-right tabular-nums">{fmt(cl.closing_credit_final.sgst)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                Late Fee (₹)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={genLateFee}
                onChange={(e) => setGenLateFee(e.target.value)}
                className="w-full px-3 py-2 text-sm text-slate-800 border border-slate-200 rounded-lg
                  focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition"
              />
            </div>
          </div>

          <ModalFooter>
            <button
              onClick={() => setShowGenModal(false)}
              className="px-4 py-2 text-xs font-bold rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 transition"
            >
              Cancel
            </button>
            <button
              onClick={handleGenerate}
              disabled={generating}
              className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white rounded-lg
                bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800
                disabled:opacity-50 shadow-sm shadow-indigo-200 transition"
            >
              {generating ? <Spinner sm /> : null}
              Confirm &amp; Generate
            </button>
          </ModalFooter>
        </Modal>
      )}

      {toast && <Toast type={toast.type} msg={toast.msg} onClose={() => setToast(null)} />}
    </div>
  );
}
