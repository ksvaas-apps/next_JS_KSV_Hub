"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { formatDateLong as formatDate } from "@/app/lib/utils";
import PageHeader from "../../components/PageHeader";
import LoadingCard from "@/app/components/LoadingCard";
import SearchSelect from "@/app/components/SearchSelect";

// ─── Types ────────────────────────────────────────────────────────────────────

interface DocRow {
  od_id: number;
  doc_name: string | null;
  doc_type_id: number;
  active_flag: boolean;
  attribute_2: string | null;
  attribute_3: string | null;
  created_at: string;
  lov_t: { value: string } | null;
}

interface RegRow {
  reg_typ_id: number;
  reg_no: string | null;
  reg_date: string | null;
  active_flag: boolean;
  lov_t: { value: string } | null;
}

interface ClientDetail {
  client_id: number;
  trade_name: string | null;
  legal_name: string | null;
  org_type: { value: string } | null;
  other_document_ts: DocRow[];
  reg_typ_ts: RegRow[];
  sub_services_ts: { lov_t: { value: string } | null; active_flag: boolean }[];
}

interface ClientOption { label: string; value: number }

// ─── GQL ─────────────────────────────────────────────────────────────────────

const Q_CLIENTS = `query DC_Clients {
  party_client_t(where: { active_flag: { _eq: true } }, order_by: { trade_name: asc }) {
    client_id
    trade_name
  }
}`;

const Q_CLIENT_DOCS = `query DC_Docs($clientId: Int!) {
  party_client_t_by_pk(client_id: $clientId) {
    client_id
    trade_name
    legal_name
    org_type: lov_t { value }
    other_document_ts(where: { active_flag: { _eq: true } }, order_by: { doc_type_id: asc }) {
      od_id
      doc_name
      doc_type_id
      active_flag
      attribute_2
      attribute_3
      created_at
      lov_t { value }
    }
    reg_typ_ts(order_by: { reg_typ_id: asc }) {
      reg_typ_id
      reg_no
      reg_date
      active_flag
      lov_t { value }
    }
    sub_services_ts(where: { active_flag: { _eq: true } }) {
      lov_t { value }
      active_flag
    }
  }
}`;

// ─── Component ────────────────────────────────────────────────────────────────

export default function DocumentChecklistPage() {
  const { data: session, status: sessionStatus } = useSession();
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [selectedClient, setSelectedClient] = useState<number | null>(null);
  const [clientDetail, setClientDetail] = useState<ClientDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");

  useEffect(() => {
    if (sessionStatus !== "authenticated") return;
    gql(Q_CLIENTS, {}, "/client/document-checklist")
      .then((d: { party_client_t: { client_id: number; trade_name: string }[] }) =>
        setClients(d.party_client_t.map((c) => ({ label: c.trade_name, value: c.client_id })))
      )
      .catch(() => {});
  }, [sessionStatus]);

  const loadDocs = useCallback(async () => {
    if (!selectedClient) return;
    setLoading(true);
    setError(null);
    try {
      const d = await gql(Q_CLIENT_DOCS, { clientId: selectedClient }, "/client/document-checklist");
      setClientDetail(d.party_client_t_by_pk ?? null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load client documents");
    } finally {
      setLoading(false);
    }
  }, [selectedClient]);

  useEffect(() => { loadDocs(); }, [loadDocs]);

  const filteredDocs = useMemo(() => {
    if (!clientDetail) return [];
    const term = searchTerm.toLowerCase();
    return clientDetail.other_document_ts.filter(
      (d) =>
        !term ||
        (d.doc_name ?? "").toLowerCase().includes(term) ||
        (d.lov_t?.value ?? "").toLowerCase().includes(term)
    );
  }, [clientDetail, searchTerm]);

  // Group by document type
  const docsByType = useMemo(() => {
    const groups: Record<string, DocRow[]> = {};
    filteredDocs.forEach((d) => {
      const type = d.lov_t?.value ?? "Other";
      if (!groups[type]) groups[type] = [];
      groups[type].push(d);
    });
    return groups;
  }, [filteredDocs]);

  const stats = useMemo(() => ({
    docs: clientDetail?.other_document_ts.length ?? 0,
    regs: clientDetail?.reg_typ_ts.length ?? 0,
    activeRegs: clientDetail?.reg_typ_ts.filter((r) => r.active_flag).length ?? 0,
    services: clientDetail?.sub_services_ts.length ?? 0,
  }), [clientDetail]);

  if (sessionStatus === "loading") return <LoadingCard />;

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader title="Client Document Checklist" subtitle="View registrations, documents and services per client" />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Client selector */}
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
          {clientDetail && (
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs font-medium text-gray-500 mb-1">Search Documents</label>
              <input
                type="text"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                placeholder="Filter by name or type…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          )}
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700 text-sm">{error}</div>
        )}

        {!selectedClient ? (
          <div className="text-center py-20 text-gray-400">Select a client to view their document checklist</div>
        ) : loading ? (
          <LoadingCard />
        ) : !clientDetail ? (
          <div className="text-center py-20 text-gray-400">No data found for this client</div>
        ) : (
          <>
            {/* Client header card */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-lg font-bold text-gray-800">{clientDetail.trade_name ?? clientDetail.legal_name}</h2>
                  {clientDetail.trade_name && clientDetail.legal_name && (
                    <div className="text-sm text-gray-500 mt-0.5">{clientDetail.legal_name}</div>
                  )}
                  {clientDetail.org_type && (
                    <span className="mt-2 inline-block px-2 py-0.5 rounded-full text-xs bg-indigo-100 text-indigo-700 font-medium">
                      {clientDetail.org_type.value}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: "Documents", count: stats.docs, cls: "bg-slate-100 text-slate-700" },
                    { label: "Registrations", count: stats.regs, cls: "bg-blue-100 text-blue-700" },
                    { label: "Active Regs", count: stats.activeRegs, cls: "bg-emerald-100 text-emerald-700" },
                    { label: "Services", count: stats.services, cls: "bg-purple-100 text-purple-700" },
                  ].map((s) => (
                    <div key={s.label} className={`rounded-lg p-3 text-center ${s.cls}`}>
                      <div className="text-xl font-bold">{s.count}</div>
                      <div className="text-xs">{s.label}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Services */}
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
                <h3 className="font-semibold text-gray-700 mb-3 text-sm uppercase tracking-wide">Active Services</h3>
                {clientDetail.sub_services_ts.length === 0 ? (
                  <div className="text-sm text-gray-400">No services</div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {clientDetail.sub_services_ts.map((s, i) => (
                      <span key={i} className="px-3 py-1 rounded-full text-xs font-medium bg-purple-100 text-purple-700">
                        {s.lov_t?.value ?? "Unknown"}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Registrations */}
              <div className="lg:col-span-2 bg-white rounded-xl shadow-sm border border-gray-200 p-5">
                <h3 className="font-semibold text-gray-700 mb-3 text-sm uppercase tracking-wide">Registrations</h3>
                {clientDetail.reg_typ_ts.length === 0 ? (
                  <div className="text-sm text-gray-400">No registrations</div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {clientDetail.reg_typ_ts.map((reg) => (
                      <div key={reg.reg_typ_id} className={`rounded-lg border p-3 ${reg.active_flag ? "border-emerald-200 bg-emerald-50" : "border-gray-200 bg-gray-50"}`}>
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-gray-600">{reg.lov_t?.value ?? "Unknown"}</span>
                          <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${reg.active_flag ? "bg-emerald-200 text-emerald-800" : "bg-gray-200 text-gray-500"}`}>
                            {reg.active_flag ? "Active" : "Inactive"}
                          </span>
                        </div>
                        <div className="text-sm font-mono text-gray-700 mt-1">{reg.reg_no ?? "—"}</div>
                        {reg.reg_date && (
                          <div className="text-xs text-gray-400 mt-0.5">Reg. Date: {formatDate(reg.reg_date)}</div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Documents grouped by type */}
            <div className="space-y-4">
              {Object.entries(docsByType).map(([type, docs]) => (
                <div key={type} className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                  <div className="bg-slate-700 text-white px-5 py-3 flex items-center justify-between">
                    <span className="font-medium">{type}</span>
                    <span className="text-slate-300 text-xs">{docs.length} document{docs.length !== 1 ? "s" : ""}</span>
                  </div>
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 border-b border-gray-200">
                      <tr>
                        <th className="text-left px-4 py-2 text-gray-500 font-medium">Document Name</th>
                        <th className="text-left px-4 py-2 text-gray-500 font-medium">Details</th>
                        <th className="text-left px-4 py-2 text-gray-500 font-medium">Added On</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {docs.map((doc) => (
                        <tr key={doc.od_id} className="hover:bg-gray-50">
                          <td className="px-4 py-3 font-medium text-gray-700">{doc.doc_name ?? "—"}</td>
                          <td className="px-4 py-3 text-gray-500 text-xs">
                            {[doc.attribute_2, doc.attribute_3].filter(Boolean).join(" · ") || "—"}
                          </td>
                          <td className="px-4 py-3 text-gray-500 text-xs">{formatDate(doc.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
              {filteredDocs.length === 0 && (
                <div className="text-center py-12 text-gray-400">No documents match the filter</div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
