
"use client";


import { useState, useEffect, useCallback, useRef } from "react";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { useLOV } from "@/app/hooks/useLOV";
import { nowTimestamp } from "@/app/lib/utils";
import PageHeader from "../../components/PageHeader";
import SmallSpinner from "@/app/components/SmallSpinner";
import SearchSelect from "@/app/components/SearchSelect";

// ─── Types ────────────────────────────────────────────────────────────────────
type Institution = {
  ins_id: number;
  ins_name: string;
  ins_short_name: string;
  ins_type_id: number;
  stmt_email: string;
};

type Branch = {
  ins_branch_id: number;
  ifsc_code: string;
  branch_name: string;
  address: string;
};



const BLANK = { ins_name: "", ins_short_name: "", ins_type_id: "", stmt_email: "" };

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function FinInstitutionsPage() {
  // ===== NextAuth Session =====
  const { data: session } = useSession();

  const { data: lovData, loading: lovLoading, error: lovError } = useLOV(["Fin Institution Type"]);
  const finInstTypes = lovData["Fin Institution Type"] ?? [];

  // Resolve LOV ID → display label
  const getTypeLabel = (id: number | string) =>
    finInstTypes.find(t => t.value?.toString() === id?.toString())?.label ?? "";

  // Institution state — insId 0 = new record mode, >0 = editing
  const [insId, setInsId]           = useState(0);
  const [insForm, setInsForm]       = useState(BLANK);
  const [insErrors, setInsErrors]   = useState<Record<string, string>>({});
  const [insSaving, setInsSaving]   = useState(false);
  const [insSaveErr, setInsSaveErr] = useState<string | null>(null);
  const [insSaved, setInsSaved]     = useState(false);
  const [selectedInst, setSelectedInst] = useState<Institution | null>(null);

  // Search-as-you-type results (shown when insId === 0)
  const [searchResults, setSearchResults] = useState<Institution[]>([]);
  const [showSearch, setShowSearch]       = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Branches
  const [branches, setBranches]             = useState<Branch[]>([]);
  const [branchesLoading, setBranchLoading] = useState(false);

  // Branch form — extra fields only revealed after successful IFSC lookup
  const [ifscCode, setIfscCode]                 = useState("");
  const [branchName, setBranchName]             = useState("");
  const [branchAddress, setBranchAddress]       = useState("");
  const [showBranchFields, setShowBranchFields] = useState(false);
  const [ifscLoading, setIfscLoading]           = useState(false);
  const [ifscError, setIfscError]               = useState<string | null>(null);
  const [branchSaving, setBranchSaving]         = useState(false);
  const [branchSaveErr, setBranchSaveErr]       = useState<string | null>(null);
  const [branchSaved, setBranchSaved]           = useState(false);


  // ── Debounced search (only fires in new-record mode) ──────────────────────
  const runSearch = useCallback(async (form: typeof BLANK) => {
    const { ins_name, stmt_email, ins_short_name } = form;
    if (!ins_name && !stmt_email && !ins_short_name) {
      setSearchResults([]); setShowSearch(false); return;
    }
    const clauses: Record<string, unknown>[] = [];
    if (ins_name)       clauses.push({ ins_name:       { _ilike: `%${ins_name}%`      } });
    if (stmt_email)     clauses.push({ stmt_email:     { _ilike: `%${stmt_email}%`    } });
    if (ins_short_name) clauses.push({ ins_short_name: { _ilike: `%${ins_short_name}%` } });
    const where = clauses.length === 1 ? clauses[0] : { _and: clauses };
    try {
      const data = await gql(
        `query($where: fins_fin_ins_t_bool_exp = {}) {
          fins_fin_ins_t(where: $where) {
            ins_id ins_name ins_short_name ins_type_id stmt_email
          }
        }`,
        { where }
      );
      const results: Institution[] = data.fins_fin_ins_t ?? [];
      setSearchResults(results);
      setShowSearch(results.length > 0);
    } catch { setSearchResults([]); setShowSearch(false); }
  }, []);

  const handleFormChange = (field: keyof typeof BLANK, value: string) => {
    const next = { ...insForm, [field]: value };
    setInsForm(next);
    if (insId === 0) {
      if (searchTimer.current) clearTimeout(searchTimer.current);
      searchTimer.current = setTimeout(() => runSearch(next), 400);
    }
  };

  // ── Select from search results ────────────────────────────────────────────
  const pickInstitution = (inst: Institution) => {
    setInsId(inst.ins_id);
    setSelectedInst(inst);
    setInsForm({
      ins_name:       inst.ins_name,
      ins_short_name: inst.ins_short_name ?? "",
      ins_type_id:    inst.ins_type_id?.toString() ?? "",
      stmt_email:     inst.stmt_email ?? "",
    });
    setShowSearch(false);
    setIfscCode(""); setBranchName(""); setBranchAddress(""); setShowBranchFields(false); setIfscError(null);
    fetchBranches(inst.ins_id);
  };

  // ── Fetch branches for active institution ─────────────────────────────────
  const fetchBranches = useCallback(async (id: number) => {
    setBranchLoading(true);
    try {
      const data = await gql(
        `query($InsId: Int) {
          fins_fin_ins_branch_t(where: { ins_id: { _eq: $InsId } }) {
            ins_branch_id ifsc_code branch_name address
          }
        }`,
        { InsId: id }
      );
      setBranches(data.fins_fin_ins_branch_t ?? []);
    } catch { setBranches([]); }
    finally { setBranchLoading(false); }
  }, []);

  // ── Save / Update institution ─────────────────────────────────────────────
  const handleInsSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!insForm.ins_name.trim())       errs.ins_name = "Required";
    if (!insForm.ins_short_name.trim()) errs.ins_short_name = "Required";
    if (!insForm.ins_type_id)           errs.ins_type_id = "Required";
    if (insForm.stmt_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(insForm.stmt_email))
      errs.stmt_email = "Invalid email format";
    if (Object.keys(errs).length) { setInsErrors(errs); return; }
    setInsErrors({});
    setInsSaving(true); setInsSaveErr(null);
    const userId = (session?.user as any)?.userId ?? null;
    if (!userId) { setInsSaveErr("Session not ready — please refresh and try again."); setInsSaving(false); return; }
    try {
      const obj = {
        ins_name:       insForm.ins_name,
        ins_short_name: insForm.ins_short_name,
        stmt_email:     insForm.stmt_email || null,
        ins_type_id:    parseInt(insForm.ins_type_id, 10),
      };
      if (insId === 0) {
        // ── INSERT ──
        const data = await gql(
          `mutation($objects: [fins_fin_ins_t_insert_input!]!) {
            insert_fins_fin_ins_t(objects: $objects) {
              returning { ins_id ins_name ins_short_name ins_type_id stmt_email }
            }
          }`,
          { objects: [{ ...obj, created_by: userId, creation_date: nowTimestamp(), last_updated_by: userId, last_updated_date: nowTimestamp() }] }
        );
        const saved: Institution = data.insert_fins_fin_ins_t.returning[0];
        setInsId(saved.ins_id);
        setSelectedInst(saved);
        setShowSearch(false);
      } else {
        // ── UPDATE ──
        const data = await gql(
          `mutation($InsId: Int, $set: fins_fin_ins_t_set_input = {}) {
            update_fins_fin_ins_t(where: { ins_id: { _eq: $InsId } }, _set: $set) {
              returning { ins_id ins_name ins_short_name ins_type_id stmt_email }
            }
          }`,
          { InsId: insId, set: { ...obj, last_updated_by: userId, last_updated_date: nowTimestamp() } }
        );
        setSelectedInst(data.update_fins_fin_ins_t.returning[0]);
      }
      setInsSaved(true);
      setTimeout(() => setInsSaved(false), 3000);
    } catch (err: any) { setInsSaveErr(err.message ?? "Save failed"); }
    finally { setInsSaving(false); }
  };

  // ── Reset — clears form and returns to new-record mode ────────────────────
  const resetAll = () => {
    setInsId(0); setInsForm(BLANK); setInsErrors({}); setInsSaveErr(null); setInsSaved(false);
    setSelectedInst(null); setSearchResults([]); setShowSearch(false); setBranches([]);
    setIfscCode(""); setBranchName(""); setBranchAddress(""); setShowBranchFields(false);
    setIfscError(null); setBranchSaveErr(null); setBranchSaved(false);
  };

  // ── IFSC lookup ───────────────────────────────────────────────────────────
  const handleIfscLookup = async () => {
    const code = ifscCode.trim().toUpperCase();
    setIfscCode(code);
    if (code.length !== 11) {
      setIfscError("IFSC Invalid, Please Check");
      setShowBranchFields(false); return;
    }
    setIfscLoading(true); setIfscError(null); setShowBranchFields(false);
    try {
      const res = await fetch(`/api/ifsc/${code}`);
      const d = await res.json();
      if (!res.ok || d.IFSC !== code) { setIfscError(d.error ?? "IFSC not found"); return; }
      setBranchName(d.BRANCH ?? "");
      setBranchAddress(d.ADDRESS ?? "");
      setShowBranchFields(true);
    } catch { setIfscError("Lookup failed. Check your connection."); }
    finally { setIfscLoading(false); }
  };

  // ── Add / Update branch (upsert by IFSC) ─────────────────────────────────
  const handleBranchSave = async () => {
    if (!insId) return;
    const code = ifscCode.trim().toUpperCase();
    if (!code || !branchName.trim()) { setIfscError("IFSC and Branch Name are required"); return; }
    setBranchSaving(true); setBranchSaveErr(null);
    const userId = (session?.user as any)?.userId ?? null;
    if (!userId) { setBranchSaveErr("Session not ready — please refresh and try again."); setBranchSaving(false); return; }
    try {
      await gql(
        `mutation($objects: [fins_fin_ins_branch_t_insert_input!]!) {
          insert_fins_fin_ins_branch_t(
            objects: $objects
            on_conflict: {
              constraint: ifsc_code_uq
              update_columns: [branch_name, address, last_updated_by, last_updated_date]
            }
          ) { affected_rows }
        }`,
        {
          objects: [{
            ins_id:            insId,
            ifsc_code:         code,
            branch_name:       branchName,
            address:           branchAddress,
            created_by:        userId,
            last_updated_by:   userId,
            last_updated_date: nowTimestamp(),
          }],
        }
      );
      await fetchBranches(insId);
      setIfscCode(""); setBranchName(""); setBranchAddress(""); setShowBranchFields(false); setIfscError(null);
      setBranchSaved(true);
      setTimeout(() => setBranchSaved(false), 3000);
    } catch (err: any) { setBranchSaveErr(err.message ?? "Save failed"); }
    finally { setBranchSaving(false); }
  };

  // ── Loading / error screens ───────────────────────────────────────────────
  if (lovLoading) return (
    <div className="fixed inset-0 flex items-center justify-center bg-white/80 backdrop-blur-sm">
      <div className="flex flex-col items-center gap-3">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
        <p className="text-sm font-semibold text-slate-600">Loading…</p>
      </div>
    </div>
  );

  if (lovError) return (
    <div className="fixed inset-0 flex items-center justify-center bg-slate-100 p-6">
      <div className="bg-white border border-red-200 rounded-2xl shadow-lg p-8 max-w-sm text-center">
        <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <svg className="w-6 h-6 text-red-500" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
          </svg>
        </div>
        <h2 className="text-base font-bold text-slate-800 mb-2">Error Loading Data</h2>
        <p className="text-sm text-slate-500">{lovError}</p>
      </div>
    </div>
  );

  const isEditing = insId > 0;

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">

      {/* ── Top bar ── */}
      <PageHeader category="Finance" title="Financial Institutions" />

      {/* ── Main ── */}
      <main className="flex-1 p-6">
        <div className="max-w-5xl mx-auto space-y-5">

          {/* â•â• Institution Card â•â• */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">

            {/* Card header */}
            <div className={`px-5 py-3 border-b border-slate-100 flex items-center justify-between ${isEditing ? "bg-amber-50" : "bg-indigo-50"}`}>
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${isEditing ? "bg-amber-400" : "bg-indigo-500"}`} />
                <h2 className={`text-xs font-bold uppercase tracking-wide ${isEditing ? "text-amber-700" : "text-indigo-700"}`}>
                  {isEditing ? `Editing: ${selectedInst?.ins_name}` : "Add / Find Institution"}
                </h2>
              </div>
              {isEditing ? (
                <button type="button" onClick={resetAll}
                  className="flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 transition shadow-sm">
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />
                  </svg>
                  New / Reset
                </button>
              ) : (
                <p className="text-xs text-slate-400">Type in any field to search existing records</p>
              )}
            </div>

            <div className="p-5">
              <form onSubmit={handleInsSave}>
                <div className="grid grid-cols-2 gap-4 mb-4">
                  <IField label="Institution Name" required error={insErrors.ins_name}>
                    <IInput value={insForm.ins_name} onChange={v => handleFormChange("ins_name", v)} placeholder="e.g. State Bank of India" hasError={!!insErrors.ins_name} />
                  </IField>
                  <IField label="Short Name" required error={insErrors.ins_short_name}>
                    <IInput value={insForm.ins_short_name} onChange={v => handleFormChange("ins_short_name", v)} placeholder="e.g. SBI" hasError={!!insErrors.ins_short_name} />
                  </IField>
                  <IField label="Institution Type" required error={insErrors.ins_type_id}>
                    <ISelect value={insForm.ins_type_id} options={finInstTypes} onChange={v => handleFormChange("ins_type_id", v)} hasError={!!insErrors.ins_type_id} />
                  </IField>
                  <IField label="Statement Email" error={insErrors.stmt_email}>
                    <IInput type="email" value={insForm.stmt_email} onChange={v => handleFormChange("stmt_email", v)} placeholder="statements@bank.com" hasError={!!insErrors.stmt_email} />
                  </IField>
                </div>

                {insSaveErr && (
                  <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2 mb-3">{insSaveErr}</p>
                )}
                {insSaved && (
                  <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-3 py-2 mb-3">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                    Institution {isEditing ? "updated" : "saved"} successfully!
                  </div>
                )}

                <div className="flex gap-2">
                  <button type="submit" disabled={insSaving}
                    className={`px-5 py-1.5 rounded-lg text-xs font-bold text-white transition disabled:opacity-50 min-w-[120px] flex items-center justify-center gap-1
                      ${isEditing ? "bg-amber-500 hover:bg-amber-600" : "bg-indigo-700 hover:bg-indigo-800"}`}
                  >
                    {insSaving ? <><SmallSpinner /><span>Saving…</span></> : <span>{isEditing ? "Update Institution" : "Save Institution"}</span>}
                  </button>
                  <button type="button" onClick={resetAll}
                    className="px-5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition">
                    {isEditing ? "New Institution" : "Clear"}
                  </button>
                </div>
              </form>

              {/* ── Search Results ── */}
              {showSearch && (
                <div className="mt-4 border border-indigo-200 rounded-xl overflow-hidden shadow-md">
                  <div className="px-4 py-2 bg-indigo-50 border-b border-indigo-100 flex items-center justify-between">
                    <span className="text-xs font-semibold text-indigo-700">
                      {searchResults.length} match{searchResults.length !== 1 ? "es" : ""} — click to select
                    </span>
                    <button onClick={() => setShowSearch(false)} className="text-slate-400 hover:text-slate-600 leading-none text-lg">&times;</button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-indigo-700 text-white">
                          <th className="px-3 py-2 text-left font-semibold">Institution Name</th>
                          <th className="px-3 py-2 text-left font-semibold">Short Name</th>
                          <th className="px-3 py-2 text-left font-semibold">Type</th>
                          <th className="px-3 py-2 text-left font-semibold">Email</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {searchResults.map((inst, i) => (
                          <tr key={inst.ins_id} onClick={() => pickInstitution(inst)}
                            className="cursor-pointer hover:bg-indigo-50 transition">
                            <td className="px-3 py-2 font-semibold text-slate-800">{inst.ins_name}</td>
                            <td className="px-3 py-2 text-slate-500">{inst.ins_short_name}</td>
                            <td className="px-3 py-2 text-slate-500">{getTypeLabel(inst.ins_type_id)}</td>
                            <td className="px-3 py-2 text-slate-400 font-mono">{inst.stmt_email}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* â•â• Branches Card (only when editing) â•â• */}
          {isEditing && selectedInst && (
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">

              {/* Card header */}
              <div className="bg-slate-50 border-b border-slate-100 px-5 py-3 flex items-center gap-3 flex-wrap">
                <h2 className="text-xs font-bold uppercase tracking-wide text-slate-600">Branches</h2>
                <span className="px-2 py-0.5 bg-indigo-100 text-indigo-700 rounded-full text-xs font-semibold">{selectedInst.ins_name}</span>
                <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full text-xs">{selectedInst.ins_short_name}</span>
                {selectedInst.ins_type_id && (
                  <span className="px-2 py-0.5 bg-emerald-100 text-emerald-700 rounded-full text-xs">{getTypeLabel(selectedInst.ins_type_id)}</span>
                )}
                {selectedInst.stmt_email && (
                  <span className="text-xs text-slate-400 font-mono ml-auto">{selectedInst.stmt_email}</span>
                )}
              </div>

              <div className="p-5">
                {/* IFSC lookup row */}
                <div className="flex items-end gap-3 flex-wrap mb-2">
                  <div className="w-44">
                    <IField label="IFSC Code" required>
                      <IInput
                        value={ifscCode}
                        onChange={v => { setIfscCode(v.toUpperCase()); setIfscError(null); setShowBranchFields(false); }}
                        placeholder="e.g. SBIN0001234"
                        onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); handleIfscLookup(); } }}
                      />
                    </IField>
                  </div>
                  <button type="button" onClick={handleIfscLookup}
                    disabled={ifscLoading || ifscCode.length < 3}
                    className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-indigo-100 text-indigo-700 hover:bg-indigo-200 disabled:opacity-50 transition flex items-center gap-1.5 whitespace-nowrap">
                    {ifscLoading
                      ? <><div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-indigo-600" /> Looking up…</>
                      : <><svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8" /><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35" /></svg> Lookup</>}
                  </button>
                  {showBranchFields && (
                    <>
                      <div className="flex-1 min-w-[180px]">
                        <IField label="Branch Name" required>
                          <IInput value={branchName} onChange={setBranchName} placeholder="Branch name" />
                        </IField>
                      </div>
                      <div className="flex-1 min-w-[200px]">
                        <IField label="Address">
                          <IInput value={branchAddress} onChange={setBranchAddress} placeholder="Branch address" />
                        </IField>
                      </div>
                    </>
                  )}
                </div>

                {ifscError && (
                  <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-1.5 mb-3">{ifscError}</p>
                )}

                {showBranchFields && (
                  <div className="mb-5">
                    {branchSaveErr && (
                      <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-1.5 mb-2">{branchSaveErr}</p>
                    )}
                    {branchSaved && (
                      <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-3 py-1.5 mb-2">
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                        Branch saved successfully!
                      </div>
                    )}
                    <button type="button" onClick={handleBranchSave} disabled={branchSaving}
                      className="px-5 py-1.5 rounded-lg text-xs font-bold text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 transition">
                      {branchSaving ? "Saving…" : "Add / Update Branch"}
                    </button>
                  </div>
                )}

                {/* Branches table */}
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Branch List</p>
                  {!branchesLoading && (
                    <span className="text-xs text-slate-400">{branches.length} {branches.length === 1 ? "branch" : "branches"}</span>
                  )}
                </div>

                {branchesLoading ? (
                  <div className="flex items-center gap-2 py-6 text-xs text-slate-500">
                    <div className="h-4 w-4 animate-spin rounded-full border-b-2 border-indigo-600" /> Loading branches…
                  </div>
                ) : branches.length === 0 ? (
                  <div className="py-8 text-center border-2 border-dashed border-slate-200 rounded-xl">
                    <svg className="w-8 h-8 text-slate-300 mx-auto mb-2" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 21h19.5m-18-18v18m10.5-18v18m6-13.5V21M6.75 6.75h.75m-.75 3h.75m-.75 3h.75m3-6h.75m-.75 3h.75m-.75 3h.75M6.75 21v-3.375c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21M3 3h12m-.75 4.5H21m-3.75 3.75h.008v.008h-.008v-.008zm0 3h.008v.008h-.008v-.008zm0 3h.008v.008h-.008v-.008z" />
                    </svg>
                    <p className="text-xs text-slate-400">No branches yet. Enter an IFSC code above to add one.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-indigo-700 text-white">
                          <th className="px-3 py-2 text-left font-semibold w-8">#</th>
                          <th className="px-3 py-2 text-left font-semibold">IFSC Code</th>
                          <th className="px-3 py-2 text-left font-semibold">Branch Name</th>
                          <th className="px-3 py-2 text-left font-semibold">Address</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {branches.map((b, i) => (
                          <tr key={b.ins_branch_id} className="hover:bg-indigo-50 transition-colors">
                            <td className="px-3 py-2 text-slate-400">{i + 1}</td>
                            <td className="px-3 py-2 font-mono font-semibold text-indigo-700 tracking-wide">{b.ifsc_code}</td>
                            <td className="px-3 py-2 font-medium text-slate-800">{b.branch_name}</td>
                            <td className="px-3 py-2 text-slate-500">{b.address}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

        </div>
      </main>

      <footer className="text-center py-3 text-xs text-slate-400 border-t border-slate-200 bg-white">
        © {new Date().getFullYear()} KSV Associates. All Rights Reserved.
      </footer>
    </div>
  );
}

// ─── IField ───────────────────────────────────────────────────────────────────
function IField({ label, required, error, children }: { label: string; required?: boolean; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-500 mb-0.5">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
      {error && <p className="text-xs text-red-500 mt-0.5">{error}</p>}
    </div>
  );
}

// ─── IInput ───────────────────────────────────────────────────────────────────
function IInput({ value, onChange, type = "text", placeholder, hasError, onKeyDown }: {
  value: string; onChange: (v: string) => void; type?: string;
  placeholder?: string; hasError?: boolean;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={e => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      placeholder={placeholder}
      className={`w-full text-xs border rounded-lg px-2.5 py-1.5 text-slate-800 bg-white focus:outline-none focus:ring-2 transition
        ${hasError ? "border-red-400 focus:ring-red-300" : "border-slate-300 focus:ring-indigo-400"}`}
    />
  );
}

// ─── ISelect ──────────────────────────────────────────────────────────────────
function ISelect({ value, options, onChange, hasError }: {
  value: string;
  options: Array<string | { label: string; value: string | number }>;
  onChange: (v: string) => void; hasError?: boolean;
}) {
  const normalised = options.map(opt => ({
    label: typeof opt === "object" ? opt.label : opt,
    value: typeof opt === "object" ? String(opt.value) : opt,
  }));
  return (
    <SearchSelect value={value} options={normalised} onChange={onChange} hasError={hasError} />
  );
}
