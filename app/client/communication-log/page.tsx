"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { formatDateTime } from "@/app/lib/utils";
import PageHeader from "../../components/PageHeader";
import LoadingCard from "@/app/components/LoadingCard";
import SearchSelect from "@/app/components/SearchSelect";

// ─── Types ────────────────────────────────────────────────────────────────────

interface EmailRow {
  id: number;
  subject: string | null;
  body_preview: string | null;
  sender: string | null;
  received_at: string;
  lovTByStatusId: { value: string } | null;
}

interface CallRow {
  call_id: number;
  frm_num: string | null;
  to_num: string | null;
  ct_name: string | null;
  call_type: string | null;
  duration_sec: number | null;
  time_stamp: string;
  lovTByStatusId: { value: string } | null;
}

interface WhatsAppRow {
  message_id: number;
  number: string;
  message: string | null;
  message_date: string;
  lovTByStatusId: { value: string } | null;
  client_t: { trade_name: string } | null;
}

interface ClientOption { label: string; value: number }

type TabKey = "emails" | "calls" | "whatsapp";

// ─── GQL ─────────────────────────────────────────────────────────────────────

const Q_CLIENTS = `query CL_Clients {
  party_client_t(where: { active_flag: { _eq: true } }, order_by: { trade_name: asc }) {
    client_id
    trade_name
  }
}`;

const Q_EMAILS = `query CL_Emails {
  comms_emails_t(
    order_by: { received_at: desc }
    limit: 100
  ) {
    id
    subject
    body_preview
    sender
    received_at
    lovTByStatusId { value }
  }
}`;

const Q_CALLS = `query CL_Calls {
  comms_call_logs_t(
    order_by: { time_stamp: desc }
    limit: 100
  ) {
    call_id
    frm_num
    to_num
    ct_name
    call_type
    duration_sec
    time_stamp
    lovTByStatusId { value }
  }
}`;

const Q_WHATSAPP = `query CL_WhatsApp($clientId: Int!) {
  comms_whatsapp_messages_t(
    where: { client_id: { _eq: $clientId } }
    order_by: { message_date: desc }
    limit: 100
  ) {
    message_id
    number
    message
    message_date
    lovTByStatusId { value }
    client_t { trade_name }
  }
}`;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDuration(sec: number | null) {
  if (!sec) return "—";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function CommunicationLogPage() {
  const { data: session, status: sessionStatus } = useSession();
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [selectedClient, setSelectedClient] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>("emails");
  const [emails, setEmails] = useState<EmailRow[]>([]);
  const [calls, setCalls] = useState<CallRow[]>([]);
  const [whatsapp, setWhatsapp] = useState<WhatsAppRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (sessionStatus !== "authenticated") return;
    gql(Q_CLIENTS, {}, "/client/communication-log")
      .then((d: { party_client_t: { client_id: number; trade_name: string }[] }) =>
        setClients(d.party_client_t.map((c) => ({ label: c.trade_name, value: c.client_id })))
      )
      .catch(() => {});
  }, [sessionStatus]);

  const loadData = useCallback(async () => {
    if (!selectedClient) return;
    setLoading(true);
    setError(null);
    try {
      const vars = { clientId: selectedClient };
      const [eData, cData, wData] = await Promise.all([
        gql(Q_EMAILS, {}, "/client/communication-log"),
        gql(Q_CALLS, {}, "/client/communication-log"),
        gql(Q_WHATSAPP, vars, "/client/communication-log"),
      ]);
      setEmails(eData.comms_emails_t ?? []);
      setCalls(cData.comms_call_logs_t ?? []);
      setWhatsapp(wData.comms_whatsapp_messages_t ?? []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load communication log");
    } finally {
      setLoading(false);
    }
  }, [selectedClient]);

  useEffect(() => { loadData(); }, [loadData]);

  const tabs: { key: TabKey; label: string; count: number }[] = [
    { key: "emails", label: "Emails", count: emails.length },
    { key: "calls", label: "Calls", count: calls.length },
    { key: "whatsapp", label: "WhatsApp", count: whatsapp.length },
  ];

  if (sessionStatus === "loading") return <LoadingCard />;

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader title="Client Communication Log" subtitle="View emails, calls and WhatsApp messages per client" />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Client selector */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
          <label className="block text-xs font-medium text-gray-500 mb-1">Select Client</label>
          <div className="max-w-sm">
            <SearchSelect
              options={clients}
              value={selectedClient}
              onChange={(v) => setSelectedClient(v as number | null)}
              placeholder="Choose a client…"
            />
          </div>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700 text-sm">{error}</div>
        )}

        {!selectedClient ? (
          <div className="text-center py-20 text-gray-400">Select a client to view communication history</div>
        ) : loading ? (
          <LoadingCard />
        ) : (
          <>
            {/* Tabs */}
            <div className="flex gap-1 bg-white rounded-xl border border-gray-200 p-1 w-fit shadow-sm">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  onClick={() => setActiveTab(t.key)}
                  className={`px-5 py-2 rounded-lg text-sm font-medium transition-colors ${
                    activeTab === t.key
                      ? "bg-slate-700 text-white shadow"
                      : "text-gray-600 hover:bg-gray-100"
                  }`}
                >
                  {t.label}
                  <span className={`ml-1.5 text-xs px-1.5 py-0.5 rounded-full ${
                    activeTab === t.key ? "bg-slate-600 text-slate-200" : "bg-gray-200 text-gray-600"
                  }`}>
                    {t.count}
                  </span>
                </button>
              ))}
            </div>

            {/* Email tab */}
            {activeTab === "emails" && (
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                {emails.length === 0 ? (
                  <div className="text-center py-12 text-gray-400">No emails found</div>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="bg-slate-700 text-white">
                      <tr>
                        <th className="text-left px-4 py-3">Subject</th>
                        <th className="text-left px-4 py-3">From</th>
                        <th className="text-left px-4 py-3">Received</th>
                        <th className="text-left px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {emails.map((e) => (
                        <tr key={e.id} className="hover:bg-gray-50">
                          <td className="px-4 py-3">
                            <div className="font-medium text-gray-800 max-w-xs truncate">{e.subject ?? "(no subject)"}</div>
                            {e.body_preview && (
                              <div className="text-xs text-gray-400 truncate max-w-xs">{e.body_preview}</div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-gray-600 text-xs">{e.sender ?? "—"}</td>
                          <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">
                            {formatDateTime(e.received_at)}
                          </td>
                          <td className="px-4 py-3">
                            <span className="px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-600">
                              {e.lovTByStatusId?.value ?? "—"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* Calls tab */}
            {activeTab === "calls" && (
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                {calls.length === 0 ? (
                  <div className="text-center py-12 text-gray-400">No calls found</div>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="bg-slate-700 text-white">
                      <tr>
                        <th className="text-left px-4 py-3">Contact</th>
                        <th className="text-left px-4 py-3">From</th>
                        <th className="text-left px-4 py-3">To</th>
                        <th className="text-left px-4 py-3">Type</th>
                        <th className="text-left px-4 py-3">Duration</th>
                        <th className="text-left px-4 py-3">Time</th>
                        <th className="text-left px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {calls.map((c) => (
                        <tr key={c.call_id} className="hover:bg-gray-50">
                          <td className="px-4 py-3 font-medium text-gray-800">{c.ct_name ?? "—"}</td>
                          <td className="px-4 py-3 text-gray-600 text-xs">{c.frm_num ?? "—"}</td>
                          <td className="px-4 py-3 text-gray-600 text-xs">{c.to_num ?? "—"}</td>
                          <td className="px-4 py-3">
                            <span className="px-2 py-0.5 rounded-full text-xs bg-sky-100 text-sky-700">
                              {c.call_type ?? "—"}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-gray-600">{formatDuration(c.duration_sec)}</td>
                          <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">
                            {formatDateTime(c.time_stamp)}
                          </td>
                          <td className="px-4 py-3">
                            <span className="px-2 py-0.5 rounded-full text-xs bg-sky-100 text-sky-600">
                              {c.lovTByStatusId?.value ?? "—"}
                            </span>
                          </td>
                        </tr>
                      ))}}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* WhatsApp tab */}
            {activeTab === "whatsapp" && (
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                {whatsapp.length === 0 ? (
                  <div className="text-center py-12 text-gray-400">No WhatsApp messages found</div>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="bg-slate-700 text-white">
                      <tr>
                        <th className="text-left px-4 py-3">Number</th>
                        <th className="text-left px-4 py-3">Message</th>
                        <th className="text-left px-4 py-3">Date</th>
                        <th className="text-left px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {whatsapp.map((w) => (
                        <tr key={w.message_id} className="hover:bg-gray-50">
                          <td className="px-4 py-3 text-gray-700 font-mono text-xs">{w.number}</td>
                          <td className="px-4 py-3 text-gray-600 max-w-sm truncate">{w.message ?? "—"}</td>
                          <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">
                            {formatDateTime(w.message_date)}
                          </td>
                          <td className="px-4 py-3">
                            <span className="px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700">
                              {w.lovTByStatusId?.value ?? "—"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
