'use client';

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useSecureSession as useSession } from '@/app/hooks/useSecureSession';
import { gql } from '@/app/lib/gql';
import { useLOV } from '@/app/hooks/useLOV';
import PageHeader from '../components/PageHeader';

// ─── Types ──────────────────────────────────────────────────────────────────────
interface Task {
  task_id: number;
  subject: string;
  status_id: number;
  service_id: number;
  assigned_to_id: number | null;
  target_date: string | null;
  fin_year: string | null;
  period: string | null;
  client_id: number;
  client_t: { legal_name: string; group_id: number } | null;
}

interface Mail {
  id: number;
  subject: string | null;
  received_at: string | null;
  assigned_to: number | null;
  status_id: number | null;
}

interface Call {
  call_id: number;
  time_stamp: string | null;
  assigned_to: number | null;
  status_id: number | null;
  ct_name: string | null;
}

// ─── Date bucket helper ──────────────────────────────────────────────────────────
function getDateBucket(targetDate: string | null): string {
  if (!targetDate) return 'No Date';
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const t = new Date(targetDate); t.setHours(0, 0, 0, 0);
  const diff = Math.floor((t.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (diff < 0) return 'Overdue';
  if (diff === 0) return 'Today';
  if (diff <= 7) return 'This Week';
  if (diff <= 30) return 'This Month';
  return 'Later';
}

const DATE_BUCKET_ORDER = ['Overdue', 'Today', 'This Week', 'This Month', 'Later', 'No Date'];

const DATE_BUCKET_COLORS: Record<string, { bar: string; badge: string }> = {
  Overdue:      { bar: '#ef4444', badge: 'bg-red-100 text-red-700' },
  Today:        { bar: '#f97316', badge: 'bg-orange-100 text-orange-700' },
  'This Week':  { bar: '#eab308', badge: 'bg-yellow-100 text-yellow-700' },
  'This Month': { bar: '#3b82f6', badge: 'bg-blue-100 text-blue-700' },
  Later:        { bar: '#8b5cf6', badge: 'bg-purple-100 text-purple-700' },
  'No Date':    { bar: '#94a3b8', badge: 'bg-slate-100 text-slate-600' },
};

const SERVICE_COLORS = [
  '#6366f1','#0ea5e9','#10b981','#f59e0b','#ef4444',
  '#8b5cf6','#ec4899','#14b8a6','#f97316','#84cc16',
];

const PERSON_COLORS = [
  '#6366f1','#10b981','#f59e0b','#0ea5e9','#ec4899',
  '#ef4444','#8b5cf6','#14b8a6','#f97316','#84cc16',
];

// ─── Age bucket helper (days since received) ─────────────────────────────────────
function getAgeBucket(receivedAt: string | null): string {
  if (!receivedAt) return 'Unknown';
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const r = new Date(receivedAt); r.setHours(0, 0, 0, 0);
  const diff = Math.floor((today.getTime() - r.getTime()) / (1000 * 60 * 60 * 24));
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff <= 3) return '2-3 Days';
  if (diff <= 7) return '4-7 Days';
  if (diff <= 30) return '8-30 Days';
  return 'Older';
}

const AGE_BUCKET_ORDER = ['Today', 'Yesterday', '2-3 Days', '4-7 Days', '8-30 Days', 'Older', 'Unknown'];

const AGE_BUCKET_COLORS: Record<string, string> = {
  'Today':     '#10b981',
  'Yesterday': '#0ea5e9',
  '2-3 Days':  '#eab308',
  '4-7 Days':  '#f97316',
  '8-30 Days': '#ef4444',
  'Older':     '#94a3b8',
  'Unknown':   '#cbd5e1',
};

// ─── SVG Vertical Bar Chart ──────────────────────────────────────────────────────
function BarChart({ data, onBarClick, activeBar }: {
  data: { label: string; value: number; color: string }[];
  onBarClick: (label: string) => void;
  activeBar: string | null;
}) {
  const maxVal = Math.max(...data.map(d => d.value), 1);
  const chartH = 140;
  const totalBars = data.length || 1;
  const svgW = Math.max(totalBars * 64, 280);
  const barW = Math.min(44, Math.floor((svgW - 16) / totalBars) - 12);
  const gap = Math.floor((svgW - totalBars * barW) / (totalBars + 1));

  return (
    <div className="w-full overflow-x-auto">
      <svg width={svgW} height={chartH + 52} viewBox={`0 0 ${svgW} ${chartH + 52}`} className="mx-auto block">
        {[0.25, 0.5, 0.75, 1].map(pct => (
          <line key={pct} x1={0} y1={chartH - pct * chartH} x2={svgW} y2={chartH - pct * chartH} stroke="#f1f5f9" strokeWidth={1} />
        ))}
        {data.map((d, i) => {
          const barH = Math.max(4, (d.value / maxVal) * chartH);
          const x = gap + i * (barW + gap);
          const y = chartH - barH;
          const isActive = activeBar === d.label;
          const isOther = activeBar !== null && !isActive;
          const words = d.label.split(' ');
          return (
            <g key={d.label} onClick={() => onBarClick(d.label)} style={{ cursor: 'pointer' }}>
              {isActive && <rect x={x - 3} y={y - 3} width={barW + 6} height={barH + 6} fill={d.color} opacity={0.15} rx={6} />}
              <rect x={x} y={y} width={barW} height={barH} fill={d.color} opacity={isOther ? 0.3 : 1} rx={5} />
              {d.value > 0 && barH >= 20 && (
                <text x={x + barW / 2} y={y + Math.min(barH / 2 + 5, 18)} textAnchor="middle" fontSize={11} fontWeight="700" fill="white">{d.value}</text>
              )}
              {d.value > 0 && barH < 20 && (
                <text x={x + barW / 2} y={y - 5} textAnchor="middle" fontSize={11} fontWeight="700" fill={isOther ? '#94a3b8' : d.color}>{d.value}</text>
              )}
              {words.map((word, j) => (
                <text key={j} x={x + barW / 2} y={chartH + 14 + j * 12} textAnchor="middle" fontSize={9} fontWeight={isActive ? '700' : '500'} fill={isActive ? '#1e293b' : '#64748b'}>{word}</text>
              ))}
            </g>
          );
        })}
        <line x1={0} y1={chartH} x2={svgW} y2={chartH} stroke="#e2e8f0" strokeWidth={1.5} />
      </svg>
    </div>
  );
}

// ─── Horizontal Bar Chart ────────────────────────────────────────────────────────
function HBarChart({ data, onBarClick, activeBar }: {
  data: { label: string; value: number; color: string }[];
  onBarClick: (label: string) => void;
  activeBar: string | null;
}) {
  const maxVal = Math.max(...data.map(d => d.value), 1);
  return (
    <div className="space-y-2">
      {data.map(d => {
        const pct = Math.max((d.value / maxVal) * 100, 3);
        const isActive = activeBar === d.label;
        const isOther = activeBar !== null && !isActive;
        return (
          <div
            key={d.label}
            onClick={() => onBarClick(d.label)}
            className={`flex items-center gap-2.5 cursor-pointer px-2 py-1 rounded-lg transition-all duration-150 ${isActive ? 'bg-indigo-50 ring-1 ring-indigo-200' : 'hover:bg-slate-50'}`}
          >
            <span className="text-[11px] font-medium shrink-0 truncate w-32" style={{ color: isOther ? '#94a3b8' : '#334155' }} title={d.label}>{d.label}</span>
            <div className="flex-1 h-5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full flex items-center justify-end pr-1.5 transition-all duration-500"
                style={{ width: `${pct}%`, backgroundColor: d.color, opacity: isOther ? 0.3 : 1 }}
              >
                <span className="text-[10px] font-bold text-white leading-none">{d.value}</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Summary Card ────────────────────────────────────────────────────────────────
function SummaryCard({ label, value, icon, colorClass, onClick, active }: {
  label: string; value: number; icon: string; colorClass: string;
  onClick?: () => void; active?: boolean;
}) {
  return (
    <div
      onClick={onClick}
      className={`bg-white rounded-2xl px-5 py-4 shadow-sm border transition-all duration-150 flex items-center gap-4 ${active ? 'border-indigo-400 ring-2 ring-indigo-100 shadow-md' : 'border-slate-100 hover:border-indigo-200 hover:shadow-md'} ${onClick ? 'cursor-pointer' : ''}`}
    >
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-xl ${colorClass}`}>{icon}</div>
      <div>
        <p className="text-2xl font-extrabold text-slate-800 leading-none">{value}</p>
        <p className="text-xs font-medium text-slate-500 mt-0.5">{label}</p>
      </div>
    </div>
  );
}

// ─── Status Badge ─────────────────────────────────────────────────────────────────
function StatusBadge({ label }: { label: string }) {
  const l = label?.toLowerCase() || '';
  let cls = 'bg-slate-100 text-slate-600';
  if (l.includes('open') || l.includes('new')) cls = 'bg-blue-100 text-blue-700';
  else if (l.includes('progress')) cls = 'bg-yellow-100 text-yellow-700';
  else if (l.includes('review submitted')) cls = 'bg-orange-100 text-orange-700';
  else if (l.includes('review completed') || l.includes('completed') || l.includes('done')) cls = 'bg-green-100 text-green-700';
  else if (l.includes('return') || l.includes('correction')) cls = 'bg-red-100 text-red-700';
  else if (l.includes('closed')) cls = 'bg-gray-100 text-gray-500';
  return <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${cls}`}>{label || '—'}</span>;
}

// ─── Target Date Badge ────────────────────────────────────────────────────────────
function DateBadge({ targetDate }: { targetDate: string | null }) {
  if (!targetDate) return <span className="text-xs text-slate-400">—</span>;
  const bucket = getDateBucket(targetDate);
  const cfg = DATE_BUCKET_COLORS[bucket] || DATE_BUCKET_COLORS['No Date'];
  const fmt = new Date(targetDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' });
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold ${cfg.badge}`}>
      {bucket === 'Overdue' && '⚠ '}{fmt}
    </span>
  );
}

// ─── Chart Panel wrapper ──────────────────────────────────────────────────────────
function ChartPanel({ title, subtitle, children, isLoading }: {
  title: string; subtitle?: string; children: React.ReactNode; isLoading?: boolean;
}) {
  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 flex flex-col gap-3">
      <div>
        <p className="text-sm font-bold text-slate-800">{title}</p>
        {subtitle && <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>}
      </div>
      {isLoading ? (
        <div className="flex items-center justify-center h-40">
          <div className="animate-spin rounded-full h-6 w-6 border-2 border-indigo-500 border-t-transparent" />
        </div>
      ) : children}
    </div>
  );
}

// ─── Drilldown Task Table ─────────────────────────────────────────────────────────
function DrilldownTable({ tasks, title, onClose, employeeMap, lovData }: {
  tasks: Task[];
  title: string;
  onClose: () => void;
  employeeMap: Map<number, string>;
  lovData: Record<string, { label: string; value: string }[]>;
}) {
  const router = useRouter();
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    if (!search.trim()) return tasks;
    const q = search.toLowerCase();
    return tasks.filter(t =>
      t.subject?.toLowerCase().includes(q) ||
      t.client_t?.legal_name?.toLowerCase().includes(q)
    );
  }, [tasks, search]);

  const getServiceLabel = (id: number) =>
    lovData['Services']?.find(s => String(s.value) === String(id))?.label || `Svc-${id}`;
  const getStatusLabel = (id: number) =>
    lovData['Task Status']?.find(s => String(s.value) === String(id))?.label || `Sts-${id}`;
  const getEmpName = (id: number | null) =>
    id ? (employeeMap.get(id) || `Emp-${id}`) : 'Unassigned';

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
            onChange={e => setSearch(e.target.value)}
            placeholder="Search tasks…"
            className="text-xs px-3 py-1.5 border border-indigo-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white text-slate-700 placeholder:text-slate-400 w-44"
          />
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-lg font-semibold px-1" title="Close">✕</button>
        </div>
      </div>
      {/* Table */}
      <div className="overflow-auto max-h-72">
        {filtered.length === 0 ? (
          <div className="text-center py-8 text-slate-400 text-sm">No tasks found</div>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 uppercase tracking-wide text-[10px]">
                <th className="px-4 py-2 text-left">#</th>
                <th className="px-4 py-2 text-left">Client</th>
                <th className="px-4 py-2 text-left">Subject</th>
                <th className="px-4 py-2 text-left">Service</th>
                <th className="px-4 py-2 text-left">Status</th>
                <th className="px-4 py-2 text-left">Assigned To</th>
                <th className="px-4 py-2 text-left">Target Date</th>
                <th className="px-4 py-2 text-left"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map(t => (
                <tr key={t.task_id} className="hover:bg-indigo-50/50 transition-colors">
                  <td className="px-4 py-2 text-slate-400 font-mono">{t.task_id}</td>
                  <td className="px-4 py-2 text-slate-700 font-medium max-w-[140px] truncate" title={t.client_t?.legal_name}>{t.client_t?.legal_name || '—'}</td>
                  <td className="px-4 py-2 text-slate-700 max-w-[200px] truncate" title={t.subject}>{t.subject || '—'}</td>
                  <td className="px-4 py-2 text-slate-600 whitespace-nowrap">{getServiceLabel(t.service_id)}</td>
                  <td className="px-4 py-2 whitespace-nowrap"><StatusBadge label={getStatusLabel(t.status_id)} /></td>
                  <td className="px-4 py-2 whitespace-nowrap">
                    {t.assigned_to_id
                      ? <span className="text-slate-700">{getEmpName(t.assigned_to_id)}</span>
                      : <span className="text-red-500 font-semibold">Unassigned</span>}
                  </td>
                  <td className="px-4 py-2 whitespace-nowrap"><DateBadge targetDate={t.target_date} /></td>
                  <td className="px-4 py-2">
                    <button
                      onClick={() => router.push(`/task?id=${t.task_id}`)}
                      className="text-indigo-600 hover:text-indigo-800 font-semibold text-[10px] border border-indigo-200 px-2 py-0.5 rounded-lg hover:bg-indigo-50 transition"
                    >
                      View
                    </button>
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

// ─── Main Dashboard ───────────────────────────────────────────────────────────────
export default function Dashboard() {
  const { data: session } = useSession();
  const { data: lovData } = useLOV(['Task Status', 'Services', 'Mail Status']);

  const userId = (session?.user as any)?.userId as number | null;
  const isDataEntry = (session?.user?.permissions ?? []).find(p => p.form_route === '/dashboard')?.perm_level === 'view';

  const [tasks, setTasks] = useState<Task[]>([]);
  const [mails, setMails] = useState<Mail[]>([]);
  const [calls, setCalls] = useState<Call[]>([]);
  const [myEmployeeId, setMyEmployeeId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [mailsLoading, setMailsLoading] = useState(false);
  const [callsLoading, setCallsLoading] = useState(false);
  const [employeeMap, setEmployeeMap] = useState<Map<number, string>>(new Map());

  const [invValidatedToday, setInvValidatedToday] = useState<number>(0);
  const [stmtErrorsCorrectedToday, setStmtErrorsCorrectedToday] = useState<number>(0);
  const [pendingInvoices, setPendingInvoices] = useState<number>(0);
  const [pendingStmtErrors, setPendingStmtErrors] = useState<number>(0);
  const [deStatsLoading, setDeStatsLoading] = useState(false);

  const [activeDateBar, setActiveDateBar] = useState<string | null>(null);
  const [activeServiceBar, setActiveServiceBar] = useState<string | null>(null);
  const [activePersonBar, setActivePersonBar] = useState<string | null>(null);
  const [drilldownSource, setDrilldownSource] = useState<'date' | 'service' | 'person' | 'summary' | null>(null);
  const [summaryFilter, setSummaryFilter] = useState<string | null>(null);
  const [taskView, setTaskView] = useState<'all' | 'unassigned'>('all');

  const drilldownRef = useRef<HTMLDivElement>(null);

  // ── Fetch own employee_id (for data entry role scoping) ──────────────────────
  useEffect(() => {
    if (!session?.user || !userId) return;
    gql(`query MyEmpId($uid: Int!) { sysadmin_user_t(where:{user_id:{_eq:$uid}}) { employee_id } }`, { uid: userId })
      .then((d: any) => { setMyEmployeeId(d?.sysadmin_user_t?.[0]?.employee_id ?? null); })
      .catch(console.error);
  }, [session?.user, userId]);

  // ── Fetch employees ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!session?.user) return;
    gql(`query { hr_employee_t(where: {active_flag: {_eq: true}}) { employee_id first_name last_name } }`)
      .then((d: any) => {
        const m = new Map<number, string>();
        (d?.hr_employee_t || []).forEach((e: any) => {
          m.set(e.employee_id, `${e.first_name} ${e.last_name || ''}`.trim());
        });
        setEmployeeMap(m);
      })
      .catch(console.error);
  }, [session?.user]);

  // ── Fetch open tasks ────────────────────────────────────────────────────────────
  const fetchTasks = useCallback(async () => {
    if (!session?.user) return;
    setLoading(true);
    try {
      const data = await gql(`
        query GetOverviewTasks {
          task_task_t(
            where: { lovTByStatusId: { addl_value1: { _eq: "Open" } } }
            order_by: { task_id: desc }
          ) {
            task_id subject status_id service_id assigned_to_id
            target_date fin_year period client_id
            client_t { legal_name group_id }
          }
        }
      `);
      setTasks(data?.task_task_t || []);
    } catch (e) {
      console.error('Failed to load tasks', e);
      setTasks([]);
    } finally {
      setLoading(false);
    }
  }, [session?.user]);

  useEffect(() => { fetchTasks(); }, [fetchTasks]);

  // ── Fetch mails ─────────────────────────────────────────────────────────────────
  const fetchMails = useCallback(async () => {
    if (!session?.user) return;
    setMailsLoading(true);
    try {
      const data = await gql(`
        query GetOverviewMails {
          comms_emails_t(
            where: { junk: { _neq: true } }
            order_by: { received_at: desc }
            limit: 500
          ) {
            id subject received_at assigned_to status_id
          }
        }
      `);
      setMails(data?.comms_emails_t || []);
    } catch (e) {
      console.error('Failed to load mails', e);
      setMails([]);
    } finally {
      setMailsLoading(false);
    }
  }, [session?.user]);

  // ── Fetch calls ─────────────────────────────────────────────────────────────────
  const fetchCalls = useCallback(async () => {
    if (!session?.user) return;
    setCallsLoading(true);
    try {
      const data = await gql(`
        query GetOverviewCalls {
          comms_call_logs_t(
            where: { junk: { _neq: true } }
            order_by: { time_stamp: desc }
            limit: 500
          ) {
            call_id time_stamp assigned_to status_id ct_name
          }
        }
      `);
      setCalls(data?.comms_call_logs_t || []);
    } catch (e) {
      console.error('Failed to load calls', e);
      setCalls([]);
    } finally {
      setCallsLoading(false);
    }
  }, [session?.user]);

  useEffect(() => { fetchMails(); }, [fetchMails]);
  useEffect(() => { fetchCalls(); }, [fetchCalls]);

  // ── Fetch Data Entry work stats for today ─────────────────────────────────────
  const fetchDeStats = useCallback(async () => {
    if (!session?.user || !userId || !isDataEntry) return;
    setDeStatsLoading(true);
    try {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const todayISO = today.toISOString();
      const data = await gql(`
        query GetDeStats($userId: Int!, $today: timestamp!) {
          invDoneToday: inv_processing_invoice_t_aggregate(where: {
            is_first_processed: { _eq: true }
            is_first_process_by: { _eq: $userId }
            updated_at: { _gte: $today }
          }) { aggregate { count } }
          stmtDoneToday: fins_stmt_conversion_error_t_aggregate(where: {
            corrected_flag: { _eq: true }
            updated_by: { _eq: $userId }
            updated_at: { _gte: $today }
          }) { aggregate { count } }
          pendingInv: inv_processing_invoice_t_aggregate(where: {
            is_first_processed: { _neq: true }
          }) { aggregate { count } }
          pendingStmt: fins_stmt_conversion_error_t_aggregate(where: {
            corrected_flag: { _neq: true }
          }) { aggregate { count } }
        }
      `, { userId, today: todayISO });
      setInvValidatedToday(data?.invDoneToday?.aggregate?.count ?? 0);
      setStmtErrorsCorrectedToday(data?.stmtDoneToday?.aggregate?.count ?? 0);
      setPendingInvoices(data?.pendingInv?.aggregate?.count ?? 0);
      setPendingStmtErrors(data?.pendingStmt?.aggregate?.count ?? 0);
    } catch (e) {
      console.error('Failed to load DE stats', e);
    } finally {
      setDeStatsLoading(false);
    }
  }, [session?.user, userId, isDataEntry]);

  useEffect(() => { fetchDeStats(); }, [fetchDeStats]);

  // ── Filter out closed statuses; scope to own tasks for data entry role ─────────
  const openTasks = useMemo(() => {
    const closedIds = new Set(
      (lovData['Task Status'] || [])
        .filter(s => s.addl_value1 === 'Closed')
        .map(s => Number(s.value))
    );
    // Server already filters to Open only; this is a client-side safety net
    let filtered = closedIds.size > 0 ? tasks.filter(t => !closedIds.has(t.status_id)) : tasks;
    if (isDataEntry && myEmployeeId !== null) {
      filtered = filtered.filter(t => t.assigned_to_id === myEmployeeId);
    }
    return filtered;
  }, [tasks, lovData, isDataEntry, myEmployeeId]);

  // ── Filtered view ──────────────────────────────────────────────────────────────
  const viewTasks = useMemo(() =>
    taskView === 'unassigned' ? openTasks.filter(t => !t.assigned_to_id) : openTasks,
    [openTasks, taskView]
  );

  // ── Summary counts ──────────────────────────────────────────────────────────────
  const summary = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return {
      total: openTasks.length,
      unassigned: openTasks.filter(t => !t.assigned_to_id).length,
      overdue: openTasks.filter(t => {
        if (!t.target_date) return false;
        const d = new Date(t.target_date); d.setHours(0, 0, 0, 0);
        return d < today;
      }).length,
      dueToday: openTasks.filter(t => {
        if (!t.target_date) return false;
        const d = new Date(t.target_date); d.setHours(0, 0, 0, 0);
        return d.getTime() === today.getTime();
      }).length,
    };
  }, [openTasks]);

  // ── Chart: by target date ──────────────────────────────────────────────────────
  const dateBucketData = useMemo(() => {
    const counts: Record<string, number> = {};
    viewTasks.forEach(t => { const b = getDateBucket(t.target_date); counts[b] = (counts[b] || 0) + 1; });
    return DATE_BUCKET_ORDER.filter(b => counts[b]).map(b => ({ label: b, value: counts[b], color: DATE_BUCKET_COLORS[b]?.bar || '#94a3b8' }));
  }, [viewTasks]);

  // ── Chart: by service ──────────────────────────────────────────────────────────
  const serviceData = useMemo(() => {
    const counts: Record<string, number> = {};
    viewTasks.forEach(t => {
      const label = lovData['Services']?.find(s => String(s.value) === String(t.service_id))?.label || `Svc-${t.service_id}`;
      counts[label] = (counts[label] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 10)
      .map(([label, value], i) => ({ label, value, color: SERVICE_COLORS[i % SERVICE_COLORS.length] }));
  }, [viewTasks, lovData]);

  // ── Chart: by assigned person ──────────────────────────────────────────────────
  const personData = useMemo(() => {
    const counts: Record<string, number> = {};
    viewTasks.forEach(t => {
      const name = t.assigned_to_id ? (employeeMap.get(t.assigned_to_id) || `Emp-${t.assigned_to_id}`) : 'Unassigned';
      counts[name] = (counts[name] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 12)
      .map(([label, value], i) => ({ label, value, color: label === 'Unassigned' ? '#ef4444' : PERSON_COLORS[i % PERSON_COLORS.length] }));
  }, [viewTasks, employeeMap]);

  // ── Drilldown tasks ────────────────────────────────────────────────────────────
  const drilldownTasks = useMemo<Task[]>(() => {
    if (!drilldownSource) return [];
    if (drilldownSource === 'summary') {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      if (summaryFilter === 'unassigned') return openTasks.filter(t => !t.assigned_to_id);
      if (summaryFilter === 'overdue') return openTasks.filter(t => { if (!t.target_date) return false; const d = new Date(t.target_date); d.setHours(0,0,0,0); return d < today; });
      if (summaryFilter === 'dueToday') return openTasks.filter(t => { if (!t.target_date) return false; const d = new Date(t.target_date); d.setHours(0,0,0,0); return d.getTime() === today.getTime(); });
      return openTasks;
    }
    if (drilldownSource === 'date' && activeDateBar) return viewTasks.filter(t => getDateBucket(t.target_date) === activeDateBar);
    if (drilldownSource === 'service' && activeServiceBar) {
      return viewTasks.filter(t => {
        const label = lovData['Services']?.find(s => String(s.value) === String(t.service_id))?.label || `Svc-${t.service_id}`;
        return label === activeServiceBar;
      });
    }
    if (drilldownSource === 'person' && activePersonBar) {
      return viewTasks.filter(t => {
        const name = t.assigned_to_id ? (employeeMap.get(t.assigned_to_id) || `Emp-${t.assigned_to_id}`) : 'Unassigned';
        return name === activePersonBar;
      });
    }
    return [];
  }, [drilldownSource, activeDateBar, activeServiceBar, activePersonBar, summaryFilter, openTasks, viewTasks, lovData, employeeMap]);

  const drilldownTitle = useMemo(() => {
    if (drilldownSource === 'summary') {
      const map: Record<string, string> = { total: 'All Open Tasks', unassigned: 'Unassigned Tasks', overdue: 'Overdue Tasks', dueToday: 'Tasks Due Today' };
      return map[summaryFilter || ''] || 'Tasks';
    }
    if (drilldownSource === 'date') return `Tasks — ${activeDateBar}`;
    if (drilldownSource === 'service') return `Tasks — ${activeServiceBar}`;
    if (drilldownSource === 'person') return `Tasks — ${activePersonBar}`;
    return 'Tasks';
  }, [drilldownSource, activeDateBar, activeServiceBar, activePersonBar, summaryFilter]);

  // ── Open mails (filter closed status; scope to own for data entry) ─────────────
  const openMails = useMemo(() => {
    const closedIds = new Set(
      (lovData['Mail Status'] || [])
        .filter(s => s.label.toLowerCase().includes('closed'))
        .map(s => Number(s.value))
    );
    let filtered = closedIds.size > 0 ? mails.filter(m => !closedIds.has(m.status_id ?? -1)) : mails;
    if (isDataEntry && myEmployeeId !== null) {
      filtered = filtered.filter(m => m.assigned_to === myEmployeeId);
    }
    return filtered;
  }, [mails, lovData, isDataEntry, myEmployeeId]);

  // ── Open calls (scope to own for data entry) ────────────────────────────────────
  const openCalls = useMemo(() => {
    if (isDataEntry && myEmployeeId !== null) {
      return calls.filter(c => c.assigned_to === myEmployeeId);
    }
    return calls;
  }, [calls, isDataEntry, myEmployeeId]);

  // ── Mail charts ─────────────────────────────────────────────────────────────────
  const mailAgeBucketData = useMemo(() => {
    const counts: Record<string, number> = {};
    openMails.forEach(m => { const b = getAgeBucket(m.received_at); counts[b] = (counts[b] || 0) + 1; });
    return AGE_BUCKET_ORDER.filter(b => counts[b]).map(b => ({ label: b, value: counts[b], color: AGE_BUCKET_COLORS[b] || '#94a3b8' }));
  }, [openMails]);

  const mailPersonData = useMemo(() => {
    const counts: Record<string, number> = {};
    openMails.forEach(m => {
      const name = m.assigned_to ? (employeeMap.get(m.assigned_to) || `Emp-${m.assigned_to}`) : 'Unassigned';
      counts[name] = (counts[name] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 12)
      .map(([label, value], i) => ({ label, value, color: label === 'Unassigned' ? '#ef4444' : PERSON_COLORS[i % PERSON_COLORS.length] }));
  }, [openMails, employeeMap]);

  // ── Call charts ─────────────────────────────────────────────────────────────────
  const callAgeBucketData = useMemo(() => {
    const counts: Record<string, number> = {};
    openCalls.forEach(c => { const b = getAgeBucket(c.time_stamp); counts[b] = (counts[b] || 0) + 1; });
    return AGE_BUCKET_ORDER.filter(b => counts[b]).map(b => ({ label: b, value: counts[b], color: AGE_BUCKET_COLORS[b] || '#94a3b8' }));
  }, [openCalls]);

  const callPersonData = useMemo(() => {
    const counts: Record<string, number> = {};
    openCalls.forEach(c => {
      const name = c.assigned_to ? (employeeMap.get(c.assigned_to) || `Emp-${c.assigned_to}`) : 'Unassigned';
      counts[name] = (counts[name] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 12)
      .map(([label, value], i) => ({ label, value, color: label === 'Unassigned' ? '#ef4444' : PERSON_COLORS[i % PERSON_COLORS.length] }));
  }, [openCalls, employeeMap]);

  const closeDrilldown = useCallback(() => {
    setDrilldownSource(null); setActiveDateBar(null); setActiveServiceBar(null);
    setActivePersonBar(null); setSummaryFilter(null);
  }, []);

  const scrollToDrilldown = () => setTimeout(() => drilldownRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80);

  const handleDateBarClick = useCallback((label: string) => {
    if (drilldownSource === 'date' && activeDateBar === label) { closeDrilldown(); return; }
    setActiveDateBar(label); setActiveServiceBar(null); setActivePersonBar(null); setSummaryFilter(null);
    setDrilldownSource('date'); scrollToDrilldown();
  }, [drilldownSource, activeDateBar, closeDrilldown]);

  const handleServiceBarClick = useCallback((label: string) => {
    if (drilldownSource === 'service' && activeServiceBar === label) { closeDrilldown(); return; }
    setActiveServiceBar(label); setActiveDateBar(null); setActivePersonBar(null); setSummaryFilter(null);
    setDrilldownSource('service'); scrollToDrilldown();
  }, [drilldownSource, activeServiceBar, closeDrilldown]);

  const handlePersonBarClick = useCallback((label: string) => {
    if (drilldownSource === 'person' && activePersonBar === label) { closeDrilldown(); return; }
    setActivePersonBar(label); setActiveDateBar(null); setActiveServiceBar(null); setSummaryFilter(null);
    setDrilldownSource('person'); scrollToDrilldown();
  }, [drilldownSource, activePersonBar, closeDrilldown]);

  const handleSummaryClick = useCallback((filter: string) => {
    if (drilldownSource === 'summary' && summaryFilter === filter) { closeDrilldown(); return; }
    setSummaryFilter(filter); setActiveDateBar(null); setActiveServiceBar(null); setActivePersonBar(null);
    setDrilldownSource('summary'); scrollToDrilldown();
  }, [drilldownSource, summaryFilter, closeDrilldown]);

  return (
    <div className="min-h-screen bg-slate-50">
      <PageHeader category="Dashboard" title="Overview" sticky />

      <div className="px-6 py-6 space-y-6 max-w-screen-2xl mx-auto">

        {/* ── Page Title ── */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-800">Overview</h1>
            <p className="text-sm text-slate-400 mt-0.5">Monitor Tasks, Mails and Calls across the team</p>
          </div>
          <button
            onClick={() => { fetchTasks(); fetchMails(); fetchCalls(); fetchDeStats(); }}
            disabled={loading || mailsLoading || callsLoading || deStatsLoading}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-600 border border-indigo-200 rounded-xl hover:bg-indigo-50 disabled:opacity-50 transition"
          >
            <span className={loading || mailsLoading || callsLoading || deStatsLoading ? 'animate-spin inline-block' : ''}>↻</span> Refresh
          </button>
        </div>

        {/* ══ Data Entry Dashboard ═══════════════════════════════════════ */}
        {isDataEntry && (
          <>
            {/* ── Today's Productivity ── */}
            <section>
              <div className="flex items-center gap-2 mb-3">
                <div className="w-1 h-6 rounded-full bg-gradient-to-b from-amber-400 to-amber-600" />
                <h2 className="text-base font-bold text-slate-800">My Work Today</h2>
                {deStatsLoading && <span className="text-[11px] text-slate-400 animate-pulse">loading…</span>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-white rounded-2xl px-5 py-4 shadow-sm border border-slate-100 flex items-center gap-4">
                  <div className="w-11 h-11 rounded-xl flex items-center justify-center text-xl bg-emerald-100">🧾</div>
                  <div>
                    <p className="text-2xl font-extrabold text-slate-800 leading-none">{invValidatedToday}</p>
                    <p className="text-xs font-medium text-slate-500 mt-0.5">Invoices Validated</p>
                  </div>
                </div>
                <div className="bg-white rounded-2xl px-5 py-4 shadow-sm border border-slate-100 flex items-center gap-4">
                  <div className="w-11 h-11 rounded-xl flex items-center justify-center text-xl bg-teal-100">✅</div>
                  <div>
                    <p className="text-2xl font-extrabold text-slate-800 leading-none">{stmtErrorsCorrectedToday}</p>
                    <p className="text-xs font-medium text-slate-500 mt-0.5">Stmt Errors Corrected</p>
                  </div>
                </div>
              </div>
            </section>

            {/* ── Pending Work Queue ── */}
            <section>
              <div className="flex items-center gap-2 mb-3">
                <div className="w-1 h-6 rounded-full bg-gradient-to-b from-rose-400 to-rose-600" />
                <h2 className="text-base font-bold text-slate-800">Pending Work</h2>
                {deStatsLoading && <span className="text-[11px] text-slate-400 animate-pulse">loading…</span>}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {/* Pending Invoices */}
                <a href="/gst/invoices" className="bg-white rounded-2xl px-5 py-4 shadow-sm border border-slate-100 flex items-center gap-4 hover:shadow-md hover:border-indigo-200 transition group">
                  <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-xl shrink-0 ${pendingInvoices > 0 ? 'bg-amber-100' : 'bg-slate-100'}`}>📄</div>
                  <div>
                    {deStatsLoading
                      ? <div className="h-6 w-10 bg-slate-100 rounded animate-pulse mb-1" />
                      : <p className={`text-2xl font-extrabold leading-none ${pendingInvoices > 0 ? 'text-amber-700' : 'text-slate-800'}`}>{pendingInvoices}</p>
                    }
                    <p className="text-xs font-medium text-slate-500 mt-0.5">Invoices Pending</p>
                    <p className="text-[10px] text-indigo-500 font-semibold mt-1 group-hover:underline">Open ↗</p>
                  </div>
                </a>
                {/* Pending Stmt Errors */}
                <a href="/finance/stmt-errors" className="bg-white rounded-2xl px-5 py-4 shadow-sm border border-slate-100 flex items-center gap-4 hover:shadow-md hover:border-indigo-200 transition group">
                  <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-xl shrink-0 ${pendingStmtErrors > 0 ? 'bg-rose-100' : 'bg-slate-100'}`}>⚠️</div>
                  <div>
                    {deStatsLoading
                      ? <div className="h-6 w-10 bg-slate-100 rounded animate-pulse mb-1" />
                      : <p className={`text-2xl font-extrabold leading-none ${pendingStmtErrors > 0 ? 'text-rose-700' : 'text-slate-800'}`}>{pendingStmtErrors}</p>
                    }
                    <p className="text-xs font-medium text-slate-500 mt-0.5">Stmt Errors Pending</p>
                    <p className="text-[10px] text-indigo-500 font-semibold mt-1 group-hover:underline">Open ↗</p>
                  </div>
                </a>
                {/* GST Verification shortcut */}
                <a href="/gst/verification" className="bg-white rounded-2xl px-5 py-4 shadow-sm border border-slate-100 flex items-center gap-4 hover:shadow-md hover:border-indigo-200 transition group">
                  <div className="w-11 h-11 rounded-xl flex items-center justify-center text-xl bg-violet-100 shrink-0">🔍</div>
                  <div>
                    <p className="text-sm font-bold text-slate-700 leading-tight">GST<br/>Verification</p>
                    <p className="text-[10px] text-indigo-500 font-semibold mt-2 group-hover:underline">Open ↗</p>
                  </div>
                </a>
                {/* Stmt Import shortcut */}
                <a href="/finance/stmt-import" className="bg-white rounded-2xl px-5 py-4 shadow-sm border border-slate-100 flex items-center gap-4 hover:shadow-md hover:border-indigo-200 transition group">
                  <div className="w-11 h-11 rounded-xl flex items-center justify-center text-xl bg-sky-100 shrink-0">📥</div>
                  <div>
                    <p className="text-sm font-bold text-slate-700 leading-tight">Stmt<br/>Import</p>
                    <p className="text-[10px] text-indigo-500 font-semibold mt-2 group-hover:underline">Open ↗</p>
                  </div>
                </a>
              </div>
            </section>
          </>
        )}

        {/* ══════════════════════════ TASKS ═══════════════════════════════ */}
        <section className="space-y-4">

          {/* Section header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-1 h-6 rounded-full bg-gradient-to-b from-indigo-500 to-indigo-700" />
              <h2 className="text-base font-bold text-slate-800">Tasks</h2>
              {!loading && (
                <span className="bg-indigo-100 text-indigo-700 text-xs font-bold px-2.5 py-0.5 rounded-full">{openTasks.length} open</span>
              )}
            </div>
            {/* View toggle */}
            <div className="flex items-center bg-slate-100 rounded-xl p-1 gap-0.5">
              {(['all', 'unassigned'] as const).map(v => (
                <button
                  key={v}
                  onClick={() => { setTaskView(v); closeDrilldown(); }}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all ${taskView === v ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  {v === 'all' ? 'All Open' : 'Unassigned'}
                </button>
              ))}
            </div>
          </div>

          {/* Summary cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <SummaryCard label={isDataEntry ? 'My Tasks' : 'Total Open'} value={summary.total} icon="📋" colorClass="bg-indigo-100" onClick={() => handleSummaryClick('total')} active={drilldownSource === 'summary' && summaryFilter === 'total'} />
            <SummaryCard label="Unassigned" value={summary.unassigned} icon="👤" colorClass="bg-red-100" onClick={() => handleSummaryClick('unassigned')} active={drilldownSource === 'summary' && summaryFilter === 'unassigned'} />
            <SummaryCard label="Overdue" value={summary.overdue} icon="⚠️" colorClass="bg-orange-100" onClick={() => handleSummaryClick('overdue')} active={drilldownSource === 'summary' && summaryFilter === 'overdue'} />
            <SummaryCard label="Due Today" value={summary.dueToday} icon="📅" colorClass="bg-yellow-100" onClick={() => handleSummaryClick('dueToday')} active={drilldownSource === 'summary' && summaryFilter === 'dueToday'} />
          </div>

          {/* Three charts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">

            {/* Chart 1 — By Target Date */}
            <ChartPanel title="By Target Date" subtitle="Click a bar to drill down" isLoading={loading}>
              {!loading && dateBucketData.length === 0
                ? <div className="text-center py-10 text-slate-400 text-sm">No tasks</div>
                : <>
                    <BarChart data={dateBucketData} onBarClick={handleDateBarClick} activeBar={activeDateBar} />
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {dateBucketData.map(d => (
                        <span
                          key={d.label}
                          onClick={() => handleDateBarClick(d.label)}
                          className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer"
                          style={{ backgroundColor: d.color + '22', color: d.color, outline: activeDateBar === d.label ? `2px solid ${d.color}` : 'none' }}
                        >
                          <span className="w-1.5 h-1.5 rounded-full inline-block shrink-0" style={{ backgroundColor: d.color }} />
                          {d.label} <strong>{d.value}</strong>
                        </span>
                      ))}
                    </div>
                  </>
              }
            </ChartPanel>

            {/* Chart 2 — By Service */}
            <ChartPanel title="By Service" subtitle="Click a row to drill down" isLoading={loading}>
              {!loading && serviceData.length === 0
                ? <div className="text-center py-10 text-slate-400 text-sm">No tasks</div>
                : <div className="overflow-y-auto max-h-60 pr-1">
                    <HBarChart data={serviceData} onBarClick={handleServiceBarClick} activeBar={activeServiceBar} />
                  </div>
              }
            </ChartPanel>

            {/* Chart 3 — By Assigned Person (hidden for data entry users) */}
            {!isDataEntry && (
              <ChartPanel title="By Assigned Person" subtitle="Click a row to drill down" isLoading={loading}>
                {!loading && personData.length === 0
                  ? <div className="text-center py-10 text-slate-400 text-sm">No tasks</div>
                  : <div className="overflow-y-auto max-h-60 pr-1">
                      <HBarChart data={personData} onBarClick={handlePersonBarClick} activeBar={activePersonBar} />
                    </div>
                }
              </ChartPanel>
            )}

          </div>

          {/* Drilldown table */}
          {drilldownSource && (
            <div ref={drilldownRef}>
              <DrilldownTable
                tasks={drilldownTasks}
                title={drilldownTitle}
                onClose={closeDrilldown}
                employeeMap={employeeMap}
                lovData={lovData}
              />
            </div>
          )}

        </section>

        {/* ══════════════════════════ MAILS ═══════════════════════════════ */}
        {!isDataEntry && <section>
          <div className="flex items-center gap-2 mb-4">
            <div className="w-1 h-6 rounded-full bg-gradient-to-b from-sky-500 to-sky-700" />
            <h2 className="text-base font-bold text-slate-800">Mails</h2>
            {!mailsLoading && (
              <span className="bg-sky-100 text-sky-700 text-xs font-bold px-2.5 py-0.5 rounded-full">{openMails.length} open</span>
            )}
          </div>
          <div className={`grid gap-4 ${isDataEntry ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'}`}>
            <ChartPanel title="By Age (Days Since Received)" subtitle="Days since mail was received" isLoading={mailsLoading}>
              {!mailsLoading && mailAgeBucketData.length === 0
                ? <div className="text-center py-10 text-slate-400 text-sm">No open mails</div>
                : <BarChart data={mailAgeBucketData} onBarClick={() => {}} activeBar={null} />
              }
            </ChartPanel>
            {!isDataEntry && (
              <ChartPanel title="By Assigned Person" subtitle="" isLoading={mailsLoading}>
                {!mailsLoading && mailPersonData.length === 0
                  ? <div className="text-center py-10 text-slate-400 text-sm">No open mails</div>
                  : <div className="overflow-y-auto max-h-60 pr-1">
                      <HBarChart data={mailPersonData} onBarClick={() => {}} activeBar={null} />
                    </div>
                }
              </ChartPanel>
            )}
          </div>
        </section>}

        {/* ══════════════════════════ CALLS ═══════════════════════════════ */}
        {!isDataEntry && <section className="pb-10">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-1 h-6 rounded-full bg-gradient-to-b from-emerald-500 to-emerald-700" />
            <h2 className="text-base font-bold text-slate-800">Calls</h2>
            {!callsLoading && (
              <span className="bg-emerald-100 text-emerald-700 text-xs font-bold px-2.5 py-0.5 rounded-full">{openCalls.length} open</span>
            )}
          </div>
          <div className={`grid gap-4 ${isDataEntry ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'}`}>
            <ChartPanel title="By Age (Days Since Received)" subtitle="Days since call was received" isLoading={callsLoading}>
              {!callsLoading && callAgeBucketData.length === 0
                ? <div className="text-center py-10 text-slate-400 text-sm">No open calls</div>
                : <BarChart data={callAgeBucketData} onBarClick={() => {}} activeBar={null} />
              }
            </ChartPanel>
            {!isDataEntry && (
              <ChartPanel title="By Assigned Person" subtitle="" isLoading={callsLoading}>
                {!callsLoading && callPersonData.length === 0
                  ? <div className="text-center py-10 text-slate-400 text-sm">No open calls</div>
                  : <div className="overflow-y-auto max-h-60 pr-1">
                      <HBarChart data={callPersonData} onBarClick={() => {}} activeBar={null} />
                    </div>
                }
              </ChartPanel>
            )}
          </div>
        </section>}

      </div>
    </div>
  );
}
