"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { formatDateLong as formatDate } from "@/app/lib/utils";
import PageHeader from "../../components/PageHeader";
import LoadingCard from "@/app/components/LoadingCard";
import SearchSelect from "@/app/components/SearchSelect";

// ─── Types ────────────────────────────────────────────────────────────────────

interface BillableTask {
  task_id: number;
  subject: string;
  fin_year: string | null;
  period: string | null;
  bill_type: string | null;
  creation_date: string;
  lovTByStatusId: { value: string } | null;
  service_id: number | null;
  client_t: { trade_name: string } | null;
  task_update_ts: { time_spent: number | null }[];
}

interface ClientOption { label: string; value: number }

// ─── GQL ─────────────────────────────────────────────────────────────────────

const Q_CLIENTS = `query BF_Clients {
  party_client_t(where: { active_flag: { _eq: true } }, order_by: { trade_name: asc }) {
    client_id
    trade_name
  }
}`;

const Q_SERVICES = `query BF_Services {
  common_lov_t(where: { field_name: { _eq: "Services" }, active_flag: { _eq: true } }) {
    lov_id
    value
  }
}`;

const Q_TASKS = `query BF_Tasks($clientId: Int!, $finYear: String) {
  task_task_t(
    where: {
      client_id: { _eq: $clientId }
      fin_year: { _eq: $finYear }
    }
    order_by: [{ fin_year: desc }, { period: desc }, { creation_date: desc }]
  ) {
    task_id
    subject
    fin_year
    period
    bill_type
    creation_date
    lovTByStatusId { value }
    service_id
    client_t { trade_name }
    task_update_ts(where: { removed_flag: { _neq: true } }) {
      time_spent
    }
  }
}`;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function finYearOptions() {
  const now = new Date();
  const curFY = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return [
    { label: "All Years", value: "" },
    ...Array.from({ length: 5 }, (_, i) => {
      const y = curFY - i;
      return { label: `FY ${y}-${String(y + 1).slice(-2)}`, value: `${y}-${String(y + 1).slice(-2)}` };
    }),
  ];
}
const FY_OPTIONS = finYearOptions();

function totalMinutes(task: BillableTask) {
  return task.task_update_ts.reduce((s, u) => s + (u.time_spent ?? 0), 0);
}

function statusColor(status: string | null) {
  switch (status) {
    case "Completed": return "bg-emerald-100 text-emerald-800";
    case "In Progress": return "bg-blue-100 text-blue-800";
    case "Pending": return "bg-amber-100 text-amber-800";
    case "Closed": return "bg-gray-100 text-gray-500";
    default: return "bg-gray-100 text-gray-600";
  }
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function BillingFeePage() {
  const { data: session, status: sessionStatus } = useSession();
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [serviceMap, setServiceMap] = useState<Map<number, string>>(new Map());
  const [selectedClient, setSelectedClient] = useState<number | null>(null);
  const [selectedFY, setSelectedFY] = useState(FY_OPTIONS[1].value);
  const [tasks, setTasks] = useState<BillableTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serviceFilter, setServiceFilter] = useState<string>("All");
  const [statusFilter, setStatusFilter] = useState<string>("All");

  useEffect(() => {
    if (sessionStatus !== "authenticated") return;
    gql(Q_CLIENTS, {}, "/finance/billing")
      .then((d: { party_client_t: { client_id: number; trade_name: string }[] }) =>
        setClients(d.party_client_t.map((c) => ({ label: c.trade_name, value: c.client_id })))
      )
      .catch(() => {});
    gql(Q_SERVICES, {}, "/finance/billing")
      .then((d: { common_lov_t: { lov_id: number; value: string }[] }) => {
        const m = new Map<number, string>();
        d.common_lov_t.forEach((l) => m.set(l.lov_id, l.value));
        setServiceMap(m);
      })
      .catch(() => {});
  }, [sessionStatus]);

  const loadData = useCallback(async () => {
    if (!selectedClient) return;
    setLoading(true);
    setError(null);
    try {
      const vars: Record<string, unknown> = { clientId: selectedClient };
      if (selectedFY) vars.finYear = selectedFY;
      const d = await gql(Q_TASKS, vars, "/finance/billing");
      setTasks(d.task_task_t ?? []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load billing data");
    } finally {
      setLoading(false);
    }
  }, [selectedClient, selectedFY]);

  useEffect(() => { loadData(); }, [loadData]);

  const services = useMemo(
    () => ["All", ...Array.from(new Set(tasks.map((t) => serviceMap.get(t.service_id ?? 0) ?? "Other")))],
    [tasks, serviceMap]
  );

  const statuses = useMemo(
    () => ["All", ...Array.from(new Set(tasks.map((t) => t.lovTByStatusId?.value ?? "Unknown")))],
    [tasks]
  );

  const filtered = useMemo(
    () =>
      tasks.filter((t) => {
        if (serviceFilter !== "All" && (serviceMap.get(t.service_id ?? 0) ?? "Other") !== serviceFilter) return false;
        if (statusFilter !== "All" && (t.lovTByStatusId?.value ?? "Unknown") !== statusFilter) return false;
        return true;
      }),
    [tasks, serviceFilter, statusFilter, serviceMap]
  );

  // Group by period
  const byPeriod = useMemo(() => {
    const groups: Record<string, BillableTask[]> = {};
    filtered.forEach((t) => {
      const key = [t.fin_year, t.period].filter(Boolean).join(" · ") || "No Period";
      if (!groups[key]) groups[key] = [];
      groups[key].push(t);
    });
    return groups;
  }, [filtered]);

  const summary = useMemo(() => {
    const total = filtered.length;
    const done = filtered.filter((t) => t.lovTByStatusId?.value === "Completed").length;
    const open = total - done;
    const totalMins = filtered.reduce((s, t) => s + totalMinutes(t), 0);
    return { total, done, open, hours: Math.round(totalMins / 60), minutes: totalMins % 60 };
  }, [filtered]);

  if (sessionStatus === "loading") return <LoadingCard />;

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader title="Billing & Fee Management" subtitle="Track billable tasks and time spent per client and period" />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Filters */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 flex flex-wrap gap-4 items-end">
          <div className="flex-1 min-w-[240px]">
            <label className="block text-xs font-medium text-gray-500 mb-1">Client</label>
            <SearchSelect
              options={clients}
              value={selectedClient}
              onChange={(v) => setSelectedClient(v as number | null)}
              placeholder="Select client…"
            />
          </div>
          <div className="w-48">
            <label className="block text-xs font-medium text-gray-500 mb-1">Financial Year</label>
            <select
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
              value={selectedFY}
              onChange={(e) => setSelectedFY(e.target.value)}
            >
              {FY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          {tasks.length > 0 && (
            <>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Service</label>
                <select
                  className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  value={serviceFilter}
                  onChange={(e) => setServiceFilter(e.target.value)}
                >
                  {services.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Task Status</label>
                <select
                  className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </>
          )}
        </div>

        {selectedClient && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: "Total Tasks", count: summary.total, cls: "bg-slate-700 text-white" },
              { label: "Open", count: summary.open, cls: "bg-amber-100 text-amber-800" },
              { label: "Completed", count: summary.done, cls: "bg-emerald-100 text-emerald-800" },
              { label: "Time Logged", count: `${summary.hours}h ${summary.minutes}m`, cls: "bg-sky-100 text-sky-800" },
            ].map((s) => (
              <div key={s.label} className={`rounded-xl p-4 text-center ${s.cls}`}>
                <div className="text-2xl font-bold">{s.count}</div>
                <div className="text-xs mt-1 font-medium">{s.label}</div>
              </div>
            ))}
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700 text-sm">{error}</div>
        )}

        {loading ? (
          <LoadingCard />
        ) : !selectedClient ? (
          <div className="text-center py-20 text-gray-400">Select a client to view billing summary</div>
        ) : tasks.length === 0 ? (
          <div className="text-center py-20 text-gray-400">No tasks found for the selected period</div>
        ) : (
          <div className="space-y-4">
            {Object.entries(byPeriod).map(([period, rows]) => {
              const periodMins = rows.reduce((s, t) => s + totalMinutes(t), 0);
              const periodHrs = Math.floor(periodMins / 60);
              const periodRem = periodMins % 60;
              const periodDone = rows.filter((t) => t.lovTByStatusId?.value === "Completed").length;

              return (
                <div key={period} className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                  <div className="bg-slate-700 text-white px-5 py-3 flex items-center justify-between">
                    <div className="font-semibold">{period}</div>
                    <div className="flex items-center gap-4 text-sm text-slate-300">
                      <span>{rows.length} tasks</span>
                      <span>{periodDone}/{rows.length} done</span>
                      <span>{periodHrs}h {periodRem}m logged</span>
                    </div>
                  </div>
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 border-b border-gray-200">
                      <tr>
                        <th className="text-left px-4 py-2 text-gray-500 font-medium">Task</th>
                        <th className="text-left px-4 py-2 text-gray-500 font-medium">Service</th>
                        <th className="text-left px-4 py-2 text-gray-500 font-medium">Bill Type</th>
                        <th className="text-left px-4 py-2 text-gray-500 font-medium">Status</th>
                        <th className="text-right px-4 py-2 text-gray-500 font-medium">Time Logged</th>
                        <th className="text-left px-4 py-2 text-gray-500 font-medium">Created</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {rows.map((task) => {
                        const mins = totalMinutes(task);
                        const hrs = Math.floor(mins / 60);
                        const rem = mins % 60;
                        return (
                          <tr key={task.task_id} className="hover:bg-gray-50">
                            <td className="px-4 py-3">
                              <div className="font-medium text-gray-800 max-w-xs truncate">{task.subject}</div>
                            </td>
                            <td className="px-4 py-3 text-gray-600 text-xs">
                              {serviceMap.get(task.service_id ?? 0) ?? "—"}
                            </td>
                            <td className="px-4 py-3">
                              {task.bill_type ? (
                                <span className="px-2 py-0.5 rounded-full text-xs bg-indigo-100 text-indigo-700 font-medium">
                                  {task.bill_type}
                                </span>
                              ) : (
                                <span className="text-gray-400 text-xs">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statusColor(task.lovTByStatusId?.value ?? null)}`}>
                                {task.lovTByStatusId?.value ?? "Unknown"}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-sm text-gray-700">
                              {mins > 0 ? `${hrs}h ${rem}m` : <span className="text-gray-300">—</span>}
                            </td>
                            <td className="px-4 py-3 text-gray-400 text-xs">
                              {formatDate(task.creation_date)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="bg-gray-50 border-t border-gray-200">
                      <tr>
                        <td colSpan={4} className="px-4 py-2 text-xs font-semibold text-gray-500">Period Total</td>
                        <td className="px-4 py-2 text-right font-bold text-gray-700 font-mono">
                          {periodHrs}h {periodRem}m
                        </td>
                        <td></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
