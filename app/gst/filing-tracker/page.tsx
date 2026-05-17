"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { useGstClients } from "@/app/gst/lib/gstClients";
import GstClientSelect from "@/app/gst/components/GstClientSelect";
import { useLOV } from "@/app/hooks/useLOV";
import PageHeader from "../../components/PageHeader";
import LoadingCard from "@/app/components/LoadingCard";
import SearchSelect from "@/app/components/SearchSelect";

// ─── Types ────────────────────────────────────────────────────────────────────

interface ReconRow {
  gst_rec_id: number;
  gst_no: string;
  month: string;
  financial_year: string;
  gstr1_processed: boolean | null;
  gstr2a_processed: boolean | null;
  gstr2b_processed: boolean | null;
  gstr3b_processed: boolean | null;
  active_flag: boolean | null;
  client_t: { trade_name: string } | null;
  created_at: string;
  last_updated_at: string | null;
}

interface ClientOption { label: string; value: number }

// ─── GQL ─────────────────────────────────────────────────────────────────────

const Q_RECONS = `query GFT_Recons($clientId: Int!, $fy: String) {
  inv_processing_gst_reconciliation_t(
    where: {
      client_id: { _eq: $clientId }
      financial_year: { _eq: $fy }
    }
    order_by: [{ financial_year: desc }, { month: desc }]
  ) {
    gst_rec_id
    gst_no
    month
    financial_year
    gstr1_processed
    gstr2a_processed
    gstr2b_processed
    gstr3b_processed
    active_flag
    client_t { trade_name }
    created_at
    last_updated_at
  }
}`;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function finYearOptions() {
  const now = new Date();
  const curFY = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return Array.from({ length: 5 }, (_, i) => {
    const y = curFY - i;
    const label = `${y}-${String(y + 1).slice(-2)}`;
    return { label, value: label };
  });
}
const FY_OPTIONS = finYearOptions();

function tick(val: boolean | null) {
  if (val === true) return <span className="text-emerald-600 text-lg">✓</span>;
  if (val === false) return <span className="text-red-400 text-lg">✗</span>;
  return <span className="text-gray-300 text-lg">–</span>;
}

function completionBadge(row: ReconRow) {
  const flags = [row.gstr1_processed, row.gstr2b_processed, row.gstr3b_processed];
  const done = flags.filter(Boolean).length;
  if (done === 3) return { label: "Complete", cls: "bg-emerald-100 text-emerald-800" };
  if (done === 0) return { label: "Not Started", cls: "bg-gray-100 text-gray-500" };
  return { label: `${done}/3 Done`, cls: "bg-amber-100 text-amber-800" };
}

const MONTH_ORDER: Record<string, number> = {
  Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6,
  Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12,
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function GSTFilingTrackerPage() {
  const { data: session, status: sessionStatus } = useSession();
  const { clients: rawClients, clientsLoading, includeInactive, setIncludeInactive } = useGstClients(sessionStatus);
  const { data: lovData, loading: lovLoading } = useLOV(["Group"]);
  const [fGroup, setFGroup] = useState("");
  const [selectedClient, setSelectedClient] = useState<number | null>(null);
  const [selectedFY, setSelectedFY] = useState<string>(FY_OPTIONS[0].value);

  const groupOptions = useMemo(() => {
    const groupsInClients = new Set(rawClients.map((c) => String(c.group_id)));
    return (lovData["Group"] ?? [])
      .filter((g) => groupsInClients.has(String(g.value)))
      .map((g) => ({ label: g.label, value: String(g.value) }));
  }, [lovData, rawClients]);

  const clients = useMemo<ClientOption[]>(
    () => rawClients
      .filter((c) => !fGroup || String(c.group_id) === fGroup)
      .map((c) => ({ label: c.trade_name, value: c.client_id })),
    [rawClients, fGroup]
  );
  const [recons, setRecons] = useState<ReconRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { setSelectedClient(null); }, [fGroup]);

  const loadData = useCallback(async () => {
    if (!selectedClient) return;
    setLoading(true);
    setError(null);
    try {
      const vars: Record<string, unknown> = { clientId: selectedClient };
      if (selectedFY) vars.fy = selectedFY;
      const d = await gql(Q_RECONS, vars);
      setRecons(d.inv_processing_gst_reconciliation_t ?? []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load data");
    } finally {
      setLoading(false);
    }
  }, [selectedClient, selectedFY]);

  useEffect(() => { loadData(); }, [loadData]);

  const stats = useMemo(() => {
    const total = recons.length;
    const complete = recons.filter((r) => r.gstr1_processed && r.gstr2b_processed && r.gstr3b_processed).length;
    const partial = recons.filter((r) => {
      const done = [r.gstr1_processed, r.gstr2b_processed, r.gstr3b_processed].filter(Boolean).length;
      return done > 0 && done < 3;
    }).length;
    const notStarted = total - complete - partial;
    return { total, complete, partial, notStarted };
  }, [recons]);

  // Group by GST number
  const byGst = useMemo(() => {
    const groups: Record<string, ReconRow[]> = {};
    recons.forEach((r) => {
      if (!groups[r.gst_no]) groups[r.gst_no] = [];
      groups[r.gst_no].push(r);
    });
    // Sort months within each group
    Object.values(groups).forEach((arr) =>
      arr.sort((a, b) => (MONTH_ORDER[a.month] ?? 0) - (MONTH_ORDER[b.month] ?? 0))
    );
    return groups;
  }, [recons]);

  if (sessionStatus === "loading") return <LoadingCard />;

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader category="GST" title="GST Return Filing Tracker" />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Filters */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 flex flex-wrap gap-4 items-end">
          <div className="w-36">
            <SearchSelect label="Group" value={fGroup} options={groupOptions}
              loading={lovLoading} onChange={(v) => setFGroup(v)} placeholder="All groups" />
          </div>
          <GstClientSelect
            className="flex-1 min-w-[200px]"
            value={selectedClient != null ? String(selectedClient) : ""}
            options={clients}
            onChange={(v) => setSelectedClient(v ? Number(v) : null)}
            placeholder="Select GST client…"
            loading={clientsLoading}
            includeInactive={includeInactive}
            onIncludeInactiveChange={setIncludeInactive}
          />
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
        </div>

        {selectedClient && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: "Total Periods", count: stats.total, cls: "bg-slate-700 text-white" },
              { label: "Complete", count: stats.complete, cls: "bg-emerald-100 text-emerald-800" },
              { label: "Partial", count: stats.partial, cls: "bg-amber-100 text-amber-800" },
              { label: "Not Started", count: stats.notStarted, cls: "bg-gray-100 text-gray-600" },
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
          <div className="text-center py-20 text-gray-400">Select a client to view filing status</div>
        ) : recons.length === 0 ? (
          <div className="text-center py-20 text-gray-400">No reconciliation records found</div>
        ) : (
          <div className="space-y-4">
            {Object.entries(byGst).map(([gstNo, rows]) => (
              <div key={gstNo} className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                <div className="bg-slate-700 text-white px-5 py-3 flex items-center justify-between">
                  <div>
                    <span className="font-semibold">GST No: </span>
                    <span className="font-mono text-sm">{gstNo}</span>
                  </div>
                  <span className="text-slate-300 text-xs">{rows.length} periods</span>
                </div>
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className="text-left px-4 py-2 text-gray-500 font-medium">Month</th>
                      <th className="text-center px-4 py-2 text-gray-500 font-medium">GSTR-1</th>
                      <th className="text-center px-4 py-2 text-gray-500 font-medium">GSTR-2A</th>
                      <th className="text-center px-4 py-2 text-gray-500 font-medium">GSTR-2B</th>
                      <th className="text-center px-4 py-2 text-gray-500 font-medium">GSTR-3B</th>
                      <th className="text-center px-4 py-2 text-gray-500 font-medium">Overall</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {rows.map((row) => {
                      const badge = completionBadge(row);
                      return (
                        <tr key={row.gst_rec_id} className="hover:bg-gray-50">
                          <td className="px-4 py-3 font-medium text-gray-700">{row.month}</td>
                          <td className="px-4 py-3 text-center">{tick(row.gstr1_processed)}</td>
                          <td className="px-4 py-3 text-center">{tick(row.gstr2a_processed)}</td>
                          <td className="px-4 py-3 text-center">{tick(row.gstr2b_processed)}</td>
                          <td className="px-4 py-3 text-center">{tick(row.gstr3b_processed)}</td>
                          <td className="px-4 py-3 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${badge.cls}`}>
                              {badge.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
