"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { useLOV } from "@/app/hooks/useLOV";
import PageHeader from "../../components/PageHeader";

// ─── LOV ID constants (common.lov_t primary keys) ─────────────────────────────
const MAIL_STATUS_UNASSIGNED_ID = 179; // field_name="Mail Status", value="Unassigned"
const MAIL_STATUS_ASSIGNED_ID   = 280; // field_name="Mail Status", value="Assigned"
const DOC_TYPE_BANK_STMT_ID     = 168; // field_name="Doc Type",    value="Bank Statement"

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

interface UnassignedMail {
  id: number;
  sender: string;
  subject: string;
  received_at: string;
  has_attachments: boolean;
}

interface UnassignedCall {
  call_id: number;
  ct_name: string | null;
  frm_num: string | null;
  to_num: string | null;
  call_type: string | null;
  time_stamp: string | null;
  duration_sec: number | null;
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

// ─── Unassigned Tasks Panel (multi-select + bulk assign) ───────────────────
function UnassignedTasksPanel({
  tasks,
  employees,
  onClose,
  onAssigned,
  serviceMap,
}: {
  tasks: OpenTask[];
  employees: Employee[];
  onClose: () => void;
  onAssigned: () => void;
  serviceMap: Map<number, string>;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [assignToId, setAssignToId] = useState<number | null>(null);
  const [assigning, setAssigning] = useState(false);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return !q
      ? tasks
      : tasks.filter(
          (t) =>
            (t.subject ?? "").toLowerCase().includes(q) ||
            (t.client_t?.legal_name ?? "").toLowerCase().includes(q) ||
            String(t.task_id).includes(q)
        );
  }, [tasks, search]);

  const allSelected = filtered.length > 0 && filtered.every((t) => selected.has(t.task_id));

  function toggleAll() {
    allSelected ? setSelected(new Set()) : setSelected(new Set(filtered.map((t) => t.task_id)));
  }
  function toggleOne(id: number) {
    const s = new Set(selected);
    s.has(id) ? s.delete(id) : s.add(id);
    setSelected(s);
  }

  async function handleAssign() {
    if (!assignToId || selected.size === 0) return;
    const emp = employees.find((e) => e.employee_id === assignToId);
    const userId = emp?.user_ts?.[0]?.user_id;
    if (!userId) { alert("Selected employee has no linked user account"); return; }
    setAssigning(true);
    try {
      await gql(
        `mutation BulkAssignTasks($ids: [Int!]!, $userId: Int!) {
          update_task_task_t(where: { task_id: { _in: $ids } }, _set: { assigned_to_id: $userId }) { affected_rows }
        }`,
        { ids: Array.from(selected), userId }
      );
      onAssigned();
    } catch (e) { console.error(e); }
    finally { setAssigning(false); }
  }

  return (
    <div className="bg-white rounded-2xl border border-amber-100 shadow-lg overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 bg-gradient-to-r from-amber-50 to-amber-100 border-b border-amber-100">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-amber-800">Unassigned Tasks</span>
          <span className="bg-amber-200 text-amber-800 text-xs font-bold px-2 py-0.5 rounded-full">{filtered.length}</span>
          {selected.size > 0 && <span className="bg-amber-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">{selected.size} selected</span>}
        </div>
        <div className="flex items-center gap-2">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search…" className="text-xs px-3 py-1.5 border border-amber-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400 bg-white w-40 text-slate-800 placeholder:text-slate-400" />
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-lg font-semibold px-1" title="Close">✕</button>
        </div>
      </div>
      <div className="overflow-auto max-h-72">
        {filtered.length === 0 ? (
          <div className="text-center py-8 text-slate-400 text-sm">No unassigned tasks 🎉</div>
        ) : (
          <table className="w-full text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
                <th className="px-3 py-2 w-8"><input type="checkbox" checked={allSelected} onChange={toggleAll} className="rounded border-gray-300 text-amber-500 focus:ring-amber-400" /></th>
                <th className="px-3 py-2 text-left">#</th>
                <th className="px-3 py-2 text-left">Client</th>
                <th className="px-3 py-2 text-left">Subject</th>
                <th className="px-3 py-2 text-left">Service</th>
                <th className="px-3 py-2 text-left">Target Date</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filtered.map((t) => {
                const dateFmt = fmtTargetDate(t.target_date);
                const svcLabel = serviceMap.get(t.service_id ?? 0) ?? "—";
                const clientDisplay = svcLabel.toLowerCase().includes("gst")
                  ? (t.client_t?.trade_name || t.client_t?.legal_name || "—")
                  : (t.client_t?.legal_name || "—");
                return (
                  <tr key={t.task_id} className={`transition-colors ${selected.has(t.task_id) ? "bg-amber-50" : "hover:bg-amber-50/30"}`}>
                    <td className="px-3 py-2 text-center"><input type="checkbox" checked={selected.has(t.task_id)} onChange={() => toggleOne(t.task_id)} className="rounded border-gray-300 text-amber-500 focus:ring-amber-400" /></td>
                    <td className="px-3 py-2 text-slate-400 font-mono">{t.task_id}</td>
                    <td className="px-3 py-2 text-slate-700 font-medium max-w-[120px] truncate" title={clientDisplay}>{clientDisplay}</td>
                    <td className="px-3 py-2 text-slate-600 max-w-[180px] truncate" title={t.subject ?? ""}>{t.subject ?? "—"}</td>
                    <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{svcLabel}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {dateFmt ? <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${dateFmt.cls}`}>{dateFmt.text}</span> : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-3 py-2">
                      <button onClick={() => router.push(`/task?id=${t.task_id}`)} className="text-indigo-600 hover:text-indigo-800 text-[10px] font-semibold border border-indigo-200 px-2 py-0.5 rounded-lg hover:bg-indigo-50 transition">View</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {filtered.length > 0 && (
        <div className="px-5 py-3 border-t border-amber-100 bg-amber-50/50 flex items-center gap-3 flex-wrap">
          <span className="text-xs font-medium text-amber-800">{selected.size} task{selected.size !== 1 ? "s" : ""} selected</span>
          <select
            value={assignToId ?? ""}
            onChange={(e) => setAssignToId(e.target.value ? Number(e.target.value) : null)}
            className="text-xs border border-amber-200 rounded-lg px-2 py-1.5 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-400 min-w-[170px]"
          >
            <option value="">— Assign to employee —</option>
            {employees.filter(e => e.user_ts.length > 0).map((e) => (
              <option key={e.employee_id} value={e.employee_id}>{e.first_name} {e.last_name}</option>
            ))}
          </select>
          <button
            onClick={handleAssign}
            disabled={assigning || selected.size === 0 || !assignToId}
            className="px-4 py-1.5 bg-amber-600 text-white text-xs font-semibold rounded-lg hover:bg-amber-700 disabled:opacity-50 transition"
          >
            {assigning ? "Assigning…" : `Assign${selected.size > 0 ? ` (${selected.size})` : ""}`}
          </button>
          {selected.size > 0 && (
            <button onClick={() => setSelected(new Set())} className="text-xs text-amber-700 hover:text-amber-900 underline">Clear selection</button>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Unassigned Mails Panel ──────────────────────────────────────────────────
function UnassignedMailsPanel({
  employees,
  onClose,
  onAssigned,
}: {
  employees: Employee[];
  onClose: () => void;
  onAssigned: (delta: number) => void;
}) {
  const [mails, setMails] = useState<UnassignedMail[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [assignToId, setAssignToId] = useState<number | null>(null);
  const [assigning, setAssigning] = useState(false);

  useEffect(() => {
    gql(`query { comms_emails_t(where: { status_id: { _eq: ${MAIL_STATUS_UNASSIGNED_ID} }, junk: { _neq: true } }, order_by: { received_at: desc }) { id sender subject received_at has_attachments } }`)
      .then((d) => setMails(d?.comms_emails_t ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return !q ? mails : mails.filter((m) => m.subject.toLowerCase().includes(q) || m.sender.toLowerCase().includes(q));
  }, [mails, search]);

  const allSelected = filtered.length > 0 && filtered.every((m) => selected.has(m.id));
  function toggleAll() { allSelected ? setSelected(new Set()) : setSelected(new Set(filtered.map((m) => m.id))); }
  function toggleOne(id: number) { const s = new Set(selected); s.has(id) ? s.delete(id) : s.add(id); setSelected(s); }

  async function handleAssign() {
    if (!assignToId || selected.size === 0) return;
    setAssigning(true);
    try {
      const ids = Array.from(selected);
      await gql(
        `mutation BulkAssignMails($ids: [Int!]!, $empId: Int!) {
          update_comms_emails_t(where: { id: { _in: $ids } }, _set: { assigned_to: $empId, status_id: ${MAIL_STATUS_ASSIGNED_ID} }) { affected_rows }
        }`,
        { ids, empId: assignToId }
      );
      const count = ids.length;
      setMails((prev) => prev.filter((m) => !selected.has(m.id)));
      setSelected(new Set());
      onAssigned(count);
    } catch (e) { console.error(e); }
    finally { setAssigning(false); }
  }

  const fmtDate = (d: string) =>
    new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: true });

  return (
    <div className="bg-white rounded-2xl border border-sky-100 shadow-lg overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 bg-gradient-to-r from-sky-50 to-sky-100 border-b border-sky-100">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-sky-800">📧 Unassigned Mails</span>
          {!loading && <span className="bg-sky-200 text-sky-800 text-xs font-bold px-2 py-0.5 rounded-full">{filtered.length}</span>}
          {selected.size > 0 && <span className="bg-sky-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">{selected.size} selected</span>}
        </div>
        <div className="flex items-center gap-2">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search…" className="text-xs px-3 py-1.5 border border-sky-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-400 bg-white w-40 text-slate-800 placeholder:text-slate-400" />
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-lg font-semibold px-1" title="Close">✕</button>
        </div>
      </div>
      <div className="overflow-auto max-h-72">
        {loading ? (
          <div className="space-y-3 p-4">{[1, 2, 3].map((i) => <div key={i} className="h-3 bg-slate-100 rounded-full animate-pulse" />)}</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-8 text-slate-400 text-sm">No unassigned mails 🎉</div>
        ) : (
          <table className="w-full text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
                <th className="px-3 py-2 w-8"><input type="checkbox" checked={allSelected} onChange={toggleAll} className="rounded border-gray-300 text-sky-500 focus:ring-sky-400" /></th>
                <th className="px-3 py-2 text-left">#</th>
                <th className="px-3 py-2 text-left">From</th>
                <th className="px-3 py-2 text-left">Subject</th>
                <th className="px-3 py-2 text-left">Received</th>
                <th className="px-3 py-2 text-center">📎</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filtered.map((m) => (
                <tr key={m.id} className={`transition-colors ${selected.has(m.id) ? "bg-sky-50" : "hover:bg-sky-50/30"}`}>
                  <td className="px-3 py-2"><input type="checkbox" checked={selected.has(m.id)} onChange={() => toggleOne(m.id)} className="rounded border-gray-300 text-sky-500 focus:ring-sky-400" /></td>
                  <td className="px-3 py-2 text-slate-400 font-mono">{m.id}</td>
                  <td className="px-3 py-2 text-slate-700 font-medium max-w-[160px] truncate" title={m.sender}>{m.sender}</td>
                  <td className="px-3 py-2 text-slate-600 max-w-[240px] truncate" title={m.subject}>{m.subject}</td>
                  <td className="px-3 py-2 text-slate-400 whitespace-nowrap">{fmtDate(m.received_at)}</td>
                  <td className="px-3 py-2 text-center text-base">{m.has_attachments ? "📎" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {!loading && filtered.length > 0 && (
        <div className="px-5 py-3 border-t border-sky-100 bg-sky-50/50 flex items-center gap-3 flex-wrap">
          <span className="text-xs font-medium text-sky-800">{selected.size} mail{selected.size !== 1 ? "s" : ""} selected</span>
          <select
            value={assignToId ?? ""}
            onChange={(e) => setAssignToId(e.target.value ? Number(e.target.value) : null)}
            className="text-xs border border-sky-200 rounded-lg px-2 py-1.5 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-400 min-w-[170px]"
          >
            <option value="">— Assign to employee —</option>
            {employees.map((e) => <option key={e.employee_id} value={e.employee_id}>{e.first_name} {e.last_name}</option>)}
          </select>
          <button
            onClick={handleAssign}
            disabled={assigning || selected.size === 0 || !assignToId}
            className="px-4 py-1.5 bg-sky-600 text-white text-xs font-semibold rounded-lg hover:bg-sky-700 disabled:opacity-50 transition"
          >
            {assigning ? "Assigning…" : `Assign${selected.size > 0 ? ` (${selected.size})` : ""}`}
          </button>
          {selected.size > 0 && (
            <button onClick={() => setSelected(new Set())} className="text-xs text-sky-700 hover:text-sky-900 underline">Clear selection</button>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Unassigned Calls Panel ──────────────────────────────────────────────────
function UnassignedCallsPanel({
  employees,
  onClose,
  onAssigned,
}: {
  employees: Employee[];
  onClose: () => void;
  onAssigned: (delta: number) => void;
}) {
  const [calls, setCalls] = useState<UnassignedCall[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [assignToId, setAssignToId] = useState<number | null>(null);
  const [assigning, setAssigning] = useState(false);

  useEffect(() => {
    gql(`query { comms_call_logs_t(where: { assigned_to: { _is_null: true }, junk: { _neq: true } }, order_by: { time_stamp: desc }) { call_id ct_name frm_num to_num call_type time_stamp duration_sec } }`)
      .then((d) => setCalls(d?.comms_call_logs_t ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return !q
      ? calls
      : calls.filter(
          (c) =>
            (c.ct_name ?? "").toLowerCase().includes(q) ||
            (c.frm_num ?? "").toLowerCase().includes(q) ||
            (c.to_num ?? "").toLowerCase().includes(q) ||
            (c.call_type ?? "").toLowerCase().includes(q)
        );
  }, [calls, search]);

  const allSelected = filtered.length > 0 && filtered.every((c) => selected.has(c.call_id));
  function toggleAll() { allSelected ? setSelected(new Set()) : setSelected(new Set(filtered.map((c) => c.call_id))); }
  function toggleOne(id: number) { const s = new Set(selected); s.has(id) ? s.delete(id) : s.add(id); setSelected(s); }

  async function handleAssign() {
    if (!assignToId || selected.size === 0) return;
    setAssigning(true);
    try {
      const ids = Array.from(selected);
      await gql(
        `mutation BulkAssignCalls($ids: [Int!]!, $empId: Int!) {
          update_comms_call_logs_t(where: { call_id: { _in: $ids } }, _set: { assigned_to: $empId }) { affected_rows }
        }`,
        { ids, empId: assignToId }
      );
      const count = ids.length;
      setCalls((prev) => prev.filter((c) => !selected.has(c.call_id)));
      setSelected(new Set());
      onAssigned(count);
    } catch (e) { console.error(e); }
    finally { setAssigning(false); }
  }

  const fmtTs = (ts: string | null) => {
    if (!ts) return "—";
    return new Date(ts).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: true });
  };

  const fmtDur = (sec: number | null) => {
    if (!sec && sec !== 0) return "—";
    if (sec < 60) return `${sec}s`;
    return `${Math.floor(sec / 60)}m ${sec % 60}s`;
  };

  return (
    <div className="bg-white rounded-2xl border border-violet-100 shadow-lg overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 bg-gradient-to-r from-violet-50 to-violet-100 border-b border-violet-100">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-violet-800">📞 Unassigned Calls</span>
          {!loading && <span className="bg-violet-200 text-violet-800 text-xs font-bold px-2 py-0.5 rounded-full">{filtered.length}</span>}
          {selected.size > 0 && <span className="bg-violet-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">{selected.size} selected</span>}
        </div>
        <div className="flex items-center gap-2">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search…" className="text-xs px-3 py-1.5 border border-violet-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-400 bg-white w-40 text-slate-800 placeholder:text-slate-400" />
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-lg font-semibold px-1" title="Close">✕</button>
        </div>
      </div>
      <div className="overflow-auto max-h-72">
        {loading ? (
          <div className="space-y-3 p-4">{[1, 2, 3].map((i) => <div key={i} className="h-3 bg-slate-100 rounded-full animate-pulse" />)}</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-8 text-slate-400 text-sm">No unassigned calls 🎉</div>
        ) : (
          <table className="w-full text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
                <th className="px-3 py-2 w-8"><input type="checkbox" checked={allSelected} onChange={toggleAll} className="rounded border-gray-300 text-violet-500 focus:ring-violet-400" /></th>
                <th className="px-3 py-2 text-left">#</th>
                <th className="px-3 py-2 text-left">Contact</th>
                <th className="px-3 py-2 text-left">From</th>
                <th className="px-3 py-2 text-left">To</th>
                <th className="px-3 py-2 text-left">Type</th>
                <th className="px-3 py-2 text-left">Time</th>
                <th className="px-3 py-2 text-left">Duration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filtered.map((c) => (
                <tr key={c.call_id} className={`transition-colors ${selected.has(c.call_id) ? "bg-violet-50" : "hover:bg-violet-50/30"}`}>
                  <td className="px-3 py-2"><input type="checkbox" checked={selected.has(c.call_id)} onChange={() => toggleOne(c.call_id)} className="rounded border-gray-300 text-violet-500 focus:ring-violet-400" /></td>
                  <td className="px-3 py-2 text-slate-400 font-mono">{c.call_id}</td>
                  <td className="px-3 py-2 text-slate-700 font-medium max-w-[120px] truncate" title={c.ct_name ?? ""}>{c.ct_name ?? "—"}</td>
                  <td className="px-3 py-2 text-slate-500 whitespace-nowrap font-mono text-[10px]">{c.frm_num ?? "—"}</td>
                  <td className="px-3 py-2 text-slate-500 whitespace-nowrap font-mono text-[10px]">{c.to_num ?? "—"}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {c.call_type ? <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 font-medium text-[10px]">{c.call_type}</span> : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="px-3 py-2 text-slate-400 whitespace-nowrap">{fmtTs(c.time_stamp)}</td>
                  <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{fmtDur(c.duration_sec)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {!loading && filtered.length > 0 && (
        <div className="px-5 py-3 border-t border-violet-100 bg-violet-50/50 flex items-center gap-3 flex-wrap">
          <span className="text-xs font-medium text-violet-800">{selected.size} call{selected.size !== 1 ? "s" : ""} selected</span>
          <select
            value={assignToId ?? ""}
            onChange={(e) => setAssignToId(e.target.value ? Number(e.target.value) : null)}
            className="text-xs border border-violet-200 rounded-lg px-2 py-1.5 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-400 min-w-[170px]"
          >
            <option value="">— Assign to employee —</option>
            {employees.map((e) => <option key={e.employee_id} value={e.employee_id}>{e.first_name} {e.last_name}</option>)}
          </select>
          <button
            onClick={handleAssign}
            disabled={assigning || selected.size === 0 || !assignToId}
            className="px-4 py-1.5 bg-violet-600 text-white text-xs font-semibold rounded-lg hover:bg-violet-700 disabled:opacity-50 transition"
          >
            {assigning ? "Assigning…" : `Assign${selected.size > 0 ? ` (${selected.size})` : ""}`}
          </button>
          {selected.size > 0 && (
            <button onClick={() => setSelected(new Set())} className="text-xs text-violet-700 hover:text-violet-900 underline">Clear selection</button>
          )}
        </div>
      )}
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

// ─── Invoice Drill Panel ─────────────────────────────────────────────────────
interface InvClientRow {
  client_id: number;
  trade_name: string;
  total: number;
  unprocessed: number;
  level1Pending: number;
  level2Pending: number;
  approved: number;
}

function InvoiceDrillPanel({
  userId,
  platformWide,
  onClose,
}: {
  userId: number | null;
  platformWide: boolean;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<InvClientRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        // Fetch all invoices with client info and verification level
        const where = platformWide
          ? {}
          : { inv_up_doc_t: { created_by: { _eq: userId } } };
        const data = await gql(
          `query InvDrillData($where: inv_processing_invoice_t_bool_exp = {}) {
            inv_processing_invoice_t(where: $where) {
              invoice_id
              current_verification_level
              is_processed
              inv_up_doc_t { client_id client_t { trade_name legal_name } }
            }
          }`,
          { where }
        );
        const raw: any[] = data?.inv_processing_invoice_t ?? [];

        // Group by client
        const map = new Map<number, InvClientRow>();
        for (const inv of raw) {
          const doc = inv.inv_up_doc_t;
          if (!doc) continue;
          const cid: number = doc.client_id;
          const name: string = doc.client_t?.trade_name || doc.client_t?.legal_name || `Client ${cid}`;
          const lvl: number = inv.current_verification_level ?? 0;
          if (!map.has(cid)) {
            map.set(cid, { client_id: cid, trade_name: name, total: 0, unprocessed: 0, level1Pending: 0, level2Pending: 0, approved: 0 });
          }
          const row = map.get(cid)!;
          row.total += 1;
          if (lvl === 0) row.unprocessed += 1;
          else if (lvl === 1) row.level2Pending += 1;  // level 1 done → pending level 2
          else if (lvl >= 2) row.approved += 1;
        }
        // level1Pending = unprocessed (level 0 = not yet had 1st validation)
        // We differentiate: unprocessed = never touched, but actually level 0 means awaiting 1st validation
        // So: level1Pending = level 0 count (awaiting 1st validation)
        // Re-map: unprocessed = 0, level1Pending = same as unprocessed above
        const result: InvClientRow[] = Array.from(map.values()).map((r) => ({
          ...r,
          level1Pending: r.unprocessed,  // awaiting 1st validation
          unprocessed: 0,                // not used separately
        })).sort((a, b) => (b.level1Pending + b.level2Pending) - (a.level1Pending + a.level2Pending));

        setRows(result);
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [userId, platformWide]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return !q ? rows : rows.filter((r) => r.trade_name.toLowerCase().includes(q));
  }, [rows, search]);

  const totals = useMemo(() => ({
    total: filtered.reduce((s, r) => s + r.total, 0),
    level1: filtered.reduce((s, r) => s + r.level1Pending, 0),
    level2: filtered.reduce((s, r) => s + r.level2Pending, 0),
    approved: filtered.reduce((s, r) => s + r.approved, 0),
  }), [filtered]);

  return (
    <div className="bg-white rounded-2xl border border-amber-100 shadow-lg overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 bg-gradient-to-r from-amber-50 to-amber-100 border-b border-amber-100">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-amber-800">📄 Invoice Status — Clientwise</span>
          {!loading && (
            <span className="bg-amber-200 text-amber-800 text-xs font-bold px-2 py-0.5 rounded-full">{filtered.length} clients</span>
          )}
          {!platformWide && (
            <span className="bg-amber-100 text-amber-600 text-[10px] font-semibold px-2 py-0.5 rounded-full border border-amber-200">Your uploads</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search client…"
            className="text-xs px-3 py-1.5 border border-amber-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400 bg-white w-44 text-slate-800 placeholder:text-slate-400"
          />
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-lg font-semibold px-1" title="Close">✕</button>
        </div>
      </div>
      <div className="overflow-auto max-h-80">
        {loading ? (
          <div className="space-y-3 p-4">{[1, 2, 3, 4].map((i) => <div key={i} className="h-3 bg-slate-100 rounded-full animate-pulse" />)}</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-8 text-slate-400 text-sm">No invoice data found</div>
        ) : (
          <table className="w-full text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
                <th className="px-4 py-2 text-left">Client</th>
                <th className="px-4 py-2 text-right">Total</th>
                <th className="px-4 py-2 text-right text-amber-600">1st Validation Pending</th>
                <th className="px-4 py-2 text-right text-orange-600">2nd Validation Pending</th>
                <th className="px-4 py-2 text-right text-violet-600">Approved / Pending Filing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filtered.map((r) => (
                <tr key={r.client_id} className="hover:bg-amber-50/40 transition-colors">
                  <td className="px-4 py-2 font-medium text-slate-700 max-w-[200px] truncate" title={r.trade_name}>{r.trade_name}</td>
                  <td className="px-4 py-2 text-right text-slate-600 font-semibold">{r.total}</td>
                  <td className="px-4 py-2 text-right">
                    {r.level1Pending > 0
                      ? <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-bold text-[10px]">{r.level1Pending}</span>
                      : <span className="text-slate-300">—</span>}
                  </td>
                  <td className="px-4 py-2 text-right">
                    {r.level2Pending > 0
                      ? <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 font-bold text-[10px]">{r.level2Pending}</span>
                      : <span className="text-slate-300">—</span>}
                  </td>
                  <td className="px-4 py-2 text-right">
                    {r.approved > 0
                      ? <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 font-bold text-[10px]">{r.approved}</span>
                      : <span className="text-slate-300">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-amber-50 border-t-2 border-amber-200">
                <td className="px-4 py-2 text-xs font-bold text-slate-700 uppercase tracking-wide">Total</td>
                <td className="px-4 py-2 text-right text-xs font-bold text-slate-700">{totals.total}</td>
                <td className="px-4 py-2 text-right">
                  {totals.level1 > 0
                    ? <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-bold text-[10px]">{totals.level1}</span>
                    : <span className="text-slate-300">—</span>}
                </td>
                <td className="px-4 py-2 text-right">
                  {totals.level2 > 0
                    ? <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 font-bold text-[10px]">{totals.level2}</span>
                    : <span className="text-slate-300">—</span>}
                </td>
                <td className="px-4 py-2 text-right">
                  {totals.approved > 0
                    ? <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 font-bold text-[10px]">{totals.approved}</span>
                    : <span className="text-slate-300">—</span>}
                </td>
              </tr>
            </tfoot>
          </table>
        )}
      </div>
      <div className="px-5 py-2.5 border-t border-amber-100 bg-amber-50/50 flex justify-end">
        <a href="/gst/invoices" className="text-xs font-semibold text-amber-700 hover:text-amber-900 hover:underline">Open Invoices page ↗</a>
      </div>
    </div>
  );
}

// ─── Statement Drill Panel ────────────────────────────────────────────────────
interface StmtRow {
  doc_id: string;
  client_id: number;
  client_name: string;
  account_number: string;
  ins_short_name: string;
  stmt_frm: string | null;
  stmt_to: string | null;
}

interface StmtClientGroup {
  client_id: number;
  client_name: string;
  total: number;
  statements: StmtRow[];
}

function StatementDrillPanel({
  userId,
  platformWide,
  onClose,
}: {
  userId: number | null;
  platformWide: boolean;
  onClose: () => void;
}) {
  const [groups, setGroups] = useState<StmtClientGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [expandedClients, setExpandedClients] = useState<Set<number>>(new Set());

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const whereConditions: any = { document_typ_id: { _eq: DOC_TYPE_BANK_STMT_ID }, loaded_to_interface: { _eq: false } };
        if (!platformWide && userId) whereConditions.created_by = { _eq: userId };

        const data = await gql(
          `query StmtDrillData($where: file_file_upload_t_bool_exp = {}) {
            file_file_upload_t(where: $where, order_by: [{ client_id: asc }, { stmt_frm: asc }]) {
              doc_id client_id
              stmt_frm stmt_to
              client_t { legal_name trade_name }
              account_t { account_number fin_ins_t { ins_short_name } }
            }
          }`,
          { where: whereConditions }
        );
        const raw: any[] = data?.file_file_upload_t ?? [];

        const map = new Map<number, StmtClientGroup>();
        for (const r of raw) {
          const cid: number = r.client_id;
          const name: string = r.client_t?.trade_name || r.client_t?.legal_name || `Client ${cid}`;

          if (!map.has(cid)) {
            map.set(cid, { client_id: cid, client_name: name, total: 0, statements: [] });
          }
          const g = map.get(cid)!;
          g.total += 1;
          g.statements.push({
            doc_id: r.doc_id,
            client_id: cid,
            client_name: name,
            account_number: r.account_t?.account_number ?? "—",
            ins_short_name: r.account_t?.fin_ins_t?.ins_short_name ?? "—",
            stmt_frm: r.stmt_frm ?? null,
            stmt_to: r.stmt_to ?? null,
          });
        }
        const result = Array.from(map.values())
          .sort((a, b) => b.total - a.total);
        setGroups(result);
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [userId, platformWide]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return !q ? groups : groups.filter((g) => g.client_name.toLowerCase().includes(q));
  }, [groups, search]);

  const totals = useMemo(() => ({
    total: filtered.reduce((s, g) => s + g.total, 0),
  }), [filtered]);

  function toggleExpand(cid: number) {
    setExpandedClients((prev) => {
      const next = new Set(prev);
      next.has(cid) ? next.delete(cid) : next.add(cid);
      return next;
    });
  }

  const fmtDate = (d: string | null) =>
    d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "2-digit" }) : "—";

  return (
    <div className="bg-white rounded-2xl border border-sky-100 shadow-lg overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 bg-gradient-to-r from-sky-50 to-sky-100 border-b border-sky-100">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-sky-800">📥 Statements — Clientwise</span>
          {!loading && (
            <span className="bg-sky-200 text-sky-800 text-xs font-bold px-2 py-0.5 rounded-full">{filtered.length} clients</span>
          )}
          {!platformWide && (
            <span className="bg-sky-100 text-sky-600 text-[10px] font-semibold px-2 py-0.5 rounded-full border border-sky-200">Your uploads</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search client…"
            className="text-xs px-3 py-1.5 border border-sky-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-400 bg-white w-44 text-slate-800 placeholder:text-slate-400"
          />
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-lg font-semibold px-1" title="Close">✕</button>
        </div>
      </div>
      <div className="overflow-auto max-h-[480px]">
        {loading ? (
          <div className="space-y-3 p-4">{[1,2,3,4].map((i) => <div key={i} className="h-3 bg-slate-100 rounded-full animate-pulse" />)}</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-8 text-slate-400 text-sm">No statement data found</div>
        ) : (
          <table className="w-full text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
                <th className="px-4 py-2 text-left w-6" />
                <th className="px-4 py-2 text-left">Client</th>
                <th className="px-4 py-2 text-right">Stmts Not Yet Uploaded</th>
              </tr>
            </thead>
            <tbody>
              {filtered.flatMap((g) => {
                const expanded = expandedClients.has(g.client_id);
                const rows: React.ReactNode[] = [
                  <tr
                    key={g.client_id}
                    onClick={() => toggleExpand(g.client_id)}
                    className="hover:bg-sky-50/40 cursor-pointer transition-colors border-t border-slate-50"
                  >
                    <td className="px-4 py-2 text-slate-400 text-center">
                      <span className="text-[10px]">{expanded ? "▾" : "▸"}</span>
                    </td>
                    <td className="px-4 py-2 font-medium text-slate-700 max-w-[200px] truncate" title={g.client_name}>{g.client_name}</td>
                    <td className="px-4 py-2 text-right">
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-bold text-[10px]">{g.total}</span>
                    </td>
                  </tr>,
                ];
                if (expanded) {
                  g.statements.forEach(s => rows.push(
                    <tr key={s.doc_id} className="bg-sky-50/30 border-t border-sky-50">
                      <td className="px-4 py-1.5" />
                      <td className="px-4 py-1.5 pl-8 text-slate-500">
                        <span className="font-mono text-[10px] text-slate-400">{s.ins_short_name}</span>
                        {" · "}
                        <span className="text-[10px]">{s.account_number}</span>
                      </td>
                      <td className="px-4 py-1.5 text-right text-[10px] text-slate-500 whitespace-nowrap">
                        {fmtDate(s.stmt_frm)} – {fmtDate(s.stmt_to)}
                      </td>
                    </tr>
                  ));
                }
                return rows;
              })}
            </tbody>
            <tfoot>
              <tr className="bg-sky-50 border-t-2 border-sky-200">
                <td className="px-4 py-2" />
                <td className="px-4 py-2 text-xs font-bold text-slate-700 uppercase tracking-wide">Total</td>
                <td className="px-4 py-2 text-right">
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-bold text-[10px]">{totals.total}</span>
                </td>
              </tr>
            </tfoot>
          </table>
        )}
      </div>
      <div className="px-5 py-2.5 border-t border-sky-100 bg-sky-50/50 flex justify-end">
        <a href="/finance/stmt-import" className="text-xs font-semibold text-sky-700 hover:text-sky-900 hover:underline">Open Statements page ↗</a>
      </div>
    </div>
  );
}

// ─── StmtErrorDrillPanel ──────────────────────────────────────────────────────
interface ErrDocRow {
  doc_id: string;
  client_id: number;
  client_name: string;
  account_number: string;
  ins_short_name: string;
  stmt_frm: string;
  stmt_to: string;
  errorCount: number;
}
interface ErrClientGroup {
  client_id: number;
  client_name: string;
  docCount: number;
  totalErrors: number;
  docs: ErrDocRow[];
}

function StmtErrorDrillPanel({ userId, platformWide, onClose }: { userId: number | null; platformWide: boolean; onClose: () => void }) {
  const [groups, setGroups]   = useState<ErrClientGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]   = useState("");
  const [expandedClients, setExpandedClients] = useState<Set<number>>(new Set());

  useEffect(() => {
    (async () => {
      try {
        const where = platformWide
          ? { stmt_conversion_error_ts: { corrected_flag: { _eq: false }, deleted_flag: { _eq: false } }, loaded_to_interface: { _eq: true } }
          : { stmt_conversion_error_ts: { corrected_flag: { _eq: false }, deleted_flag: { _eq: false } }, loaded_to_interface: { _eq: true }, created_by: { _eq: userId } };

        const data = await gql(
          `query StmtErrorDrill($where: file_file_upload_t_bool_exp!) {
            file_file_upload_t(where: $where, order_by: { client_t: { legal_name: asc } }) {
              doc_id
              stmt_frm
              stmt_to
              client_t { client_id legal_name trade_name }
              account_t { account_number }
              fin_ins_t { ins_short_name }
              stmt_conversion_error_ts_aggregate(where: { corrected_flag: { _eq: false }, deleted_flag: { _eq: false } }) {
                aggregate { count }
              }
            }
          }`,
          { where }
        );

        const rows: ErrDocRow[] = (data?.file_file_upload_t ?? []).map((r: any) => ({
          doc_id:         r.doc_id,
          client_id:      r.client_t?.client_id ?? 0,
          client_name:    r.client_t?.trade_name || r.client_t?.legal_name || "Unknown",
          account_number: r.account_t?.account_number ?? "",
          ins_short_name: r.fin_ins_t?.ins_short_name ?? "",
          stmt_frm:       r.stmt_frm,
          stmt_to:        r.stmt_to,
          errorCount:     r.stmt_conversion_error_ts_aggregate?.aggregate?.count ?? 0,
        }));

        const map = new Map<number, ErrClientGroup>();
        for (const row of rows) {
          if (!map.has(row.client_id)) {
            map.set(row.client_id, { client_id: row.client_id, client_name: row.client_name, docCount: 0, totalErrors: 0, docs: [] });
          }
          const g = map.get(row.client_id)!;
          g.docCount++;
          g.totalErrors += row.errorCount;
          g.docs.push(row);
        }
        setGroups([...map.values()].sort((a, b) => b.totalErrors - a.totalErrors));
      } finally {
        setLoading(false);
      }
    })();
  }, [userId, platformWide]);

  const filtered = groups.filter(g =>
    !search || g.client_name.toLowerCase().includes(search.toLowerCase())
  );
  const totDocs   = filtered.reduce((s, g) => s + g.docCount, 0);
  const totErrors = filtered.reduce((s, g) => s + g.totalErrors, 0);

  const fmtPeriod = (frm: string, to: string) => {
    const f = (d: string) => { const dt = new Date(d); return dt.toLocaleDateString("en-IN", { month: "short", year: "2-digit" }); };
    return `${f(frm)} – ${f(to)}`;
  };

  const toggleClient = (id: number) =>
    setExpandedClients(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });

  return (
    <div className="rounded-2xl border border-rose-200 bg-white shadow-sm overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 bg-rose-50 border-b border-rose-100">
        <div className="flex items-center gap-2">
          <span className="text-lg">⚠️</span>
          <span className="font-semibold text-rose-800 text-sm">
            {platformWide ? "Stmt Conversion Errors — Clientwise" : "Your Stmt Conversion Errors — Clientwise"}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <input
            type="text" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search client…"
            className="text-xs border border-rose-200 rounded-lg px-2.5 py-1 focus:outline-none focus:ring-1 focus:ring-rose-300 w-40"
          />
          <button onClick={onClose} className="text-rose-400 hover:text-rose-700 text-lg leading-none">✕</button>
        </div>
      </div>

      <div className="overflow-auto max-h-[480px]">
        {loading ? (
          <div className="flex items-center justify-center py-10 text-slate-400 text-sm">Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="flex items-center justify-center py-10 text-slate-400 text-sm">No pending stmt errors</div>
        ) : (
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-rose-50 text-rose-700 z-10">
              <tr>
                <th className="w-6 px-2 py-2"></th>
                <th className="text-left px-3 py-2">Client</th>
                <th className="text-center px-3 py-2">Documents</th>
                <th className="text-center px-3 py-2">Pending Errors</th>
              </tr>
            </thead>
            <tbody>
              {filtered.flatMap(g => {
                const expanded = expandedClients.has(g.client_id);
                const rows = [
                  <tr
                    key={g.client_id}
                    onClick={() => toggleClient(g.client_id)}
                    className="border-t border-slate-100 hover:bg-rose-50/50 cursor-pointer transition-colors"
                  >
                    <td className="px-2 py-2 text-rose-400 text-center select-none">{expanded ? "▾" : "▸"}</td>
                    <td className="px-3 py-2 font-medium text-slate-800">{g.client_name}</td>
                    <td className="px-3 py-2 text-center">
                      <span className="inline-block px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">{g.docCount}</span>
                    </td>
                    <td className="px-3 py-2 text-center">
                      <span className={`inline-block px-2 py-0.5 rounded-full font-semibold ${g.totalErrors > 0 ? "bg-rose-100 text-rose-700" : "bg-emerald-50 text-emerald-600"}`}>{g.totalErrors}</span>
                    </td>
                  </tr>,
                ];
                if (expanded) {
                  g.docs.forEach(d => rows.push(
                    <tr key={d.doc_id} className="bg-rose-50/30 border-t border-rose-50">
                      <td className="px-2 py-1.5"></td>
                      <td className="px-3 py-1.5 text-slate-500 pl-6">
                        <span className="text-slate-400">{d.ins_short_name} · {d.account_number}</span>
                        <span className="mx-1.5 text-slate-300">|</span>
                        <span>{fmtPeriod(d.stmt_frm, d.stmt_to)}</span>
                      </td>
                      <td className="px-3 py-1.5 text-center text-slate-400">—</td>
                      <td className="px-3 py-1.5 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded-full font-semibold ${d.errorCount > 0 ? "bg-rose-100 text-rose-700" : "bg-emerald-50 text-emerald-600"}`}>{d.errorCount}</span>
                      </td>
                    </tr>
                  ));
                }
                return rows;
              })}
            </tbody>
            <tfoot className="sticky bottom-0 bg-rose-50 border-t-2 border-rose-200">
              <tr>
                <td className="px-2 py-2"></td>
                <td className="px-3 py-2 font-semibold text-rose-800 text-xs">Total</td>
                <td className="px-3 py-2 text-center">
                  <span className="inline-block px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">{totDocs}</span>
                </td>
                <td className="px-3 py-2 text-center">
                  <span className={`inline-block px-2 py-0.5 rounded-full font-semibold ${totErrors > 0 ? "bg-rose-100 text-rose-700" : "bg-emerald-50 text-emerald-600"}`}>{totErrors}</span>
                </td>
              </tr>
            </tfoot>
          </table>
        )}
      </div>
      <div className="px-5 py-2.5 border-t border-rose-100 bg-rose-50/50 flex justify-end">
        <a href="/finance/stmt-errors" className="text-xs font-semibold text-rose-700 hover:text-rose-900 hover:underline">Open Stmt Errors page ↗</a>
      </div>
    </div>
  );
}

// ─── StmtVerificationDrillPanel ───────────────────────────────────────────────
interface VerifDocRow {
  doc_id: string;
  client_id: number;
  client_name: string;
  account_number: string;
  ins_short_name: string;
  stmt_frm: string;
  stmt_to: string;
}
interface VerifClientGroup {
  client_id: number;
  client_name: string;
  total: number;
  docs: VerifDocRow[];
}

function StmtVerificationDrillPanel({ userId, platformWide, onClose }: { userId: number | null; platformWide: boolean; onClose: () => void }) {
  const [groups, setGroups]   = useState<VerifClientGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]   = useState("");
  const [expandedClients, setExpandedClients] = useState<Set<number>>(new Set());

  useEffect(() => {
    (async () => {
      try {
        const where = platformWide
          ? { interface_processed: { _eq: false }, loaded_to_interface: { _eq: true }, document_typ_id: { _eq: DOC_TYPE_BANK_STMT_ID } }
          : { interface_processed: { _eq: false }, loaded_to_interface: { _eq: true }, document_typ_id: { _eq: DOC_TYPE_BANK_STMT_ID }, created_by: { _eq: userId } };

        const data = await gql(
          `query StmtVerifDrill($where: file_file_upload_t_bool_exp!) {
            file_file_upload_t(where: $where, order_by: { client_t: { legal_name: asc } }) {
              doc_id
              stmt_frm
              stmt_to
              client_t { client_id legal_name trade_name }
              account_t { account_number }
              fin_ins_t { ins_short_name }
            }
          }`,
          { where }
        );

        const rows: VerifDocRow[] = (data?.file_file_upload_t ?? []).map((r: any) => ({
          doc_id:         r.doc_id,
          client_id:      r.client_t?.client_id ?? 0,
          client_name:    r.client_t?.trade_name || r.client_t?.legal_name || "Unknown",
          account_number: r.account_t?.account_number ?? "",
          ins_short_name: r.fin_ins_t?.ins_short_name ?? "",
          stmt_frm:       r.stmt_frm,
          stmt_to:        r.stmt_to,
        }));

        const map = new Map<number, VerifClientGroup>();
        for (const row of rows) {
          if (!map.has(row.client_id)) {
            map.set(row.client_id, { client_id: row.client_id, client_name: row.client_name, total: 0, docs: [] });
          }
          const g = map.get(row.client_id)!;
          g.total++;
          g.docs.push(row);
        }
        setGroups([...map.values()].sort((a, b) => b.total - a.total));
      } finally {
        setLoading(false);
      }
    })();
  }, [userId, platformWide]);

  const filtered = groups.filter(g =>
    !search || g.client_name.toLowerCase().includes(search.toLowerCase())
  );
  const totTotal = filtered.reduce((s, g) => s + g.total, 0);

  const fmtPeriod = (frm: string, to: string) => {
    const f = (d: string) => new Date(d).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
    return `${f(frm)} – ${f(to)}`;
  };

  const toggleClient = (id: number) =>
    setExpandedClients(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });

  return (
    <div className="rounded-2xl border border-orange-200 bg-white shadow-sm overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 bg-orange-50 border-b border-orange-100">
        <div className="flex items-center gap-2">
          <span className="text-lg">🔍</span>
          <span className="font-semibold text-orange-800 text-sm">
            {platformWide ? "Stmt Verification Pending — Clientwise" : "Your Stmt Verification Pending — Clientwise"}
          </span>
          <span className="text-[10px] text-orange-500 ml-1">(loaded to interface, awaiting review)</span>
        </div>
        <div className="flex items-center gap-3">
          <input
            type="text" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search client…"
            className="text-xs border border-orange-200 rounded-lg px-2.5 py-1 focus:outline-none focus:ring-1 focus:ring-orange-300 w-40"
          />
          <button onClick={onClose} className="text-orange-400 hover:text-orange-700 text-lg leading-none">✕</button>
        </div>
      </div>

      <div className="overflow-auto max-h-[480px]">
        {loading ? (
          <div className="flex items-center justify-center py-10 text-slate-400 text-sm">Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="flex items-center justify-center py-10 text-slate-400 text-sm">No statements pending verification</div>
        ) : (
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-orange-50 text-orange-700 z-10">
              <tr>
                <th className="w-6 px-2 py-2"></th>
                <th className="text-left px-3 py-2">Client</th>
                <th className="text-center px-3 py-2">Stmts Pending Review</th>
              </tr>
            </thead>
            <tbody>
              {filtered.flatMap(g => {
                const expanded = expandedClients.has(g.client_id);
                const rows: React.ReactNode[] = [
                  <tr
                    key={g.client_id}
                    onClick={() => toggleClient(g.client_id)}
                    className="border-t border-slate-100 hover:bg-orange-50/50 cursor-pointer transition-colors"
                  >
                    <td className="px-2 py-2 text-orange-400 text-center select-none">{expanded ? "▾" : "▸"}</td>
                    <td className="px-3 py-2 font-medium text-slate-800">{g.client_name}</td>
                    <td className="px-3 py-2 text-center">
                      <span className="inline-block px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 font-semibold">{g.total}</span>
                    </td>
                  </tr>,
                ];
                if (expanded) {
                  g.docs.forEach(d => rows.push(
                    <tr key={d.doc_id} className="bg-orange-50/30 border-t border-orange-50">
                      <td className="px-2 py-1.5"></td>
                      <td className="px-3 py-1.5 text-slate-500 pl-6" colSpan={2}>
                        <span className="text-slate-400">{d.ins_short_name} · {d.account_number}</span>
                        <span className="mx-1.5 text-slate-300">|</span>
                        <span>{fmtPeriod(d.stmt_frm, d.stmt_to)}</span>
                        <span className="ml-2 inline-block px-1.5 py-0.5 rounded-full bg-orange-100 text-orange-700 text-[10px] font-semibold">Pending Review</span>
                      </td>
                    </tr>
                  ));
                }
                return rows;
              })}
            </tbody>
            <tfoot className="sticky bottom-0 bg-orange-50 border-t-2 border-orange-200">
              <tr>
                <td className="px-2 py-2"></td>
                <td className="px-3 py-2 font-semibold text-orange-800 text-xs">Total</td>
                <td className="px-3 py-2 text-center">
                  <span className="inline-block px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 font-semibold">{totTotal}</span>
                </td>
              </tr>
            </tfoot>
          </table>
        )}
      </div>
      <div className="px-5 py-2.5 border-t border-orange-100 bg-orange-50/50 flex justify-end">
        <a href="/finance/stmt-import" className="text-xs font-semibold text-orange-700 hover:text-orange-900 hover:underline">Open Statements page ↗</a>
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function AdminDashboardPage() {
  const { data: session, status } = useSession();
  const { data: lovData } = useLOV(["Task Status", "Services"]);

  // ── Current user identity ──
  const userId = (session?.user as any)?.userId as number | null;
  const isAdmin = useMemo(
    () => (session?.user?.permissions ?? []).some(
      (p) => p.form_route === "/admin/dashboard" && p.perm_level === "admin"
    ),
    [session]
  );

  // ── View mode: admins can toggle between "admin" and "personal" ──
  const [viewMode, setViewMode] = useState<"admin" | "personal">("personal");
  // Non-admins are locked to personal view once session resolves
  useEffect(() => {
    if (status === "authenticated" && !isAdmin) setViewMode("personal");
  }, [status, isAdmin]);

  // ── Aggregate state ──
  const [statsLoading, setStatsLoading] = useState(false);
  const [chartsLoading, setChartsLoading] = useState(false);

  const [activeEmployees, setActiveEmployees] = useState(0);
  const [activeClients, setActiveClients] = useState(0);
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const [totalMails, setTotalMails] = useState(0);
  const [totalCalls, setTotalCalls] = useState(0);
  const [unassignedMailCount, setUnassignedMailCount] = useState(0);
  const [unassignedCallCount, setUnassignedCallCount] = useState(0);
  const [pendingApplicants, setPendingApplicants] = useState<PendingApplicant[]>([]);
  const [activeClientList, setActiveClientList] = useState<Client[]>([]);

  // ── Chart state ──
  const [openTasks, setOpenTasks] = useState<OpenTask[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);

  // ── Personal dashboard state ──
  const [myTasks, setMyTasks] = useState<OpenTask[]>([]);
  const [myTasksLoading, setMyTasksLoading] = useState(false);

  // ── Processing stats (invoices + bank statements) ──
  const [processingLoading, setProcessingLoading] = useState(false);
  const [pendingInvoices, setPendingInvoices] = useState(0);
  const [pendingStmtErrors, setPendingStmtErrors] = useState(0);
  const [unprocessedStatements, setUnprocessedStatements] = useState(0);
  const [invDoneToday, setInvDoneToday] = useState(0);
  const [stmtDoneToday, setStmtDoneToday] = useState(0);
  const [pendingVerification, setPendingVerification] = useState(0);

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
          unassigned_mails: comms_emails_t_aggregate(where: { status_id: { _eq: ${MAIL_STATUS_UNASSIGNED_ID} }, junk: { _neq: true } }) { aggregate { count } }
          unassigned_calls: comms_call_logs_t_aggregate(where: { assigned_to: { _is_null: true }, junk: { _neq: true } }) { aggregate { count } }
        }
      `);
      setTotalMails(data?.comms_emails_t_aggregate?.aggregate?.count ?? 0);
      setTotalCalls(data?.comms_call_logs_t_aggregate?.aggregate?.count ?? 0);
      setUnassignedMailCount(data?.unassigned_mails?.aggregate?.count ?? 0);
      setUnassignedCallCount(data?.unassigned_calls?.aggregate?.count ?? 0);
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

  // ── Fetch tasks assigned to the current user (personal view) ──
  const fetchMyTasks = useCallback(async () => {
    if (status !== "authenticated" || !userId) return;
    setMyTasksLoading(true);
    try {
      const data = await gql(
        `query MyDashTasks($uid: Int!) {
          task_task_t(
            where: { assigned_to_id: { _eq: $uid }, lovTByStatusId: { addl_value1: { _neq: "Closed" } } }
            order_by: { task_id: desc }
          ) {
            task_id subject status_id service_id assigned_to_id target_date creation_date
            client_t { legal_name trade_name }
          }
        }`,
        { uid: userId }
      );
      setMyTasks(data?.task_task_t ?? []);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg !== "Unauthorised") console.error("My tasks fetch error:", e);
    } finally {
      setMyTasksLoading(false);
    }
  }, [status, userId]);

  useEffect(() => { fetchMyTasks(); }, [fetchMyTasks]);

  // ── Fetch invoice + bank statement processing stats ──
  const fetchProcessingStats = useCallback(async () => {
    if (status !== "authenticated" || !userId) return;
    setProcessingLoading(true);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const todayISO = today.toISOString();

    // Admin View shows platform-wide; My View (for all roles) shows only the user's own work
    const platformWide = isAdmin && viewMode === "admin";

    const pendingInvWhere = platformWide
      ? { is_first_processed: { _neq: true } }
      : { is_first_processed: { _neq: true }, inv_up_doc_t: { created_by: { _eq: userId } } };

    // Count docs that have at least one uncorrected/undeleted error — same filter as StmtErrorDrillPanel
    const pendingStmtErrorWhere = platformWide
      ? { stmt_conversion_error_ts: { corrected_flag: { _eq: false }, deleted_flag: { _eq: false } }, loaded_to_interface: { _eq: true }, document_typ_id: { _eq: DOC_TYPE_BANK_STMT_ID } }
      : { stmt_conversion_error_ts: { corrected_flag: { _eq: false }, deleted_flag: { _eq: false } }, loaded_to_interface: { _eq: true }, document_typ_id: { _eq: DOC_TYPE_BANK_STMT_ID }, created_by: { _eq: userId } };

    // Count docs not yet loaded to interface — same filter as StatementDrillPanel
    const unprocessedStmtWhere = platformWide
      ? { loaded_to_interface: { _eq: false }, document_typ_id: { _eq: DOC_TYPE_BANK_STMT_ID } }
      : { loaded_to_interface: { _eq: false }, document_typ_id: { _eq: DOC_TYPE_BANK_STMT_ID }, created_by: { _eq: userId } };

    const pendingVerifWhere = platformWide
      ? { interface_processed: { _eq: false }, loaded_to_interface: { _eq: true }, document_typ_id: { _eq: DOC_TYPE_BANK_STMT_ID } }
      : { interface_processed: { _eq: false }, loaded_to_interface: { _eq: true }, document_typ_id: { _eq: DOC_TYPE_BANK_STMT_ID }, created_by: { _eq: userId } };

    try {
      const data = await gql(
        `query ProcessingStats(
          $userId: Int!
          $today: timestamp!
          $pendingInvWhere: inv_processing_invoice_t_bool_exp!
          $pendingStmtErrorWhere: file_file_upload_t_bool_exp!
          $unprocessedStmtWhere: file_file_upload_t_bool_exp!
          $pendingVerifWhere: file_file_upload_t_bool_exp!
        ) {
          pendingInv:      inv_processing_invoice_t_aggregate(where: $pendingInvWhere) { aggregate { count } }
          pendingStmt:     file_file_upload_t_aggregate(where: $pendingStmtErrorWhere) { aggregate { count } }
          unprocessedStmt: file_file_upload_t_aggregate(where: $unprocessedStmtWhere) { aggregate { count } }
          pendingVerif:    file_file_upload_t_aggregate(where: $pendingVerifWhere) { aggregate { count } }
          invDoneToday:    inv_processing_invoice_t_aggregate(where: {
                             is_first_processed: { _eq: true }
                             is_first_process_by: { _eq: $userId }
                             updated_at: { _gte: $today }
                           }) { aggregate { count } }
          stmtDoneToday:   fins_stmt_conversion_error_t_aggregate(where: {
                             corrected_flag: { _eq: true }
                             updated_by: { _eq: $userId }
                             updated_at: { _gte: $today }
                           }) { aggregate { count } }
        }`,
        { userId, today: todayISO, pendingInvWhere, pendingStmtErrorWhere, unprocessedStmtWhere, pendingVerifWhere }
      );
      setPendingInvoices(data?.pendingInv?.aggregate?.count ?? 0);
      setPendingStmtErrors(data?.pendingStmt?.aggregate?.count ?? 0);
      setUnprocessedStatements(data?.unprocessedStmt?.aggregate?.count ?? 0);
      setPendingVerification(data?.pendingVerif?.aggregate?.count ?? 0);
      setInvDoneToday(data?.invDoneToday?.aggregate?.count ?? 0);
      setStmtDoneToday(data?.stmtDoneToday?.aggregate?.count ?? 0);
    } catch {
      // silently ignore if user lacks access to these tables
    } finally {
      setProcessingLoading(false);
    }
  }, [status, userId, isAdmin, viewMode]);

  useEffect(() => { fetchProcessingStats(); }, [fetchProcessingStats]);

  const handleRefreshAll = useCallback(() => {
    setDrillSource(null);
    setDrillLabel(null);
    setDrillZone(null);
    fetchStats();
    fetchChartData();
    fetchClients();
    fetchCommsCounts();
    fetchMyTasks();
    fetchProcessingStats();
  }, [fetchStats, fetchChartData, fetchClients, fetchCommsCounts, fetchMyTasks, fetchProcessingStats]);

  // ── Drilldown state ──
  const [drillSource, setDrillSource] = useState<
    "status" | "service" | "workload" | "all-tasks" | "unassigned" | "overdue" | "new-tasks" | "employees" | "clients" | "unassigned-mails" | "unassigned-calls" | "my-tasks" | "my-overdue" | "invoices" | "statements" | "stmt-errors" | "stmt-verification" | null
  >(null);
  const [drillLabel, setDrillLabel] = useState<string | null>(null);
  const [drillZone, setDrillZone] = useState<"kpi" | "comms" | "charts" | "processing" | null>(null);
  const drillRef = useRef<HTMLDivElement>(null);

  const handleDrill = useCallback(
    (source: "status" | "service" | "workload" | "all-tasks" | "unassigned" | "overdue" | "new-tasks" | "employees" | "clients" | "unassigned-mails" | "unassigned-calls" | "my-tasks" | "my-overdue" | "invoices" | "statements" | "stmt-errors" | "stmt-verification", label: string, zoneOverride?: "kpi" | "comms" | "charts" | "processing") => {
      if (drillSource === source && drillLabel === label) {
        setDrillSource(null);
        setDrillLabel(null);
        setDrillZone(null);
        return;
      }
      const zone: "kpi" | "comms" | "charts" | "processing" = zoneOverride ??
        (source === "unassigned-mails" || source === "unassigned-calls" ? "comms"
        : source === "invoices" || source === "statements" || source === "stmt-errors" || source === "stmt-verification" ? "processing"
        : source === "status" || source === "service" || source === "workload" || source === "my-tasks" ? "charts"
        : "kpi");
      setDrillSource(source);
      setDrillLabel(label);
      setDrillZone(zone);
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
    if (drillSource === "my-tasks") return myTasks;
    if (drillSource === "my-overdue") return myTasks.filter((t) => isOverdue(t.target_date));
    return [];
  }, [drillSource, drillLabel, openTasks, myTasks, statusMap, serviceMap, employees, thisWeekISO]);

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
    if (drillSource === "unassigned-mails") return "Unassigned Mails";
    if (drillSource === "unassigned-calls") return "Unassigned Calls";
    if (drillSource === "my-tasks") return "My Open Tasks";
    if (drillSource === "my-overdue") return "My Overdue Tasks";
    return "";
  }, [drillSource, drillLabel]);

  // ── Personal view computed ──
  const myEmployeeId = useMemo(
    () => employees.find((e) => e.user_ts.some((u) => u.user_id === userId))?.employee_id ?? null,
    [employees, userId]
  );
  const myOverdueCount = useMemo(
    () => myTasks.filter((t) => isOverdue(t.target_date)).length,
    [myTasks]
  );
  const myStatusDist = useMemo(() => {
    const m = new Map<string, number>();
    myTasks.forEach((t) => {
      const label = statusMap.get(t.status_id ?? 0)?.label ?? "Unknown";
      m.set(label, (m.get(label) ?? 0) + 1);
    });
    return [...m.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);
  }, [myTasks, statusMap]);
  const myServiceDist = useMemo(() => {
    const m = new Map<string, number>();
    myTasks.forEach((t) => {
      const label = serviceMap.get(t.service_id ?? 0) ?? "Other";
      m.set(label, (m.get(label) ?? 0) + 1);
    });
    return [...m.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [myTasks, serviceMap]);

  const isLoading = statsLoading || chartsLoading;
  const maxStatus   = Math.max(...statusDist.map((s) => s.count), 1);
  const maxService  = Math.max(...serviceDist.map((s) => s.count), 1);
  const maxWorkload = Math.max(...employeeWorkload.map((e) => e.count), 1);

  const statusColors  = ["bg-indigo-500", "bg-violet-500", "bg-amber-500", "bg-emerald-500", "bg-rose-500", "bg-cyan-500", "bg-orange-500"];
  const serviceColors = ["bg-sky-500",    "bg-teal-500",   "bg-indigo-400","bg-violet-400",  "bg-amber-400", "bg-emerald-400","bg-rose-400", "bg-cyan-400"];

  return (
    <div className="flex flex-col min-h-screen bg-slate-50">
      <PageHeader category="Admin" title="Admin Dashboard" sticky />

      <div className="px-6 py-6 space-y-6 w-full">

        {/* ── Page title ── */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-800">
              {viewMode === "personal" ? "My Dashboard" : "Admin Dashboard"}
            </h1>
            <p className="text-sm text-slate-400 mt-0.5">
              {viewMode === "personal"
                ? "Your tasks, workload and unassigned items"
                : "Platform-wide overview — employees, clients, tasks & communications"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isAdmin && (
              <div className="flex items-center rounded-xl border border-slate-200 overflow-hidden text-xs font-semibold">
                <button
                  onClick={() => { setViewMode("admin"); setDrillSource(null); setDrillLabel(null); }}
                  className={`px-3 py-1.5 transition ${viewMode === "admin" ? "bg-indigo-600 text-white" : "bg-white text-slate-500 hover:bg-slate-50"}`}
                >
                  Admin View
                </button>
                <button
                  onClick={() => { setViewMode("personal"); setDrillSource(null); setDrillLabel(null); }}
                  className={`px-3 py-1.5 transition ${viewMode === "personal" ? "bg-indigo-600 text-white" : "bg-white text-slate-500 hover:bg-slate-50"}`}
                >
                  My View
                </button>
              </div>
            )}
            <button
              onClick={handleRefreshAll}
              disabled={isLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-600 border border-indigo-200 rounded-xl hover:bg-indigo-50 disabled:opacity-50 transition"
            >
              <span className={isLoading ? "animate-spin inline-block" : ""}>↻</span> Refresh
            </button>
          </div>
        </div>

        {/* ══ ADMIN VIEW ══════════════════════════════════════════════════ */}
        {viewMode === "admin" && (<>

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

        {/* ── Drilldown — KPI zone (admin) ── */}
        {drillZone === "kpi" && drillSource && drillLabel && (
          <div ref={drillRef}>
            {drillSource === "clients" ? (
              <ClientDrillPanel
                clients={activeClientList}
                thisMonthISO={thisMonthISO}
                onClose={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); }}
              />
            ) : drillSource === "employees" ? (
              <EmployeeDrillPanel
                employees={employees}
                employeeWorkload={employeeWorkload}
                onClose={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); }}
              />
            ) : drillSource === "unassigned" ? (
              <UnassignedTasksPanel
                tasks={drillTasks}
                employees={employees}
                onClose={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); }}
                onAssigned={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); fetchChartData(); fetchCommsCounts(); }}
                serviceMap={serviceMap}
              />
            ) : (
              <AdminDrillTable
                tasks={drillTasks}
                title={drillTitle}
                onClose={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); }}
                statusMap={statusMap}
                serviceMap={serviceMap}
                userEmpMap={userEmpMap}
              />
            )}
          </div>
        )}

        {/* ── Unassigned Communications Overview ── */}
        {(unassignedMailCount > 0 || unassignedCallCount > 0) && (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
            <div className="flex items-center gap-2 px-5 py-3.5 border-b border-slate-100">
              <span className="text-base">📬</span>
              <h3 className="text-sm font-bold text-slate-800">Unassigned Communications</h3>
              <span className="text-[10px] text-slate-400 ml-1">Select items below and assign to a team member in one go</span>
            </div>
            <div className="px-5 py-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                onClick={() => handleDrill("unassigned-mails", "Unassigned Mails")}
                className={`flex items-center justify-between p-4 rounded-xl border transition ${
                  drillSource === "unassigned-mails"
                    ? "bg-sky-50 border-sky-300 ring-1 ring-sky-200"
                    : "bg-slate-50 border-slate-200 hover:border-sky-200 hover:bg-sky-50/40"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="text-2xl">📧</span>
                  <div className="text-left">
                    <p className="text-sm font-semibold text-slate-700">Unassigned Mails</p>
                    <p className="text-[10px] text-slate-400">Click to view &amp; bulk assign</p>
                  </div>
                </div>
                <span className="text-2xl font-extrabold text-sky-600">{unassignedMailCount}</span>
              </button>
              <button
                onClick={() => handleDrill("unassigned-calls", "Unassigned Calls")}
                className={`flex items-center justify-between p-4 rounded-xl border transition ${
                  drillSource === "unassigned-calls"
                    ? "bg-violet-50 border-violet-300 ring-1 ring-violet-200"
                    : "bg-slate-50 border-slate-200 hover:border-violet-200 hover:bg-violet-50/40"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="text-2xl">📞</span>
                  <div className="text-left">
                    <p className="text-sm font-semibold text-slate-700">Unassigned Calls</p>
                    <p className="text-[10px] text-slate-400">Click to view &amp; bulk assign</p>
                  </div>
                </div>
                <span className="text-2xl font-extrabold text-violet-600">{unassignedCallCount}</span>
              </button>
            </div>
          </div>
        )}

        {/* ── Drilldown — Comms zone (admin) ── */}
        {drillZone === "comms" && drillSource && drillLabel && (
          <div ref={drillRef}>
            {drillSource === "unassigned-mails" ? (
              <UnassignedMailsPanel
                employees={employees}
                onClose={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); }}
                onAssigned={(delta) => { setUnassignedMailCount((c) => Math.max(0, c - delta)); }}
              />
            ) : (
              <UnassignedCallsPanel
                employees={employees}
                onClose={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); }}
                onAssigned={(delta) => { setUnassignedCallCount((c) => Math.max(0, c - delta)); }}
              />
            )}
          </div>
        )}

        {/* ── Processing Overview ── */}
        <SectionCard
          title="Processing Overview"
          icon="⚙️"
          action={
            processingLoading
              ? <span className="text-[10px] text-slate-400 animate-pulse">loading…</span>
              : <span className="text-[10px] font-medium text-indigo-400">Platform-wide</span>
          }
        >
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">

            {/* Invoices — admin view */}
            <button
              onClick={() => handleDrill("invoices", "Invoice Status")}
              className={`group flex items-center gap-4 p-4 rounded-xl border transition hover:shadow-sm text-left w-full
                 bg-slate-50 hover:bg-amber-50 hover:border-amber-200 border-slate-200
                 ${drillSource === "invoices" ? "border-amber-400 ring-2 ring-amber-200 bg-amber-50" : ""}` }>
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-2xl shrink-0 ${pendingInvoices > 0 ? "bg-amber-100" : "bg-slate-100"}`}>
                📄
              </div>
              <div className="min-w-0">
                {processingLoading ? (
                  <div className="h-6 w-12 bg-slate-100 rounded animate-pulse mb-1" />
                ) : (
                  <p className={`text-2xl font-extrabold leading-none ${pendingInvoices > 0 ? "text-amber-700" : "text-emerald-600"}`}>
                    {pendingInvoices}
                    {invDoneToday > 0 && (
                      <span className="ml-1.5 text-xs font-semibold text-emerald-600 align-bottom">(+{invDoneToday} by you today)</span>
                    )}
                  </p>
                )}
                <p className="text-xs font-medium text-slate-500 mt-0.5">Invoices Pending</p>
                <p className="text-[10px] text-amber-500 font-semibold mt-1">{drillSource === "invoices" ? "Showing breakdown ↓" : "Click for clientwise ↓"}</p>
              </div>
            </button>

            {/* Bank Statement Errors — admin view */}
            <button
              onClick={() => handleDrill("stmt-errors", "Stmt Errors")}
              className={`group flex items-center gap-4 p-4 rounded-xl border transition hover:shadow-sm text-left w-full
                 bg-slate-50 hover:bg-rose-50 hover:border-rose-200 border-slate-200
                 ${drillSource === "stmt-errors" ? "border-rose-400 ring-2 ring-rose-200 bg-rose-50" : ""}`}>
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-2xl shrink-0 ${pendingStmtErrors > 0 ? "bg-rose-100" : "bg-slate-100"}`}>
                ⚠️
              </div>
              <div className="min-w-0">
                {processingLoading ? (
                  <div className="h-6 w-12 bg-slate-100 rounded animate-pulse mb-1" />
                ) : (
                  <p className={`text-2xl font-extrabold leading-none ${pendingStmtErrors > 0 ? "text-rose-700" : "text-emerald-600"}`}>
                    {pendingStmtErrors}
                    {stmtDoneToday > 0 && (
                      <span className="ml-1.5 text-xs font-semibold text-emerald-600 align-bottom">(+{stmtDoneToday} by you today)</span>
                    )}
                  </p>
                )}
                <p className="text-xs font-medium text-slate-500 mt-0.5">Stmt Errors Pending</p>
                <p className="text-[10px] text-rose-500 font-semibold mt-1">{drillSource === "stmt-errors" ? "Showing breakdown ↓" : "Click for clientwise ↓"}</p>
              </div>
            </button>

            {/* Unprocessed Statements — admin view */}
            <button
              onClick={() => handleDrill("statements", "Statements")}
              className={`group flex items-center gap-4 p-4 rounded-xl border transition hover:shadow-sm text-left w-full
                 bg-slate-50 hover:bg-sky-50 hover:border-sky-200 border-slate-200
                 ${drillSource === "statements" ? "border-sky-400 ring-2 ring-sky-200 bg-sky-50" : ""}`}>
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-2xl shrink-0 ${unprocessedStatements > 0 ? "bg-sky-100" : "bg-slate-100"}`}>
                📥
              </div>
              <div className="min-w-0">
                {processingLoading ? (
                  <div className="h-6 w-12 bg-slate-100 rounded animate-pulse mb-1" />
                ) : (
                  <p className={`text-2xl font-extrabold leading-none ${unprocessedStatements > 0 ? "text-sky-700" : "text-emerald-600"}`}>
                    {unprocessedStatements}
                  </p>
                )}
                <p className="text-xs font-medium text-slate-500 mt-0.5">Statements Unprocessed</p>
                <p className="text-[10px] text-sky-500 font-semibold mt-1">{drillSource === "statements" ? "Showing breakdown ↓" : "Click for clientwise ↓"}</p>
              </div>
            </button>

            {/* Stmt Verification Pending — admin view */}
            <button
              onClick={() => handleDrill("stmt-verification", "Stmt Verification")}
              className={`group flex items-center gap-4 p-4 rounded-xl border transition hover:shadow-sm text-left w-full
                 bg-slate-50 hover:bg-orange-50 hover:border-orange-200 border-slate-200
                 ${drillSource === "stmt-verification" ? "border-orange-400 ring-2 ring-orange-200 bg-orange-50" : ""}`}>
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-2xl shrink-0 ${pendingVerification > 0 ? "bg-orange-100" : "bg-slate-100"}`}>
                🔍
              </div>
              <div className="min-w-0">
                {processingLoading ? (
                  <div className="h-6 w-12 bg-slate-100 rounded animate-pulse mb-1" />
                ) : (
                  <p className={`text-2xl font-extrabold leading-none ${pendingVerification > 0 ? "text-orange-700" : "text-emerald-600"}`}>
                    {pendingVerification}
                  </p>
                )}
                <p className="text-xs font-medium text-slate-500 mt-0.5">Stmt Verification Pending</p>
                <p className="text-[10px] text-orange-500 font-semibold mt-1">{drillSource === "stmt-verification" ? "Showing breakdown ↓" : "Click for clientwise ↓"}</p>
              </div>
            </button>

          </div>
        </SectionCard>

        {/* ── Drilldown — Processing zone (admin) ── */}
        {drillZone === "processing" && drillSource && (
          <div ref={drillRef}>
            {drillSource === "invoices" ? (
              <InvoiceDrillPanel
                userId={userId}
                platformWide={true}
                onClose={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); }}
              />
            ) : drillSource === "statements" ? (
              <StatementDrillPanel
                userId={userId}
                platformWide={true}
                onClose={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); }}
              />
            ) : drillSource === "stmt-errors" ? (
              <StmtErrorDrillPanel
                userId={userId}
                platformWide={true}
                onClose={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); }}
              />
            ) : drillSource === "stmt-verification" ? (
              <StmtVerificationDrillPanel
                userId={userId}
                platformWide={true}
                onClose={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); }}
              />
            ) : null}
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

        {/* ── Drilldown — Charts zone (admin) ── */}
        {drillZone === "charts" && drillSource && drillLabel && (
          <div ref={drillRef}>
            <AdminDrillTable
              tasks={drillTasks}
              title={drillTitle}
              onClose={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); }}
              statusMap={statusMap}
              serviceMap={serviceMap}
              userEmpMap={userEmpMap}
            />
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
                  <div>
                    <p className="text-sm font-medium text-slate-700">Total Emails (non-junk)</p>
                    {unassignedMailCount > 0 && (
                      <button onClick={() => handleDrill("unassigned-mails", "Unassigned Mails")} className="text-[10px] text-sky-600 hover:underline">
                        {unassignedMailCount} unassigned — click to assign ↓
                      </button>
                    )}
                  </div>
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
                  <div>
                    <p className="text-sm font-medium text-slate-700">Total Calls (non-junk)</p>
                    {unassignedCallCount > 0 && (
                      <button onClick={() => handleDrill("unassigned-calls", "Unassigned Calls")} className="text-[10px] text-violet-600 hover:underline">
                        {unassignedCallCount} unassigned — click to assign ↓
                      </button>
                    )}
                  </div>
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

        {/* Close admin-only wrapper */}
        </>)}

        {/* ══ PERSONAL VIEW ════════════════════════════════════════════════ */}
        {viewMode === "personal" && (<>

          {/* ── My KPI Strip ── */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              icon="📋"
              label="My Open Tasks"
              value={myTasks.length}
              sub={`${myOverdueCount > 0 ? `⚠️ ${myOverdueCount} overdue` : "All on track ✓"}`}
              bg="bg-violet-100"
              loading={myTasksLoading}
              onClick={() => handleDrill("my-tasks", "My Open Tasks", "kpi")}
              highlight={myOverdueCount > 0}
            />
            <KpiCard
              icon="🔴"
              label="Overdue (mine)"
              value={myOverdueCount}
              bg="bg-rose-100"
              loading={myTasksLoading}
              highlight={myOverdueCount > 0}
              onClick={myOverdueCount > 0 ? () => handleDrill("my-overdue", "My Overdue Tasks") : undefined}
            />
            <KpiCard
              icon="📥"
              label="Unassigned Tasks"
              value={unassignedCount}
              sub="Available to pick up"
              bg="bg-amber-100"
              loading={chartsLoading}
              onClick={() => handleDrill("unassigned", "Unassigned Tasks")}
            />
            <KpiCard
              icon="📬"
              label="Unassigned Comms"
              value={unassignedMailCount + unassignedCallCount}
              sub={`${unassignedMailCount} mail${unassignedMailCount !== 1 ? "s" : ""} · ${unassignedCallCount} call${unassignedCallCount !== 1 ? "s" : ""}`}
              bg="bg-sky-100"
              loading={false}
              onClick={() => handleDrill("unassigned-mails", "Unassigned Mails")}
            />
          </div>

          {/* ── My overdue alert ── */}
          {!myTasksLoading && myOverdueCount > 0 && (
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => handleDrill("my-overdue", "My Overdue Tasks")}
                className={`flex items-center gap-2 bg-rose-50 border rounded-xl px-4 py-2.5 hover:bg-rose-100 transition ${
                  drillSource === "my-overdue" ? "border-rose-400 ring-1 ring-rose-300" : "border-rose-200"
                }`}
              >
                <span className="text-rose-500">🔴</span>
                <span className="text-sm font-semibold text-rose-800">
                  {myOverdueCount} of your task{myOverdueCount !== 1 ? "s are" : " is"} past the target date
                </span>
                <span className="text-[10px] text-rose-600 ml-1">View ↓</span>
              </button>
            </div>
          )}

          {/* ── Drilldown — KPI zone (personal) ── */}
          {drillZone === "kpi" && drillSource && drillLabel && (
            <div ref={drillRef}>
              {drillSource === "unassigned" ? (
                <UnassignedTasksPanel
                  tasks={drillTasks}
                  employees={employees}
                  onClose={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); }}
                  onAssigned={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); fetchChartData(); fetchCommsCounts(); fetchMyTasks(); }}
                  serviceMap={serviceMap}
                />
              ) : (
                <AdminDrillTable
                  tasks={drillTasks}
                  title={drillTitle}
                  onClose={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); }}
                  statusMap={statusMap}
                  serviceMap={serviceMap}
                  userEmpMap={userEmpMap}
                />
              )}
            </div>
          )}

          {/* ── Unassigned Communications ── */}
          {(unassignedMailCount > 0 || unassignedCallCount > 0) && (
            <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
              <div className="flex items-center gap-2 px-5 py-3.5 border-b border-slate-100">
                <span className="text-base">📬</span>
                <h3 className="text-sm font-bold text-slate-800">Unassigned Communications</h3>
                <span className="text-[10px] text-slate-400 ml-1">Select items and assign to yourself or a colleague</span>
              </div>
              <div className="px-5 py-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  onClick={() => handleDrill("unassigned-mails", "Unassigned Mails")}
                  className={`flex items-center justify-between p-4 rounded-xl border transition ${
                    drillSource === "unassigned-mails"
                      ? "bg-sky-50 border-sky-300 ring-1 ring-sky-200"
                      : "bg-slate-50 border-slate-200 hover:border-sky-200 hover:bg-sky-50/40"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">📧</span>
                    <div className="text-left">
                      <p className="text-sm font-semibold text-slate-700">Unassigned Mails</p>
                      <p className="text-[10px] text-slate-400">Click to view &amp; assign</p>
                    </div>
                  </div>
                  <span className="text-2xl font-extrabold text-sky-600">{unassignedMailCount}</span>
                </button>
                <button
                  onClick={() => handleDrill("unassigned-calls", "Unassigned Calls")}
                  className={`flex items-center justify-between p-4 rounded-xl border transition ${
                    drillSource === "unassigned-calls"
                      ? "bg-violet-50 border-violet-300 ring-1 ring-violet-200"
                      : "bg-slate-50 border-slate-200 hover:border-violet-200 hover:bg-violet-50/40"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">📞</span>
                    <div className="text-left">
                      <p className="text-sm font-semibold text-slate-700">Unassigned Calls</p>
                      <p className="text-[10px] text-slate-400">Click to view &amp; assign</p>
                    </div>
                  </div>
                  <span className="text-2xl font-extrabold text-violet-600">{unassignedCallCount}</span>
                </button>
              </div>
            </div>
          )}

          {/* ── Drilldown — Comms zone (personal) ── */}
          {drillZone === "comms" && drillSource && drillLabel && (
            <div ref={drillRef}>
              {drillSource === "unassigned-mails" ? (
                <UnassignedMailsPanel
                  employees={employees}
                  onClose={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); }}
                  onAssigned={(delta) => { setUnassignedMailCount((c) => Math.max(0, c - delta)); }}
                />
              ) : (
                <UnassignedCallsPanel
                  employees={employees}
                  onClose={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); }}
                  onAssigned={(delta) => { setUnassignedCallCount((c) => Math.max(0, c - delta)); }}
                />
              )}
            </div>
          )}

          {/* ── Processing Overview ── */}
          <SectionCard
            title="Processing Overview"
            icon="⚙️"
            action={
              processingLoading
                ? <span className="text-[10px] text-slate-400 animate-pulse">loading…</span>
                : <span className="text-[10px] font-medium text-amber-500">Your uploads only</span>
            }
          >
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">

              {/* Invoices — personal view */}
              <button
                onClick={() => handleDrill("invoices", "Invoice Status")}
                className={`group flex items-center gap-4 p-4 rounded-xl border transition hover:shadow-sm text-left w-full
                   bg-slate-50 hover:bg-amber-50 hover:border-amber-200 border-slate-200
                   ${drillSource === "invoices" ? "border-amber-400 ring-2 ring-amber-200 bg-amber-50" : ""}` }>
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-2xl shrink-0 ${pendingInvoices > 0 ? "bg-amber-100" : "bg-slate-100"}`}>
                  📄
                </div>
                <div className="min-w-0">
                  {processingLoading ? (
                    <div className="h-6 w-12 bg-slate-100 rounded animate-pulse mb-1" />
                  ) : (
                    <p className={`text-2xl font-extrabold leading-none ${pendingInvoices > 0 ? "text-amber-700" : "text-emerald-600"}`}>
                      {pendingInvoices}
                      {invDoneToday > 0 && (
                        <span className="ml-1.5 text-xs font-semibold text-emerald-600 align-bottom">(+{invDoneToday} today)</span>
                      )}
                    </p>
                  )}
                  <p className="text-xs font-medium text-slate-500 mt-0.5">Your Invoices Pending</p>
                  <p className="text-[10px] text-amber-500 font-semibold mt-1">{drillSource === "invoices" ? "Showing breakdown ↓" : "Click for clientwise ↓"}</p>
                </div>
              </button>

              {/* Bank Statement Errors — personal view */}
              <button
                onClick={() => handleDrill("stmt-errors", "Stmt Errors")}
                className={`group flex items-center gap-4 p-4 rounded-xl border transition hover:shadow-sm text-left w-full
                   bg-slate-50 hover:bg-rose-50 hover:border-rose-200 border-slate-200
                   ${drillSource === "stmt-errors" ? "border-rose-400 ring-2 ring-rose-200 bg-rose-50" : ""}`}>
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-2xl shrink-0 ${pendingStmtErrors > 0 ? "bg-rose-100" : "bg-slate-100"}`}>
                  ⚠️
                </div>
                <div className="min-w-0">
                  {processingLoading ? (
                    <div className="h-6 w-12 bg-slate-100 rounded animate-pulse mb-1" />
                  ) : (
                    <p className={`text-2xl font-extrabold leading-none ${pendingStmtErrors > 0 ? "text-rose-700" : "text-emerald-600"}`}>
                      {pendingStmtErrors}
                      {stmtDoneToday > 0 && (
                        <span className="ml-1.5 text-xs font-semibold text-emerald-600 align-bottom">(+{stmtDoneToday} today)</span>
                      )}
                    </p>
                  )}
                  <p className="text-xs font-medium text-slate-500 mt-0.5">Your Stmt Errors Pending</p>
                  <p className="text-[10px] text-rose-500 font-semibold mt-1">{drillSource === "stmt-errors" ? "Showing breakdown ↓" : "Click for clientwise ↓"}</p>
                </div>
              </button>

              {/* Unprocessed Statements — personal view */}
              <button
                onClick={() => handleDrill("statements", "Statements")}
                className={`group flex items-center gap-4 p-4 rounded-xl border transition hover:shadow-sm text-left w-full
                   bg-slate-50 hover:bg-sky-50 hover:border-sky-200 border-slate-200
                   ${drillSource === "statements" ? "border-sky-400 ring-2 ring-sky-200 bg-sky-50" : ""}`}>
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-2xl shrink-0 ${unprocessedStatements > 0 ? "bg-sky-100" : "bg-slate-100"}`}>
                  📥
                </div>
                <div className="min-w-0">
                  {processingLoading ? (
                    <div className="h-6 w-12 bg-slate-100 rounded animate-pulse mb-1" />
                  ) : (
                    <p className={`text-2xl font-extrabold leading-none ${unprocessedStatements > 0 ? "text-sky-700" : "text-emerald-600"}`}>
                      {unprocessedStatements}
                    </p>
                  )}
                  <p className="text-xs font-medium text-slate-500 mt-0.5">Your Stmts Unprocessed</p>
                  <p className="text-[10px] text-sky-500 font-semibold mt-1">{drillSource === "statements" ? "Showing breakdown ↓" : "Click for clientwise ↓"}</p>
                </div>
              </button>

              {/* Stmt Verification Pending — personal view */}
              <button
                onClick={() => handleDrill("stmt-verification", "Stmt Verification")}
                className={`group flex items-center gap-4 p-4 rounded-xl border transition hover:shadow-sm text-left w-full
                   bg-slate-50 hover:bg-orange-50 hover:border-orange-200 border-slate-200
                   ${drillSource === "stmt-verification" ? "border-orange-400 ring-2 ring-orange-200 bg-orange-50" : ""}`}>
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-2xl shrink-0 ${pendingVerification > 0 ? "bg-orange-100" : "bg-slate-100"}`}>
                  🔍
                </div>
                <div className="min-w-0">
                  {processingLoading ? (
                    <div className="h-6 w-12 bg-slate-100 rounded animate-pulse mb-1" />
                  ) : (
                    <p className={`text-2xl font-extrabold leading-none ${pendingVerification > 0 ? "text-orange-700" : "text-emerald-600"}`}>
                      {pendingVerification}
                    </p>
                  )}
                  <p className="text-xs font-medium text-slate-500 mt-0.5">Your Stmts Pending Verify</p>
                  <p className="text-[10px] text-orange-500 font-semibold mt-1">{drillSource === "stmt-verification" ? "Showing breakdown ↓" : "Click for clientwise ↓"}</p>
                </div>
              </button>

            </div>
          </SectionCard>

          {/* ── Drilldown — Processing zone (personal) ── */}
          {drillZone === "processing" && drillSource && (
            <div ref={drillRef}>
              {drillSource === "invoices" ? (
                <InvoiceDrillPanel
                  userId={userId}
                  platformWide={false}
                  onClose={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); }}
                />
              ) : drillSource === "statements" ? (
                <StatementDrillPanel
                  userId={userId}
                  platformWide={false}
                  onClose={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); }}
                />
              ) : drillSource === "stmt-errors" ? (
                <StmtErrorDrillPanel
                  userId={userId}
                  platformWide={false}
                  onClose={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); }}
                />
              ) : drillSource === "stmt-verification" ? (
                <StmtVerificationDrillPanel
                  userId={userId}
                  platformWide={false}
                  onClose={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); }}
                />
              ) : null}
            </div>
          )}

          {/* ── My Task Breakdown ── */}
          {!myTasksLoading && myTasks.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <SectionCard title="My Tasks by Status" icon="📊">
                {myStatusDist.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-4">No open tasks</p>
                ) : (
                  <div className="space-y-1">
                    {myStatusDist.map(({ label, count }, i) => (
                      <HBar
                        key={label}
                        label={label}
                        value={count}
                        max={Math.max(...myStatusDist.map((s) => s.count), 1)}
                        color={["bg-indigo-500","bg-violet-500","bg-amber-500","bg-emerald-500","bg-rose-500"][i % 5]}
                        onClick={() => handleDrill("my-tasks", "My Open Tasks")}
                      />
                    ))}
                  </div>
                )}
              </SectionCard>

              <SectionCard title="My Tasks by Service" icon="🗂️">
                {myServiceDist.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-4">No open tasks</p>
                ) : (
                  <div className="space-y-1">
                    {myServiceDist.map(({ label, count }, i) => (
                      <HBar
                        key={label}
                        label={label}
                        value={count}
                        max={Math.max(...myServiceDist.map((s) => s.count), 1)}
                        color={["bg-sky-500","bg-teal-500","bg-indigo-400","bg-violet-400","bg-amber-400"][i % 5]}
                        onClick={() => handleDrill("my-tasks", "My Open Tasks")}
                      />
                    ))}
                  </div>
                )}
              </SectionCard>
            </div>
          )}

          {/* ── Drilldown — Charts zone (personal) ── */}
          {drillZone === "charts" && drillSource && drillLabel && (
            <div ref={drillRef}>
              <AdminDrillTable
                tasks={drillTasks}
                title={drillTitle}
                onClose={() => { setDrillSource(null); setDrillLabel(null); setDrillZone(null); }}
                statusMap={statusMap}
                serviceMap={serviceMap}
                userEmpMap={userEmpMap}
              />
            </div>
          )}

          {/* ── Quick Links ── */}
          <SectionCard title="Quick Links" icon="🔗">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[
                { label: "My Tasks",      href: "/task",                   icon: "📋" },
                { label: "Mails",         href: "/communication/mails",    icon: "📧" },
                { label: "Calls",         href: "/communication/calls",    icon: "📞" },
                { label: "GST",           href: "/gst",                    icon: "📑" },
                { label: "Finance",       href: "/finance",                icon: "💰" },
                { label: "HR",            href: "/hr",                     icon: "👥" },
              ].map(({ label, href, icon }) => (
                <Link
                  key={href}
                  href={href}
                  className="flex flex-col items-center gap-2 bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 rounded-xl px-3 py-4 transition group"
                >
                  <span className="text-2xl">{icon}</span>
                  <span className="text-xs font-semibold text-slate-700 group-hover:text-indigo-700 text-center leading-tight">{label}</span>
                </Link>
              ))}
            </div>
          </SectionCard>

        </>)}

      </div>
    </div>
  );
}
