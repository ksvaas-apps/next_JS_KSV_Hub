"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { useLOV } from "@/app/hooks/useLOV";
import PageHeader from "../../components/PageHeader";

// ─── Types ────────────────────────────────────────────────────────────────────
interface OpenTask {
  task_id: number;
  subject: string | null;
  service_id: number | null;
  status_id: number | null;
  assigned_to_id: number | null;
  target_date: string | null;
  creation_date: string | null;
  client_t: { legal_name: string | null; trade_name: string | null } | null;
}

interface Employee {
  employee_id: number;
  first_name: string;
  last_name: string;
  user_ts: { user_id: number }[];
}

interface PendingApplicant {
  int_id: number;
  first_name: string;
  middle_name: string | null;
  last_name: string;
}

interface Client {
  client_id: number;
  legal_name: string | null;
  trade_name: string | null;
  computax_code: string | null;
  contact_no: string | null;
  creation_date: string | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function fullName(a: PendingApplicant) {
  return [a.first_name, a.middle_name, a.last_name].filter(Boolean).join(" ");
}

function isOverdue(d: string | null) {
  if (!d) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return new Date(d) < today;
}

// ─── Sub-components ───────────────────────────────────────────────────────────
function KpiCard({
  icon,
  label,
  value,
  sub,
  href,
  onClick,
  bg,
  loading,
  highlight,
}: {
  icon: string;
  label: string;
  value: number;
  sub?: string;
  href?: string;
  onClick?: () => void;
  bg: string;
  loading?: boolean;
  highlight?: boolean;
}) {
  const inner = (
    <div
      className={`bg-white rounded-2xl px-5 py-5 shadow-sm border flex items-center gap-4 hover:shadow-md transition h-full ${
        highlight ? "border-amber-300 ring-1 ring-amber-200" : "border-slate-100"
      } ${onClick || href ? "cursor-pointer" : ""}`}
    >
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-2xl shrink-0 ${bg}`}>
        {icon}
      </div>
      <div>
        {loading ? (
          <div className="h-7 w-14 bg-slate-100 rounded animate-pulse mb-1" />
        ) : (
          <p className="text-2xl font-extrabold text-slate-800 leading-none">{value.toLocaleString()}</p>
        )}
        <p className="text-xs font-medium text-slate-500 mt-1">{label}</p>
        {sub && <p className="text-[10px] text-slate-400 mt-0.5">{sub}</p>}
        {(onClick || href) && !loading && <p className="text-[10px] text-indigo-400 mt-1">Click to view ↓</p>}
      </div>
    </div>
  );
  if (href) return <Link href={href} className="block">{inner}</Link>;
  if (onClick) return <div onClick={onClick} className="block">{inner}</div>;
  return inner;
}

function HBar({
  label,
  value,
  max,
  color,
  onClick,
  active,
}: {
  label: string;
  value: number;
  max: number;
  color: string;
  onClick?: () => void;
  active?: boolean;
}) {
  const pct = max === 0 ? 0 : Math.max(3, Math.round((value / max) * 100));
  const isDimmed = active === false;
  const isActive = active === true;
  return (
    <div
      onClick={onClick}
      className={`flex items-center gap-3 rounded-lg px-2 py-1 -mx-2 transition-all ${
        onClick ? "cursor-pointer" : ""
      } ${isActive ? "bg-indigo-50 ring-1 ring-indigo-100" : onClick ? "hover:bg-slate-50" : ""}`}
    >
      <p
        className={`w-32 text-xs truncate shrink-0 font-medium ${
          isActive ? "text-indigo-700" : isDimmed ? "text-slate-400" : "text-slate-600"
        }`}
      >
        {label}
      </p>
      <div className="flex-1 h-2.5 bg-slate-100 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${color}`}
          style={{ width: `${pct}%`, opacity: isDimmed ? 0.3 : 1 }}
        />
      </div>
      <p
        className={`w-7 text-xs font-semibold text-right shrink-0 ${
          isActive ? "text-indigo-700" : isDimmed ? "text-slate-400" : "text-slate-700"
        }`}
      >
        {value}
      </p>
    </div>
  );
}

function SectionCard({
  title,
  icon,
  children,
  action,
}: {
  title: string;
  icon: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <span className="text-base">{icon}</span>
          <h3 className="text-sm font-bold text-slate-800">{title}</h3>
        </div>
        {action}
      </div>
      <div className="px-5 py-4">{children}</div>
    </div>
  );
}

function SkeletonBars({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="h-3 bg-slate-100 rounded-full animate-pulse" />
      ))}
    </div>
  );
}

// ─── Client Drill Panel ──────────────────────────────────────────────────────
function ClientDrillPanel({
  clients,
  thisMonthISO,
  onClose,
}: {
  clients: Client[];
  thisMonthISO: string;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return !q
      ? clients
      : clients.filter(
          (c) =>
            (c.legal_name ?? "").toLowerCase().includes(q) ||
            (c.trade_name ?? "").toLowerCase().includes(q) ||
            (c.computax_code ?? "").toLowerCase().includes(q)
        );
  }, [clients, search]);

  const newThisMonth = useMemo(() => {
    const cutoff = new Date(thisMonthISO);
    return clients.filter((c) => c.creation_date && new Date(c.creation_date) >= cutoff).length;
  }, [clients, thisMonthISO]);

  return (
    <div className="bg-white rounded-2xl border border-emerald-100 shadow-lg overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 bg-gradient-to-r from-emerald-50 to-emerald-100 border-b border-emerald-100">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-emerald-800">Active Clients</span>
          <span className="bg-emerald-200 text-emerald-800 text-xs font-bold px-2 py-0.5 rounded-full">{filtered.length}</span>
          {newThisMonth > 0 && (
            <span className="bg-sky-100 text-sky-700 text-[10px] font-semibold px-2 py-0.5 rounded-full">+{newThisMonth} this month</span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search clients…"
            className="text-xs px-3 py-1.5 border border-emerald-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400 bg-white w-44 text-slate-800 placeholder:text-slate-400"
          />
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-lg font-semibold px-1" title="Close">✕</button>
        </div>
      </div>
      <div className="overflow-auto max-h-80">
        {filtered.length === 0 ? (
          <div className="text-center py-8 text-slate-400 text-sm">No clients found</div>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
                <th className="px-4 py-2 text-left">#</th>
                <th className="px-4 py-2 text-left">Legal Name</th>
                <th className="px-4 py-2 text-left">Trade Name</th>
                <th className="px-4 py-2 text-left">Code</th>
                <th className="px-4 py-2 text-left">Contact</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filtered.map((c) => (
                <tr key={c.client_id} className="hover:bg-emerald-50/40 transition-colors">
                  <td className="px-4 py-2 text-slate-400 font-mono">{c.client_id}</td>
                  <td className="px-4 py-2 font-medium text-slate-700 max-w-[200px] truncate" title={c.legal_name ?? ""}>{c.legal_name ?? "—"}</td>
                  <td className="px-4 py-2 text-slate-500 max-w-[160px] truncate" title={c.trade_name ?? ""}>{c.trade_name ?? "—"}</td>
                  <td className="px-4 py-2 text-slate-500 font-mono">{c.computax_code ?? "—"}</td>
                  <td className="px-4 py-2 text-slate-500">{c.contact_no ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ─── Employee Drill Panel ────────────────────────────────────────────────────
function EmployeeDrillPanel({
  employees,
  employeeWorkload,
  onClose,
}: {
  employees: Employee[];
  employeeWorkload: { name: string; count: number }[];
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const workloadMap = useMemo(() => {
    const m = new Map<string, number>();
    employeeWorkload.forEach((e) => m.set(e.name, e.count));
    return m;
  }, [employeeWorkload]);
  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return employees
      .map((e) => ({
        id: e.employee_id,
        name: `${e.first_name} ${e.last_name}`.trim(),
        tasks: workloadMap.get(`${e.first_name} ${e.last_name}`.trim()) ?? 0,
      }))
      .filter((e) => !q || e.name.toLowerCase().includes(q))
      .sort((a, b) => b.tasks - a.tasks);
  }, [employees, workloadMap, search]);

  return (
    <div className="bg-white rounded-2xl border border-indigo-100 shadow-lg overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 bg-gradient-to-r from-indigo-50 to-indigo-100 border-b border-indigo-100">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-indigo-800">Active Employees</span>
          <span className="bg-indigo-200 text-indigo-800 text-xs font-bold px-2 py-0.5 rounded-full">{filtered.length}</span>
        </div>
        <div className="flex items-center gap-3">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employees…"
            className="text-xs px-3 py-1.5 border border-indigo-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white w-44 placeholder:text-slate-400"
          />
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-lg font-semibold px-1" title="Close">✕</button>
        </div>
      </div>
      <div className="overflow-auto max-h-80">
        {filtered.length === 0 ? (
          <div className="text-center py-8 text-slate-400 text-sm">No employees found</div>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
                <th className="px-4 py-2 text-left">#</th>
                <th className="px-4 py-2 text-left">Name</th>
                <th className="px-4 py-2 text-right">Open Tasks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filtered.map((e) => (
                <tr key={e.id} className="hover:bg-indigo-50/40 transition-colors">
                  <td className="px-4 py-2 text-slate-400 font-mono">{e.id}</td>
                  <td className="px-4 py-2 font-medium text-slate-700">{e.name}</td>
                  <td className="px-4 py-2 text-right">
                    {e.tasks > 0 ? (
                      <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold text-[10px]">{e.tasks}</span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ─── Drilldown helpers ──────────────────────────────────────────────────────
function fmtTargetDate(d: string | null): { text: string; cls: string } | null {
  if (!d) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const t = new Date(d); t.setHours(0, 0, 0, 0);
  const diff = Math.floor((t.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  const text = t.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "2-digit" });
  if (diff < 0)  return { text: `⚠ ${text}`, cls: "bg-red-100 text-red-700" };
  if (diff === 0) return { text, cls: "bg-orange-100 text-orange-700" };
  if (diff <= 7)  return { text, cls: "bg-yellow-100 text-yellow-700" };
  if (diff <= 30) return { text, cls: "bg-blue-100 text-blue-700" };
  return { text, cls: "bg-slate-100 text-slate-600" };
}

function AdminDrillTable({
  tasks,
  title,
  onClose,
  statusMap,
  serviceMap,
  userEmpMap,
}: {
  tasks: OpenTask[];
  title: string;
  onClose: () => void;
  statusMap: Map<number, { label: string; category: string | null }>;
  serviceMap: Map<number, string>;
  userEmpMap: Map<number, string>;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const filtered = useMemo(() => {
    if (!search.trim()) return tasks;
    const q = search.toLowerCase();
    return tasks.filter(
      (t) =>
        (t.subject ?? "").toLowerCase().includes(q) ||
        (t.client_t?.legal_name ?? "").toLowerCase().includes(q) ||
        (serviceMap.get(t.service_id ?? 0) ?? "").toLowerCase().includes(q) ||
        (statusMap.get(t.status_id ?? 0)?.label ?? "").toLowerCase().includes(q) ||
        (t.assigned_to_id ? (userEmpMap.get(t.assigned_to_id) ?? "") : "unassigned").toLowerCase().includes(q) ||
        String(t.task_id).includes(q)
    );
  }, [tasks, search, serviceMap, statusMap, userEmpMap]);

  return (
    <div className="bg-white rounded-2xl border border-indigo-100 shadow-lg overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3 bg-gradient-to-r from-indigo-50 to-indigo-100 border-b border-indigo-100">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-indigo-800">{title}</span>
          <span className="bg-indigo-200 text-indigo-800 text-xs font-bold px-2 py-0.5 rounded-full">{filtered.length}</span>
        </div>
        <div className="flex items-center gap-3">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks…"
            className="text-xs px-3 py-1.5 border border-indigo-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white w-44 text-slate-800 placeholder:text-slate-400"
          />
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-lg font-semibold px-1" title="Close">✕</button>
        </div>
      </div>
      {/* Table */}
      <div className="overflow-auto max-h-80">
        {filtered.length === 0 ? (
          <div className="text-center py-8 text-slate-400 text-sm">No tasks found</div>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
                <th className="px-4 py-2 text-left">#</th>
                <th className="px-4 py-2 text-left">Client</th>
                <th className="px-4 py-2 text-left">Subject</th>
                <th className="px-4 py-2 text-left">Service</th>
                <th className="px-4 py-2 text-left">Status</th>
                <th className="px-4 py-2 text-left">Assigned To</th>
                <th className="px-4 py-2 text-left">Target Date</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filtered.map((t) => {
                const dateFmt = fmtTargetDate(t.target_date);
                const statusLabel = statusMap.get(t.status_id ?? 0)?.label ?? "—";
                const serviceLabel = serviceMap.get(t.service_id ?? 0) ?? "—";
                const isGST = serviceLabel.toLowerCase().includes("gst");
                const clientDisplay = isGST
                  ? (t.client_t?.trade_name || t.client_t?.legal_name || "—")
                  : (t.client_t?.legal_name || "—");
                const assigneeName = t.assigned_to_id
                  ? (userEmpMap.get(t.assigned_to_id) ?? `User-${t.assigned_to_id}`)
                  : null;
                return (
                  <tr key={t.task_id} className="hover:bg-indigo-50/40 transition-colors">
                    <td className="px-4 py-2 text-slate-400 font-mono">{t.task_id}</td>
                    <td className="px-4 py-2 text-slate-700 font-medium max-w-[140px] truncate" title={clientDisplay}>
                      {clientDisplay}
                    </td>
                    <td className="px-4 py-2 text-slate-600 max-w-[200px] truncate" title={t.subject ?? ""}>
                      {t.subject ?? "—"}
                    </td>
                    <td className="px-4 py-2 text-slate-600 whitespace-nowrap">{serviceLabel}</td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700">{statusLabel}</span>
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      {assigneeName
                        ? <span className="text-slate-700">{assigneeName}</span>
                        : <span className="text-rose-500 font-semibold">Unassigned</span>}
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      {dateFmt
                        ? <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${dateFmt.cls}`}>{dateFmt.text}</span>
                        : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-4 py-2">
                      <button
                        onClick={() => router.push(`/task?id=${t.task_id}`)}
                        className="text-indigo-600 hover:text-indigo-800 text-[10px] font-semibold border border-indigo-200 px-2 py-0.5 rounded-lg hover:bg-indigo-50 transition"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function AdminDashboardPage() {
  const { data: session, status } = useSession();
  const { data: lovData } = useLOV(["Task Status", "Services"]);

  // ── Aggregate state ──
  const [statsLoading, setStatsLoading] = useState(false);
  const [chartsLoading, setChartsLoading] = useState(false);

  const [activeEmployees, setActiveEmployees] = useState(0);
  const [activeClients, setActiveClients] = useState(0);
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const [totalMails, setTotalMails] = useState(0);
  const [totalCalls, setTotalCalls] = useState(0);
  const [pendingApplicants, setPendingApplicants] = useState<PendingApplicant[]>([]);
  const [activeClientList, setActiveClientList] = useState<Client[]>([]);

  // ── Chart state ──
  const [openTasks, setOpenTasks] = useState<OpenTask[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);

  // ── Date anchors (stable across renders) ──
  const thisMonthISO = useMemo(() => {
    const d = new Date();
    d.setDate(1);
    d.setHours(0, 0, 0, 0);
    return d.toISOString();
  }, []);

  const thisWeekISO = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - d.getDay()); // Sunday
    d.setHours(0, 0, 0, 0);
    return d.toISOString();
  }, []);

  // ── LOV maps ──
  const statusMap = useMemo(() => {
    const m = new Map<number, { label: string; category: string | null }>();
    (lovData["Task Status"] ?? []).forEach((l) =>
      m.set(Number(l.lov_id), { label: l.label, category: l.addl_value1 ?? null })
    );
    return m;
  }, [lovData]);

  const serviceMap = useMemo(() => {
    const m = new Map<number, string>();
    (lovData["Services"] ?? []).forEach((l) => m.set(Number(l.lov_id), l.label));
    return m;
  }, [lovData]);

  // ── Fetch aggregate stats + pending list ──
  const fetchStats = useCallback(async () => {
    if (status !== "authenticated") return;
    setStatsLoading(true);
    try {
      const data = await gql(
        `query AdminDashStats {
          empTotal:        hr_employee_t_aggregate(where: { active_flag: { _eq: true } })  { aggregate { count } }
          clientTotal:     party_client_t_aggregate(where: { active_flag: { _eq: true } }) { aggregate { count } }
          pendingApproval: hr_emp_appl_t_aggregate(where: { status: { _eq: "Pending" } })  { aggregate { count } }
          hr_emp_appl_t(where: { status: { _eq: "Pending" } }, limit: 5, order_by: { int_id: desc }) {
            int_id first_name middle_name last_name
          }
        }`
      );
      setActiveEmployees(data?.empTotal?.aggregate?.count ?? 0);
      setActiveClients(data?.clientTotal?.aggregate?.count ?? 0);
      setPendingApprovals(data?.pendingApproval?.aggregate?.count ?? 0);
      setPendingApplicants(data?.hr_emp_appl_t ?? []);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg !== "Unauthorised") console.error("Admin stats fetch error:", e);
    } finally {
      setStatsLoading(false);
    }
  }, [status]);

  // ── Fetch mail + call counts (separate so they can't break main stats) ──
  const fetchCommsCounts = useCallback(async () => {
    if (status !== "authenticated") return;
    try {
      const data = await gql(`
        query AdminDashComms {
          comms_emails_t_aggregate(where: { junk: { _neq: true } }) { aggregate { count } }
          comms_call_logs_t_aggregate(where: { junk: { _neq: true } }) { aggregate { count } }
        }
      `);
      setTotalMails(data?.comms_emails_t_aggregate?.aggregate?.count ?? 0);
      setTotalCalls(data?.comms_call_logs_t_aggregate?.aggregate?.count ?? 0);
    } catch {
      // Aggregates may not be enabled for comms tables — counts remain 0
    }
  }, [status]);

  // ── Fetch distribution / chart data ──
  const fetchChartData = useCallback(async () => {
    if (status !== "authenticated") return;
    setChartsLoading(true);
    try {
      const data = await gql(`
        query AdminDashCharts {
          task_task_t(
            where: { lovTByStatusId: { addl_value1: { _neq: "Closed" } } }
            order_by: { task_id: desc }
          ) {
            task_id subject status_id service_id assigned_to_id target_date creation_date
            client_t { legal_name trade_name }
          }
          hr_employee_t(
            where: { active_flag: { _eq: true } }
            order_by: { first_name: asc }
          ) {
            employee_id first_name last_name
            user_ts { user_id }
          }
        }
      `);
      setOpenTasks(data?.task_task_t ?? []);
      setEmployees(data?.hr_employee_t ?? []);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg !== "Unauthorised") console.error("Admin chart fetch error:", e);
    } finally {
      setChartsLoading(false);
    }
  }, [status]);

  // ── Fetch client list (for drilldown) ──
  const fetchClients = useCallback(async () => {
    if (status !== "authenticated") return;
    try {
      const data = await gql(`
        query AdminDashClients {
          party_client_t(
            where: { active_flag: { _eq: true } }
            order_by: { legal_name: asc }
          ) {
            client_id legal_name trade_name computax_code contact_no creation_date
          }
        }
      `);
      setActiveClientList(data?.party_client_t ?? []);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg !== "Unauthorised") console.error("Admin clients fetch error:", e);
    }
  }, [status]);

  useEffect(() => { fetchStats(); }, [fetchStats]);
  useEffect(() => { fetchChartData(); }, [fetchChartData]);
  useEffect(() => { fetchClients(); }, [fetchClients]);
  useEffect(() => { fetchCommsCounts(); }, [fetchCommsCounts]);

  const handleRefreshAll = useCallback(() => {
    setDrillSource(null);
    setDrillLabel(null);
    fetchStats();
    fetchChartData();
    fetchClients();
    fetchCommsCounts();
  }, [fetchStats, fetchChartData, fetchClients, fetchCommsCounts]);

  // ── Drilldown state ──
  const [drillSource, setDrillSource] = useState<
    "status" | "service" | "workload" | "all-tasks" | "unassigned" | "overdue" | "new-tasks" | "employees" | "clients" | null
  >(null);
  const [drillLabel, setDrillLabel] = useState<string | null>(null);
  const drillRef = useRef<HTMLDivElement>(null);

  const handleDrill = useCallback(
    (source: "status" | "service" | "workload" | "all-tasks" | "unassigned" | "overdue" | "new-tasks" | "employees" | "clients", label: string) => {
      if (drillSource === source && drillLabel === label) {
        setDrillSource(null);
        setDrillLabel(null);
        return;
      }
      setDrillSource(source);
      setDrillLabel(label);
      setTimeout(() => drillRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 80);
    },
    [drillSource, drillLabel]
  );

  // ── Computed distributions ──
  const unassignedCount = useMemo(
    () => openTasks.filter((t) => !t.assigned_to_id).length,
    [openTasks]
  );

  const overdueCount = useMemo(
    () => openTasks.filter((t) => isOverdue(t.target_date)).length,
    [openTasks]
  );

  // ── Derive new-this-week/month counts from already-fetched data ──
  const newTasksThisWeek = useMemo(() => {
    const cutoff = new Date(thisWeekISO);
    return openTasks.filter((t) => t.creation_date && new Date(t.creation_date) >= cutoff).length;
  }, [openTasks, thisWeekISO]);

  const newClientsThisMonth = useMemo(() => {
    const cutoff = new Date(thisMonthISO);
    return activeClientList.filter((c) => c.creation_date && new Date(c.creation_date) >= cutoff).length;
  }, [activeClientList, thisMonthISO]);

  const statusDist = useMemo(() => {
    const m = new Map<string, number>();
    openTasks.forEach((t) => {
      const label = statusMap.get(t.status_id ?? 0)?.label ?? "Unknown";
      m.set(label, (m.get(label) ?? 0) + 1);
    });
    return [...m.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);
  }, [openTasks, statusMap]);

  const serviceDist = useMemo(() => {
    const m = new Map<string, number>();
    openTasks.forEach((t) => {
      const label = serviceMap.get(t.service_id ?? 0) ?? "Other";
      m.set(label, (m.get(label) ?? 0) + 1);
    });
    return [...m.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [openTasks, serviceMap]);

  const employeeWorkload = useMemo(() => {
    // Build user_id → employee_id map
    const userToEmp = new Map<number, number>();
    employees.forEach((e) =>
      e.user_ts.forEach((u) => userToEmp.set(u.user_id, e.employee_id))
    );
    // Count tasks per user_id
    const countByUser = new Map<number, number>();
    openTasks.forEach((t) => {
      if (t.assigned_to_id != null)
        countByUser.set(t.assigned_to_id, (countByUser.get(t.assigned_to_id) ?? 0) + 1);
    });
    // Roll up to employee
    const countByEmp = new Map<number, number>();
    countByUser.forEach((cnt, uid) => {
      const empId = userToEmp.get(uid);
      if (empId !== undefined)
        countByEmp.set(empId, (countByEmp.get(empId) ?? 0) + cnt);
    });
    return employees
      .map((e) => ({
        name: `${e.first_name} ${e.last_name}`.trim(),
        count: countByEmp.get(e.employee_id) ?? 0,
      }))
      .filter((e) => e.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }, [openTasks, employees]);

  // ── User → employee name map (for drilldown) ──
  const userEmpMap = useMemo(() => {
    const m = new Map<number, string>();
    employees.forEach((e) =>
      e.user_ts.forEach((u) => m.set(u.user_id, `${e.first_name} ${e.last_name}`.trim()))
    );
    return m;
  }, [employees]);

  // ── Drilldown tasks ──
  const drillTasks = useMemo<OpenTask[]>(() => {
    if (!drillSource || !drillLabel) return [];
    if (drillSource === "employees") return []; // handled separately
    if (drillSource === "clients") return []; // handled separately
    if (drillSource === "status")
      return openTasks.filter((t) => (statusMap.get(t.status_id ?? 0)?.label ?? "Unknown") === drillLabel);
    if (drillSource === "service")
      return openTasks.filter((t) => (serviceMap.get(t.service_id ?? 0) ?? "Other") === drillLabel);
    if (drillSource === "workload") {
      const emp = employees.find((e) => `${e.first_name} ${e.last_name}`.trim() === drillLabel);
      if (!emp) return [];
      const userIds = new Set(emp.user_ts.map((u) => u.user_id));
      return openTasks.filter((t) => t.assigned_to_id !== null && userIds.has(t.assigned_to_id));
    }
    if (drillSource === "all-tasks") return openTasks;
    if (drillSource === "unassigned") return openTasks.filter((t) => !t.assigned_to_id);
    if (drillSource === "overdue") return openTasks.filter((t) => isOverdue(t.target_date));
    if (drillSource === "new-tasks") {
      const weekStart = new Date(thisWeekISO);
      return openTasks.filter((t) => t.creation_date && new Date(t.creation_date) >= weekStart);
    }
    return [];
  }, [drillSource, drillLabel, openTasks, statusMap, serviceMap, employees, thisWeekISO]);

  const drillTitle = useMemo(() => {
    if (!drillSource || !drillLabel) return "";
    if (drillSource === "status") return `Tasks — Status: ${drillLabel}`;
    if (drillSource === "service") return `Tasks — Service: ${drillLabel}`;
    if (drillSource === "workload") return `Tasks — Assigned to: ${drillLabel}`;
    if (drillSource === "all-tasks") return "All Open Tasks";
    if (drillSource === "unassigned") return "Unassigned Open Tasks";
    if (drillSource === "overdue") return "Overdue Tasks";
    if (drillSource === "new-tasks") return "New Tasks Created This Week";
    if (drillSource === "employees") return "Active Employees";
    if (drillSource === "clients") return "Active Clients";
    return "";
  }, [drillSource, drillLabel]);

  const isLoading = statsLoading || chartsLoading;
  const maxStatus   = Math.max(...statusDist.map((s) => s.count), 1);
  const maxService  = Math.max(...serviceDist.map((s) => s.count), 1);
  const maxWorkload = Math.max(...employeeWorkload.map((e) => e.count), 1);

  const statusColors  = ["bg-indigo-500", "bg-violet-500", "bg-amber-500", "bg-emerald-500", "bg-rose-500", "bg-cyan-500", "bg-orange-500"];
  const serviceColors = ["bg-sky-500",    "bg-teal-500",   "bg-indigo-400","bg-violet-400",  "bg-amber-400", "bg-emerald-400","bg-rose-400", "bg-cyan-400"];

  return (
    <div className="flex flex-col min-h-screen bg-slate-50">
      <PageHeader category="Admin" title="Admin Dashboard" sticky />

      <div className="px-6 py-6 space-y-6 max-w-screen-2xl mx-auto w-full">

        {/* ── Page title ── */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-800">Admin Dashboard</h1>
            <p className="text-sm text-slate-400 mt-0.5">
              Platform-wide overview — employees, clients, tasks &amp; communications
            </p>
          </div>
          <button
            onClick={handleRefreshAll}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-600 border border-indigo-200 rounded-xl hover:bg-indigo-50 disabled:opacity-50 transition"
          >
            <span className={isLoading ? "animate-spin inline-block" : ""}>↻</span> Refresh
          </button>
        </div>

        {/* ── KPI Strip ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            icon="🧑‍💼"
            label="Active Employees"
            value={activeEmployees}
            bg="bg-indigo-100"
            loading={statsLoading}
            onClick={() => handleDrill("employees", "Active Employees")}
          />
          <KpiCard
            icon="🏢"
            label="Active Clients"
            value={activeClients}
            sub={`+${newClientsThisMonth} this month`}
            bg="bg-emerald-100"
            loading={statsLoading}
            onClick={() => handleDrill("clients", "Active Clients")}
          />
          <KpiCard
            icon="✅"
            label="Open Tasks"
            value={openTasks.length}
            sub={`+${newTasksThisWeek} created this week`}
            bg="bg-violet-100"
            loading={chartsLoading}
            onClick={() => handleDrill("all-tasks", "All Open Tasks")}
          />
          <KpiCard
            icon="⏳"
            label="Pending Approvals"
            value={pendingApprovals}
            href="/admin/signup-approvals"
            sub={pendingApprovals > 0 ? "Click to review →" : "All clear ✓"}
            bg={pendingApprovals > 0 ? "bg-amber-100" : "bg-slate-100"}
            highlight={pendingApprovals > 0}
            loading={statsLoading}
          />
        </div>

        {/* ── Alerts ── */}
        {!chartsLoading && (unassignedCount > 0 || overdueCount > 0) && (
          <div className="flex flex-wrap gap-3">
            {unassignedCount > 0 && (
              <button
                onClick={() => handleDrill("unassigned", "Unassigned Tasks")}
                className={`flex items-center gap-2 bg-amber-50 border rounded-xl px-4 py-2.5 hover:bg-amber-100 transition ${
                  drillSource === "unassigned" ? "border-amber-400 ring-1 ring-amber-300" : "border-amber-200"
                }`}
              >
                <span className="text-amber-500">⚠️</span>
                <span className="text-sm font-semibold text-amber-800">
                  {unassignedCount} task{unassignedCount !== 1 ? "s" : ""} have no assignee
                </span>
                <span className="text-[10px] text-amber-600 ml-1">View ↓</span>
              </button>
            )}
            {overdueCount > 0 && (
              <button
                onClick={() => handleDrill("overdue", "Overdue Tasks")}
                className={`flex items-center gap-2 bg-rose-50 border rounded-xl px-4 py-2.5 hover:bg-rose-100 transition ${
                  drillSource === "overdue" ? "border-rose-400 ring-1 ring-rose-300" : "border-rose-200"
                }`}
              >
                <span className="text-rose-500">🔴</span>
                <span className="text-sm font-semibold text-rose-800">
                  {overdueCount} task{overdueCount !== 1 ? "s" : ""} past their target date
                </span>
                <span className="text-[10px] text-rose-600 ml-1">View ↓</span>
              </button>
            )}
          </div>
        )}

        {/* ── Task Distribution ── */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SectionCard title="Open Tasks by Status" icon="📊">
            {chartsLoading ? (
              <SkeletonBars count={4} />
            ) : statusDist.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-4">No open tasks</p>
            ) : (
              <div className="space-y-1">
                {statusDist.map(({ label, count }, i) => (
                  <HBar
                    key={label}
                    label={label}
                    value={count}
                    max={maxStatus}
                    color={statusColors[i % statusColors.length]}
                    onClick={() => handleDrill("status", label)}
                    active={drillSource === "status" ? drillLabel === label : undefined}
                  />
                ))}
              </div>
            )}
          </SectionCard>

          <SectionCard title="Open Tasks by Service" icon="🗂️">
            {chartsLoading ? (
              <SkeletonBars count={4} />
            ) : serviceDist.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-4">No open tasks</p>
            ) : (
              <div className="space-y-1">
                {serviceDist.map(({ label, count }, i) => (
                  <HBar
                    key={label}
                    label={label}
                    value={count}
                    max={maxService}
                    color={serviceColors[i % serviceColors.length]}
                    onClick={() => handleDrill("service", label)}
                    active={drillSource === "service" ? drillLabel === label : undefined}
                  />
                ))}
              </div>
            )}
          </SectionCard>
        </div>

        {/* ── Employee Workload ── */}
        <SectionCard
          title="Team Workload — Open Task Distribution"
          icon="👥"
          action={
            chartsLoading ? undefined : (
              <span className="text-[10px] text-slate-400 font-medium">
                {employeeWorkload.length} member{employeeWorkload.length !== 1 ? "s" : ""} with tasks
              </span>
            )
          }
        >
          {chartsLoading ? (
            <SkeletonBars count={6} />
          ) : employeeWorkload.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-4">No open task assignments found</p>
          ) : (
            <div className="space-y-1">
              {employeeWorkload.map(({ name, count }) => (
                <HBar
                  key={name}
                  label={name}
                  value={count}
                  max={maxWorkload}
                  color="bg-indigo-500"
                  onClick={() => handleDrill("workload", name)}
                  active={drillSource === "workload" ? drillLabel === name : undefined}
                />
              ))}
            </div>
          )}
        </SectionCard>

        {/* ── Drilldown Panel ── */}
        {drillSource && drillLabel && (
          <div ref={drillRef}>
            {drillSource === "clients" ? (
              <ClientDrillPanel
                clients={activeClientList}
                thisMonthISO={thisMonthISO}
                onClose={() => { setDrillSource(null); setDrillLabel(null); }}
              />
            ) : drillSource === "employees" ? (
              <EmployeeDrillPanel
                employees={employees}
                employeeWorkload={employeeWorkload}
                onClose={() => { setDrillSource(null); setDrillLabel(null); }}
              />
            ) : (
              <AdminDrillTable
                tasks={drillTasks}
                title={drillTitle}
                onClose={() => { setDrillSource(null); setDrillLabel(null); }}
                statusMap={statusMap}
                serviceMap={serviceMap}
                userEmpMap={userEmpMap}
              />
            )}
          </div>
        )}

        {/* ── Communication + Activity ── */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

          {/* Communication summary */}
          <SectionCard title="Communication Summary" icon="💬">
            <div className="space-y-1">
              <div className="flex items-center justify-between py-2.5 border-b border-slate-50">
                <div className="flex items-center gap-2">
                  <span>📧</span>
                  <span className="text-sm font-medium text-slate-700">Total Emails (non-junk)</span>
                </div>
                {statsLoading ? (
                  <div className="h-5 w-10 bg-slate-100 rounded animate-pulse" />
                ) : (
                  <span className="text-sm font-bold text-slate-800">{totalMails.toLocaleString()}</span>
                )}
              </div>
              <div className="flex items-center justify-between py-2.5 border-b border-slate-50">
                <div className="flex items-center gap-2">
                  <span>📞</span>
                  <span className="text-sm font-medium text-slate-700">Total Calls (non-junk)</span>
                </div>
                {statsLoading ? (
                  <div className="h-5 w-10 bg-slate-100 rounded animate-pulse" />
                ) : (
                  <span className="text-sm font-bold text-slate-800">{totalCalls.toLocaleString()}</span>
                )}
              </div>
              <div className="pt-3 flex gap-2">
                <Link
                  href="/communication/mails"
                  className="flex-1 text-center text-xs font-semibold text-indigo-600 border border-indigo-200 rounded-lg px-3 py-1.5 hover:bg-indigo-50 transition"
                >
                  Open Mails ↗
                </Link>
                <Link
                  href="/communication/calls"
                  className="flex-1 text-center text-xs font-semibold text-indigo-600 border border-indigo-200 rounded-lg px-3 py-1.5 hover:bg-indigo-50 transition"
                >
                  Open Calls ↗
                </Link>
              </div>
            </div>
          </SectionCard>

          {/* Activity this period */}
          <SectionCard title="Activity This Period" icon="📅">
            <div className="space-y-1">
              <div className="flex items-center justify-between py-2.5 border-b border-slate-50">
                <div>
                  <p className="text-sm font-medium text-slate-700">New Clients</p>
                  <p className="text-[10px] text-slate-400">This calendar month</p>
                </div>
                {statsLoading ? (
                  <div className="h-7 w-10 bg-slate-100 rounded animate-pulse" />
                ) : (
                  <span className="text-2xl font-extrabold text-emerald-600">{newClientsThisMonth}</span>
                )}
              </div>
              <button
                onClick={() => handleDrill("new-tasks", "New Tasks This Week")}
                className={`w-full flex items-center justify-between py-2.5 border-b border-slate-50 rounded hover:bg-slate-50 transition px-1 ${
                  drillSource === "new-tasks" ? "bg-violet-50" : ""
                }`}
              >
                <div className="text-left">
                  <p className="text-sm font-medium text-slate-700">New Tasks Created</p>
                  <p className="text-[10px] text-slate-400">This week (Sun – today)</p>
                </div>
                {statsLoading ? (
                  <div className="h-7 w-10 bg-slate-100 rounded animate-pulse" />
                ) : (
                  <span className="text-2xl font-extrabold text-violet-600">{newTasksThisWeek}</span>
                )}
              </button>
              <button
                onClick={() => handleDrill("employees", "Active Employees")}
                className={`w-full flex items-center justify-between py-2.5 rounded hover:bg-slate-50 transition px-1 ${
                  drillSource === "employees" ? "bg-indigo-50" : ""
                }`}
              >
                <div className="text-left">
                  <p className="text-sm font-medium text-slate-700">Active Staff</p>
                  <p className="text-[10px] text-slate-400">Currently on-boarded employees</p>
                </div>
                {statsLoading ? (
                  <div className="h-7 w-10 bg-slate-100 rounded animate-pulse" />
                ) : (
                  <span className="text-2xl font-extrabold text-indigo-600">{activeEmployees}</span>
                )}
              </button>
            </div>
          </SectionCard>
        </div>

        {/* ── Admin Quick Links ── */}
        <SectionCard title="Admin Actions" icon="⚙️">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {[
              { label: "Signup Approvals",     href: "/admin/signup-approvals",     icon: "📋", badge: pendingApprovals > 0 ? pendingApprovals : undefined },
              { label: "Role Assignment",      href: "/admin/role-assignment",      icon: "🎭" },
              { label: "Form Access",          href: "/admin/form-access",          icon: "🔐" },
              { label: "LOV Management",       href: "/admin/lov-management",       icon: "📝" },
              { label: "Employee Deactivation",href: "/admin/employee-deactivation",icon: "🚫" },
            ].map(({ label, href, icon, badge }) => (
              <Link
                key={href}
                href={href}
                className="relative flex flex-col items-center gap-2 bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 rounded-xl px-3 py-4 transition group"
              >
                <span className="text-2xl">{icon}</span>
                <span className="text-xs font-semibold text-slate-700 group-hover:text-indigo-700 text-center leading-tight">
                  {label}
                </span>
                {badge !== undefined && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1.5 bg-amber-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                    {badge}
                  </span>
                )}
              </Link>
            ))}
          </div>
        </SectionCard>

        {/* ── Pending Signup Applications ── */}
        <SectionCard
          title="Pending Signup Approvals"
          icon="⏳"
          action={
            <Link
              href="/admin/signup-approvals"
              className="text-xs font-semibold text-indigo-600 border border-indigo-200 rounded-lg px-3 py-1 hover:bg-indigo-50 transition"
            >
              Manage All →
            </Link>
          }
        >
          {statsLoading ? (
            <div className="space-y-3">
              {[1, 2].map((i) => (
                <div key={i} className="h-10 bg-slate-100 rounded animate-pulse" />
              ))}
            </div>
          ) : pendingApplicants.length === 0 ? (
            <div className="flex items-center gap-2 py-3">
              <span className="text-emerald-500 text-lg">✅</span>
              <p className="text-sm text-slate-500">No pending applications — all clear!</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-50">
              {pendingApplicants.map((a) => (
                <div key={a.int_id} className="flex items-center justify-between py-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-amber-100 flex items-center justify-center text-sm font-bold text-amber-700 shrink-0">
                      {a.first_name[0]?.toUpperCase()}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-800">{fullName(a)}</p>
                      <p className="text-[10px] text-slate-400">Application #{a.int_id}</p>
                    </div>
                  </div>
                  <Link
                    href="/admin/signup-approvals"
                    className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-3 py-1 hover:bg-amber-100 transition"
                  >
                    Review
                  </Link>
                </div>
              ))}
              {pendingApprovals > pendingApplicants.length && (
                <div className="pt-3 text-center">
                  <Link
                    href="/admin/signup-approvals"
                    className="text-xs text-indigo-600 font-semibold hover:underline"
                  >
                    +{pendingApprovals - pendingApplicants.length} more — View all
                  </Link>
                </div>
              )}
            </div>
          )}
        </SectionCard>

      </div>
    </div>
  );
}
