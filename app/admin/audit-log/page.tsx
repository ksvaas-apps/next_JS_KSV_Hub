"use client";

import { useState, useEffect, useCallback } from "react";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { formatDateTime } from "@/app/lib/utils";
import PageHeader from "../../components/PageHeader";
import LoadingCard from "@/app/components/LoadingCard";

// ─── Types ────────────────────────────────────────────────────────────────────

interface LogEntry {
  id: number;
  called_at: string;
  obj_name: string;
  request: Record<string, unknown> | null;
  response: Record<string, unknown> | null;
  sysadmin_user_t: { user_name: string } | null;
}

// ─── GQL ─────────────────────────────────────────────────────────────────────

const Q_LOGS = `query AuditLogs($limit: Int!, $offset: Int!, $objName: String, $userId: Int) {
  sysadmin_hasura_obj_exe_t(
    where: {
      obj_name: { _ilike: $objName }
      user_id: { _eq: $userId }
    }
    order_by: { called_at: desc }
    limit: $limit
    offset: $offset
  ) {
    id
    called_at
    obj_name
    request
    response
    sysadmin_user_t { user_name }
  }
  sysadmin_hasura_obj_exe_t_aggregate(
    where: {
      obj_name: { _ilike: $objName }
      user_id: { _eq: $userId }
    }
  ) {
    aggregate { count }
  }
}`;

const Q_USERS = `query AuditUsers {
  sysadmin_user_t(where: { active_flag: { _eq: true } }, order_by: { user_name: asc }) {
    user_id
    user_name
  }
}`;

// ─── Component ────────────────────────────────────────────────────────────────

const PAGE_SIZE = 50;

export default function AuditLogPage() {
  const { data: session, status: sessionStatus } = useSession();
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [objFilter, setObjFilter] = useState("");
  const [userFilter, setUserFilter] = useState<number | null>(null);
  const [users, setUsers] = useState<{ user_id: number; user_name: string }[]>([]);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  useEffect(() => {
    if (sessionStatus !== "authenticated") return;
    gql(Q_USERS, {}, "/admin/audit-log")
      .then((d: { sysadmin_user_t: { user_id: number; user_name: string }[] }) =>
        setUsers(d.sysadmin_user_t)
      )
      .catch(() => {});
  }, [sessionStatus]);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const vars: Record<string, unknown> = {
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
        objName: objFilter ? `%${objFilter}%` : "%",
      };
      if (userFilter) vars.userId = userFilter;
      const d = await gql(Q_LOGS, vars, "/admin/audit-log");
      setLogs(d.sysadmin_hasura_obj_exe_t ?? []);
      setTotal(d.sysadmin_hasura_obj_exe_t_aggregate?.aggregate?.count ?? 0);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load logs");
    } finally {
      setLoading(false);
    }
  }, [page, objFilter, userFilter]);

  useEffect(() => { loadLogs(); }, [loadLogs]);

  const totalPages = Math.ceil(total / PAGE_SIZE);

  if (sessionStatus === "loading") return <LoadingCard />;

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader title="Audit Log Viewer" subtitle="View system activity and API call history" />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Filters */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 flex flex-wrap gap-4 items-end">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs font-medium text-gray-500 mb-1">Object / Action Name</label>
            <input
              type="text"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              placeholder="Search by object name…"
              value={objFilter}
              onChange={(e) => { setObjFilter(e.target.value); setPage(0); }}
            />
          </div>
          <div className="w-48">
            <label className="block text-xs font-medium text-gray-500 mb-1">User</label>
            <select
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              value={userFilter ?? ""}
              onChange={(e) => { setUserFilter(e.target.value ? Number(e.target.value) : null); setPage(0); }}
            >
              <option value="">All Users</option>
              {users.map((u) => <option key={u.user_id} value={u.user_id}>{u.user_name}</option>)}
            </select>
          </div>
          <button
            onClick={() => { setPage(0); loadLogs(); }}
            className="px-4 py-2 bg-slate-700 text-white rounded-lg text-sm hover:bg-slate-800 transition-colors"
          >
            Search
          </button>
        </div>

        {/* Total count */}
        <div className="text-sm text-gray-500">
          Showing <strong>{logs.length}</strong> of <strong>{total}</strong> log entries
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700 text-sm">{error}</div>
        )}

        {loading ? (
          <LoadingCard />
        ) : (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-700 text-white">
                <tr>
                  <th className="text-left px-4 py-3">Timestamp</th>
                  <th className="text-left px-4 py-3">User</th>
                  <th className="text-left px-4 py-3">Object / Action</th>
                  <th className="text-center px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="text-center py-12 text-gray-400">No log entries found</td>
                  </tr>
                ) : (
                  logs.map((log) => {
                    const isExpanded = expandedId === log.id;
                    return (
                      <>
                        <tr
                          key={log.id}
                          className="hover:bg-gray-50 cursor-pointer"
                          onClick={() => setExpandedId(isExpanded ? null : log.id)}
                        >
                          <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">
                            {formatDateTime(log.called_at)}
                          </td>
                          <td className="px-4 py-3 text-gray-700 font-medium">
                            {log.sysadmin_user_t?.user_name ?? `User #${log.id}`}
                          </td>
                          <td className="px-4 py-3 text-gray-600 font-mono text-xs">{log.obj_name}</td>
                          <td className="px-4 py-3 text-center text-gray-400">
                            {isExpanded ? "▲" : "▼"}
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr key={`${log.id}-detail`} className="bg-slate-50">
                            <td colSpan={4} className="px-6 py-4">
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                  <div className="text-xs font-semibold text-gray-500 mb-1 uppercase tracking-wide">
                                    Request
                                  </div>
                                  <pre className="text-xs bg-white border border-gray-200 rounded p-3 overflow-auto max-h-40 font-mono text-gray-700">
                                    {JSON.stringify(log.request, null, 2)}
                                  </pre>
                                </div>
                                <div>
                                  <div className="text-xs font-semibold text-gray-500 mb-1 uppercase tracking-wide">
                                    Response
                                  </div>
                                  <pre className="text-xs bg-white border border-gray-200 rounded p-3 overflow-auto max-h-40 font-mono text-gray-700">
                                    {JSON.stringify(log.response, null, 2)}
                                  </pre>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between">
            <button
              disabled={page === 0}
              onClick={() => setPage((p) => p - 1)}
              className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              ← Previous
            </button>
            <span className="text-sm text-gray-500">
              Page {page + 1} of {totalPages}
            </span>
            <button
              disabled={page >= totalPages - 1}
              onClick={() => setPage((p) => p + 1)}
              className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Next →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
