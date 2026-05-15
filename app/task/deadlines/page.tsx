"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { formatDateLong as formatDate } from "@/app/lib/utils";
import PageHeader from "../../components/PageHeader";
import LoadingCard from "@/app/components/LoadingCard";
import SearchSelect from "@/app/components/SearchSelect";

// ─── Types ────────────────────────────────────────────────────────────────────

interface TaskRow {
  task_id: number;
  subject: string;
  description: string | null;
  target_date: string | null;
  fin_year: string | null;
  period: string | null;
  days_due: number | null;
  due_status: string | null;
  assigned_to_id: number | null;
  client_t: { trade_name: string } | null;
  lovTByStatusId: { value: string } | null;
  service_id: number | null;
}

interface EmployeeOption { label: string; value: number }

// ─── GQL ─────────────────────────────────────────────────────────────────────

const Q_SERVICES = `query DD_Services {
  common_lov_t(where: { field_name: { _eq: "Services" }, active_flag: { _eq: true } }) {
    lov_id
    value
  }
}`;

const Q_EMPLOYEES = `query DD_Employees {
  hr_employee_t(where: { active_flag: { _eq: true } }, order_by: { first_name: asc }) {
    employee_id
    first_name
    last_name
    user_ts { user_id }
  }
}`;

const Q_TASKS = `query DD_Tasks($where: task_task_v_bool_exp!) {
  task_task_v(where: $where, order_by: [{ days_due: asc }, { target_date: asc }]) {
    task_id
    subject
    description
    target_date
    fin_year
    period
    days_due
    due_status
    assigned_to_id
    client_t { trade_name }
    lovTByStatusId { value }
    service_id
  }
}`;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function dueBadge(daysdue: number | null, dueStatus: string | null) {
  if (dueStatus === "Overdue" || (daysdue !== null && daysdue < 0))
    return { label: "Overdue", cls: "bg-red-100 text-red-800" };
  if (daysdue !== null && daysdue === 0)
    return { label: "Due Today", cls: "bg-amber-100 text-amber-800" };
  if (daysdue !== null && daysdue <= 3)
    return { label: `${daysdue}d left`, cls: "bg-orange-100 text-orange-800" };
  if (daysdue !== null && daysdue <= 7)
    return { label: `${daysdue}d left`, cls: "bg-yellow-100 text-yellow-800" };
  if (daysdue !== null)
    return { label: `${daysdue}d left`, cls: "bg-emerald-100 text-emerald-800" };
  return { label: "No date", cls: "bg-gray-100 text-gray-500" };
}

const STATUS_FILTERS = ["All", "Overdue", "Due Today", "This Week", "This Month", "Future"];

function buildWhere(employeeId: number | null, statusFilter: string) {
  const conds: unknown[] = [];
  if (employeeId) conds.push({ assigned_to_id: { _eq: employeeId } });

  const today = new Date().toISOString().split("T")[0];
  const in7 = new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0];
  const in30 = new Date(Date.now() + 30 * 86400000).toISOString().split("T")[0];

  if (statusFilter === "Overdue") {
    conds.push({ target_date: { _lt: today } });
  } else if (statusFilter === "Due Today") {
    conds.push({ target_date: { _eq: today } });
  } else if (statusFilter === "This Week") {
    conds.push({ target_date: { _gte: today, _lte: in7 } });
  } else if (statusFilter === "This Month") {
    conds.push({ target_date: { _gte: today, _lte: in30 } });
  } else if (statusFilter === "Future") {
    conds.push({ target_date: { _gt: in30 } });
  }

  return conds.length ? { _and: conds } : {};
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function DeadlineTrackerPage() {
  const { data: session, status: sessionStatus } = useSession();
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [userNameMap, setUserNameMap] = useState<Map<number, string>>(new Map());
  const [serviceMap, setServiceMap] = useState<Map<number, string>>(new Map());
  const [selectedEmp, setSelectedEmp] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState("All");
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (sessionStatus !== "authenticated") return;
    gql(Q_EMPLOYEES, {}, "/task/deadlines")
      .then((d: { hr_employee_t: { employee_id: number; first_name: string; last_name: string | null; user_ts: { user_id: number }[] }[] }) => {
        const opts: EmployeeOption[] = [];
        const nameMap = new Map<number, string>();
        for (const e of d.hr_employee_t) {
          const uid = e.user_ts?.[0]?.user_id;
          const name = [e.first_name, e.last_name].filter(Boolean).join(" ");
          if (uid) {
            opts.push({ label: name, value: uid });
            nameMap.set(uid, name);
          }
        }
        setEmployees(opts);
        setUserNameMap(nameMap);
      })
      .catch(() => {});
    gql(Q_SERVICES, {}, "/task/deadlines")
      .then((d: { common_lov_t: { lov_id: number; value: string }[] }) => {
        const m = new Map<number, string>();
        d.common_lov_t.forEach((l) => m.set(l.lov_id, l.value));
        setServiceMap(m);
      })
      .catch(() => {});
  }, [sessionStatus]);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const where = buildWhere(selectedEmp, statusFilter);
      const d = await gql(Q_TASKS, { where }, "/task/deadlines");
      const CLOSED = ["Completed", "Closed", "Cancelled"];
      setTasks((d.task_task_v ?? []).filter(
        (t: { lovTByStatusId: { value: string } | null }) =>
          !CLOSED.includes(t.lovTByStatusId?.value ?? "")
      ));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load tasks");
    } finally {
      setLoading(false);
    }
  }, [selectedEmp, statusFilter]);

  useEffect(() => { loadTasks(); }, [loadTasks]);

  const stats = useMemo(() => ({
    overdue: tasks.filter((t) => t.days_due !== null && t.days_due < 0).length,
    today: tasks.filter((t) => t.days_due === 0).length,
    soon: tasks.filter((t) => t.days_due !== null && t.days_due > 0 && t.days_due <= 7).length,
    later: tasks.filter((t) => t.days_due !== null && t.days_due > 7).length,
  }), [tasks]);

  if (sessionStatus === "loading") return <LoadingCard />;

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader title="Deadline & Due Date Tracker" subtitle="Monitor upcoming and overdue task deadlines" />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Filters */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 flex flex-wrap gap-4 items-end">
          <div className="flex-1 min-w-[220px]">
            <label className="block text-xs font-medium text-gray-500 mb-1">Employee</label>
            <SearchSelect
              options={employees}
              value={selectedEmp}
              onChange={(v) => setSelectedEmp(v as number | null)}
              placeholder="All employees…"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Due Filter</label>
            <div className="flex flex-wrap gap-1">
              {STATUS_FILTERS.map((f) => (
                <button
                  key={f}
                  onClick={() => setStatusFilter(f)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    statusFilter === f
                      ? "bg-slate-700 text-white"
                      : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: "Overdue", count: stats.overdue, cls: "bg-red-100 text-red-800" },
            { label: "Due Today", count: stats.today, cls: "bg-amber-100 text-amber-800" },
            { label: "This Week", count: stats.soon, cls: "bg-orange-100 text-orange-800" },
            { label: "Later", count: stats.later, cls: "bg-emerald-100 text-emerald-800" },
          ].map((s) => (
            <div key={s.label} className={`rounded-xl p-4 text-center ${s.cls}`}>
              <div className="text-2xl font-bold">{s.count}</div>
              <div className="text-xs mt-1 font-medium">{s.label}</div>
            </div>
          ))}
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700 text-sm">{error}</div>
        )}

        {loading ? (
          <LoadingCard />
        ) : tasks.length === 0 ? (
          <div className="text-center py-20 text-gray-400">No tasks found for the selected filters</div>
        ) : (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-700 text-white">
                <tr>
                  <th className="text-left px-4 py-3">Task</th>
                  <th className="text-left px-4 py-3">Client</th>
                  <th className="text-left px-4 py-3">Service</th>
                  <th className="text-left px-4 py-3">Assigned To</th>
                  <th className="text-left px-4 py-3">Target Date</th>
                  <th className="text-left px-4 py-3">Deadline</th>
                  <th className="text-left px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {tasks.map((t) => {
                  const badge = dueBadge(t.days_due, t.due_status);
                  return (
                    <tr key={t.task_id} className="hover:bg-gray-50">
                      <td className="px-4 py-3">
                        <div className="font-medium text-gray-800 max-w-xs truncate">{t.subject}</div>
                        {t.fin_year && (
                          <div className="text-xs text-gray-400">{t.fin_year}{t.period ? ` · ${t.period}` : ""}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-gray-600">{t.client_t?.trade_name ?? "—"}</td>
                      <td className="px-4 py-3 text-gray-500 text-xs">{serviceMap.get(t.service_id ?? 0) ?? "—"}</td>
                      <td className="px-4 py-3 text-gray-600">
                        {t.assigned_to_id ? (userNameMap.get(t.assigned_to_id) ?? `User #${t.assigned_to_id}`) : "—"}
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {t.target_date ? formatDate(t.target_date) : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-xs text-gray-500">{t.lovTByStatusId?.value ?? "—"}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
