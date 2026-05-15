"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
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
    fin_ins_t: { ins_short_name: string } | null;
  } | null;
  client_t: { trade_name: string } | null;
  created_by_user: { user_name: string } | null;
  created_by: number | null;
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

const Q_UPLOADS = `query PS_Uploads($clientId: Int!, $finYear: String) {
  file_file_upload_t(
    where: {
      client_id: { _eq: $clientId }
      fin_year: { _eq: $finYear }
    }
    order_by: { creation_date: desc }
  ) {
    doc_id
    stmt_frm
    stmt_to
    fin_year
    loaded_to_interface
    interface_processed
    approved_flag
    processing_status
    processing_error
    creation_date
    account_t {
      account_number
      fin_ins_t { ins_short_name }
    }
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

function statusBadge(row: UploadRow) {
  if (row.approved_flag) return { label: "Approved", cls: "bg-emerald-100 text-emerald-800" };
  if (row.interface_processed) return { label: "Processed", cls: "bg-blue-100 text-blue-800" };
  if (row.loaded_to_interface) return { label: "Loaded", cls: "bg-sky-100 text-sky-800" };
  if (row.processing_error) return { label: "Error", cls: "bg-red-100 text-red-800" };
  if (row.processing_status) return { label: row.processing_status, cls: "bg-amber-100 text-amber-800" };
  return { label: "Pending", cls: "bg-gray-100 text-gray-600" };
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function ProcessingStatusPage() {
  const { data: session, status: sessionStatus } = useSession();
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [userMap, setUserMap] = useState<Map<number, string>>(new Map());
  const [selectedClient, setSelectedClient] = useState<number | null>(null);
  const [selectedFY, setSelectedFY] = useState<string>(FY_OPTIONS[0].value);
  const [uploads, setUploads] = useState<UploadRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedRow, setExpandedRow] = useState<string | null>(null);

  // Load clients
  useEffect(() => {
    if (sessionStatus !== "authenticated") return;
    gql(Q_CLIENTS, {}, "/finance/processing-status")
      .then((d: { party_client_t: { client_id: number; trade_name: string }[] }) =>
        setClients(d.party_client_t.map((c) => ({ label: c.trade_name, value: c.client_id })))
      )
      .catch(() => {});
    gql(Q_USERS, {}, "/finance/processing-status")
      .then((d: { sysadmin_user_t: { user_id: number; user_name: string }[] }) => {
        const m = new Map<number, string>();
        d.sysadmin_user_t.forEach((u) => m.set(u.user_id, u.user_name));
        setUserMap(m);
      })
      .catch(() => {});
  }, [sessionStatus]);

  const loadUploads = useCallback(async () => {
    if (!selectedClient) return;
    setLoading(true);
    setError(null);
    try {
      const vars: Record<string, unknown> = { clientId: selectedClient };
      if (selectedFY) vars.finYear = selectedFY;
      const d = await gql(Q_UPLOADS, vars, "/finance/processing-status");
      setUploads(d.file_file_upload_t ?? []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load data");
    } finally {
      setLoading(false);
    }
  }, [selectedClient, selectedFY]);

  useEffect(() => { loadUploads(); }, [loadUploads]);

  const stats = useMemo(() => {
    const total = uploads.length;
    const approved = uploads.filter((r) => r.approved_flag).length;
    const processed = uploads.filter((r) => r.interface_processed && !r.approved_flag).length;
    const loaded = uploads.filter((r) => r.loaded_to_interface && !r.interface_processed && !r.approved_flag).length;
    const errors = uploads.filter((r) => r.processing_error && !r.loaded_to_interface).length;
    const pending = total - approved - processed - loaded - errors;
    return { total, approved, processed, loaded, errors, pending };
  }, [uploads]);

  if (sessionStatus === "loading") return <LoadingCard />;

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader title="Statement Processing Status" subtitle="Track bank statement upload and processing pipeline" />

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
              {FY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Stats */}
        {selectedClient && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: "Total", count: stats.total, cls: "bg-slate-700 text-white" },
              { label: "Pending", count: stats.pending, cls: "bg-gray-100 text-gray-700" },
              { label: "Loaded", count: stats.loaded, cls: "bg-sky-100 text-sky-800" },
              { label: "Processed", count: stats.processed, cls: "bg-blue-100 text-blue-800" },
              { label: "Errors", count: stats.errors, cls: "bg-red-100 text-red-800" },
              { label: "Approved", count: stats.approved, cls: "bg-emerald-100 text-emerald-800" },
            ].map((s) => (
              <div key={s.label} className={`rounded-xl p-4 text-center ${s.cls}`}>
                <div className="text-2xl font-bold">{s.count}</div>
                <div className="text-xs mt-1 font-medium">{s.label}</div>
              </div>
            ))}
          </div>
        )}

        {/* Table */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700 text-sm">{error}</div>
        )}
        {loading ? (
          <LoadingCard />
        ) : !selectedClient ? (
          <div className="text-center py-20 text-gray-400">Select a client to view processing status</div>
        ) : uploads.length === 0 ? (
          <div className="text-center py-20 text-gray-400">No uploads found for the selected period</div>
        ) : (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-700 text-white">
                <tr>
                  <th className="text-left px-4 py-3">Bank / Account</th>
                  <th className="text-left px-4 py-3">Period</th>
                  <th className="text-left px-4 py-3">FY</th>
                  <th className="text-left px-4 py-3">Status</th>
                  <th className="text-left px-4 py-3">Uploaded By</th>
                  <th className="text-left px-4 py-3">Uploaded On</th>
                  <th className="text-center px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {uploads.map((row) => {
                  const badge = statusBadge(row);
                  const isExpanded = expandedRow === row.doc_id;
                  return (
                    <>
                      <tr
                        key={row.doc_id}
                        className="hover:bg-gray-50 cursor-pointer"
                        onClick={() => setExpandedRow(isExpanded ? null : row.doc_id)}
                      >
                        <td className="px-4 py-3">
                          <div className="font-medium text-gray-800">
                            {row.account_t?.fin_ins_t?.ins_short_name ?? "—"}
                          </div>
                          <div className="text-xs text-gray-500">{row.account_t?.account_number ?? "—"}</div>
                        </td>
                        <td className="px-4 py-3 text-gray-600">
                          {row.stmt_frm && row.stmt_to
                            ? `${formatDate(row.stmt_frm)} – ${formatDate(row.stmt_to)}`
                            : "—"}
                        </td>
                        <td className="px-4 py-3 text-gray-600">{row.fin_year ?? "—"}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-gray-600">{userMap.get(row.created_by ?? 0) ?? (row.created_by ? `User #${row.created_by}` : "—")}</td>
                        <td className="px-4 py-3 text-gray-500 text-xs">{formatDate(row.creation_date)}</td>
                        <td className="px-4 py-3 text-center text-gray-400">
                          {isExpanded ? "▲" : "▼"}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr key={`${row.doc_id}-detail`} className="bg-slate-50">
                          <td colSpan={7} className="px-6 py-4">
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                              <div>
                                <span className="text-gray-500 text-xs">Processing Status</span>
                                <div className="font-medium">{row.processing_status ?? "—"}</div>
                              </div>
                              <div>
                                <span className="text-gray-500 text-xs">Loaded to Interface</span>
                                <div className="font-medium">{row.loaded_to_interface ? "Yes" : "No"}</div>
                              </div>
                              <div>
                                <span className="text-gray-500 text-xs">Interface Processed</span>
                                <div className="font-medium">{row.interface_processed ? "Yes" : "No"}</div>
                              </div>
                              <div>
                                <span className="text-gray-500 text-xs">Approved</span>
                                <div className="font-medium">{row.approved_flag ? "Yes" : "No"}</div>
                              </div>
                              {row.processing_error && (
                                <div className="col-span-2">
                                  <span className="text-red-500 text-xs">Error</span>
                                  <div className="text-red-700 text-xs mt-1 bg-red-50 rounded p-2 font-mono">
                                    {row.processing_error}
                                  </div>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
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
