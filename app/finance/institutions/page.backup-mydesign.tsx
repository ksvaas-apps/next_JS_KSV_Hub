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
    <div className="flex items-center justify-center min-h-screen bg-emerald-100">
      <div className="text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-900 mx-auto mb-4" />
        <p className="text-indigo-900 font-semibold">Loading…</p>
      </div>
    </div>
  );

  if (lovError) return (
    <div className="flex items-center justify-center min-h-screen bg-emerald-100 p-4">
      <div className="bg-red-50 border-2 border-red-400 rounded-3xl p-10 text-center max-w-md">
        <h2 className="text-2xl font-bold text-red-600 mb-3">Error</h2>
        <p className="text-red-700">{lovError}</p>
      </div>
    </div>
  );

  const isEditing = insId > 0;

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen flex flex-col bg-emerald-100">

      {/* ── Header ── */}
      <header className="bg-emerald-100 border-b-2 border-gray-200">
        <div className="w-full px-8 py-6 flex justify-between items-center">
          <div>
            {ksvLogo
              ? <img src={ksvLogo} alt="KSV" className="h-10 object-contain" />
              : <div className="h-10 w-32 bg-emerald-200 animate-pulse rounded" />}
          </div>

          <div className="flex items-center gap-3">
            <p className="text-sm text-indigo-900">
              Logged in as: <span className="font-semibold">{session?.user?.name || "User"}</span>
            </p>
            {caLogo
              ? <img src={caLogo} alt="CA" className="h-10 object-contain" />
              : <div className="h-10 w-24 bg-emerald-200 animate-pulse rounded" />}
          </div>
        </div>
      </header>

      <main className="flex-1 p-8">
        <div className="max-w-5xl mx-auto space-y-6">

          {/* ════ CARD 1: Institution Form ════ */}
          <div className="bg-emerald-50 rounded-3xl p-8 shadow-md">
            <h2 className="text-xl font-semibold text-indigo-900 mb-1">
              {isEditing ? "Edit Financial Institution" : "Add Financial Institution"}
            </h2>
            {isEditing
              ? <p className="text-sm text-indigo-600 mb-5">Editing: <span className="font-semibold">{selectedInst?.ins_name}</span></p>
              : <p className="text-xs text-gray-400 mb-5">Type in any field to search existing records, or fill all required fields to create a new one.</p>
            }

            <form onSubmit={handleInsSave}>
              <div className="grid grid-cols-2 gap-6 mb-6">
                <FloatingInput
                  label="Institution Name *"
                  value={insForm.ins_name}
                  onChange={v => handleFormChange("ins_name", v)}
                  error={insErrors.ins_name}
                />
                <FloatingInput
                  label="Short Name *"
                  value={insForm.ins_short_name}
                  onChange={v => handleFormChange("ins_short_name", v)}
                  error={insErrors.ins_short_name}
                />
                <FloatingSelect
                  label="Institution Type *"
                  value={insForm.ins_type_id}
                  options={finInstTypes}
                  onChange={v => handleFormChange("ins_type_id", v)}
                  error={insErrors.ins_type_id}
                />
                <FloatingInput
                  label="Statement Email"
                  type="email"
                  value={insForm.stmt_email}
                  onChange={v => handleFormChange("stmt_email", v)}
                  error={insErrors.stmt_email}
                />
              </div>

              {insSaveErr && (
                <div className="mb-4 p-3 bg-red-50 border border-red-300 rounded-xl text-red-700 text-sm">{insSaveErr}</div>
              )}
              {insSaved && (
                <div className="mb-4 p-3 bg-green-50 border border-green-300 rounded-xl text-green-700 text-sm font-semibold">
                  ✅ Institution {isEditing ? "updated" : "saved"} successfully!
                </div>
              )}

              <div className="flex gap-3">
                <button type="submit" disabled={insSaving}
                  className="px-6 py-2.5 bg-indigo-900 text-white font-semibold rounded-lg hover:bg-indigo-800 disabled:opacity-60 transition">
                  {insSaving ? "Saving…" : isEditing ? "Update Institution" : "Save Institution"}
                </button>
                <button type="button" onClick={resetAll}
                  className="px-6 py-2.5 bg-emerald-200 text-indigo-900 font-semibold rounded-lg hover:bg-emerald-300 transition">
                  {isEditing ? "New Institution" : "Clear"}
                </button>
              </div>
            </form>

            {/* ── Search Results ── */}
            {showSearch && (
              <div className="mt-5 border border-indigo-200 rounded-xl overflow-hidden shadow-lg">
                <div className="px-4 py-2.5 bg-indigo-50 border-b border-indigo-200 flex justify-between items-center">
                  <span className="text-sm font-semibold text-indigo-800">
                    {searchResults.length} match{searchResults.length !== 1 ? "es" : ""} found — click to select
                  </span>
                  <button onClick={() => setShowSearch(false)} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-indigo-900 text-white">
                      <th className="px-4 py-2 text-left font-semibold">Institution Name</th>
                      <th className="px-4 py-2 text-left font-semibold">Short Name</th>
                      <th className="px-4 py-2 text-left font-semibold">Type</th>
                      <th className="px-4 py-2 text-left font-semibold">Email</th>
                    </tr>
                  </thead>
                  <tbody>
                    {searchResults.map((inst, i) => (
                      <tr key={inst.ins_id} onClick={() => pickInstitution(inst)}
                        className={`cursor-pointer transition ${i % 2 === 0 ? "bg-white" : "bg-emerald-50"} hover:bg-indigo-100`}>
                        <td className="px-4 py-2.5 font-medium text-indigo-900">{inst.ins_name}</td>
                        <td className="px-4 py-2.5 text-gray-600">{inst.ins_short_name}</td>
                        <td className="px-4 py-2.5 text-gray-600">{getTypeLabel(inst.ins_type_id)}</td>
                        <td className="px-4 py-2.5 text-gray-400 text-xs">{inst.stmt_email}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* ════ CARD 2: Branches (only shown when editing an institution) ════ */}
          {isEditing && selectedInst && (
            <div className="bg-emerald-50 rounded-3xl p-8 shadow-md">

              {/* Institution info bar */}
              <div className="flex items-center flex-wrap gap-2 mb-6">
                <h2 className="text-xl font-semibold text-indigo-900 mr-1">Manage Branches</h2>
                <span className="px-3 py-1 bg-indigo-100 text-indigo-800 rounded-full text-xs font-semibold">{selectedInst.ins_name}</span>
                <span className="px-2 py-1 bg-emerald-100 text-emerald-800 rounded-full text-xs">{selectedInst.ins_short_name}</span>
                {selectedInst.ins_type_id && (
                  <span className="px-2 py-1 bg-indigo-50 text-gray-600 rounded-full text-xs">{getTypeLabel(selectedInst.ins_type_id)}</span>
                )}
                {selectedInst.stmt_email && (
                  <span className="text-xs text-gray-400 font-mono">{selectedInst.stmt_email}</span>
                )}
              </div>

              {/* IFSC row — branch name + address appear after successful lookup */}
              <div className="flex items-end gap-3 mb-2 flex-wrap">
                <div className="w-44">
                  <FloatingInput
                    label="IFSC Code *"
                    value={ifscCode}
                    onChange={v => { setIfscCode(v.toUpperCase()); setIfscError(null); setShowBranchFields(false); }}
                    onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); handleIfscLookup(); } }}
                  />
                </div>
                <button type="button" onClick={handleIfscLookup}
                  disabled={ifscLoading || ifscCode.length < 3}
                  className="px-4 py-[14px] bg-indigo-100 text-indigo-900 font-semibold rounded-lg hover:bg-indigo-200 disabled:opacity-50 transition text-sm whitespace-nowrap">
                  {ifscLoading
                    ? <span className="flex items-center gap-1"><span className="animate-spin h-3 w-3 border-b border-indigo-700 rounded-full inline-block" /> Lookup</span>
                    : "🔍 Lookup"}
                </button>
                {showBranchFields && (
                  <>
                    <div className="flex-1 min-w-[180px]">
                      <FloatingInput label="Branch Name *" value={branchName} onChange={setBranchName} />
                    </div>
                    <div className="flex-1 min-w-[200px]">
                      <FloatingInput label="Address" value={branchAddress} onChange={setBranchAddress} />
                    </div>
                  </>
                )}
              </div>

              {ifscError && <p className="text-red-600 text-sm mb-3">{ifscError}</p>}

              {showBranchFields && (
                <div className="mb-8">
                  {branchSaveErr && (
                    <div className="mb-3 p-3 bg-red-50 border border-red-300 rounded-xl text-red-700 text-sm">{branchSaveErr}</div>
                  )}
                  {branchSaved && (
                    <div className="mb-3 p-3 bg-green-50 border border-green-300 rounded-xl text-green-700 text-sm font-semibold">
                      ✅ Branch saved successfully!
                    </div>
                  )}
                  <button type="button" onClick={handleBranchSave} disabled={branchSaving}
                    className="mt-3 px-6 py-2.5 bg-indigo-900 text-white font-semibold rounded-lg hover:bg-indigo-800 disabled:opacity-60 transition">
                    {branchSaving ? "Saving…" : "Add / Update Branch"}
                  </button>
                </div>
              )}

              {/* Branches table */}
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-semibold text-indigo-900">Branches</h3>
                {!branchesLoading && (
                  <span className="text-sm text-gray-400">
                    {branches.length} {branches.length === 1 ? "branch" : "branches"}
                  </span>
                )}
              </div>

              {branchesLoading ? (
                <div className="flex items-center gap-2 py-6 text-indigo-700 text-sm">
                  <div className="animate-spin h-4 w-4 rounded-full border-b-2 border-indigo-700" /> Loading branches…
                </div>
              ) : branches.length === 0 ? (
                <div className="py-8 text-center text-gray-400 text-sm border-2 border-dashed border-gray-200 rounded-xl">
                  No branches yet. Enter an IFSC code above and click Lookup.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-gray-200">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-indigo-900 text-white">
                        <th className="px-4 py-3 text-left font-semibold w-8">#</th>
                        <th className="px-4 py-3 text-left font-semibold w-36">IFSC Code</th>
                        <th className="px-4 py-3 text-left font-semibold">Branch Name</th>
                        <th className="px-4 py-3 text-left font-semibold">Address</th>
                      </tr>
                    </thead>
                    <tbody>
                      {branches.map((b, i) => (
                        <tr key={b.ins_branch_id}
                          className={i % 2 === 0 ? "bg-white hover:bg-indigo-50" : "bg-emerald-50 hover:bg-indigo-50"}>
                          <td className="px-4 py-3 text-gray-400">{i + 1}</td>
                          <td className="px-4 py-3 font-mono font-semibold text-indigo-900 tracking-wide">{b.ifsc_code}</td>
                          <td className="px-4 py-3 text-gray-800 font-medium">{b.branch_name}</td>
                          <td className="px-4 py-3 text-gray-500 text-xs">{b.address}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

        </div>
      </main>

      <footer className="bg-emerald-100 text-center py-4 text-sm text-gray-500">
        © {new Date().getFullYear()} KSV Associates. All Rights Reserved.
      </footer>
    </div>
  );
}

// ─── FloatingInput ────────────────────────────────────────────────────────────
function FloatingInput({ label, value, onChange, type = "text", error, onKeyDown }: {
  label: string; value: string; onChange: (v: string) => void;
  type?: string; error?: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}) {
  const hasAsterisk = label.includes("*");
  const text = label.replace("*", "").trim();
  return (
    <div className="relative">
      <input
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder=" "
        className={`peer w-full border rounded-lg px-3 pt-5 pb-2 bg-white text-indigo-900 focus:ring-2 focus:outline-none transition
          ${error ? "border-red-500 focus:ring-red-400" : "border-gray-300 focus:ring-indigo-400"}`}
      />
      <label className="absolute left-3 top-2 text-indigo-900 font-bold text-sm transition-all
        peer-placeholder-shown:top-4 peer-placeholder-shown:text-base peer-focus:top-2 peer-focus:text-sm">
        {text}{hasAsterisk && <span className="text-red-600 font-bold ml-0.5">*</span>}
      </label>
      {error && <p className="text-red-500 text-xs mt-1">{error}</p>}
    </div>
  );
}

// ─── FloatingSelect ───────────────────────────────────────────────────────────
function FloatingSelect({ label, value, options, onChange, error }: {
  label: string; value: string;
  options: Array<string | { label: string; value: string | number }>;
  onChange: (v: string) => void; error?: string;
}) {
  const hasAsterisk = label.includes("*");
  const text = label.replace("*", "").trim();
  return (
    <div className="relative">
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className={`peer w-full border rounded-lg px-3 pt-5 pb-2 bg-white text-indigo-900 focus:ring-2 focus:outline-none transition appearance-none
          ${error ? "border-red-500 focus:ring-red-400" : "border-gray-300 focus:ring-indigo-400"}`}
      >
        <option value="" />
        {options.map(opt => {
          const v = typeof opt === "object" ? String(opt.value) : opt;
          const l = typeof opt === "object" ? opt.label : opt;
          return <option key={v} value={v}>{l}</option>;
        })}
      </select>
      <label className="absolute left-3 top-2 text-indigo-900 font-bold text-sm">
        {text}{hasAsterisk && <span className="text-red-600 font-bold ml-0.5">*</span>}
      </label>
      {error && <p className="text-red-500 text-xs mt-1">{error}</p>}
    </div>
  );
}
