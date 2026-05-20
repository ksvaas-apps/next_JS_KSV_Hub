"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import PageHeader from "@/app/components/PageHeader";
import { gql } from "@/app/lib/gql";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import SmallSpinner from "@/app/components/SmallSpinner";
import SearchSelect from "@/app/components/SearchSelect";

// ─── LOV ID constants (common.lov_t primary keys) ─────────────────────────────
const REG_TYPE_GST_ID = 35; // field_name="Registration Type", value="GST"

// ─── Types ────────────────────────────────────────────────────────────────────//

interface LovItem {
  lov_id: number;
  value: string;
}

interface ClientRow {
  client_id: number;
  trade_name: string;
  legal_name: string;
  lov_t: { lov_id: number; value: string } | null;
  hasGst: boolean;
}

interface Employee {
  employee_id: number;
  first_name: string;
}

interface Assignment {
  allocation_id: number;
  client_id: number;
  complexity_id: number | null;
  gst_assign: number | null;
  income_tax_assign: number | null;
  client_t: { trade_name: string };
}

// ─── Queries & Mutations ─────────────────────────────────────────────────────

const Q_ALL_CLIENTS = `
  query all_clients {
    party_client_t(
      where: {
        active_flag: { _eq: true }
      }
      order_by: { trade_name: asc }
    ) {
      client_id trade_name legal_name
      lov_t { lov_id value }
      reg_typ_ts(where: { reg_type_lov_id: { _eq: ${REG_TYPE_GST_ID} }, active_flag: { _eq: true } }) {
        reg_typ_id
      }
    }
  }
`;

const Q_EMPLOYEES = `
  query active_employees {
    sysadmin_user_t(
      where: {
        _and: {
          active_flag: { _eq: true }
          employee_t: { active_flag: { _eq: true } }
        }
      }
      order_by: { user_id: asc }
    ) {
      employee_t { employee_id first_name }
    }
  }
`;

const Q_COMPLEXITY = `
  query client_complexity {
    common_lov_t(
      where: { active_flag: { _eq: true }, field_name: { _eq: "Client Complexity" } }
    ) { lov_id value }
  }
`;

const Q_ASSIGNED = `
  query assigned_clients {
    task_client_assignment_t(where: { active_flag: { _eq: true } }, order_by: { client_t: { trade_name: asc } }) {
      allocation_id client_id complexity_id gst_assign income_tax_assign
      client_t { trade_name }
    }
  }
`;

const M_INSERT = `
  mutation insert_assignments($objects: [task_client_assignment_t_insert_input!]!) {
    insert_task_client_assignment_t(objects: $objects) {
      returning { allocation_id }
    }
  }
`;

const M_UPDATE = `
  mutation update_assignments($updates: [task_client_assignment_t_updates!]!) {
    update_task_client_assignment_t_many(updates: $updates) {
      returning { allocation_id }
    }
  }
`;

// ─── Constants ────────────────────────────────────────────────────────────────

const SERVICES = [
  { label: "GST Filing",          value: "1" },
  { label: "Income Tax Filing",   value: "2" },
  { label: "Both Filing",         value: "3" },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

function LabelledSearchSelect({
  label, value, onChange, options, placeholder, disabled, required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { label: string; value: string | number }[];
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
        {label}
        {required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      <SearchSelect
        value={value}
        options={options}
        onChange={onChange}
        placeholder={placeholder ?? "— Select —"}
        disabled={disabled}
      />
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ClientAssignmentPage() {
  const { data: session } = useSession();
  const userId = (session?.user as any)?.userId as number | undefined;

  // ── Data State ──
  const [unassigned, setUnassigned] = useState<ClientRow[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [complexity, setComplexity] = useState<LovItem[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(true);

  // ── Form State ──
  const [group, setGroup] = useState("");
  const [selectedClient, setSelectedClient] = useState("");
  const [service, setService] = useState("");
  const [assignGst, setAssignGst] = useState("");
  const [assignIt, setAssignIt] = useState("");
  const [complexVal, setComplexVal] = useState("");
  const [preloaded, setPreloaded] = useState(false); // true when form is populated from a table row
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // ── Table State ──
  const [tableSearch, setTableSearch] = useState("");
  const [unassignedSearch, setUnassignedSearch] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null); // highlights the row being edited in the form

  const formRef = useRef<HTMLElement>(null);

  // ─── Load data ──────────────────────────────────────────────────────────────
  const loadClients = useCallback(async () => {
    try {
      const c = await gql(Q_ALL_CLIENTS);
      setUnassigned(
        (c.party_client_t ?? []).map((r: any) => ({
          ...r,
          hasGst: (r.reg_typ_ts ?? []).length > 0,
        }))
      );
    } catch { /* ignore */ }
  }, []);

  const loadAssigned = useCallback(async () => {
    try {
      const a = await gql(Q_ASSIGNED);
      setAssignments(a.task_client_assignment_t ?? []);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [c, e, cx, a] = await Promise.all([
          gql(Q_ALL_CLIENTS),
          gql(Q_EMPLOYEES),
          gql(Q_COMPLEXITY),
          gql(Q_ASSIGNED),
        ]);
        setUnassigned(
          (c.party_client_t ?? []).map((r: any) => ({
            ...r,
            hasGst: (r.reg_typ_ts ?? []).length > 0,
          }))
        );
        setEmployees(
          (e.sysadmin_user_t ?? []).map((u: any) => u.employee_t).filter(Boolean)
        );
        setComplexity(cx.common_lov_t ?? []);
        setAssignments(a.task_client_assignment_t ?? []);
      } catch { /* ignore */ }
      finally { setLoading(false); }
    })();
  }, []);

  // ─── Derived options ─────────────────────────────────────────────────────────
  const groupOptions = useMemo(() => {
    const seen = new Map<number, string>();
    unassigned.forEach((c) => {
      if (c.lov_t && !seen.has(c.lov_t.lov_id)) seen.set(c.lov_t.lov_id, c.lov_t.value);
    });
    return Array.from(seen.entries()).map(([id, label]) => ({ label, value: id }));
  }, [unassigned]);

  // Map of client_id → existing assignment for quick lookup
  const assignmentByClient = useMemo(() => {
    const map = new Map<number, Assignment>();
    assignments.forEach((a) => map.set(a.client_id, a));
    return map;
  }, [assignments]);

  // Clients with no active assignment record
  const unassignedClients = useMemo(
    () => unassigned.filter((c) => !assignmentByClient.has(c.client_id)),
    [unassigned, assignmentByClient]
  );

  const clientOptions = useMemo(() => {
    if (!group) return [];
    return unassigned
      .filter((c) => c.lov_t && String(c.lov_t.lov_id) === group)
      .map((c) => ({
        label: c.legal_name && c.legal_name !== c.trade_name
          ? `${c.trade_name} (${c.legal_name})`
          : c.trade_name,
        value: c.client_id,
      }));
  }, [unassigned, group]);

  // Selected client's full data (null when operating on whole group)
  const selectedClientData = useMemo(
    () => (selectedClient ? (unassigned.find((c) => String(c.client_id) === selectedClient) ?? null) : null),
    [unassigned, selectedClient]
  );

  // GST eligible: single client → their hasGst; group-wide → any client in group has GST
  const gstEligible = useMemo(() => {
    if (selectedClient) return selectedClientData?.hasGst ?? false;
    if (!group) return false;
    return unassigned.some((c) => c.lov_t && String(c.lov_t.lov_id) === group && c.hasGst);
  }, [selectedClient, selectedClientData, group, unassigned]);

  // Auto-reset service/gstAssign when client has no GST
  useEffect(() => {
    if (!gstEligible && (service === "1" || service === "3")) {
      setService("2");
      setAssignGst("");
    }
  }, [gstEligible, service]);

  // Derive service code from an existing assignment
  function serviceFromAssignment(a: Assignment): string {
    if (a.gst_assign && a.income_tax_assign) return "3";
    if (a.gst_assign) return "1";
    if (a.income_tax_assign) return "2";
    return "";
  }

  // When client changes, auto-fill from existing assignment
  function handleClientChange(v: string) {
    setSelectedClient(v);
    if (!v) return;
    const existing = assignmentByClient.get(Number(v));
    if (existing) {
      setService(serviceFromAssignment(existing));
      setAssignGst(existing.gst_assign ? String(existing.gst_assign) : "");
      setAssignIt(existing.income_tax_assign ? String(existing.income_tax_assign) : "");
      setComplexVal(existing.complexity_id ? String(existing.complexity_id) : "");
    }
  }

  const employeeOptions = useMemo(
    () => employees.map((e) => ({ label: e.first_name, value: e.employee_id })),
    [employees]
  );

  const complexityOptions = useMemo(
    () => complexity.map((l) => ({ label: l.value, value: l.lov_id })),
    [complexity]
  );

  // ─── Form submit ─────────────────────────────────────────────────────────────
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const missing: string[] = [];
    if (!group) missing.push("Group");
    if (!service) missing.push("Service");
    if (service && service !== "2" && gstEligible && !assignGst) missing.push("GST Assign To");
    if (service && service !== "1" && !assignIt) missing.push("IT Assign To");
    if (!complexVal) missing.push("Client Complexity");
    if (missing.length) {
      setFormError(`${missing.join(", ")} ${missing.length > 1 ? "are" : "is"} required.`);
      return;
    }

    setSubmitting(true);
    try {
      // If no client selected, operate on all clients in the group
      const clientIds = selectedClient
        ? [Number(selectedClient)]
        : clientOptions.map((c) => c.value);

      const toInsert: number[] = [];
      const toUpdate: { allocationId: number; _set: Record<string, unknown> }[] = [];

      for (const clientId of clientIds) {
        const clientRow = unassigned.find((c) => c.client_id === clientId);
        const clientHasGst = clientRow?.hasGst ?? false;
        const existing = assignmentByClient.get(clientId);
        const _set: Record<string, unknown> = {
          complexity_id: Number(complexVal),
          updated_by: userId,
          updated_at: new Date().toISOString(),
        };
        if (service !== "2" && clientHasGst) _set.gst_assign = Number(assignGst);
        if (service !== "1") _set.income_tax_assign = Number(assignIt);
        if (existing) {
          toUpdate.push({ allocationId: existing.allocation_id, _set });
        } else {
          toInsert.push(clientId);
        }
      }

      if (toInsert.length) {
        await gql(M_INSERT, {
          objects: toInsert.map((id) => ({
            client_id: id,
            gst_assign: (service !== "2" && (unassigned.find((c) => c.client_id === id)?.hasGst ?? false)) ? Number(assignGst) : null,
            income_tax_assign: service !== "1" ? Number(assignIt) : null,
            complexity_id: Number(complexVal),
            created_by: userId,
          })),
        });
      }

      if (toUpdate.length) {
        await gql(M_UPDATE, {
          updates: toUpdate.map(({ allocationId, _set }) => ({
            where: { allocation_id: { _eq: allocationId } },
            _set,
          })),
        });
      }

      // Reset form
      setGroup("");
      setSelectedClient("");
      setService("");
      setAssignGst("");
      setAssignIt("");
      setComplexVal("");
      setEditingId(null);
      setPreloaded(false);

      await Promise.all([loadClients(), loadAssigned()]);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Assignment failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  // ─── Table row edit ───────────────────────────────────────────────────────────
  function handleLoadForEdit(row: Assignment) {
    const clientData = unassigned.find((c) => c.client_id === row.client_id);
    const grpId = clientData?.lov_t ? String(clientData.lov_t.lov_id) : "";

    setGroup(grpId);
    setSelectedClient(String(row.client_id));
    setService(serviceFromAssignment(row));
    setAssignGst(row.gst_assign ? String(row.gst_assign) : "");
    setAssignIt(row.income_tax_assign ? String(row.income_tax_assign) : "");
    setComplexVal(row.complexity_id ? String(row.complexity_id) : "");
    setFormError(null);
    setEditingId(row.allocation_id);
    setPreloaded(true);

    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ─── Load unassigned client into form for new assignment ─────────────────────
  function handleLoadForNew(c: ClientRow) {
    setGroup(c.lov_t ? String(c.lov_t.lov_id) : "");
    setSelectedClient(String(c.client_id));
    setService("");
    setAssignGst("");
    setAssignIt("");
    setComplexVal("");
    setFormError(null);
    setEditingId(null);
    setPreloaded(true);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ─── Helpers for table cells ─────────────────────────────────────────────────
  function empName(id: number | null) {
    if (!id) return "—";
    return employees.find((e) => e.employee_id === id)?.first_name ?? String(id);
  }
  function complexName(id: number | null) {
    if (!id) return "—";
    return complexity.find((c) => c.lov_id === id)?.value ?? String(id);
  }

  // ─── Render ──────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <PageHeader category="Client" title="Client Assignment" />
        <div className="flex items-center justify-center h-64">
          <SmallSpinner />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader category="Client" title="Client Assignment" />

      <main className="w-full px-6 py-8 space-y-8">

        {/* ── Assignment Form ─────────────────────────────────────────── */}
        <section ref={formRef} className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden scroll-mt-4">
          <div className="px-6 py-4 border-b border-gray-100">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-gray-800">
                  {editingId ? "Edit Assignment" : "New Assignment"}
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  {editingId
                    ? "Modify the fields below and click Assign to save."
                    : "Select clients by group and assign them to an employee for a service."}
                </p>
              </div>
              {preloaded && (
                <div className="flex flex-col items-end gap-0.5">
                  <span className="text-[10px] font-medium text-gray-400 uppercase tracking-wide">{editingId ? "Editing" : "Assigning"}</span>
                  <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200">
                    <span className="text-xs font-semibold text-indigo-700">
                      {groupOptions.find((g) => String(g.value) === group)?.label ?? ""}
                    </span>
                    {selectedClient && (
                      <>
                        <svg className="h-3 w-3 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
                        <span className="text-xs font-semibold text-indigo-900">
                          {clientOptions.find((c) => String(c.value) === selectedClient)?.label ?? ""}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="px-6 py-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {/* Group */}
              {!preloaded && (
                <LabelledSearchSelect
                  label="Group"
                  value={group}
                  onChange={(v) => { setGroup(v); setSelectedClient(""); }}
                  options={groupOptions}
                  placeholder="— Select group —"
                />
              )}

              {/* Client single select */}
              {!preloaded && (
                <LabelledSearchSelect
                  label="Client"
                  value={selectedClient}
                  onChange={handleClientChange}
                  options={clientOptions}
                  placeholder={!group ? "Select a group first" : "— All clients in group —"}
                  disabled={!group}
                />
              )}

              {/* Service — restrict to IT-only when client has no GST registration */}
              <div className="flex flex-col gap-1.5">
                <LabelledSearchSelect
                  label="Service"
                  value={service}
                  onChange={setService}
                  options={gstEligible ? SERVICES : SERVICES.filter((s) => s.value === "2")}
                  placeholder="— Select service —"
                  required
                />
                {!gstEligible && selectedClient && (
                  <p className="text-[11px] text-amber-600 flex items-center gap-1">
                    <svg className="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                      <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
                    </svg>
                    No GST registration — only IT filing available.
                  </p>
                )}
              </div>

              {/* GST Assign To — hidden when IT-only or client has no GST */}
              {service !== "2" && gstEligible && (
                <LabelledSearchSelect
                  label="GST Assign To"
                  value={assignGst}
                  onChange={setAssignGst}
                  options={employeeOptions}
                  placeholder="— Select employee —"
                  required
                />
              )}

              {/* IT Assign To — hidden when GST-only */}
              {service !== "1" && (
                <LabelledSearchSelect
                  label="IT Assign To"
                  value={assignIt}
                  onChange={setAssignIt}
                  options={employeeOptions}
                  placeholder="— Select employee —"
                  required
                />
              )}

              {/* Complexity */}
              <LabelledSearchSelect
                label="Client Complexity"
                value={complexVal}
                onChange={setComplexVal}
                options={complexityOptions}
                placeholder="— Select complexity —"
                required
              />
            </div>

            {/* Error */}
            {formError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
                <svg className="h-4 w-4 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
                {formError}
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setGroup(""); setSelectedClient(""); setService(""); setAssignGst(""); setAssignIt(""); setComplexVal(""); setFormError(null); setEditingId(null); setPreloaded(false);
                }}
                className="px-4 py-2 text-sm rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 disabled:opacity-40 transition-colors"
              >
                Reset
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {submitting && (
                  <svg className="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                  </svg>
                )}
                {submitting ? "Saving…" : editingId
                    ? "Save Changes"
                    : selectedClient
                      ? "Assign"
                      : `Assign All${clientOptions.length ? ` (${clientOptions.length})` : ""}`}
              </button>
            </div>
          </form>
        </section>

        {/* ── Assigned / Unassigned split ─────────────────────────── */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">

          {/* ── Assigned Clients ──────────────────────────────────── */}
          <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-gray-100 flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-0">
                <h2 className="text-sm font-bold text-gray-800">Assigned Clients</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  {assignments.length} active assignment{assignments.length !== 1 ? "s" : ""}.
                </p>
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 w-52">
                <svg className="h-3.5 w-3.5 text-slate-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" />
                </svg>
                <input
                  type="text"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="Search client…"
                  className="flex-1 text-xs bg-transparent outline-none text-slate-800 placeholder-slate-400"
                />
                {tableSearch && (
                  <button type="button" onClick={() => setTableSearch("")} className="text-slate-300 hover:text-slate-500 text-xs leading-none">✕</button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-320px)]">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-slate-50 border-b border-slate-200 text-left">
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">#</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Client</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">GST</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">IT</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Complexity</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {assignments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-400">
                        No assignments yet.
                      </td>
                    </tr>
                  ) : (
                    assignments
                      .filter((row) =>
                        !tableSearch ||
                        row.client_t?.trade_name?.toLowerCase().includes(tableSearch.toLowerCase())
                      )
                      .map((row, idx) => (
                        <tr key={row.allocation_id} className={`transition-colors ${editingId === row.allocation_id ? "bg-indigo-50 border-l-2 border-indigo-400" : "hover:bg-slate-50"}`}>
                          <td className="px-4 py-2.5 text-xs text-slate-400">{idx + 1}</td>
                          <td className="px-4 py-2.5 font-medium text-slate-800 whitespace-nowrap">
                            {row.client_t?.trade_name ?? "—"}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="text-xs text-slate-700">{empName(row.gst_assign)}</span>
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="text-xs text-slate-700">{empName(row.income_tax_assign)}</span>
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="text-xs text-slate-700">{complexName(row.complexity_id)}</span>
                          </td>
                          <td className="px-4 py-2.5">
                            <button
                              onClick={() => handleLoadForEdit(row)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                                editingId === row.allocation_id
                                  ? "border-indigo-400 bg-indigo-100 text-indigo-700"
                                  : "border-slate-200 text-slate-500 hover:border-indigo-300 hover:text-indigo-600 hover:bg-indigo-50"
                              }`}
                            >
                              <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
                                <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
                              </svg>
                              {editingId === row.allocation_id ? "Editing" : "Edit"}
                            </button>
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* ── Unassigned Clients ────────────────────────────────── */}
          <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-gray-100 flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-0">
                <h2 className="text-sm font-bold text-gray-800">Unassigned Clients</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  {unassignedClients.length} client{unassignedClients.length !== 1 ? "s" : ""} pending assignment.
                </p>
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 w-52">
                <svg className="h-3.5 w-3.5 text-slate-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" />
                </svg>
                <input
                  type="text"
                  value={unassignedSearch}
                  onChange={(e) => setUnassignedSearch(e.target.value)}
                  placeholder="Search client…"
                  className="flex-1 text-xs bg-transparent outline-none text-slate-800 placeholder-slate-400"
                />
                {unassignedSearch && (
                  <button type="button" onClick={() => setUnassignedSearch("")} className="text-slate-300 hover:text-slate-500 text-xs leading-none">✕</button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-320px)]">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-slate-50 border-b border-slate-200 text-left">
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">#</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Client</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Group</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Not Assigned</th>
                    <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {unassignedClients.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-400">
                        All clients are assigned.
                      </td>
                    </tr>
                  ) : (
                    unassignedClients
                      .filter((c) =>
                        !unassignedSearch ||
                        c.trade_name?.toLowerCase().includes(unassignedSearch.toLowerCase()) ||
                        c.legal_name?.toLowerCase().includes(unassignedSearch.toLowerCase())
                      )
                      .map((c, idx) => (
                        <tr key={c.client_id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-4 py-2.5 text-xs text-slate-400">{idx + 1}</td>
                          <td className="px-4 py-2.5">
                            <p className="text-xs font-medium text-slate-800 whitespace-nowrap">{c.trade_name}</p>
                            {c.legal_name && c.legal_name !== c.trade_name && (
                              <p className="text-[11px] text-slate-400 mt-0.5 whitespace-nowrap">{c.legal_name}</p>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">
                            {c.lov_t?.value ?? "—"}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex flex-wrap gap-1">
                              {c.hasGst && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-100 text-amber-700 border border-amber-200">GST</span>
                              )}
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-rose-100 text-rose-700 border border-rose-200">IT</span>
                            </div>
                          </td>
                          <td className="px-4 py-2.5">
                            <button
                              type="button"
                              onClick={() => handleLoadForNew(c)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 text-slate-500 hover:border-indigo-300 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                            >
                              <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                              </svg>
                              Assign
                            </button>
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

        </div>
      </main>
    </div>
  );
}
