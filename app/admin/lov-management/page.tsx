"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
// ─── Date Formatting Helper ───────────────────────────────────────────────────
function formatDate(dateString: string | null | undefined): string {
  if (!dateString) return "—";
  const date = new Date(dateString);
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}-${month}-${year}`;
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

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function LOVManagementPage() {
  // ===== NextAuth Session =====
  const { data: session } = useSession();

  // ===== UI State =====
  const [ksvLogo, setKsvLogo] = useState<string | null>(null);
  const [caLogo, setCaLogo] = useState<string | null>(null);

  // ===== Field Selection =====
  const [fieldNames, setFieldNames] = useState<any[]>([]);
  const [selectedField, setSelectedField] = useState("");
  const [fieldLoading, setFieldLoading] = useState(false);

  // ===== Form State =====
  const [lovId, setLovId] = useState("");
  const [value, setValue] = useState("");
  const [valueDesc, setValueDesc] = useState("");
  const [addlValue1, setAddlValue1] = useState("");
  const [activeFlag, setActiveFlag] = useState(true);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // ===== Mode & Data =====
  const [mode, setMode] = useState("create"); // "create" or "edit"
  const [lovEntries, setLovEntries] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingLovId, setEditingLovId] = useState<number | null>(null);

  // ===== Fetch Logos on Mount =====
  useEffect(() => {
    fetchLogos();
    fetchFieldNames();
  }, []);

  const fetchLogos = async () => {
    try {
      const res = await fetch(`/api/files/list?bucket=common`);
      const data = await res.json();
      if (data.success) {
        const ksv = data.files.find((f: any) =>
          f.fileName.toLowerCase().includes("ksv")
        );
        const ca = data.files.find((f: any) =>
          f.fileName.toLowerCase().includes("ca")
        );
        if (ksv) setKsvLogo(ksv.url);
        if (ca) setCaLogo(ca.url);
      }
    } catch (err) {
      console.error("Logo fetch failed", err);
    }
  };

  const fetchFieldNames = async () => {
    setFieldLoading(true);
    try {
      // Get distinct field names from lov_t
      const data = await gql(`
        query {
          common_lov_t(distinct_on: field_name, order_by: {field_name: asc}) {
            field_name
          }
        }
      `);
      
      const fields = (data?.common_lov_t || []).map((item: any) => ({
        label: item.field_name,
        value: item.field_name,
      }));
      
      setFieldNames(fields);
    } catch (err) {
      console.error("Error fetching field names:", err);
      setError("Failed to load field names");
    } finally {
      setFieldLoading(false);
    }
  };

  // ===== Fetch LOV Entries for Selected Field =====
  useEffect(() => {
    if (selectedField) {
      fetchLovEntries();
    } else {
      setLovEntries([]);
    }
  }, [selectedField]);

  const fetchLovEntries = async () => {
    if (!selectedField) return;

    setLoading(true);
    setError(null);
    try {
      const data = await gql(
        `query GetLovEntries($FieldName: String!) {
          common_lov_t(where: {field_name: {_eq: $FieldName}}, order_by: {value: asc}) {
            lov_id
            field_name
            value
            value_desc
            addl_value1
            active_flag
            start_date
            end_date
          }
        }`,
        { FieldName: selectedField }
      );

      setLovEntries(data?.common_lov_t || []);
    } catch (err: any) {
      setError(err.message || "Error fetching LOV entries");
    } finally {
      setLoading(false);
    }
  };

  // ===== Handle Form Submit =====
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!value.trim()) {
      setError("Value is required");
      return;
    }

    setLoading(true);
    try {
      if (mode === "create") {
        // Insert new LOV
        const data = await gql(
          `mutation InsertLov($objects: [common_lov_t_insert_input!]!) {
            insert_common_lov_t(objects: $objects) {
              returning {
                lov_id
              }
            }
          }`,
          {
            objects: {
              field_name: selectedField,
              value: value.trim(),
              value_desc: valueDesc.trim() || null,
              addl_value1: addlValue1.trim() || null,
              active_flag: activeFlag,
              start_date: startDate || null,
              end_date: endDate || null,
            },
          }
        );

        if (data?.insert_common_lov_t?.returning?.[0]) {
          alert("LOV entry created successfully!");
          handleReset();
          await fetchLovEntries();
        } else {
          throw new Error("Insert failed");
        }
      } else if (mode === "edit" && editingLovId) {
        // Update existing LOV
        const data = await gql(
          `mutation UpdateLov($LovId: Int!, $set: common_lov_t_set_input) {
            update_common_lov_t(where: {lov_id: {_eq: $LovId}}, _set: $set) {
              returning {
                lov_id
              }
            }
          }`,
          {
            LovId: editingLovId,
            set: {
              value: value.trim(),
              value_desc: valueDesc.trim() || null,
              addl_value1: addlValue1.trim() || null,
              active_flag: activeFlag,
              start_date: startDate || null,
              end_date: endDate || null,
            },
          }
        );

        if (data?.update_common_lov_t?.returning?.[0]) {
          alert("LOV entry updated successfully!");
          handleReset();
          await fetchLovEntries();
        } else {
          throw new Error("Update failed");
        }
      }
    } catch (err: any) {
      setError(err.message || "Error saving LOV entry");
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (entry: any) => {
    setMode("edit");
    setEditingLovId(entry.lov_id);
    setLovId(String(entry.lov_id));
    setValue(entry.value);
    setValueDesc(entry.value_desc || "");
    setAddlValue1(entry.addl_value1 || "");
    setActiveFlag(entry.active_flag ?? true);
    setStartDate(entry.start_date || "");
    setEndDate(entry.end_date || "");
    window.scrollTo(0, 0);
  };

  const handleReset = () => {
    setMode("create");
    setEditingLovId(null);
    setLovId("");
    setValue("");
    setValueDesc("");
    setAddlValue1("");
    setActiveFlag(true);
    setStartDate("");
    setEndDate("");
    setError(null);
  };

  const handleDelete = async (lovId: number) => {
    if (!confirm("Are you sure you want to delete this LOV entry?")) return;

    setLoading(true);
    try {
      const data = await gql(
        `mutation DeleteLov($LovId: Int!) {
          delete_common_lov_t(where: {lov_id: {_eq: $LovId}}) {
            affected_rows
          }
        }`,
        { LovId: lovId }
      );

      if (data?.delete_common_lov_t?.affected_rows > 0) {
        alert("LOV entry deleted successfully!");
        await fetchLovEntries();
      } else {
        throw new Error("Delete failed");
      }
    } catch (err: any) {
      setError(err.message || "Error deleting LOV entry");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">

      {/* ── Top Bar ─────────────────────────────────────────────────────── */}
      <header className="bg-white border-b border-slate-200 shadow-sm px-6 py-2 flex items-center justify-between">
        <div className="flex items-center gap-3">
          {ksvLogo && <img src={ksvLogo} alt="KSV" className="h-8" />}
          <div className="h-6 w-px bg-slate-300" />
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest">Admin</p>
            <h1 className="text-sm font-bold text-slate-800 leading-tight">LOV Management</h1>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className="text-xs text-slate-400">Logged in as</p>
            <p className="text-xs font-semibold text-slate-700">{session?.user?.name || "User"}</p>
          </div>
          {caLogo && <img src={caLogo} alt="CA" className="h-8" />}
        </div>
      </header>

      {/* ── Main ────────────────────────────────────────────────────────── */}
      <main className="flex-1 p-6">

        {/* ── No Field Selected: Centered Picker ── */}
        {!selectedField && (
          <div className="max-w-md mx-auto mt-16">
            <div className="bg-white rounded-2xl shadow-md border border-slate-200 overflow-hidden">
              {/* Card header stripe */}
              <div className="bg-indigo-700 px-6 py-4">
                <p className="text-xs font-semibold text-indigo-200 uppercase tracking-widest">Step 1</p>
                <h2 className="text-base font-bold text-white mt-0.5">Choose a Field to Manage</h2>
              </div>
              <div className="px-6 py-5">
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">
                  Field Name <span className="text-red-500">*</span>
                </label>
                <select
                  value={selectedField}
                  onChange={(e) => { setSelectedField(e.target.value); handleReset(); }}
                  disabled={fieldLoading}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400 disabled:opacity-60"
                >
                  <option value="">— Select a field —</option>
                  {fieldNames.map((f) => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </select>
                {error && (
                  <p className="mt-3 text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{error}</p>
                )}
                {fieldLoading && (
                  <p className="mt-2 text-xs text-slate-400">Loading fields…</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── Field Selected: Two-Panel Layout ── */}
        {selectedField && (
          <>
            {/* Context Bar */}
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 bg-indigo-700 text-white text-xs font-semibold px-3 py-1 rounded-full">
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                  {selectedField}
                </span>
                <span className="text-xs text-slate-500">
                  {lovEntries.length} {lovEntries.length === 1 ? "entry" : "entries"}
                </span>
              </div>
              <button
                onClick={() => { setSelectedField(""); handleReset(); }}
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 bg-white border border-slate-300 hover:border-indigo-400 hover:text-indigo-700 px-3 py-1.5 rounded-lg transition"
              >
                <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
                </svg>
                Change Field
              </button>
            </div>

            {/* Two-column: Form (left) + Table (right) */}
            <div className="flex gap-5 items-start">

              {/* ── Left: Form Panel ── */}
              <div className="w-72 shrink-0">
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                  {/* Panel header */}
                  <div className={`px-4 py-3 border-b border-slate-100 flex items-center gap-2 ${mode === "edit" ? "bg-amber-50" : "bg-indigo-50"}`}>
                    <span className={`w-2 h-2 rounded-full ${mode === "edit" ? "bg-amber-400" : "bg-indigo-500"}`} />
                    <h3 className={`text-xs font-bold uppercase tracking-wide ${mode === "edit" ? "text-amber-700" : "text-indigo-700"}`}>
                      {mode === "create" ? `New Entry` : `Editing #${lovId}`}
                    </h3>
                  </div>

                  <form onSubmit={handleSubmit} className="px-4 py-4 space-y-3">
                    {error && (
                      <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{error}</p>
                    )}

                    {mode === "edit" && (
                      <FieldGroup label="LOV ID">
                        <input value={lovId} disabled readOnly
                          className="w-full text-xs border border-slate-200 rounded px-2 py-1.5 bg-slate-50 text-slate-500 cursor-not-allowed" />
                      </FieldGroup>
                    )}

                    <FieldGroup label="Value" required>
                      <input
                        value={value}
                        onChange={(e) => setValue(e.target.value)}
                        placeholder="Enter value…"
                        className="w-full text-xs border border-slate-300 rounded px-2 py-1.5 text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
                      />
                    </FieldGroup>

                    <FieldGroup label="Description">
                      <input
                        value={valueDesc}
                        onChange={(e) => setValueDesc(e.target.value)}
                        placeholder="Optional description…"
                        className="w-full text-xs border border-slate-300 rounded px-2 py-1.5 text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
                      />
                    </FieldGroup>

                    <FieldGroup label="Additional Value 1">
                      <input
                        value={addlValue1}
                        onChange={(e) => setAddlValue1(e.target.value)}
                        placeholder="Optional…"
                        className="w-full text-xs border border-slate-300 rounded px-2 py-1.5 text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
                      />
                    </FieldGroup>

                    <div className="grid grid-cols-2 gap-2">
                      <FieldGroup label="Start Date">
                        <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)}
                          className="w-full text-xs border border-slate-300 rounded px-2 py-1.5 text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400" />
                      </FieldGroup>
                      <FieldGroup label="End Date">
                        <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)}
                          className="w-full text-xs border border-slate-300 rounded px-2 py-1.5 text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400" />
                      </FieldGroup>
                    </div>

                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={activeFlag}
                        onChange={(e) => setActiveFlag(e.target.checked)}
                        className="w-4 h-4 accent-indigo-600 rounded"
                      />
                      <span className="text-xs font-medium text-slate-700">Active</span>
                    </label>

                    {/* Action buttons */}
                    <div className="flex gap-2 pt-1">
                      <button
                        type="submit"
                        disabled={loading}
                        className={`flex-1 py-1.5 rounded-lg text-xs font-semibold text-white transition disabled:opacity-50
                          ${mode === "edit" ? "bg-amber-500 hover:bg-amber-600" : "bg-indigo-700 hover:bg-indigo-800"}`}
                      >
                        {loading ? "Saving…" : mode === "create" ? "Create" : "Update"}
                      </button>
                      <button
                        type="button"
                        onClick={handleReset}
                        className="flex-1 py-1.5 rounded-lg text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition"
                      >
                        Reset
                      </button>
                    </div>
                  </form>
                </div>
              </div>

              {/* ── Right: Table Panel ── */}
              <div className="flex-1 min-w-0">
                {loading && !lovEntries.length ? (
                  <div className="bg-white rounded-2xl shadow-sm border border-slate-200 px-6 py-12 text-center">
                    <p className="text-sm text-slate-400">Loading entries…</p>
                  </div>
                ) : lovEntries.length === 0 ? (
                  <div className="bg-white rounded-2xl shadow-sm border border-slate-200 px-6 py-12 text-center">
                    <div className="w-12 h-12 bg-indigo-50 rounded-full flex items-center justify-center mx-auto mb-3">
                      <svg className="w-6 h-6 text-indigo-400" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                      </svg>
                    </div>
                    <p className="text-sm font-semibold text-slate-600">No entries yet</p>
                    <p className="text-xs text-slate-400 mt-1">Use the form to create the first entry for <strong>{selectedField}</strong>.</p>
                  </div>
                ) : (
                  <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                    {/* Table header */}
                    <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                      <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wide">Entries</h3>
                      <span className="text-xs text-slate-400">{lovEntries.length} total</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-indigo-700 text-white">
                            <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">ID</th>
                            <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">Value</th>
                            <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">Description</th>
                            <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">Addl Value 1</th>
                            <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">Start</th>
                            <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">End</th>
                            <th className="px-3 py-2 text-center font-semibold whitespace-nowrap">Active</th>
                            <th className="px-3 py-2 text-center font-semibold whitespace-nowrap">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {lovEntries.map((entry, idx) => (
                            <tr
                              key={idx}
                              className={`hover:bg-indigo-50 transition-colors ${editingLovId === entry.lov_id ? "bg-amber-50" : ""}`}
                            >
                              <td className="px-3 py-2 text-slate-500 font-mono">{entry.lov_id}</td>
                              <td className="px-3 py-2 font-semibold text-slate-800">{entry.value}</td>
                              <td className="px-3 py-2 text-slate-600 max-w-[140px] truncate">{entry.value_desc || <span className="text-slate-300">—</span>}</td>
                              <td className="px-3 py-2 text-slate-600 max-w-[120px] truncate">{entry.addl_value1 || <span className="text-slate-300">—</span>}</td>
                              <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{formatDate(entry.start_date)}</td>
                              <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{formatDate(entry.end_date)}</td>
                              <td className="px-3 py-2 text-center">
                                <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${
                                  entry.active_flag
                                    ? "bg-emerald-100 text-emerald-700"
                                    : "bg-red-100 text-red-600"
                                }`}>
                                  {entry.active_flag ? "Yes" : "No"}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-center">
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    onClick={() => handleEdit(entry)}
                                    className="px-2 py-0.5 rounded bg-indigo-600 text-white text-xs hover:bg-indigo-700 transition font-medium"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    onClick={() => handleDelete(entry.lov_id)}
                                    className="px-2 py-0.5 rounded bg-red-500 text-white text-xs hover:bg-red-600 transition font-medium"
                                  >
                                    Del
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

            </div>{/* end two-panel */}
          </>
        )}

      </main>

      {/* ── Footer ───────────────────────────────────────────────────────── */}
      <footer className="text-center py-3 text-xs text-slate-400 border-t border-slate-200 bg-white">
        © {new Date().getFullYear()} KSV Associates. All Rights Reserved.
      </footer>

    </div>
  );
}

// ─── FieldGroup ───────────────────────────────────────────────────────────────
function FieldGroup({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-500 mb-0.5">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
    </div>
  );
}
