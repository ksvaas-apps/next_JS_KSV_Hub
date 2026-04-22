"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import DOMPurify from "dompurify";
import PageHeader from "@/app/components/PageHeader";
import { gql } from "@/app/lib/gql";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import SmallSpinner from "@/app/components/SmallSpinner";
import SearchSelect from "@/app/components/SearchSelect";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Mail {
  id: number;
  sender: string;
  recipients: string;
  received_at: string;
  subject: string;
  has_attachments: boolean;
  message_id: string;
  conversation_id: string | null;
  assigned_to: number | null;
  status_id: number | null;
  body_html: string | null;
  junk: boolean;
}

interface MailUpdate {
  mail_upt_id: number;
  mail_id: number;
  body_html: string | null;
  creation_date: string;
}

interface Employee {
  employee_id: number;
  first_name: string;
}

interface LovItem {
  lov_id: number;
  value: string;
  field_name: string;
}

// ─── Queries & Mutations ─────────────────────────────────────────────────────

const Q_MAILS = `
  query unassigned_mails {
    comms_emails_t(
      where: { assigned_to: { _is_null: true }, junk: { _eq: false } }
      order_by: { received_at: desc }
    ) {
      id sender recipients received_at subject
      has_attachments message_id conversation_id
      assigned_to status_id body_html junk
    }
  }
`;

const Q_EMPLOYEES = `
  query active_employees {
    hr_employee_t(where: { active_flag: { _eq: true } }) {
      employee_id first_name
    }
  }
`;

const Q_LOV = `
  query mail_lov {
    common_lov_t(
      where: { active_flag: { _eq: true }, field_name: { _eq: "Mail Status" } }
    ) { lov_id value field_name }
  }
`;

const Q_UPDATES = `
  query mail_updates($mail_id: Int!) {
    comms_email_repy_upts_t(
      where: { mail_id: { _eq: $mail_id } }
      order_by: { creation_date: desc }
    ) { mail_upt_id mail_id body_html creation_date }
  }
`;

const M_UPDATE_MAIL = `
  mutation update_mail($id: Int!, $set: comms_emails_t_set_input!) {
    update_comms_emails_t_by_pk(pk_columns: { id: $id }, _set: $set) { id }
  }
`;

const M_INSERT_UPDATE = `
  mutation insert_mail_update($objects: [comms_email_repy_upts_t_insert_input!]!) {
    insert_comms_email_repy_upts_t(objects: $objects) {
      returning { mail_upt_id }
    }
  }
`;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatDate(iso: string) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("en-IN", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: true,
  });
}

function AttachmentBadge() {
  return (
    <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 border border-blue-200">
      <svg className="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
        <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
      </svg>
      Attach
    </span>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function UnassignedMailsPage() {
  const { data: session } = useSession();
  const userId = (session?.user as any)?.userId as number | undefined;

  // ── Data ──
  const [mails, setMails] = useState<Mail[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [statusLov, setStatusLov] = useState<LovItem[]>([]);
  const [loading, setLoading] = useState(true);

  // ── Selected mail & updates ──
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [mailUpdates, setMailUpdates] = useState<MailUpdate[]>([]);
  const [updatesLoading, setUpdatesLoading] = useState(false);

  // ── Form state ──
  const [assignTo, setAssignTo] = useState("");
  const [statusId, setStatusId] = useState("");
  const [isJunk, setIsJunk] = useState(false);
  const [penalty, setPenalty] = useState(true);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState(false);

  // ── List filters ──
  const [search, setSearch] = useState("");
  const [attachOnly, setAttachOnly] = useState(false);

  // ─── Load reference data ─────────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [m, e, l] = await Promise.all([
          gql(Q_MAILS),
          gql(Q_EMPLOYEES),
          gql(Q_LOV),
        ]);
        setMails(m.comms_emails_t ?? []);
        setEmployees(e.hr_employee_t ?? []);
        setStatusLov(l.common_lov_t ?? []);
      } catch { /* ignore */ }
      finally { setLoading(false); }
    })();
  }, []);

  // ─── Load current user's employee_id for default assign ──────────────────────
  useEffect(() => {
    if (!userId) return;
    (async () => {
      try {
        const res = await gql(`
          query emp_by_user($uid: Int!) {
            sysadmin_user_t(where: { user_id: { _eq: $uid } }) {
              employee_t { employee_id }
            }
          }
        `, { uid: userId });
        const empId = res.sysadmin_user_t?.[0]?.employee_t?.employee_id;
        if (empId) setAssignTo(String(empId));
      } catch { /* ignore */ }
    })();
  }, [userId]);

  // ─── Load updates when mail selected ─────────────────────────────────────────
  const loadUpdates = useCallback(async (mailId: number) => {
    setUpdatesLoading(true);
    try {
      const res = await gql(Q_UPDATES, { mail_id: mailId });
      setMailUpdates(res.comms_email_repy_upts_t ?? []);
    } catch { /* ignore */ }
    finally { setUpdatesLoading(false); }
  }, []);

  const selectedMail = useMemo(
    () => mails.find((m) => m.id === selectedId) ?? null,
    [mails, selectedId]
  );

  function handleSelectMail(mail: Mail) {
    setSelectedId(mail.id);
    setFormError(null);
    setFormSuccess(false);
    // Pre-fill form from existing values (if re-assigned later and shown here)
    setIsJunk(mail.junk ?? false);
    setStatusId(mail.status_id ? String(mail.status_id) : "");
    if (mail.assigned_to) setAssignTo(String(mail.assigned_to));
    setPenalty(true);
    setReason("");
    loadUpdates(mail.id);
  }

  // ─── Options ─────────────────────────────────────────────────────────────────
  const employeeOptions = useMemo(
    () => employees.map((e) => ({ label: e.first_name, value: e.employee_id })),
    [employees]
  );

  const statusOptions = useMemo(
    () => statusLov.map((l) => ({ label: l.value, value: l.lov_id })),
    [statusLov]
  );

  // ─── Filtered list ────────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    let list = mails;
    if (attachOnly) list = list.filter((m) => m.has_attachments);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (m) =>
          m.sender?.toLowerCase().includes(q) ||
          m.subject?.toLowerCase().includes(q) ||
          m.recipients?.toLowerCase().includes(q)
      );
    }
    return list;
  }, [mails, search, attachOnly]);

  // ─── Submit ───────────────────────────────────────────────────────────────────
  async function handleSubmit() {
    if (!selectedMail) return;
    setFormError(null);
    setFormSuccess(false);

    if (!assignTo) {
      setFormError("Assign To is required.");
      return;
    }

    setSubmitting(true);
    try {
      const _set: Record<string, unknown> = {
        assigned_to: Number(assignTo),
        junk: isJunk,
      };
      if (statusId) _set.status_id = Number(statusId);

      await gql(M_UPDATE_MAIL, { id: selectedMail.id, set: _set });

      // If penalty is off and reason provided, insert an update record
      if (!penalty && reason.trim()) {
        await gql(M_INSERT_UPDATE, {
          objects: [{
            mail_id: selectedMail.id,
            body_html: `<p><strong>No Penalty Reason:</strong> ${reason.trim()}</p>`,
          }],
        });
      }

      // Remove from unassigned list
      setMails((prev) => prev.filter((m) => m.id !== selectedMail.id));
      setSelectedId(null);
      setMailUpdates([]);
      setFormSuccess(true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleReset() {
    if (!selectedMail) return;
    setAssignTo("");
    setStatusId(selectedMail.status_id ? String(selectedMail.status_id) : "");
    setIsJunk(false);
    setPenalty(true);
    setReason("");
    setFormError(null);
    setFormSuccess(false);
  }

  // ─── Render ───────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <PageHeader category="Communication" title="Unassigned Mails" />
        <div className="flex items-center justify-center h-64">
          <SmallSpinner />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader category="Communication" title="Unassigned Mails" />

      <main className="max-w-screen-xl mx-auto px-4 py-6">
        <div className="flex gap-4 h-[calc(100vh-11rem)]">

          {/* ── Left: Mail List ─────────────────────────────────────── */}
          <aside className="w-80 shrink-0 flex flex-col bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            {/* Search + filters */}
            <div className="px-4 pt-4 pb-3 border-b border-slate-100 space-y-2.5">
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <svg className="h-3.5 w-3.5 text-slate-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" />
                </svg>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search sender, subject…"
                  className="flex-1 text-xs bg-transparent outline-none text-slate-800 placeholder-slate-400"
                />
                {search && (
                  <button type="button" onClick={() => setSearch("")} className="text-slate-300 hover:text-slate-500 text-xs">✕</button>
                )}
              </div>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={attachOnly}
                    onChange={(e) => setAttachOnly(e.target.checked)}
                    className="accent-indigo-600 w-3.5 h-3.5"
                  />
                  <span className="text-[11px] text-slate-500">Attachments only</span>
                </label>
                <span className="text-[11px] font-semibold text-indigo-600">
                  {filtered.length} mail{filtered.length !== 1 ? "s" : ""}
                </span>
              </div>
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-50">
              {filtered.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-2 py-12">
                  <svg className="h-8 w-8 opacity-40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                  <p className="text-xs">No unassigned mails</p>
                </div>
              ) : (
                filtered.map((mail) => {
                  const isSelected = mail.id === selectedId;
                  return (
                    <button
                      key={mail.id}
                      type="button"
                      onClick={() => handleSelectMail(mail)}
                      className={`w-full text-left px-4 py-3 transition-colors ${
                        isSelected
                          ? "bg-indigo-50 border-l-2 border-indigo-500"
                          : "hover:bg-slate-50 border-l-2 border-transparent"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-0.5">
                        <p className="text-xs font-semibold text-slate-800 truncate flex-1 leading-tight">
                          {mail.sender || "—"}
                        </p>
                        {mail.has_attachments && <AttachmentBadge />}
                      </div>
                      <p className={`text-xs truncate mb-1 ${isSelected ? "text-indigo-700 font-medium" : "text-slate-600"}`}>
                        {mail.subject || "(no subject)"}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {formatDate(mail.received_at)}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* ── Right: Detail + Form ────────────────────────────────── */}
          <div className="flex-1 overflow-y-auto space-y-4">
            {!selectedMail ? (
              <div className="flex flex-col items-center justify-center h-full bg-white rounded-2xl border border-gray-100 shadow-sm text-slate-400 gap-3">
                <svg className="h-12 w-12 opacity-25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
                <p className="text-sm">Select a mail to view details</p>
              </div>
            ) : (
              <>
                {/* Mail header card */}
                <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <h2 className="text-sm font-bold text-slate-800 leading-tight truncate">
                        {selectedMail.subject || "(no subject)"}
                      </h2>
                      <p className="text-[11px] text-slate-400 mt-0.5">{formatDate(selectedMail.received_at)}</p>
                    </div>
                    {selectedMail.has_attachments && (
                      <span className="shrink-0 flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                        <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
                        </svg>
                        Has Attachments
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="flex gap-2">
                      <span className="font-semibold text-slate-500 w-8 shrink-0">From</span>
                      <span className="text-slate-700 break-all">{selectedMail.sender || "—"}</span>
                    </div>
                    <div className="flex gap-2">
                      <span className="font-semibold text-slate-500 w-8 shrink-0">To</span>
                      <span className="text-slate-700 break-all line-clamp-2">{selectedMail.recipients || "—"}</span>
                    </div>
                  </div>
                </div>

                {/* Mail body */}
                {selectedMail.body_html && (
                  <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                    <div className="px-5 py-3 border-b border-slate-100 flex items-center gap-2">
                      <svg className="h-3.5 w-3.5 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
                      </svg>
                      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Message</span>
                    </div>
                    <div
                      className="px-5 py-4 text-sm prose prose-sm max-w-none overflow-x-auto"
                      dangerouslySetInnerHTML={{ __html: typeof window !== 'undefined' ? DOMPurify.sanitize(selectedMail.body_html ?? '') : '' }}
                    />
                  </div>
                )}

                {/* Action form */}
                <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-100">
                    <h3 className="text-sm font-bold text-slate-800">Assign & Update</h3>
                    <p className="text-xs text-slate-500 mt-0.5">Set assignment, status and flags for this mail.</p>
                  </div>

                  <div className="px-5 py-4 space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Assign To */}
                      <div className="flex flex-col gap-1.5">
                        <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                          Assign To <span className="text-red-500">*</span>
                        </label>
                        <SearchSelect
                          value={assignTo}
                          onChange={setAssignTo}
                          options={employeeOptions}
                          placeholder="— Select employee —"
                        />
                      </div>

                      {/* Status */}
                      <div className="flex flex-col gap-1.5">
                        <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Status</label>
                        <SearchSelect
                          value={statusId}
                          onChange={setStatusId}
                          options={statusOptions}
                          placeholder="— Select status —"
                        />
                      </div>
                    </div>

                    {/* Toggles row */}
                    <div className="flex flex-wrap items-center gap-6 pt-1">
                      {/* Junk / Spam */}
                      <label className="flex items-center gap-2.5 cursor-pointer select-none">
                        <div
                          onClick={() => setIsJunk((v) => !v)}
                          className={`relative w-9 h-5 rounded-full transition-colors ${isJunk ? "bg-red-500" : "bg-slate-200"}`}
                        >
                          <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${isJunk ? "translate-x-4" : "translate-x-0.5"}`} />
                        </div>
                        <span className="text-xs font-medium text-slate-700">Junk / Spam</span>
                      </label>

                      {/* Penalty */}
                      <label className="flex items-center gap-2.5 cursor-pointer select-none">
                        <div
                          onClick={() => setPenalty((v) => !v)}
                          className={`relative w-9 h-5 rounded-full transition-colors ${penalty ? "bg-indigo-500" : "bg-slate-200"}`}
                        >
                          <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${penalty ? "translate-x-4" : "translate-x-0.5"}`} />
                        </div>
                        <span className="text-xs font-medium text-slate-700">Penalty Applicable</span>
                      </label>
                    </div>

                    {/* Reason — shown when penalty is OFF */}
                    {!penalty && (
                      <div className="flex flex-col gap-1.5">
                        <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                          Reason <span className="text-slate-400 font-normal normal-case">(why no penalty)</span>
                        </label>
                        <textarea
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                          rows={3}
                          placeholder="Enter reason for waiving penalty…"
                          className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2.5 text-slate-800 placeholder-slate-400 outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 resize-none transition"
                        />
                      </div>
                    )}

                    {/* Error / Success */}
                    {formError && (
                      <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
                        <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
                        </svg>
                        {formError}
                      </div>
                    )}
                    {formSuccess && (
                      <div className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-4 py-2.5 text-xs text-green-700">
                        <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M22 11.08V12a10 10 0 11-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" />
                        </svg>
                        Mail assigned successfully.
                      </div>
                    )}

                    {/* Buttons */}
                    <div className="flex items-center justify-end gap-3 pt-1">
                      <button
                        type="button"
                        onClick={handleReset}
                        disabled={submitting}
                        className="px-4 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 transition-colors"
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        onClick={handleSubmit}
                        disabled={submitting}
                        className="inline-flex items-center gap-2 px-5 py-2 bg-indigo-600 text-white text-xs font-semibold rounded-lg hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        {submitting && (
                          <svg className="h-3.5 w-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                          </svg>
                        )}
                        {submitting ? "Saving…" : "Assign Mail"}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Reply / Update history */}
                <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
                    <svg className="h-3.5 w-3.5 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <polyline points="9 17 4 12 9 7" /><path d="M20 18v-2a4 4 0 00-4-4H4" />
                    </svg>
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Reply / Update History</span>
                    {!updatesLoading && (
                      <span className="ml-auto text-[10px] font-semibold text-slate-400">{mailUpdates.length} update{mailUpdates.length !== 1 ? "s" : ""}</span>
                    )}
                  </div>

                  <div className="px-5 py-4">
                    {updatesLoading ? (
                      <div className="flex items-center justify-center py-6"><SmallSpinner /></div>
                    ) : mailUpdates.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-4">No updates yet.</p>
                    ) : (
                      <div className="space-y-3">
                        {mailUpdates.map((upd) => (
                          <div key={upd.mail_upt_id} className="border border-slate-100 rounded-xl overflow-hidden">
                            <div className="px-4 py-2 bg-slate-50 flex items-center justify-between">
                              <span className="text-[10px] text-slate-500">{formatDate(upd.creation_date)}</span>
                            </div>
                            {upd.body_html ? (
                              <div
                                className="px-4 py-3 text-xs prose prose-sm max-w-none overflow-x-auto"
                                dangerouslySetInnerHTML={{ __html: typeof window !== 'undefined' ? DOMPurify.sanitize(upd.body_html ?? '') : '' }}
                              />
                            ) : (
                              <p className="px-4 py-3 text-xs text-slate-400 italic">No content.</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

        </div>
      </main>
    </div>
  );
}
