"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { formatDateLong as formatDate } from "@/app/lib/utils";
import PageHeader from "../../components/PageHeader";
import SearchSelect from "@/app/components/SearchSelect";
import LoadingCard from "@/app/components/LoadingCard";

// ─── Types ────────────────────────────────────────────────────────────────────

interface UploadRow {
  doc_id: string;
  stmt_frm: string | null;
  stmt_to: string | null;
  fin_year: string | null;
  loaded_to_interface: boolean | null;
  interface_processed: boolean | null;
  approved_flag: boolean | null;
  processing_status: string | null;
  processing_error: string | null;
  creation_date: string;
  account_t: {
    account_number: string;
  } | null;
  fin_ins_t: { ins_short_name: string } | null;
  client_t: { trade_name: string } | null;
  created_by: number | null;
}

interface UserMatrixRow {
  userId: number | null;
  userName: string;
  total: number;
  pending: number;
  loaded: number;
  processed: number;
  approved: number;
  errors: number;
  uploads: UploadRow[];
}

interface ClientOption { label: string; value: number }

// ─── GQL ─────────────────────────────────────────────────────────────────────

const Q_CLIENTS = `query PS_Clients {
  party_client_t(where: { active_flag: { _eq: true } }, order_by: { trade_name: asc }) {
    client_id
    trade_name
  }
}`;

const Q_USERS = `query PS_Users {
  sysadmin_user_t(where: { active_flag: { _eq: true } }) {
    user_id
    user_name
  }
}`;

// Two variants: with and without client filter to avoid _eq:null on Int column
const Q_UPLOADS_ALL = `query PS_Uploads_All($finYear: String) {
  file_file_upload_t(
    where: { fin_year: { _eq: $finYear } }
    order_by: { creation_date: desc }
  ) {
    doc_id stmt_frm stmt_to fin_year
    loaded_to_interface interface_processed approved_flag
    processing_status processing_error creation_date
    account_t { account_number }
    fin_ins_t { ins_short_name }
    client_t { trade_name }
    created_by
  }
}`;

const Q_UPLOADS_CLIENT = `query PS_Uploads_Client($finYear: String, $clientId: Int!) {
  file_file_upload_t(
    where: { fin_year: { _eq: $finYear }, client_id: { _eq: $clientId } }
    order_by: { creation_date: desc }
  ) {
    doc_id stmt_frm stmt_to fin_year
    loaded_to_interface interface_processed approved_flag
    processing_status processing_error creation_date
    account_t { account_number }
    fin_ins_t { ins_short_name }
    client_t { trade_name }
    created_by
  }
}`;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function finYearOptions() {
  const now = new Date();
  const curFY = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return Array.from({ length: 5 }, (_, i) => {
    const y = curFY - i;
    const label = `FY ${y}-${String(y + 1).slice(-2)}`;
    return { label, value: `${y}-${String(y + 1).slice(-2)}` };
  });
}
const FY_OPTIONS = finYearOptions();

function classifyRow(row: UploadRow): "approved" | "processed" | "loaded" | "errors" | "pending" {
  if (row.approved_flag) return "approved";
  if (row.interface_processed) return "processed";
  if (row.loaded_to_interface) return "loaded";
  if (row.processing_error) return "errors";
  return "pending";
}

function statusBadge(row: UploadRow) {
  const cls = classifyRow(row);
  const map = {
    approved: { label: "Approved", cls: "bg-emerald-100 text-emerald-800" },
    processed: { label: "Processed", cls: "bg-blue-100 text-blue-800" },
    loaded: { label: "Loaded", cls: "bg-sky-100 text-sky-800" },
    errors: { label: "Error", cls: "bg-red-100 text-red-800" },
    pending: { label: row.processing_status ?? "Pending", cls: "bg-gray-100 text-gray-600" },
  };
  return map[cls];
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function ProcessingStatusPage() {
  const { status: sessionStatus } = useSession();
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [userMap, setUserMap] = useState<Map<number, string>>(new Map());
  const [selectedClient, setSelectedClient] = useState<number | null>(null);
  const [selectedFY, setSelectedFY] = useState<string>(FY_OPTIONS[0].value);
  const [uploads, setUploads] = useState<UploadRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // expandedUser: userId key (null → unknown users row)
  const [expandedUser, setExpandedUser] = useState<string | null>(null);
  const [expandedUpload, setExpandedUpload] = useState<string | null>(null);

  // Load clients + users
  useEffect(() => {
    if (sessionStatus !== "authenticated") return;
    gql(Q_CLIENTS, {})
      .then((d: { party_client_t: { client_id: number; trade_name: string }[] }) =>
        setClients(d.party_client_t.map((c) => ({ label: c.trade_name, value: c.client_id })))
      )
      .catch(() => {});
    gql(Q_USERS, {})
      .then((d: { sysadmin_user_t: { user_id: number; user_name: string }[] }) => {
        const m = new Map<number, string>();
        d.sysadmin_user_t.forEach((u) => m.set(u.user_id, u.user_name));
        setUserMap(m);
      })
      .catch(() => {});
  }, [sessionStatus]);

  const loadUploads = useCallback(async () => {
    if (sessionStatus !== "authenticated") return;
    setLoading(true);
    setError(null);
    try {
      let d: any;
      if (selectedClient) {
        d = await gql(Q_UPLOADS_CLIENT, { finYear: selectedFY, clientId: selectedClient });
      } else {
        d = await gql(Q_UPLOADS_ALL, { finYear: selectedFY });
      }
      setUploads(d.file_file_upload_t ?? []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load data");
    } finally {
      setLoading(false);
    }
  }, [sessionStatus, selectedClient, selectedFY]);

  useEffect(() => { loadUploads(); }, [loadUploads]);

  // Build user-wise matrix
  const matrix = useMemo((): UserMatrixRow[] => {
    const byUser = new Map<string, UserMatrixRow>();
    for (const row of uploads) {
      const key = row.created_by != null ? String(row.created_by) : "__unknown__";
      if (!byUser.has(key)) {
        byUser.set(key, {
          userId: row.created_by,
          userName: row.created_by != null
            ? (userMap.get(row.created_by) ?? `User #${row.created_by}`)
            : "Unknown",
          total: 0, pending: 0, loaded: 0, processed: 0, approved: 0, errors: 0,
          uploads: [],
        });
      }
      const entry = byUser.get(key)!;
      entry.total++;
      entry[classifyRow(row)]++;
      entry.uploads.push(row);
    }
    return Array.from(byUser.values()).sort((a, b) => b.total - a.total);
  }, [uploads, userMap]);

  // Grand totals
  const totals = useMemo(() => matrix.reduce(
    (acc, r) => ({
      total: acc.total + r.total,
      pending: acc.pending + r.pending,
      loaded: acc.loaded + r.loaded,
      processed: acc.processed + r.processed,
      approved: acc.approved + r.approved,
      errors: acc.errors + r.errors,
    }),
    { total: 0, pending: 0, loaded: 0, processed: 0, approved: 0, errors: 0 }
  ), [matrix]);

  if (sessionStatus === "loading") return <LoadingCard />;

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader category="Finance" title="Statement Processing Status" />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Filters */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 flex flex-wrap gap-4 items-end">
          <div className="w-48">
            <label className="block text-xs font-medium text-gray-500 mb-1">Financial Year</label>
            <select
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
              value={selectedFY}
              onChange={(e) => setSelectedFY(e.target.value)}
            >
              {FY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
          <div className="flex-1 min-w-[240px]">
            <label className="block text-xs font-medium text-gray-500 mb-1">Client (optional)</label>
            <SearchSelect
              options={clients}
              value={selectedClient != null ? String(selectedClient) : ""}
              onChange={(v) => setSelectedClient(v ? Number(v) : null)}
              placeholder="All clients…"
            />
          </div>
          {selectedClient && (
            <button
              className="text-xs text-gray-400 hover:text-gray-600 underline"
              onClick={() => setSelectedClient(null)}
            >
              Clear filter
            </button>
          )}
        </div>

        {/* Grand totals strip */}
        {uploads.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: "Total", count: totals.total, cls: "bg-slate-700 text-white" },
              { label: "Pending", count: totals.pending, cls: "bg-gray-100 text-gray-700" },
              { label: "Loaded", count: totals.loaded, cls: "bg-sky-100 text-sky-800" },
              { label: "Processed", count: totals.processed, cls: "bg-blue-100 text-blue-800" },
              { label: "Errors", count: totals.errors, cls: "bg-red-100 text-red-800" },
              { label: "Approved", count: totals.approved, cls: "bg-emerald-100 text-emerald-800" },
            ].map((s) => (
              <div key={s.label} className={`rounded-xl p-4 text-center ${s.cls}`}>
                <div className="text-2xl font-bold">{s.count}</div>
                <div className="text-xs mt-1 font-medium">{s.label}</div>
              </div>
            ))}
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700 text-sm">{error}</div>
        )}

        {/* User-wise matrix */}
        {loading ? (
          <LoadingCard />
        ) : uploads.length === 0 ? (
          <div className="text-center py-20 text-gray-400">No uploads found for the selected period</div>
        ) : (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            {/* Matrix header */}
            <table className="w-full text-sm">
              <thead className="bg-slate-700 text-white">
                <tr>
                  <th className="text-left px-4 py-3">Uploaded By</th>
                  <th className="text-center px-3 py-3">Total</th>
                  <th className="text-center px-3 py-3">Pending</th>
                  <th className="text-center px-3 py-3">Loaded</th>
                  <th className="text-center px-3 py-3">Processed</th>
                  <th className="text-center px-3 py-3">Approved</th>
                  <th className="text-center px-3 py-3">Errors</th>
                  <th className="text-center px-3 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {matrix.map((userRow) => {
                  const userKey = userRow.userId != null ? String(userRow.userId) : "__unknown__";
                  const isExpanded = expandedUser === userKey;
                  return (
                    <React.Fragment key={userKey}>
                      {/* User summary row */}
                      <tr
                        className="hover:bg-gray-50 cursor-pointer"
                        onClick={() => {
                          setExpandedUser(isExpanded ? null : userKey);
                          setExpandedUpload(null);
                        }}
                      >
                        <td className="px-4 py-3 font-medium text-gray-800">{userRow.userName}</td>
                        <td className="px-3 py-3 text-center font-semibold text-gray-700">{userRow.total}</td>
                        <td className="px-3 py-3 text-center">
                          {userRow.pending > 0
                            ? <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-600">{userRow.pending}</span>
                            : <span className="text-gray-300">—</span>}
                        </td>
                        <td className="px-3 py-3 text-center">
                          {userRow.loaded > 0
                            ? <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-sky-100 text-sky-800">{userRow.loaded}</span>
                            : <span className="text-gray-300">—</span>}
                        </td>
                        <td className="px-3 py-3 text-center">
                          {userRow.processed > 0
                            ? <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800">{userRow.processed}</span>
                            : <span className="text-gray-300">—</span>}
                        </td>
                        <td className="px-3 py-3 text-center">
                          {userRow.approved > 0
                            ? <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">{userRow.approved}</span>
                            : <span className="text-gray-300">—</span>}
                        </td>
                        <td className="px-3 py-3 text-center">
                          {userRow.errors > 0
                            ? <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-800">{userRow.errors}</span>
                            : <span className="text-gray-300">—</span>}
                        </td>
                        <td className="px-3 py-3 text-center text-gray-400 text-xs">
                          {isExpanded ? "▲" : "▼"}
                        </td>
                      </tr>

                      {/* Expanded: individual uploads for this user */}
                      {isExpanded && (
                        <tr>
                          <td colSpan={8} className="p-0">
                            <div className="bg-slate-50 border-t border-b border-gray-200">
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="bg-slate-100 text-gray-500">
                                    <th className="text-left px-6 py-2 font-medium">Client</th>
                                    <th className="text-left px-4 py-2 font-medium">Bank / Account</th>
                                    <th className="text-left px-4 py-2 font-medium">Period</th>
                                    <th className="text-left px-4 py-2 font-medium">FY</th>
                                    <th className="text-left px-4 py-2 font-medium">Status</th>
                                    <th className="text-left px-4 py-2 font-medium">Uploaded On</th>
                                    <th className="text-center px-4 py-2 font-medium"></th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-200">
                                  {userRow.uploads.map((row) => {
                                    const badge = statusBadge(row);
                                    const isDetailExpanded = expandedUpload === row.doc_id;
                                    return (
                                      <React.Fragment key={row.doc_id}>
                                        <tr
                                          className="hover:bg-white cursor-pointer"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setExpandedUpload(isDetailExpanded ? null : row.doc_id);
                                          }}
                                        >
                                          <td className="px-6 py-2 text-gray-700">{row.client_t?.trade_name ?? "—"}</td>
                                          <td className="px-4 py-2">
                                            <div className="font-medium text-gray-700">{row.fin_ins_t?.ins_short_name ?? "—"}</div>
                                            <div className="text-gray-400">{row.account_t?.account_number ?? "—"}</div>
                                          </td>
                                          <td className="px-4 py-2 text-gray-600">
                                            {row.stmt_frm && row.stmt_to
                                              ? `${formatDate(row.stmt_frm)} – ${formatDate(row.stmt_to)}`
                                              : "—"}
                                          </td>
                                          <td className="px-4 py-2 text-gray-500">{row.fin_year ?? "—"}</td>
                                          <td className="px-4 py-2">
                                            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${badge.cls}`}>
                                              {badge.label}
                                            </span>
                                          </td>
                                          <td className="px-4 py-2 text-gray-400">{formatDate(row.creation_date)}</td>
                                          <td className="px-4 py-2 text-center text-gray-400">
                                            {isDetailExpanded ? "▲" : "▼"}
                                          </td>
                                        </tr>
                                        {isDetailExpanded && (
                                          <tr>
                                            <td colSpan={7} className="px-8 py-3 bg-white">
                                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                                                <div>
                                                  <span className="text-gray-400">Processing Status</span>
                                                  <div className="font-medium text-gray-700 mt-0.5">{row.processing_status ?? "—"}</div>
                                                </div>
                                                <div>
                                                  <span className="text-gray-400">Loaded to Interface</span>
                                                  <div className="font-medium text-gray-700 mt-0.5">{row.loaded_to_interface ? "Yes" : "No"}</div>
                                                </div>
                                                <div>
                                                  <span className="text-gray-400">Interface Processed</span>
                                                  <div className="font-medium text-gray-700 mt-0.5">{row.interface_processed ? "Yes" : "No"}</div>
                                                </div>
                                                <div>
                                                  <span className="text-gray-400">Approved</span>
                                                  <div className="font-medium text-gray-700 mt-0.5">{row.approved_flag ? "Yes" : "No"}</div>
                                                </div>
                                                {row.processing_error && (
                                                  <div className="col-span-4">
                                                    <span className="text-red-400">Error</span>
                                                    <div className="text-red-700 mt-1 bg-red-50 rounded p-2 font-mono">
                                                      {row.processing_error}
                                                    </div>
                                                  </div>
                                                )}
                                              </div>
                                            </td>
                                          </tr>
                                        )}
                                      </React.Fragment>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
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
