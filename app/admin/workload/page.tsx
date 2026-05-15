"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import PageHeader from "../../components/PageHeader";
import LoadingCard from "@/app/components/LoadingCard";

// ─── Types ────────────────────────────────────────────────────────────────────

interface EmployeeWorkload {
  employee_id: number;
  first_name: string;
  last_name: string | null;
  emp_number: string | null;
  open_tasks: number;
  overdue_tasks: number;
  total_time_spent: number;
  tasks_by_status: { status: string; count: number }[];
  recent_tasks: {
    task_id: number;
    subject: string;
    target_date: string | null;
    days_due: number | null;
    due_status: string | null;
    lovTByStatusId: { value: string } | null;
    client_t: { trade_name: string } | null;
  }[];
}

interface RawEmpData {
  employee_id: number;
  first_name: string;
  last_name: string | null;
  emp_number: string | null;
  user_ts: { user_id: number }[];
}

interface RawTaskData {
  task_id: number;
  subject: string;
  target_date: string | null;
  assigned_to_id: number | null;
  client_t: { trade_name: string } | null;
  lovTByStatusId: { value: string } | null;
  task_update_ts: { time_spent: number | null }[];
}

interface RawTaskViewData {
  task_id: number;
  subject: string;
  target_date: string | null;
  days_due: number | null;
  due_status: string | null;
  assigned_to_id: number | null;
  client_t: { trade_name: string } | null;
  lovTByStatusId: { value: string } | null;
}

// ─── GQL ─────────────────────────────────────────────────────────────────────

const Q_EMPLOYEES = `query WR_Employees {
  hr_employee_t(where: { active_flag: { _eq: true } }, order_by: { first_name: asc }) {
    employee_id
    first_name
    last_name
    emp_number
    user_ts { user_id }
  }
}`;

const Q_TASKS = `query WR_Tasks($finYear: String) {
  task_task_t(
    where: {
      fin_year: { _eq: $finYear }
      lovTByStatusId: { value: { _nin: ["Completed", "Closed", "Cancelled"] } }
      assigned_to_id: { _is_null: false }
    }
  ) {
    task_id
    subject
    target_date
    assigned_to_id
    client_t { trade_name }
    lovTByStatusId { value }
    task_update_ts(where: { removed_flag: { _neq: true } }) {
      time_spent
    }
  }
}`;

const Q_TASK_VIEW = `query WR_TaskView($finYear: String) {
  task_task_v(
    where: {
      fin_year: { _eq: $finYear }
      assigned_to_id: { _is_null: false }
    }
    order_by: [{ days_due: asc }]
  ) {
    task_id
    subject
    target_date
    days_due
    due_status
    assigned_to_id
    client_t { trade_name }
    lovTByStatusId { value }
  }
}`;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function processWorkload(
  employees: RawEmpData[],
  tasks: RawTaskData[],
  taskViews: RawTaskViewData[]
): EmployeeWorkload[] {
  const today = new Date().toISOString().split("T")[0];
  return employees.map((emp) => {
    const userIds = new Set(emp.user_ts.map((u) => u.user_id));
    const empTasks = tasks.filter((t) => t.assigned_to_id !== null && userIds.has(t.assigned_to_id));
    const empTaskViews = taskViews
      .filter((t) => t.assigned_to_id !== null && userIds.has(t.assigned_to_id))
      .slice(0, 5);
    const open = empTasks.length;
    const overdue = empTasks.filter((t) => t.target_date && t.target_date < today).length;
    const totalTime = empTasks.reduce((sum, t) =>
      sum + t.task_update_ts.reduce((s, u) => s + (u.time_spent ?? 0), 0), 0
    );
    const statusCounts: Record<string, number> = {};
    empTasks.forEach((t) => {
      const s = t.lovTByStatusId?.value ?? "Unknown";
      statusCounts[s] = (statusCounts[s] ?? 0) + 1;
    });
    return {
      employee_id: emp.employee_id,
      first_name: emp.first_name,
      last_name: emp.last_name,
      emp_number: emp.emp_number,
      open_tasks: open,
      overdue_tasks: overdue,
      total_time_spent: totalTime,
      tasks_by_status: Object.entries(statusCounts).map(([status, count]) => ({ status, count })),
      recent_tasks: empTaskViews,
    };
  });
}

function finYearOptions() {
  const now = new Date();
  const curFY = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return [
    { label: "All Years", value: "" },
    ...Array.from({ length: 4 }, (_, i) => {
      const y = curFY - i;
      return { label: `${y}-${String(y + 1).slice(-2)}`, value: `${y}-${String(y + 1).slice(-2)}` };
    }),
  ];
}
const FY_OPTIONS = finYearOptions();

const STATUS_COLORS: Record<string, string> = {
  "In Progress": "bg-blue-100 text-blue-700",
  "Pending": "bg-amber-100 text-amber-700",
  "On Hold": "bg-gray-100 text-gray-600",
  "Review": "bg-purple-100 text-purple-700",
};

function getStatusCls(s: string) {
  return STATUS_COLORS[s] ?? "bg-gray-100 text-gray-600";
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function EmployeeWorkloadPage() {
  const { data: session, status: sessionStatus } = useSession();
  const [selectedFY, setSelectedFY] = useState(FY_OPTIONS[1].value);
  const [rawEmps, setRawEmps] = useState<RawEmpData[]>([]);
  const [rawTasks, setRawTasks] = useState<RawTaskData[]>([]);
  const [rawTaskViews, setRawTaskViews] = useState<RawTaskViewData[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedEmp, setExpandedEmp] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<"open" | "overdue" | "time">("overdue");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const vars: Record<string, unknown> = {};
      if (selectedFY) vars.finYear = selectedFY;
      const [empData, taskData, taskViewData] = await Promise.all([
        gql(Q_EMPLOYEES, {}, "/admin/workload"),
        gql(Q_TASKS, vars, "/admin/workload"),
        gql(Q_TASK_VIEW, vars, "/admin/workload"),
      ]);
      setRawEmps(empData.hr_employee_t ?? []);
      setRawTasks(taskData.task_task_t ?? []);
      setRawTaskViews(taskViewData.task_task_v ?? []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load workload data");
    } finally {
      setLoading(false);
    }
  }, [selectedFY]);

  useEffect(() => { loadData(); }, [loadData]);

  const workload = useMemo(() => {
    const processed = processWorkload(rawEmps, rawTasks, rawTaskViews);
    return [...processed].sort((a, b) => {
      if (sortBy === "open") return b.open_tasks - a.open_tasks;
      if (sortBy === "overdue") return b.overdue_tasks - a.overdue_tasks;
      return b.total_time_spent - a.total_time_spent;
    });
  }, [rawEmps, rawTasks, rawTaskViews, sortBy]);

  const totals = useMemo(() => ({
    employees: workload.filter((w) => w.open_tasks > 0).length,
    openTasks: workload.reduce((s, w) => s + w.open_tasks, 0),
    overdueTasks: workload.reduce((s, w) => s + w.overdue_tasks, 0),
    totalMinutes: workload.reduce((s, w) => s + w.total_time_spent, 0),
  }), [workload]);

  if (sessionStatus === "loading") return <LoadingCard />;

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader title="Employee Workload Report" subtitle="Open tasks, overdue items and time spent per employee" />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Controls */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 flex flex-wrap gap-4 items-end">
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
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Sort By</label>
            <div className="flex gap-1">
              {[
                { key: "overdue" as const, label: "Overdue" },
                { key: "open" as const, label: "Open Tasks" },
                { key: "time" as const, label: "Time Spent" },
              ].map((s) => (
                <button
                  key={s.key}
                  onClick={() => setSortBy(s.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    sortBy === s.key ? "bg-slate-700 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: "Active Staff", count: totals.employees, cls: "bg-slate-700 text-white" },
            { label: "Open Tasks", count: totals.openTasks, cls: "bg-sky-100 text-sky-800" },
            { label: "Overdue", count: totals.overdueTasks, cls: "bg-red-100 text-red-800" },
            { label: "Total Hours", count: Math.round(totals.totalMinutes / 60), cls: "bg-emerald-100 text-emerald-800" },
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
        ) : (
          <div className="space-y-3">
            {workload.map((emp) => {
              const isExpanded = expandedEmp === emp.employee_id;
              const overdueColor = emp.overdue_tasks > 0 ? "text-red-600" : "text-gray-400";
              return (
                <div key={emp.employee_id} className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                  {/* Employee row */}
                  <div
                    className="flex items-center justify-between px-5 py-4 cursor-pointer hover:bg-gray-50"
                    onClick={() => setExpandedEmp(isExpanded ? null : emp.employee_id)}
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-9 h-9 rounded-full bg-slate-200 flex items-center justify-center text-slate-600 font-semibold text-sm">
                        {emp.first_name[0]}{emp.last_name?.[0] ?? ""}
                      </div>
                      <div>
                        <div className="font-semibold text-gray-800">
                          {[emp.first_name, emp.last_name].filter(Boolean).join(" ")}
                        </div>
                        {emp.emp_number && (
                          <div className="text-xs text-gray-400">{emp.emp_number}</div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-6 text-sm">
                      <div className="text-center">
                        <div className="font-bold text-gray-700">{emp.open_tasks}</div>
                        <div className="text-xs text-gray-400">Open</div>
                      </div>
                      <div className="text-center">
                        <div className={`font-bold ${overdueColor}`}>{emp.overdue_tasks}</div>
                        <div className="text-xs text-gray-400">Overdue</div>
                      </div>
                      <div className="text-center">
                        <div className="font-bold text-gray-700">{Math.round(emp.total_time_spent / 60)}h</div>
                        <div className="text-xs text-gray-400">Time</div>
                      </div>
                      <div className="flex flex-wrap gap-1 max-w-[200px]">
                        {emp.tasks_by_status.map((s) => (
                          <span key={s.status} className={`px-1.5 py-0.5 rounded text-xs font-medium ${getStatusCls(s.status)}`}>
                            {s.status}: {s.count}
                          </span>
                        ))}
                      </div>
                      <span className="text-gray-300 text-lg">{isExpanded ? "▲" : "▼"}</span>
                    </div>
                  </div>

                  {/* Expanded: upcoming tasks */}
                  {isExpanded && emp.recent_tasks.length > 0 && (
                    <div className="border-t border-gray-100 bg-gray-50 px-5 py-4">
                      <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">
                        Nearest Deadlines
                      </div>
                      <div className="space-y-2">
                        {emp.recent_tasks.map((t) => {
                          const isOver = t.days_due !== null && t.days_due < 0;
                          const isToday = t.days_due === 0;
                          return (
                            <div key={t.task_id} className="flex items-center justify-between bg-white rounded-lg px-4 py-2 border border-gray-200">
                              <div>
                                <span className="text-sm font-medium text-gray-700">{t.subject}</span>
                                {t.client_t && (
                                  <span className="text-xs text-gray-400 ml-2">· {t.client_t.trade_name}</span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 ml-4">
                                <span className="text-xs text-gray-500">
                                  {t.target_date ?? "No date"}
                                </span>
                                {t.days_due !== null && (
                                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                                    isOver ? "bg-red-100 text-red-700"
                                      : isToday ? "bg-amber-100 text-amber-700"
                                        : "bg-emerald-100 text-emerald-700"
                                  }`}>
                                    {isOver ? `${Math.abs(t.days_due)}d over` : isToday ? "Today" : `${t.days_due}d`}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
