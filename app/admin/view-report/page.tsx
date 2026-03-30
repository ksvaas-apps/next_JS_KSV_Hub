"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useSession } from "next-auth/react";
import PageHeader from "../../components/PageHeader";

// ─── Types ───────────────────────────────────────────────────────────────────

interface Employee {
  employee_id: number;
  first_name: string;
  user_ts: { user_id: number }[];
}

interface TaskUpdate {
  task_update_id: number;
  u_sub: string;
  u_desc: string;
  time_spent: number | null;
  creation_date: string;
  created_by: number;
}

interface TaskRaw {
  task_id: number;
  subject: string;
  description: string;
  creation_date: string;
  lovTByStatusId: { value: string } | null;
  task_update_ts: TaskUpdate[];
}

interface TaskRow {
  task_id: number;
  subject: string;
  description: string;
  status: string;
  total_time_spent: number;
}

interface LovItem {
  lov_id: number;
  value: string;
  field_name: string;
}

interface UpdateDetail {
  task_update_id: number;
  u_sub: string;
  u_desc: string;
  time_spent: number;
  creation_date: string;
  created_by: number;
  created_by_name: string;
  attachments: { attachment_id: number; attach_path: string; attach_bkt: string; attachment_type_id: number; file_name: string }[];
}

// ─── GQL Queries ─────────────────────────────────────────────────────────────

const Q_EMPLOYEES = `query Q_EMPLOYEES {
  hr_employee_t(where: {active_flag: {_eq: true}}, order_by: {first_name: asc}) {
    employee_id
    first_name
    user_ts { user_id }
  }
}`;

const Q_LOV = `query Q_LOV {
  common_lov_t(where: {field_name: {_in: ["Services"]}}) {
    field_name
    lov_id
    value
  }
}`;

const Q_GET_TASKS = `query GetTasks(
  $where_clause: task_task_t_bool_exp!,
  $order_by: [task_task_t_order_by!],
  $where1: task_task_update_t_bool_exp!
) {
  task_task_t(where: $where_clause, order_by: $order_by) {
    task_id
    subject
    description
    creation_date
    lovTByStatusId { value }
    task_update_ts(where: $where1) {
      task_update_id
      u_sub
      u_desc
      time_spent
      creation_date
      created_by
    }
  }
}`;

const Q_TASK_UPDATES = `query Q_TASK_UPDATES($task_id: Int!) {
  task_task_update_t(
    where: {task_id: {_eq: $task_id}, removed_flag: {_eq: false}},
    order_by: {creation_date: desc}
  ) {
    task_update_id
    u_sub
    u_desc
    time_spent
    creation_date
    created_by
    fk_17_tu_docs_v_ri {
      attachment_id
      attachment_type_id
      attach_bkt
      attach_path
    }
  }
}`;

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function gqlFetch(query: string, variables?: Record<string, unknown>) {
  const res = await fetch("/api/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  return res.json();
}

function formatMinutes(mins: number): string {
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

/** Compute start/end dates for each preset (local dates, no UTC shift) */
function getDateRange(preset: string): { from: Date; to: Date } | null {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  switch (preset) {
    case "D": { // Today
      return { from: today, to: new Date(today) };
    }
    case "Y": { // Yesterday
      const yd = new Date(today);
      yd.setDate(yd.getDate() - 1);
      return { from: yd, to: new Date(yd) };
    }
    case "W": { // This week (Mon-Sun)
      const day = today.getDay();
      const diff = day === 0 ? 6 : day - 1;
      const mon = new Date(today);
      mon.setDate(mon.getDate() - diff);
      const sun = new Date(mon);
      sun.setDate(sun.getDate() + 6);
      return { from: mon, to: sun };
    }
    case "PW": { // Previous week
      const day = today.getDay();
      const diff = day === 0 ? 6 : day - 1;
      const thisMon = new Date(today);
      thisMon.setDate(thisMon.getDate() - diff);
      const prevMon = new Date(thisMon);
      prevMon.setDate(prevMon.getDate() - 7);
      const prevSun = new Date(thisMon);
      prevSun.setDate(prevSun.getDate() - 1);
      return { from: prevMon, to: prevSun };
    }
    case "M": { // This month (1st to today)
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from: start, to: today };
    }
    case "PM": { // Previous month
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0); // last day of prev month
      return { from: start, to: end };
    }
    default:
      return null;
  }
}

function toInputDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// ─── Status Badge ────────────────────────────────────────────────────────────

function FSelect({ label, value, options, onChange, placeholder, disabled, loading }: {
  label: string;
  value: string;
  options: { label: string; value: string | number }[];
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled || loading}
        className="px-2.5 py-1.5 text-xs text-slate-800 border border-slate-200 rounded-lg bg-white
          focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition
          disabled:bg-slate-50 disabled:text-slate-400"
      >
        <option value="">{loading ? "Loading..." : (placeholder ?? `Select ${label}...`)}</option>
        {options.map((o) => (
          <option key={o.value} value={String(o.value)}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

function StatusBadge({ label }: { label: string }) {
  const l = (label || "").toLowerCase();
  let cls = "bg-slate-100 text-slate-600";
  if (l.includes("open") || l.includes("new")) cls = "bg-blue-100 text-blue-700";
  else if (l.includes("progress")) cls = "bg-amber-100 text-amber-700";
  else if (l.includes("review submitted")) cls = "bg-orange-100 text-orange-700";
  else if (l.includes("completed") || l.includes("done")) cls = "bg-emerald-100 text-emerald-700";
  else if (l.includes("return") || l.includes("correction")) cls = "bg-red-100 text-red-700";
  else if (l.includes("closed")) cls = "bg-gray-200 text-gray-500";
  return <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${cls}`}>{label || "—"}</span>;
}

// ─── Skeleton Loader ─────────────────────────────────────────────────────────

function SkeletonRow() {
  return (
    <div className="animate-pulse flex items-center gap-4 p-4">
      <div className="h-4 bg-slate-200 rounded w-1/4" />
      <div className="h-4 bg-slate-200 rounded w-1/3" />
      <div className="h-4 bg-slate-200 rounded w-16" />
      <div className="h-4 bg-slate-200 rounded w-20" />
    </div>
  );
}

// ─── Date Range Presets ──────────────────────────────────────────────────────

const DATE_PRESETS = [
  { label: "Today", value: "D" },
  { label: "Yesterday", value: "Y" },
  { label: "This Week", value: "W" },
  { label: "Prev Week", value: "PW" },
  { label: "This Month", value: "M" },
  { label: "Prev Month", value: "PM" },
  { label: "Custom", value: "C" },
];

const SORT_OPTIONS = [
  { label: "Creation Date", value: "C" },
  { label: "Time Spent", value: "T" },
  { label: "Last Update", value: "U" },
];

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN PAGE
// ═══════════════════════════════════════════════════════════════════════════════

export default function ViewReportPage() {
  const { data: session } = useSession();

  // ─── Reference data ──────────────────────────────────────────────────────
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [lovServices, setLovServices] = useState<LovItem[]>([]);

  // ─── Filters ─────────────────────────────────────────────────────────────
  const [selectedEmployee, setSelectedEmployee] = useState("");
  const [datePreset, setDatePreset] = useState("D");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortBy, setSortBy] = useState("C");

  // ─── Data ────────────────────────────────────────────────────────────────
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [rawTasks, setRawTasks] = useState<TaskRaw[]>([]);
  const [totalMinutes, setTotalMinutes] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingRef, setLoadingRef] = useState(true);

  // ─── Task detail modal ───────────────────────────────────────────────────
  const [selectedTask, setSelectedTask] = useState<TaskRow | null>(null);
  const [taskUpdates, setTaskUpdates] = useState<UpdateDetail[]>([]);
  const [taskUpdateTotal, setTaskUpdateTotal] = useState(0);
  const [loadingUpdates, setLoadingUpdates] = useState(false);
  const [showModal, setShowModal] = useState(false);

  // ─── Load employees & LOV on mount ───────────────────────────────────────
  useEffect(() => {
    (async () => {
      setLoadingRef(true);
      const [empRes, lovRes] = await Promise.all([
        gqlFetch(Q_EMPLOYEES),
        gqlFetch(Q_LOV),
      ]);
      if (empRes?.data?.hr_employee_t) setEmployees(empRes.data.hr_employee_t);
      if (lovRes?.data?.common_lov_t) setLovServices(lovRes.data.common_lov_t);
      setLoadingRef(false);
    })();
  }, []);

  // ─── Set initial date range ──────────────────────────────────────────────
  useEffect(() => {
    const range = getDateRange("D");
    if (range) {
      setDateFrom(toInputDate(range.from));
      setDateTo(toInputDate(range.to));
    }
  }, []);

  // ─── When preset changes, update dates ──────────────────────────────────
  const handlePresetChange = useCallback((preset: string) => {
    setDatePreset(preset);
    if (preset === "C") return;
    const range = getDateRange(preset);
    if (range) {
      setDateFrom(toInputDate(range.from));
      setDateTo(toInputDate(range.to));
    }
  }, []);

  // ─── Employee name lookup ────────────────────────────────────────────────
  const empNameMap = useMemo(() => {
    const m = new Map<number, string>();
    employees.forEach((e) => m.set(e.employee_id, e.first_name));
    return m;
  }, [employees]);

  // ─── Build where clause ──────────────────────────────────────────────────
  const buildWhereClause = useCallback(() => {
    const emp = employees.find((e) => String(e.employee_id) === selectedEmployee);
    if (!emp) return null;

    // employee_id → user_t.employee_id → user_t.user_id → created_by in all tables
    const userId = emp.user_ts?.[0]?.user_id;
    if (!userId) return null;

    // Parse dates using Date constructor for guaranteed local time interpretation
    const [fy, fm, fd] = dateFrom.split("-").map(Number);
    const [ty, tm, td] = dateTo.split("-").map(Number);
    const startLocal = new Date(fy, fm - 1, fd, 0, 0, 0);
    const endLocal = new Date(ty, tm - 1, td, 0, 0, 0);
    endLocal.setDate(endLocal.getDate() + 1);

    const start = startLocal.toISOString();
    const end = endLocal.toISOString();

    return {
      task_update_ts: {
        _and: [
          { creation_date: { _gte: start, _lt: end } },
          { created_by: { _eq: userId } },
          { removed_flag: { _eq: false } },
        ],
      },
    };
  }, [employees, selectedEmployee, dateFrom, dateTo]);

  const buildOrderBy = useCallback(() => {
    if (sortBy === "U") return [{ task_update_ts_aggregate: { max: { creation_date: "desc_nulls_last" } } }];
    return [{ creation_date: "desc" }];
  }, [sortBy]);

  // ─── Fetch tasks ─────────────────────────────────────────────────────────
  const fetchTasks = useCallback(async () => {
    const whereClause = buildWhereClause();
    if (!whereClause) return;

    setLoading(true);
    setTasks([]);
    setRawTasks([]);
    setTotalMinutes(0);

    const res = await gqlFetch(Q_GET_TASKS, {
      where_clause: whereClause,
      where1: whereClause.task_update_ts || { task_update_id: { _is_null: true } },
      order_by: buildOrderBy(),
    });

    if (res?.errors) {
      setLoading(false);
      return;
    }

    const data: TaskRaw[] = res?.data?.task_task_t || [];
    if (!data.length) {
      setLoading(false);
      return;
    }

    const totalMins = data.reduce(
      (sum, t) => sum + t.task_update_ts.reduce((s, u) => s + (u.time_spent || 0), 0),
      0
    );
    setTotalMinutes(totalMins);
    setRawTasks(data);

    let rows: TaskRow[] = data.map((t) => ({
      task_id: t.task_id,
      subject: t.subject,
      description: t.description,
      status: t.lovTByStatusId?.value || "N/A",
      total_time_spent: t.task_update_ts.reduce((s, u) => s + (u.time_spent || 0), 0),
    }));

    if (sortBy === "T") {
      rows.sort((a, b) => b.total_time_spent - a.total_time_spent);
    }

    setTasks(rows);
    setLoading(false);
  }, [buildWhereClause, buildOrderBy, sortBy]);

  // ─── Open task detail modal ──────────────────────────────────────────────
  const openTaskDetail = useCallback(
    async (task: TaskRow) => {
      setSelectedTask(task);
      setShowModal(true);
      setLoadingUpdates(true);
      setTaskUpdates([]);
      setTaskUpdateTotal(0);

      const res = await gqlFetch(Q_TASK_UPDATES, { task_id: task.task_id });
      const updates = res?.data?.task_task_update_t || [];

      const mapped: UpdateDetail[] = updates.map((u: any) => ({
        task_update_id: u.task_update_id,
        u_sub: u.u_sub,
        u_desc: u.u_desc,
        time_spent: u.time_spent || 0,
        creation_date: u.creation_date,
        created_by: u.created_by,
        created_by_name: empNameMap.get(u.created_by) || "Unknown",
        attachments: (u.fk_17_tu_docs_v_ri || []).map((a: any) => ({
          ...a,
          file_name: a.attach_path?.split("/").pop() || "file",
        })),
      }));

      setTaskUpdates(mapped);
      setTaskUpdateTotal(mapped.reduce((s, u) => s + u.time_spent, 0));
      setLoadingUpdates(false);
    },
    [empNameMap]
  );

  // ─── Expanded rows (for inline updates) ───────────────────────────────
  const [expandedTaskIds, setExpandedTaskIds] = useState<Set<number>>(new Set());

  const toggleExpand = useCallback((taskId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  }, []);

  // ─── Stats cards ─────────────────────────────────────────────────────
  const totalHours = (totalMinutes / 60).toFixed(1);
  const taskCount = tasks.length;
  const completedCount = tasks.filter((t) => {
    const s = t.status.toLowerCase();
    return s.includes("completed") || s.includes("done") || s.includes("closed");
  }).length;

  // Calculate number of days & weeks in selected range
  const { numDays, numWeeks } = useMemo(() => {
    if (!dateFrom || !dateTo) return { numDays: 1, numWeeks: 1 };
    const from = new Date(dateFrom);
    const to = new Date(dateTo);
    const diffMs = to.getTime() - from.getTime();
    const days = Math.max(1, Math.round(diffMs / (1000 * 60 * 60 * 24)) + 1);
    const weeks = Math.max(1, days / 7);
    return { numDays: days, numWeeks: weeks };
  }, [dateFrom, dateTo]);

  const avgPerDay = taskCount > 0 ? Math.round(totalMinutes / numDays) : 0;
  const avgPerWeek = taskCount > 0 ? Math.round(totalMinutes / numWeeks) : 0;

  // ═════════════════════════════════════════════════════════════════════════════
  // RENDER
  // ═════════════════════════════════════════════════════════════════════════════

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-100">
      {/* ─── Header ──────────────────────────────────────────── */}
      <PageHeader category="Admin" title="View Report" />

      {/* ─── Filter Bar ─────────────────────────────────────────── */}
      <div className="shrink-0 bg-white border-b border-slate-100 px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-44">
            <FSelect label="Employee" value={selectedEmployee}
              options={employees.map((e) => ({ label: e.first_name, value: String(e.employee_id) }))}
              onChange={setSelectedEmployee} loading={loadingRef} placeholder="Select Employee..." />
          </div>
          <div className="w-28">
            <FSelect label="Period" value={datePreset}
              options={DATE_PRESETS.map((p) => ({ label: p.label, value: p.value }))}
              onChange={handlePresetChange} />
          </div>
          <div className="w-32">
            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">From</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                disabled={datePreset !== "C"}
                className="px-2.5 py-1.5 text-xs text-slate-800 border border-slate-200 rounded-lg bg-white
                  focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition
                  disabled:bg-slate-50 disabled:text-slate-400"
              />
            </div>
          </div>
          <div className="w-32">
            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">To</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                disabled={datePreset !== "C"}
                className="px-2.5 py-1.5 text-xs text-slate-800 border border-slate-200 rounded-lg bg-white
                  focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition
                  disabled:bg-slate-50 disabled:text-slate-400"
              />
            </div>
          </div>
          <div className="w-28">
            <FSelect label="Sort" value={sortBy}
              options={SORT_OPTIONS.map((s) => ({ label: s.label, value: s.value }))}
              onChange={setSortBy} />
          </div>

          <button
            onClick={fetchTasks}
            disabled={!selectedEmployee || !dateFrom || !dateTo || loading}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold text-white
              bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800
              disabled:opacity-50 disabled:cursor-not-allowed shadow-sm shadow-indigo-200 transition"
          >
            {loading ? (
              <span className="animate-spin h-3.5 w-3.5 border-2 border-white border-t-transparent rounded-full" />
            ) : (
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round"
                  d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
              </svg>
            )}
            Fetch
          </button>
        </div>
      </div>

      {/* ─── Body ───────────────────────────────────────────────────────── */}
      <div className="p-6 space-y-6 max-w-7xl mx-auto">

        {/* ─── Stats Cards ──────────────────────────────────────────────── */}
        {tasks.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {/* Total Tasks / Completed */}
            <div className="group relative bg-white rounded-2xl p-5 shadow-sm border border-slate-100 hover:shadow-lg hover:border-indigo-200 transition-all duration-300 overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-br from-indigo-50 to-violet-50 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
              <div className="relative z-10">
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Tasks</p>
                <p className="mt-2 text-3xl font-bold bg-gradient-to-r from-indigo-700 to-violet-600 bg-clip-text text-transparent">{taskCount}</p>
                <p className="text-xs text-slate-400 mt-1">
                  <span className="text-emerald-600 font-semibold">{completedCount}</span> completed
                </p>
              </div>
            </div>
            {/* Total Time */}
            <div className="group relative bg-white rounded-2xl p-5 shadow-sm border border-slate-100 hover:shadow-lg hover:border-emerald-200 transition-all duration-300 overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-br from-emerald-50 to-teal-50 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
              <div className="relative z-10">
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Total Time</p>
                <p className="mt-2 text-3xl font-bold bg-gradient-to-r from-emerald-700 to-teal-600 bg-clip-text text-transparent">{totalHours} hrs</p>
                <p className="text-xs text-slate-400 mt-1">{formatMinutes(totalMinutes)}</p>
              </div>
            </div>
            {/* Avg Weekly */}
            <div className="group relative bg-white rounded-2xl p-5 shadow-sm border border-slate-100 hover:shadow-lg hover:border-amber-200 transition-all duration-300 overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-br from-amber-50 to-orange-50 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
              <div className="relative z-10">
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Avg / Week</p>
                <p className="mt-2 text-3xl font-bold bg-gradient-to-r from-amber-700 to-orange-600 bg-clip-text text-transparent">{formatMinutes(avgPerWeek)}</p>
                <p className="text-xs text-slate-400 mt-1">{numWeeks < 2 ? "this week" : `over ${numWeeks.toFixed(1)} wks`}</p>
              </div>
            </div>
            {/* Avg Per Day */}
            <div className="group relative bg-white rounded-2xl p-5 shadow-sm border border-slate-100 hover:shadow-lg hover:border-rose-200 transition-all duration-300 overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-br from-rose-50 to-pink-50 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
              <div className="relative z-10">
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Avg / Day</p>
                <p className="mt-2 text-3xl font-bold bg-gradient-to-r from-rose-700 to-pink-600 bg-clip-text text-transparent">{formatMinutes(avgPerDay)}</p>
                <p className="text-xs text-slate-400 mt-1">{numDays} day{numDays !== 1 ? "s" : ""}</p>
              </div>
            </div>
          </div>
        )}

        {/* ─── Task List ────────────────────────────────────────────────── */}
        {loading ? (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100">
              <div className="h-5 bg-slate-200 rounded w-32 animate-pulse" />
            </div>
            {[...Array(5)].map((_, i) => (
              <SkeletonRow key={i} />
            ))}
          </div>
        ) : tasks.length > 0 ? (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
            {/* List header */}
            <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-slate-50 to-white">
              <h2 className="text-sm font-semibold text-slate-700">Task List</h2>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setExpandedTaskIds(new Set(tasks.map((t) => t.task_id)))}
                  className="text-[11px] font-medium text-indigo-600 hover:text-indigo-800 px-2 py-1 rounded-lg hover:bg-indigo-50 transition-colors"
                >
                  Expand All
                </button>
                <button
                  onClick={() => setExpandedTaskIds(new Set())}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-700 px-2 py-1 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  Collapse All
                </button>
                <span className="text-xs text-slate-500 font-medium bg-slate-100 px-3 py-1 rounded-full">
                  Total: {totalHours} hrs
                </span>
              </div>
            </div>

            {/* Table header */}
            <div className="hidden md:grid grid-cols-12 gap-2 px-5 py-2.5 text-[11px] font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-50 bg-slate-50/50">
              <div className="col-span-1" />
              <div className="col-span-4">Subject</div>
              <div className="col-span-2">Status</div>
              <div className="col-span-2 text-center">Updates</div>
              <div className="col-span-2 text-right">Time Spent</div>
              <div className="col-span-1" />
            </div>

            {/* Rows */}
            <div className="divide-y divide-slate-50">
              {tasks.map((task) => {
                const isExpanded = expandedTaskIds.has(task.task_id);
                const raw = rawTasks.find((r) => r.task_id === task.task_id);
                const updates = raw?.task_update_ts || [];

                return (
                  <div key={task.task_id}>
                    {/* Task row */}
                    <div
                      className="grid grid-cols-1 md:grid-cols-12 gap-2 px-5 py-3.5 hover:bg-indigo-50/40 transition-colors duration-150 cursor-pointer group items-center"
                      onClick={(e) => toggleExpand(task.task_id, e)}
                    >
                      {/* Expand chevron */}
                      <div className="md:col-span-1 flex items-center">
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          className={`text-slate-400 group-hover:text-indigo-500 transition-transform duration-200 ${isExpanded ? "rotate-90" : ""}`}
                        >
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </div>
                      <div className="md:col-span-4">
                        <p className="text-sm font-medium text-slate-800 group-hover:text-indigo-700 transition-colors truncate">
                          {task.subject}
                        </p>
                      </div>
                      <div className="md:col-span-2">
                        <StatusBadge label={task.status} />
                      </div>
                      <div className="md:col-span-2 text-center">
                        <span className="text-xs text-slate-500 font-medium">{updates.length} update{updates.length !== 1 ? "s" : ""}</span>
                      </div>
                      <div className="md:col-span-2 text-right">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-semibold">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="opacity-60">
                            <circle cx="12" cy="12" r="10" />
                            <polyline points="12 6 12 12 16 14" />
                          </svg>
                          {formatMinutes(task.total_time_spent)}
                        </span>
                      </div>
                      <div className="md:col-span-1 flex justify-end">
                        <button
                          onClick={(e) => { e.stopPropagation(); openTaskDetail(task); }}
                          title="Open task details"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" />
                            <polyline points="15 3 21 3 21 9" />
                            <line x1="10" y1="14" x2="21" y2="3" />
                          </svg>
                        </button>
                      </div>
                    </div>

                    {/* Expanded updates */}
                    {isExpanded && updates.length > 0 && (
                      <div className="bg-slate-50/70 border-t border-slate-100">
                        {/* Update table header */}
                        <div className="hidden md:grid grid-cols-12 gap-2 px-5 pl-14 py-2 text-[10px] font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-100">
                          <div className="col-span-4">Update</div>
                          <div className="col-span-4">Description</div>
                          <div className="col-span-2">Date</div>
                          <div className="col-span-2 text-right">Time</div>
                        </div>
                        {updates.map((upd) => (
                          <div
                            key={upd.task_update_id}
                            className="grid grid-cols-1 md:grid-cols-12 gap-2 px-5 pl-14 py-2.5 hover:bg-slate-100/60 transition-colors items-center border-b border-slate-100/60 last:border-b-0"
                          >
                            <div className="md:col-span-4">
                              <p className="text-xs font-medium text-slate-700 truncate">{upd.u_sub}</p>
                            </div>
                            <div className="md:col-span-4">
                              <p className="text-xs text-slate-500 truncate">{upd.u_desc}</p>
                            </div>
                            <div className="md:col-span-2">
                              <p className="text-[11px] text-slate-400">{formatDateTime(upd.creation_date)}</p>
                            </div>
                            <div className="md:col-span-2 text-right">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[11px] font-semibold">
                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="opacity-60">
                                  <circle cx="12" cy="12" r="10" />
                                  <polyline points="12 6 12 12 16 14" />
                                </svg>
                                {formatMinutes(upd.time_spent || 0)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {isExpanded && updates.length === 0 && (
                      <div className="bg-slate-50/70 border-t border-slate-100 px-5 pl-14 py-3">
                        <p className="text-xs text-slate-400">No updates in this period</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : !loading && selectedEmployee && tasks.length === 0 && totalMinutes === 0 ? (
          /* Empty state — only show after a fetch */
          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-12 text-center">
            <div className="mx-auto w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center mb-4">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-slate-400">
                <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2" />
                <rect x="9" y="3" width="6" height="4" rx="1" />
              </svg>
            </div>
            <p className="text-slate-500 font-medium">No tasks found for the selected period</p>
            <p className="text-xs text-slate-400 mt-1">Try adjusting the date range or employee</p>
          </div>
        ) : null}

        {/* ─── Task Detail Modal ────────────────────────────────────────── */}
        {showModal && selectedTask && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <div
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
              onClick={() => setShowModal(false)}
            />
            {/* Modal */}
            <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden animate-in">
              {/* Header */}
              <div className="px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-indigo-50 to-violet-50 flex items-start justify-between gap-4 shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="text-lg font-bold text-slate-800 truncate">Task Details</h3>
                    <StatusBadge label={selectedTask.status} />
                  </div>
                  <p className="text-sm font-semibold text-indigo-700 truncate">{selectedTask.subject}</p>
                  {selectedTask.description && (
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">{selectedTask.description}</p>
                  )}
                </div>
                <button
                  onClick={() => setShowModal(false)}
                  className="shrink-0 p-1.5 rounded-lg hover:bg-white/80 transition-colors"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-slate-500">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>

              {/* Time badge */}
              <div className="px-6 py-3 border-b border-slate-50 flex items-center gap-3 shrink-0 bg-white">
                <span className="text-xs font-semibold text-slate-500">Total Time Spent:</span>
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-sm font-bold">
                  {formatMinutes(taskUpdateTotal)}
                </span>
              </div>

              {/* Updates list */}
              <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
                <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Updates</h4>

                {loadingUpdates ? (
                  <div className="space-y-3">
                    {[...Array(3)].map((_, i) => (
                      <div key={i} className="animate-pulse bg-slate-50 rounded-xl p-4 space-y-2">
                        <div className="h-3 bg-slate-200 rounded w-2/3" />
                        <div className="h-3 bg-slate-200 rounded w-1/2" />
                      </div>
                    ))}
                  </div>
                ) : taskUpdates.length === 0 ? (
                  <p className="text-sm text-slate-400 text-center py-8">No updates found</p>
                ) : (
                  taskUpdates.map((upd) => (
                    <div
                      key={upd.task_update_id}
                      className="bg-slate-50 rounded-xl p-4 hover:bg-slate-100/80 transition-colors border border-slate-100"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-800">{upd.u_sub}</p>
                          {upd.u_desc && (
                            <p className="text-xs text-slate-500 mt-1 whitespace-pre-wrap">{upd.u_desc}</p>
                          )}
                        </div>
                        <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[11px] font-semibold">
                          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="opacity-60">
                            <circle cx="12" cy="12" r="10" />
                            <polyline points="12 6 12 12 16 14" />
                          </svg>
                          {formatMinutes(upd.time_spent)}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 mt-2.5 text-[11px] text-slate-400">
                        <span className="font-medium text-slate-500">{upd.created_by_name}</span>
                        <span>{formatDateTime(upd.creation_date)}</span>
                      </div>

                      {/* Attachments */}
                      {upd.attachments.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-slate-200/60">
                          <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Attachments</p>
                          <div className="flex flex-wrap gap-2">
                            {upd.attachments.map((att) => (
                              <a
                                key={att.attachment_id}
                                href={`/api/files/download?bucket=${encodeURIComponent(att.attach_bkt)}&path=${encodeURIComponent(att.attach_path)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs text-slate-600 hover:border-indigo-300 hover:text-indigo-600 transition-colors"
                              >
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                  <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
                                </svg>
                                {att.file_name}
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Footer */}
              <div className="px-6 py-3 border-t border-slate-100 bg-slate-50 flex justify-end shrink-0">
                <button
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800 bg-white border border-slate-200 rounded-xl hover:border-slate-300 transition-all"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
