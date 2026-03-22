"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import { useLOV } from "@/app/hooks/useLOV";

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

// ─── GQL helper ───────────────────────────────────────────────────────────────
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

  // Logos
  const [ksvLogo, setKsvLogo] = useState<string | null>(null);
  const [caLogo, setCaLogo]   = useState<string | null>(null);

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

  // ── Logos ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    fetch("/api/files/list?bucket=common")
      .then(r => r.json())
      .then(d => {
        if (!d.success) return;
        const ksv = d.files.find((f: any) => f.fileName.toLowerCase().includes("ksv"));
        const ca  = d.files.find((f: any) => f.fileName.toLowerCase().includes("ca"));
        if (ksv) setKsvLogo(ksv.url);
        if (ca)  setCaLogo(ca.url);
      })
      .catch(() => {});
  }, []);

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
          { objects: [obj] }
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
          { InsId: insId, set: obj }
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
            created_by:        null,
            last_updated_by:   null,
            last_updated_date: new Date().toISOString(),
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
        <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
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
      <header className="bg-white border-b border-slate-200 shadow-sm px-6 py-2 flex items-center justify-between">
        <div className="flex items-center gap-3">
          {ksvLogo
            ? <img src={ksvLogo} alt="KSV" className="h-8 object-contain" />
            : <div className="h-8 w-24 bg-slate-200 animate-pulse rounded" />}
          <div className="h-5 w-px bg-slate-300" />
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest">Finance</p>
            <p className="text-sm font-bold text-slate-800 leading-tight">Financial Institutions</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className="text-xs text-slate-400">Logged in as</p>
            <p className="text-xs font-semibold text-slate-700">{session?.user?.name || "User"}</p>
          </div>
          {caLogo
            ? <img src={caLogo} alt="CA" className="h-8 object-contain" />
            : <div className="h-8 w-20 bg-slate-200 animate-pulse rounded" />}
        </div>
      </header>

      {/* ── Main ── */}
      <main className="flex-1 p-6">
        <div className="max-w-5xl mx-auto space-y-5">

          {/* ══ Institution Card ══ */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">

            {/* Card header */}
            <div className={`px-5 py-3 border-b border-slate-100 flex items-center justify-between ${isEditing ? "bg-amber-50" : "bg-indigo-50"}`}>
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${isEditing ? "bg-amber-400" : "bg-indigo-500"}`} />
                <h2 className={`text-xs font-bold uppercase tracking-wide ${isEditing ? "text-amber-700" : "text-indigo-700"}`}>
                  {isEditing ? `Editing: ${selectedInst?.ins_name}` : "Add / Find Institution"}
                </h2>
              </div>
              {!isEditing && (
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
                    className={`px-5 py-1.5 rounded-lg text-xs font-bold text-white transition disabled:opacity-50
                      ${isEditing ? "bg-amber-500 hover:bg-amber-600" : "bg-indigo-700 hover:bg-indigo-800"}`}>
                    {insSaving ? "Saving…" : isEditing ? "Update Institution" : "Save Institution"}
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
                    <button onClick={() => setShowSearch(false)} className="text-slate-400 hover:text-slate-600 leading-none text-lg">×</button>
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

          {/* ══ Branches Card (only when editing) ══ */}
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
                      ? <><span className="w-3 h-3 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" /> Looking up…</>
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
                    <div className="w-4 h-4 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" /> Loading branches…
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
  return (
    <select
      value={value}
      onChange={e => onChange(e.target.value)}
      className={`w-full text-xs border rounded-lg px-2.5 py-1.5 text-slate-800 bg-white focus:outline-none focus:ring-2 transition
        ${hasError ? "border-red-400 focus:ring-red-300" : "border-slate-300 focus:ring-indigo-400"}`}
    >
      <option value="">— Select —</option>
      {options.map(opt => {
        const v = typeof opt === "object" ? String(opt.value) : opt;
        const l = typeof opt === "object" ? opt.label : opt;
        return <option key={v} value={v}>{l}</option>;
      })}
    </select>
  );
}
