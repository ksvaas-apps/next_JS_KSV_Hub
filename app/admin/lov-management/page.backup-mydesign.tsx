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
    <div className="min-h-screen bg-emerald-100">
      {/* Header */}
      <div className="bg-emerald-100 px-6 py-3 flex justify-between items-center border-b-2 border-gray-200">
        <div>
          {ksvLogo && (
            <img src={ksvLogo} alt="KSV" className="h-10" />
          )}
        </div>
        <div className="flex items-center gap-3">
          <p className="text-sm text-indigo-900">
            Logged in as: <span className="font-semibold">{session?.user?.name || "User"}</span>
          </p>
          {caLogo && (
            <img src={caLogo} alt="CA" className="h-10" />
          )}
        </div>
      </div>

      {/* Main Content */}
      <main className="mx-auto p-6 max-w-6xl">
        {/* Title */}
        <h2 className="text-2xl font-bold text-indigo-900 mb-6">
          LOV (List of Values) Management
        </h2>

        {/* Field Selection - Hide once selected */}
        {!selectedField && (
          <div className="bg-emerald-50 rounded-3xl shadow-md p-6 border-2 border-gray-200 mb-6">
            <h3 className="text-lg font-bold text-indigo-900 mb-4">Select Field</h3>

            <div className="grid grid-cols-2 gap-4 mb-4">
              <FloatingSelect
                label="Field Name *"
                value={selectedField}
                options={fieldNames}
                onChange={(val) => {
                  setSelectedField(val);
                  handleReset();
                }}
                disabled={fieldLoading}
              />
            </div>

            {error && (
              <div className="p-3 bg-red-100 border-2 border-red-500 rounded-lg mb-4">
                <p className="text-red-700 font-semibold text-sm">{error}</p>
              </div>
            )}
          </div>
        )}

        {/* Selected Field Header - Show when field is selected */}
        {selectedField && (
          <div className="bg-indigo-100 rounded-3xl shadow-md p-4 border-2 border-indigo-300 mb-6 flex justify-between items-center">
            <div>
              <p className="text-xs text-indigo-700">Currently editing:</p>
              <p className="text-lg font-bold text-indigo-900">{selectedField}</p>
            </div>
            <button
              onClick={() => {
                setSelectedField("");
                handleReset();
              }}
              className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 font-semibold text-sm"
            >
              Change Field
            </button>
          </div>
        )}

        {/* Form Card - Only show if field is selected */}
        {selectedField && (
          <div className="bg-emerald-50 rounded-3xl shadow-md p-6 border-2 border-gray-200 mb-6">
            <h3 className="text-lg font-bold text-indigo-900 mb-4">
              {mode === "create" ? `Add New LOV Entry for ${selectedField}` : `Edit LOV Entry for ${selectedField}`}
            </h3>

            <form onSubmit={handleSubmit}>
              <div className="grid grid-cols-2 gap-4 mb-6">
                {/* LOV ID (Read-only for edit mode) */}
                {mode === "edit" && (
                  <FloatingInput
                    label="LOV ID"
                    value={lovId}
                    onChange={() => {}}
                    disabled={true}
                  />
                )}

                {/* Value */}
                <FloatingInput
                  label="Value *"
                  value={value}
                  onChange={setValue}
                />

                {/* Value Description */}
                <FloatingInput
                  label="Value Description"
                  value={valueDesc}
                  onChange={setValueDesc}
                />

                {/* Additional Value 1 */}
                <FloatingInput
                  label="Additional Value 1"
                  value={addlValue1}
                  onChange={setAddlValue1}
                />

                {/* Start Date */}
                <FloatingInput
                  label="Start Date"
                  type="date"
                  value={startDate}
                  onChange={setStartDate}
                />

                {/* End Date */}
                <FloatingInput
                  label="End Date"
                  type="date"
                  value={endDate}
                  onChange={setEndDate}
                />

                {/* Active Flag */}
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={activeFlag}
                    onChange={(e) => setActiveFlag(e.target.checked)}
                    className="h-5 w-5 text-indigo-900 rounded"
                  />
                  <label className="text-indigo-900 font-semibold">Active</label>
                </div>
              </div>

              {/* Buttons */}
              <div className="flex gap-3 justify-end">
                <button
                  type="submit"
                  disabled={loading}
                  className="px-6 py-2 rounded-lg bg-indigo-900 text-white hover:bg-indigo-800 disabled:opacity-50 font-semibold text-sm"
                >
                  {loading ? "Processing..." : mode === "create" ? "Create" : "Update"}
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-6 py-2 rounded-lg bg-emerald-200 text-indigo-900 hover:bg-emerald-300 font-semibold text-sm"
                >
                  Reset
                </button>
              </div>
            </form>
          </div>
        )}

        {/* LOV Entries Table - Only show if field is selected and entries exist */}
        {selectedField && lovEntries.length > 0 && (
          <div className="bg-emerald-50 rounded-3xl shadow-md p-6 border-2 border-gray-200 mb-6 overflow-x-auto">
            <h3 className="text-lg font-bold text-indigo-900 mb-4">
              LOV Entries for "{selectedField}" ({lovEntries.length})
            </h3>
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-indigo-900 text-white">
                  <th className="px-2 py-2 text-left font-semibold border">ID</th>
                  <th className="px-2 py-2 text-left font-semibold border">Value</th>
                  <th className="px-2 py-2 text-left font-semibold border">Description</th>
                  <th className="px-2 py-2 text-left font-semibold border">Addl Value 1</th>
                  <th className="px-2 py-2 text-left font-semibold border">Start Date</th>
                  <th className="px-2 py-2 text-left font-semibold border">End Date</th>
                  <th className="px-2 py-2 text-center font-semibold border">Active</th>
                  <th className="px-2 py-2 text-center font-semibold border">Actions</th>
                </tr>
              </thead>
              <tbody>
                {lovEntries.map((entry, idx) => (
                  <tr key={idx} className={idx % 2 === 0 ? "bg-white" : "bg-gray-50"}>
                    <td className="px-2 py-2 border text-indigo-900">{entry.lov_id}</td>
                    <td className="px-2 py-2 border text-indigo-900 font-semibold">{entry.value}</td>
                    <td className="px-2 py-2 border text-indigo-900 text-xs">{entry.value_desc || "—"}</td>
                    <td className="px-2 py-2 border text-indigo-900 text-xs">{entry.addl_value1 || "—"}</td>
                    <td className="px-2 py-2 border text-indigo-900 text-xs">
                      {formatDate(entry.start_date)}
                    </td>
                    <td className="px-2 py-2 border text-indigo-900 text-xs">
                      {formatDate(entry.end_date)}
                    </td>
                    <td className="px-2 py-2 border text-center">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                        entry.active_flag 
                          ? "bg-emerald-200 text-emerald-800" 
                          : "bg-red-200 text-red-800"
                      }`}>
                        {entry.active_flag ? "Yes" : "No"}
                      </span>
                    </td>
                    <td className="px-2 py-2 border text-center space-x-1">
                      <button
                        onClick={() => handleEdit(entry)}
                        className="px-2 py-0.5 rounded bg-indigo-900 text-white text-xs hover:bg-indigo-800"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleDelete(entry.lov_id)}
                        className="px-2 py-0.5 rounded bg-red-500 text-white text-xs hover:bg-red-600"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {selectedField && lovEntries.length === 0 && !loading && (
          <div className="bg-emerald-50 rounded-3xl shadow-md p-10 border-2 border-gray-200 text-center">
            <p className="text-indigo-900 text-lg">No LOV entries found for "{selectedField}"</p>
            <p className="text-gray-600 text-sm mt-2">Create a new entry using the form above.</p>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="bg-emerald-100 text-center py-4 text-sm mt-12">
        © {new Date().getFullYear()} KSV Associates. All Rights Reserved.
      </footer>
    </div>
  );
}

// ─── FloatingInput ────────────────────────────────────────────────────────────
function FloatingInput({
  label,
  value,
  onChange,
  type = "text",
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  disabled?: boolean;
}) {
  const hasAsterisk = label.includes("*");
  const text = label.replace("*", "").trim();

  return (
    <div className="relative">
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder=" "
        disabled={disabled}
        className={`peer w-full border rounded-lg px-3 pt-5 pb-2 bg-white text-indigo-900 focus:ring-2 focus:outline-none transition
          ${disabled ? "bg-gray-50 cursor-not-allowed opacity-70" : ""}
          border-gray-300 focus:ring-indigo-400`}
      />
      <label className="absolute left-3 top-2 text-indigo-900 font-bold text-sm transition-all
        peer-placeholder-shown:top-4 peer-placeholder-shown:text-base peer-focus:top-2 peer-focus:text-sm">
        {text}{hasAsterisk && <span className="text-red-600 font-bold ml-0.5">*</span>}
      </label>
    </div>
  );
}

// ─── FloatingSelect ───────────────────────────────────────────────────────────
function FloatingSelect({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  options: Array<{ label: string; value: string }>;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const hasAsterisk = label.includes("*");
  const text = label.replace("*", "").trim();

  return (
    <div className="relative">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className={`w-full border rounded-lg px-3 pt-5 pb-2 bg-white text-indigo-900 focus:ring-2 focus:outline-none transition appearance-none
          ${disabled ? "bg-gray-50 cursor-not-allowed opacity-70" : ""}
          border-gray-300 focus:ring-indigo-400`}
      >
        <option value="" />
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      <label className="absolute left-3 top-2 text-indigo-900 font-bold text-sm pointer-events-none">
        {text}{hasAsterisk && <span className="text-red-600 font-bold ml-0.5">*</span>}
      </label>
    </div>
  );
}
