"use client";

import { useState, useEffect, useMemo, useCallback, Suspense } from "react";
import LoadingCard from "@/app/components/LoadingCard";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { useLOV } from "@/app/hooks/useLOV";
import PageHeader from "../../components/PageHeader";
import SmallSpinner from "@/app/components/SmallSpinner";

// ─── Constants ────────────────────────────────────────────────────────────────

const BILL_TYPES = [
  { label: "Sales",    value: "Sales" },
  { label: "Purchase", value: "Purchase" },
];

const PROCESSED_OPTIONS = [
  { label: "All",       value: "all" },
  { label: "Pending",   value: "false" },
  { label: "Processed", value: "true" },
];

function generateMonthOptions() {
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const options: { label: string; value: string }[] = [];
  const now = new Date();
  for (let i = 0; i < 36; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    options.push({ label: `${months[d.getMonth()]}-${d.getFullYear()}`, value: `${months[d.getMonth()]}-${d.getFullYear()}` });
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

const QUERY_GST_CLIENTS = `
  query gst_clients_ver {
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
      client_id trade_name group_id
      reg_typ_ts(where: { lov_t: { value: { _eq: "GST" } } }) {
        reg_typ_id reg_no
      }
    }
  }
`;

const QUERY_INV_CLIENT_IDS = `
  query inv_client_ids {
    inv_up_doc_t(distinct_on: client_id, order_by: [{ client_id: asc }]) {
      client_id
    }
  }
`;

const QUERY_INVOICES = `
  query fetch_invoices($where: inv_processing_invoice_t_bool_exp = {}) {
    inv_processing_invoice_t(where: $where, order_by: [{ invoice_id: asc }]) {
      invoice_id bill_type doc_id invoice_no invoice_date
      ref_invoice_no ref_invoice_date total_value is_processed file_name
      supplier_gstin_extracted supplier_gstin_entered
      buyer_gstin_entered buyer_gstin_extracted
      buyer_name_extracted supplier_name_extracted
      supplier_state supplier_address buyer_address errors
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

// ─── Types ────────────────────────────────────────────────────────────────────

interface GstClient {
  client_id: number;
  trade_name: string;
  group_id: number;
  reg_nos: { reg_typ_id: number; reg_no: string }[];
}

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
  invoice_id: number;
  bill_type: string | null;
  doc_id: number;
  invoice_no: string | null;
  invoice_date: string | null;
  ref_invoice_no: string | null;
  ref_invoice_date: string | null;
  total_value: string | null;
  is_processed: boolean;
  file_name: string | null;
  supplier_gstin_extracted: string | null;
  supplier_gstin_entered: string | null;
  buyer_gstin_entered: string | null;
  buyer_gstin_extracted: string | null;
  buyer_name_extracted: string | null;
  supplier_name_extracted: string | null;
  supplier_state: string | null;
  supplier_address: string | null;
  buyer_address: string | null;
  errors: string | null;
  doc_url: string | null;
  invoice_item_ts: InvoiceItem[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt2(n: number): string {
  return isNaN(n) ? "0.00" : n.toFixed(2);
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


function FSelect({
  value, options, onChange, placeholder, disabled, loading, className = "",
}: {
  value: string;
  options: { label: string; value: string | number }[];
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
  className?: string;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled || loading}
      className={`w-full px-2.5 py-1.5 text-xs text-slate-800 border border-slate-200 rounded-lg bg-white
        focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition
        disabled:bg-slate-50 disabled:text-slate-400 ${className}`}
    >
      <option value="">{loading ? "Loading…" : (placeholder ?? "Select…")}</option>
      {options.map((o) => <option key={o.value} value={String(o.value)}>{o.label}</option>)}
    </select>
  );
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

function GstVerificationPage() {
  const { data: session, status } = useSession();
  const { data: lovData, loading: lovLoading } = useLOV(["Group"]);

  // Client list
  const [clients, setClients]           = useState<GstClient[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);

  // Filters
  const [fGroup,     setFGroup]     = useState("");
  const [fClient,    setFClient]    = useState("");
  const [fGstn,      setFGstn]      = useState("");
  const [fPeriod,    setFPeriod]    = useState(MONTH_OPTIONS[1]?.value ?? "");
  const [fBillType,  setFBillType]  = useState("");
  const [fProcessed, setFProcessed] = useState("");

  // Search results
  const [invoices,   setInvoices]   = useState<Invoice[]>([]);
  const [searching,  setSearching]  = useState(false);
  const [searched,   setSearched]   = useState(false);

  // Selected invoice & edit state
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [editForm, setEditForm]       = useState<Record<string, string>>({});
  const [editLines, setEditLines]     = useState<InvoiceItem[]>([]);
  const [origLines, setOrigLines]     = useState<InvoiceItem[]>([]);
  const [saving,    setSaving]        = useState(false);
  const [showFile,  setShowFile]      = useState(false);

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

  const gstnOptions = useMemo(() => {
    const c = clients.find((x) => String(x.client_id) === fClient);
    return (c?.reg_nos ?? []).map((r) => ({ label: r.reg_no, value: String(r.reg_typ_id) }));
  }, [clients, fClient]);

  const selectedInvoice = selectedIdx !== null ? (invoices[selectedIdx] ?? null) : null;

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
    fetchClients();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  async function fetchClients() {
    setClientsLoading(true);
    try {
      const [clientData, docData] = await Promise.all([
        gql(QUERY_GST_CLIENTS),
        gql(QUERY_INV_CLIENT_IDS).catch(() => null),
      ]);
      const allClients: GstClient[] = (clientData?.party_client_t ?? []).map((r: any) => ({
        client_id:  r.client_id,
        trade_name: r.trade_name ?? "—",
        group_id:   r.group_id ?? 0,
        reg_nos:    r.reg_typ_ts ?? [],
      }));
      if (docData?.inv_up_doc_t?.length) {
        const availableIds = new Set<number>(docData.inv_up_doc_t.map((r: any) => r.client_id));
        setClients(allClients.filter((c) => availableIds.has(c.client_id)));
      } else {
        setClients(allClients);
      }
    } catch (e: any) {
      showToast("error", e.message || "Failed to load clients");
    } finally {
      setClientsLoading(false);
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
      if (fProcessed === "true")  where.is_processed = { _eq: true };
      if (fProcessed === "false") where.is_processed = { _eq: false };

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

  // ── Load invoice into form ─────────────────────────────────────

  function setField(key: string, value: string) {
    setEditForm((prev) => ({ ...prev, [key]: value }));
  }

  function loadInvoice(idx: number) {
    const inv = invoices[idx];
    if (!inv) return;
    setSelectedIdx(idx);
    setShowFile(!!(inv.doc_url));
    setEditForm({
      invoice_no:                  inv.invoice_no                  ?? "",
      invoice_date:                isoToDate(inv.invoice_date),
      ref_invoice_no:              inv.ref_invoice_no              ?? "",
      ref_invoice_date:            isoToDate(inv.ref_invoice_date),
      total_value:                 inv.total_value                 ?? "",
      bill_type:                   inv.bill_type                   ?? "",
      supplier_name_extracted:     inv.supplier_name_extracted     ?? "",
      supplier_gstin_extracted:    inv.supplier_gstin_extracted    ?? "",
      supplier_gstin_entered:      inv.supplier_gstin_entered      ?? "",
      supplier_address:            inv.supplier_address            ?? "",
      buyer_name_extracted:        inv.buyer_name_extracted        ?? "",
      buyer_gstin_extracted:       inv.buyer_gstin_extracted       ?? "",
      buyer_gstin_entered:         inv.buyer_gstin_entered         ?? "",
      buyer_address:               inv.buyer_address               ?? "",
    });
    const items = (inv.invoice_item_ts ?? []).map((it) => ({ ...it }));
    setEditLines(items);
    setOrigLines(items);
  }

  function closeDetail() {
    setSelectedIdx(null); setEditForm({}); setEditLines([]); setOrigLines([]); setShowFile(false);
  }

  // ── Save / Approve ────────────────────────────────────────────

  async function handleSave(mode: "C" | "N") {
    if (!selectedInvoice) return;
    setSaving(true);
    try {
      const orig     = selectedInvoice;
      const changes: Record<string, any> = {};

      const headerMap: [string, keyof Invoice][] = [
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
        ["ref_invoice_no",           "ref_invoice_no"],
      ];

      for (const [fk, dk] of headerMap) {
        const newV = editForm[fk] || null;
        const orgV = (orig[dk] as string | null) || null;
        if (newV !== orgV) changes[dk] = newV;
      }

      // Date fields
      const newInvDate = editForm.invoice_date       || null;
      const orgInvDate = isoToDate(orig.invoice_date) || null;
      if (newInvDate !== orgInvDate) changes.invoice_date = newInvDate;

      const newRefDate = editForm.ref_invoice_date       || null;
      const orgRefDate = isoToDate(orig.ref_invoice_date) || null;
      if (newRefDate !== orgRefDate) changes.ref_invoice_date = newRefDate;

      changes.invoice_id = orig.invoice_id;

      // Line items delta
      const invoice_lines: any[] = [];
      const newInvLine:    any[] = [];

      for (const line of editLines) {
        if (line._isNew) {
          const { _isNew, ...clean } = line;
          newInvLine.push(clean);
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

      const userId = (session?.user as any)?.userId ?? null;
      const data = await gql(MUTATION_APPROVE, {
        object: {
          user_id:  userId,
          obj_name: "inv_processing.approve_invoices",
          request:  changes,
        },
      });

      const msg = data?.action?.returning?.[0]?.response?.msg ?? "Saved successfully";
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

      {/* ── Body ── */}
      <div className="flex-1 overflow-hidden p-4 flex gap-4">

        {/* â•â• LEFT: Search + Results â•â• */}
        <div className={`w-80 shrink-0 flex flex-col gap-3 overflow-hidden transition-all ${selectedInvoice ? "hidden" : ""}`}>

          {/* Filters card */}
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
                  <FSelect value={fPeriod} options={MONTH_OPTIONS}
                    onChange={setFPeriod} placeholder="All" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Bill Type</label>
                  <FSelect value={fBillType} options={BILL_TYPES}
                    onChange={setFBillType} placeholder="All" />
                </div>
              </div>
              {/* Row 2: Status + Group */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Status <span className="text-red-400">*</span>
                  </label>
                  <FSelect value={fProcessed} options={PROCESSED_OPTIONS}
                    onChange={(v) => { setFProcessed(v); setFGroup(""); setFClient(""); setFGstn(""); }}
                    placeholder="Select" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Group</label>
                  <FSelect value={fGroup} options={groupOptions}
                    loading={(lovLoading || clientsLoading) && !!fProcessed}
                    onChange={(v) => { setFGroup(v); setFClient(""); setFGstn(""); }}
                    disabled={!fProcessed}
                    placeholder="All" />
                </div>
              </div>
              {/* Row 3: Client (full width) */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Client <span className="text-red-400">*</span>
                </label>
                <FSelect value={fClient} options={clientOptions}
                  loading={clientsLoading && !!fProcessed}
                  onChange={(v) => { setFClient(v); setFGstn(""); }}
                  disabled={!fProcessed}
                  placeholder="Select client" />
              </div>
              {/* Row 4: GSTN (full width) */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">GSTN</label>
                <FSelect value={fGstn} options={gstnOptions}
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

          {/* Results list */}
          {searched && (
            <div className="flex-1 min-h-0 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between shrink-0">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Results</span>
                <span className="px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-600 text-[10px] font-bold">
                  {invoices.length}
                </span>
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
                          <p className="text-[10px] font-semibold text-slate-600 mt-0.5">₹{inv.total_value}</p>
                        )}
                      </div>
                      <StatusBadge processed={inv.is_processed} />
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
              <div className="shrink-0 px-5 py-3 bg-indigo-50 border-b border-indigo-100 flex items-center gap-3 flex-wrap">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-indigo-900 truncate">
                    {selectedInvoice.invoice_no ? `Invoice: ${selectedInvoice.invoice_no}` : `Invoice #${selectedInvoice.invoice_id}`}
                  </p>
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
                  <button onClick={() => handleSave("N")} disabled={saving}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-white
                      bg-indigo-500 hover:bg-indigo-600 disabled:bg-indigo-300 rounded-lg transition shadow-sm shadow-indigo-200">
                    {saving ? <Spinner /> : (
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M17 8l4 4m0 0l-4 4m4-4H3" />
                      </svg>
                    )}
                    Save & Next
                  </button>
                  <button onClick={() => handleSave("C")} disabled={saving}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-white
                      bg-slate-700 hover:bg-slate-800 disabled:bg-slate-400 rounded-lg transition">
                    {saving ? <Spinner /> : (
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    )}
                    Save & Close
                  </button>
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
                <div className="p-5 space-y-5">

                  {/* Validation errors banner */}
                  {selectedInvoice.errors && (
                    <div className="flex items-start gap-3 p-3 bg-red-50 border border-red-100 rounded-xl">
                      <svg className="w-4 h-4 text-red-500 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
                      </svg>
                      <p className="text-xs text-red-700 font-medium leading-relaxed">{selectedInvoice.errors}</p>
                    </div>
                  )}

                  {/* ── Supplier / Buyer ── */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

                    {/* Supplier */}
                    <div className="space-y-2.5">
                      <h3 className="text-[10px] font-bold text-indigo-600 uppercase tracking-widest pb-1 border-b border-indigo-100">
                        Supplier / Seller
                      </h3>
                      <FInput label="Name (Extracted)"  value={editForm.supplier_name_extracted  ?? ""}
                        onChange={(v) => setField("supplier_name_extracted", v)} />
                      <FInput label="GSTIN (Extracted)" value={editForm.supplier_gstin_extracted ?? ""}
                        onChange={(v) => setField("supplier_gstin_extracted", v)} />
                      <FInput label="GSTIN (Entered)"   value={editForm.supplier_gstin_entered   ?? ""}
                        onChange={(v) => setField("supplier_gstin_entered", v)} />
                      <FInput label="Address" rows={2}  value={editForm.supplier_address         ?? ""}
                        onChange={(v) => setField("supplier_address", v)} />
                    </div>

                    {/* Buyer */}
                    <div className="space-y-2.5">
                      <h3 className="text-[10px] font-bold text-indigo-600 uppercase tracking-widest pb-1 border-b border-indigo-100">
                        Buyer
                      </h3>
                      <FInput label="Name (Extracted)"  value={editForm.buyer_name_extracted  ?? ""}
                        onChange={(v) => setField("buyer_name_extracted", v)} />
                      <FInput label="GSTIN (Extracted)" value={editForm.buyer_gstin_extracted ?? ""}
                        onChange={(v) => setField("buyer_gstin_extracted", v)} />
                      <FInput label="GSTIN (Entered)"   value={editForm.buyer_gstin_entered   ?? ""}
                        onChange={(v) => setField("buyer_gstin_entered", v)} />
                      <FInput label="Address" rows={2}  value={editForm.buyer_address         ?? ""}
                        onChange={(v) => setField("buyer_address", v)} />
                    </div>
                  </div>

                  {/* ── Invoice Header Fields ── */}
                  <div className="space-y-2.5">
                    <h3 className="text-[10px] font-bold text-indigo-600 uppercase tracking-widest pb-1 border-b border-indigo-100">
                      Invoice Details
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                      <FInput label="Invoice No"        value={editForm.invoice_no      ?? ""}
                        onChange={(v) => setField("invoice_no", v)} />
                      <FInput label="Invoice Date" type="date" value={editForm.invoice_date ?? ""}
                        onChange={(v) => setField("invoice_date", v)} />
                      <FInput label="Total Value"     value={editForm.total_value ?? ""}
                        onChange={(v) => setField("total_value", v)} />
                      <FInput label="Bill Type"       value={editForm.bill_type   ?? ""}
                        onChange={(v) => setField("bill_type", v)} />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <FInput label="Ref Invoice No"       value={editForm.ref_invoice_no  ?? ""}
                        onChange={(v) => setField("ref_invoice_no", v)} />
                      <FInput label="Ref Invoice Date" type="date" value={editForm.ref_invoice_date ?? ""}
                        onChange={(v) => setField("ref_invoice_date", v)} />
                    </div>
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

                        {/* Totals row */}
                        {editLines.length > 0 && (
                          <tfoot>
                            <tr className="border-t-2 border-slate-200 bg-slate-50">
                              <td colSpan={3} className="px-3 py-2 text-[10px] font-bold text-slate-600 text-right uppercase tracking-wider">
                                Totals
                              </td>
                              <td className="px-2 py-2 text-xs font-bold text-slate-700">{fmt2(lineTotals.quantity)}</td>
                              <td />
                              <td />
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
                </div>{/* end form column */}

                {/* PDF panel */}
                {showFile && selectedInvoice.doc_url && (
                  <div className="flex-1 border-l border-slate-200 flex flex-col min-w-0">
                    <div className="shrink-0 px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-600 truncate">
                        {selectedInvoice.file_name ?? "Document"}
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
