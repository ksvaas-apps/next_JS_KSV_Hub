"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { decrypt } from "@/app/lib/crypto";
import { useLOV } from "@/app/hooks/useLOV";
import PageHeader from "@/app/components/PageHeader";
import SearchSelect from "@/app/components/SearchSelect";
import SmallSpinner from "@/app/components/SmallSpinner";
import { formatDateTime, nowTimestamp } from "@/app/lib/utils";

// ─── Period / FinYear helpers ─────────────────────────────────────────────────

function getPreviousPeriod(): string {
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const month = prev.toLocaleString("en-US", { month: "short" });
  const year = prev.getFullYear().toString().slice(-2);
  return `${month}-${year}`;
}

function getFinYear(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth(); // 0-indexed; May = 4
  // Previous period is the prior month. April (month=3) → March → FY prev-curr.
  // Only from May (month=4) onwards does the previous period belong to the new FY.
  return month >= 4
    ? `${year}-${(year + 1).toString().slice(-2)}`
    : `${year - 1}-${year.toString().slice(-2)}`;
}

function isDue(nxtFlwUp: string | null | undefined, now: Date): boolean {
  if (!nxtFlwUp) return true;
  const t = Date.parse(nxtFlwUp);
  return !isNaN(t) && t <= now.getTime();
}

// ─── Task filter options ──────────────────────────────────────────────────────

const TASK_FILTER_OPTIONS = [
  { label: "Action Required", value: "R" },
  { label: "Follow Tasks", value: "F" },
  { label: "All Tasks", value: "A" },
];

const BILL_TYPE_OPTIONS = [
  { label: "Sales", value: "Sales" },
  { label: "Purchase", value: "Purchase" },
  { label: "Both", value: "Both" },
];

// ─── GraphQL ──────────────────────────────────────────────────────────────────

const QUERY_TASKS = `
  query PendingGSTDocs($period: String!, $finYear: String!) {
    task_task_t(
      where: {
        status_id: { _eq: 86 }
        service_id: { _eq: 56 }
        fin_year: { _eq: $finYear }
        period: { _eq: $period }
        employee_t: { emp_role_map_ts: { role_id: { _eq: 315 } } }
      }
    ) {
      task_id
      client_id
      gst_reg_id
      assigned_to_id
      service_id
      status_id
      subject
      bill_type
      period
      fin_year
      nxt_flw_up
      parent_task_id
      client_t {
        trade_name
        legal_name
        lov_t { value }
        client_contact { ct_person ct_number }
      }
      task_update_ts(order_by: { creation_date: desc }, limit: 2) {
        sub_status_id
      }
    }
  }
`;

const MUTATION_BULK_UPDATE = `
  mutation BulkUpdateTasks($updates: [task_task_t_updates!]!) {
    update_task_task_t_many(updates: $updates) {
      returning { task_id }
    }
  }
`;

const MUTATION_INSERT_TASK_UPDATE = `
  mutation InsertTaskUpdates($objects: [task_task_update_t_insert_input!]!) {
    insert_task_task_update_t(objects: $objects) {
      returning { task_update_id }
    }
  }
`;

const MUTATION_INSERT_ATTACHMENT = `
  mutation InsertAttachment($objects: [common_attachment_t_insert_input!]!) {
    insert_common_attachment_t(objects: $objects) {
      returning { attachment_id }
    }
  }
`;

// ─── Types ────────────────────────────────────────────────────────────────────

interface RawTask {
  task_id: number;
  client_id: number;
  gst_reg_id: string | null;
  assigned_to_id: number | null;
  service_id: number;
  status_id: number;
  subject: string;
  bill_type: string | null;
  period: string;
  fin_year: string;
  nxt_flw_up: string | null;
  parent_task_id: number | null;
  client_t: {
    trade_name: string;
    legal_name: string;
    lov_t: { value: string } | null;
    client_contact: { ct_person: string; ct_number: string } | null;
  };
  task_update_ts: { sub_status_id: number | null }[];
}

interface FlatTask extends Omit<RawTask, "client_t"> {
  client_name: string;
  client_group: string | null;
  contact_person: string | null;
  contact_number: string | null;
}

// ─── Filter & Sort helpers (port of Appsmith filter_mgnt) ─────────────────────

function applyUIFilters(
  tasks: RawTask[],
  clientFilter: string,
  billTypeFilter: string,
  groupFilter: string
): RawTask[] {
  return tasks.filter((t) => {
    if (clientFilter && String(t.client_id) !== clientFilter) return false;
    if (billTypeFilter && billTypeFilter !== "Both" && t.bill_type !== billTypeFilter) return false;
    if (groupFilter && (t.client_t?.lov_t?.value ?? "") !== groupFilter) return false;
    return true;
  });
}

function applyTaskFilter(tasks: RawTask[], filter: string, now: Date): RawTask[] {
  if (filter === "F") return tasks.filter((t) => !isDue(t.nxt_flw_up, now));
  if (filter === "R") return tasks.filter((t) => isDue(t.nxt_flw_up, now));
  return tasks;
}

function processAndFlatten(tasks: RawTask[], now: Date): FlatTask[] {
  const billPriority: Record<string, number> = { Sales: 1, Purchase: 2 };

  // Group by client
  const map = new Map<
    number,
    { tasks: RawTask[]; hasDue: boolean; latestTime: number | null; clientGroup: string }
  >();
  for (const t of tasks) {
    if (!map.has(t.client_id)) {
      map.set(t.client_id, {
        tasks: [],
        hasDue: false,
        latestTime: null,
        clientGroup: t.client_t?.lov_t?.value ?? "",
      });
    }
    const g = map.get(t.client_id)!;
    g.tasks.push(t);
    if (isDue(t.nxt_flw_up, now)) g.hasDue = true;
    if (t.nxt_flw_up) {
      const ts = Date.parse(t.nxt_flw_up);
      if (!isNaN(ts)) g.latestTime = Math.max(g.latestTime ?? 0, ts);
    }
  }

  // Sort groups: by client group (A→Z), then due first, then by latest follow-up time desc
  const groups = [...map.values()].sort((a, b) => {
    const gCmp = a.clientGroup.localeCompare(b.clientGroup);
    if (gCmp !== 0) return gCmp;
    if (a.hasDue !== b.hasDue) return (b.hasDue ? 1 : 0) - (a.hasDue ? 1 : 0);
    return (b.latestTime ?? 0) - (a.latestTime ?? 0);
  });

  // Sort tasks within each group: Sales before Purchase, then by nxt_flw_up desc
  for (const g of groups) {
    g.tasks.sort((a, b) => {
      const bd = (billPriority[a.bill_type ?? ""] ?? 99) - (billPriority[b.bill_type ?? ""] ?? 99);
      if (bd !== 0) return bd;
      const tA = a.nxt_flw_up ? Date.parse(a.nxt_flw_up) : 0;
      const tB = b.nxt_flw_up ? Date.parse(b.nxt_flw_up) : 0;
      return tB - tA;
    });
  }

  // Flatten and format
  return groups.flatMap((g) =>
    g.tasks.map(({ client_t, ...rest }) => ({
      ...rest,
      client_name: client_t?.trade_name ?? "",
      client_group: client_t?.lov_t?.value ?? null,
      contact_person: client_t?.client_contact?.ct_person ?? null,
      contact_number: client_t?.client_contact?.ct_number ?? null,
    }))
  );
}

// ─── Follow-up auto-suggest (port of Appsmith handleNextFollowUp) ─────────────

function suggestNextFollowUp(
  recentUpdates: { sub_status_id: number | null }[],
  notPickId: number | null
): Date | null {
  if (notPickId === null) return null;
  const now = new Date();
  const addMinutes = (m: number) => new Date(now.getTime() + m * 60_000);
  const addDays = (d: number) => new Date(now.getTime() + d * 86_400_000);

  const first = recentUpdates[0]?.sub_status_id ?? null;
  const second = recentUpdates[1]?.sub_status_id ?? null;

  if (recentUpdates.length === 0) return addMinutes(30);
  if (recentUpdates.length === 1) return first === notPickId ? addMinutes(120) : addMinutes(30);

  if (first === notPickId && second === notPickId) return addDays(1);
  if (first === notPickId) return addMinutes(120);
  return addMinutes(30);
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function PendingDocumentsPage() {
  const { data: session, status: sessionStatus } = useSession();
  const userId = (session?.user as any)?.userId ?? null;

  // LOV
  const { data: lovData, loading: lovLoading } = useLOV([
    "Task Status",
    "Services",
    "Sub Status",
    "Attachment Type",
  ]);

  const subStatusOptions = useMemo(
    () => (lovData["Sub Status"] ?? []).map((l) => ({ label: l.label, value: l.value })),
    [lovData]
  );
  const notPickId = useMemo(() => {
    const item = (lovData["Sub Status"] ?? []).find((l) => l.label === "Not Pick a Call");
    return item ? Number(item.value) : null;
  }, [lovData]);

  const getLovId = useCallback(
    (field: string, value: string): number | null => {
      const all = lovData[field] ?? [];
      const found = all.find((l) => l.label === value);
      return found ? Number(found.value) : null;
    },
    [lovData]
  );

  // ─── Task data ────────────────────────────────────────────────────────────

  const [rawTasks, setRawTasks] = useState<RawTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const period = useMemo(() => getPreviousPeriod(), []);
  const finYear = useMemo(() => getFinYear(), []);

  const fetchTasks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await gql(QUERY_TASKS, { period, finYear });
      setRawTasks(data?.task_task_t ?? []);
    } catch (e) {
      setError("Failed to load tasks");
    } finally {
      setLoading(false);
    }
  }, [period, finYear]);

  useEffect(() => {
    if (sessionStatus === "authenticated") fetchTasks();
  }, [sessionStatus, fetchTasks]);

  // ─── Filters ──────────────────────────────────────────────────────────────

  const [clientFilter, setClientFilter] = useState("");
  const [billTypeFilter, setBillTypeFilter] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [taskFilter, setTaskFilter] = useState("R");

  const groupOptions = useMemo(() => {
    const seen = new Set<string>();
    for (const t of rawTasks) {
      const g = t.client_t?.lov_t?.value;
      if (g) seen.add(g);
    }
    return [...seen].sort().map((g) => ({ label: g, value: g }));
  }, [rawTasks]);

  const clientOptions = useMemo(() => {
    const seen = new Map<number, string>();
    for (const t of rawTasks) {
      if (groupFilter && (t.client_t?.lov_t?.value ?? "") !== groupFilter) continue;
      if (!seen.has(t.client_id)) {
        const name = t.client_t?.trade_name ?? `Client ${t.client_id}`;
        seen.set(t.client_id, name);
      }
    }
    return [...seen.entries()]
      .map(([id, name]) => ({ label: name, value: String(id) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [rawTasks, groupFilter]);

  const now = useMemo(() => new Date(), []);

  const displayTasks = useMemo(() => {
    const filtered = applyUIFilters(rawTasks, clientFilter, billTypeFilter, groupFilter);
    const taskFiltered = applyTaskFilter(filtered, taskFilter, now);
    return processAndFlatten(taskFiltered, now);
  }, [rawTasks, clientFilter, billTypeFilter, groupFilter, taskFilter, now]);

  const totalCount = rawTasks.length;
  const actionCount = useMemo(
    () => rawTasks.filter((t) => isDue(t.nxt_flw_up, now)).length,
    [rawTasks, now]
  );

  // ─── Update Modal ─────────────────────────────────────────────────────────

  const [selectedTask, setSelectedTask] = useState<FlatTask | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [statusValue, setStatusValue] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [spendTime, setSpendTime] = useState("");
  const [description, setDescription] = useState("");
  const [attachFile, setAttachFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const statusLabel = useMemo(
    () => subStatusOptions.find((o) => o.value === statusValue)?.label ?? "",
    [subStatusOptions, statusValue]
  );

  const showFileUpload = statusLabel === "No Bill";

  function openModal(task: FlatTask) {
    setSelectedTask(task);
    setStatusValue("");
    setFollowUpDate("");
    setSpendTime("");
    setDescription("");
    setAttachFile(null);
    setModalError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setSelectedTask(null);
  }

  // Auto-suggest follow-up when "Not Pick a Call" is selected
  function handleStatusChange(val: string) {
    setStatusValue(val);
    setAttachFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";

    const label = subStatusOptions.find((o) => o.value === val)?.label ?? "";
    if (label === "Not Pick a Call" && selectedTask) {
      const rawTask = rawTasks.find((t) => t.task_id === selectedTask.task_id);
      const suggested = suggestNextFollowUp(rawTask?.task_update_ts ?? [], notPickId);
      if (suggested) {
        // Format for datetime-local input: YYYY-MM-DDTHH:mm
        const pad = (n: number) => String(n).padStart(2, "0");
        setFollowUpDate(
          `${suggested.getFullYear()}-${pad(suggested.getMonth() + 1)}-${pad(suggested.getDate())}T${pad(suggested.getHours())}:${pad(suggested.getMinutes())}`
        );
      }
    } else {
      setFollowUpDate("");
    }
  }

  async function handleSubmit() {
    if (!selectedTask || !userId) return;
    setModalError(null);

    if (!statusValue) { setModalError("Status is required"); return; }
    if ((statusLabel === "Follow Up" || statusLabel === "Partial Document") && !followUpDate) {
      setModalError("Follow-up date/time is required for this status");
      return;
    }
    if (!description.trim()) { setModalError("Description is required"); return; }
    if (showFileUpload && !attachFile) { setModalError("No Bill Proof file is required"); return; }

    setSubmitting(true);
    try {
      const nowISO = nowTimestamp();

      // ── Hash check for file ──
      let fileHash: string | null = null;
      if (attachFile) {
        const fd = new FormData();
        fd.append("file", attachFile);
        const hashRes = await fetch("/api/client/check-attachment-hash", { method: "POST", body: fd });
        const hashRaw = await hashRes.text();
        const hashData = JSON.parse(await decrypt(hashRaw)) as {
          status?: boolean;
          message?: string;
          attachments?: { attachment_id: number }[];
          sha256_hash?: string;
        };
        if (hashData?.status === false) {
          const ids = hashData.attachments?.map((a) => a.attachment_id).join(", ") ?? "N/A";
          setModalError(`${hashData.message} Attachment ID(s): ${ids}`);
          setSubmitting(false);
          return;
        }
        fileHash = hashData?.sha256_hash ?? null;
      }

      // ── Build task updates ──
      const completedStatusId = getLovId("Task Status", "Task Completed");
      const isDocReceive = statusLabel === "Document Receive";
      const isNoBill = statusLabel === "No Bill";
      const isChild = !!selectedTask.parent_task_id;

      const updates: any[] = [
        {
          where: { task_id: { _eq: selectedTask.task_id } },
          _set: {
            last_updated_by: userId,
            last_updated_date: nowISO,
            ...(followUpDate ? { nxt_flw_up: new Date(followUpDate).toISOString() } : {}),
            ...((isDocReceive || isNoBill) && completedStatusId
              ? { status_id: completedStatusId }
              : {}),
          },
        },
      ];

      if (isDocReceive && isChild) {
        const docReceivedId = getLovId("Task Status", "Document Received");
        if (!docReceivedId) { setModalError("LOV 'Document Received' not found"); setSubmitting(false); return; }
        updates.push({
          where: { task_id: { _eq: selectedTask.parent_task_id } },
          _set: { status_id: docReceivedId, last_updated_by: userId, last_updated_date: nowISO },
        });
      }

      if (isNoBill && isChild) {
        const statusValue2 =
          selectedTask.bill_type === "Purchase" ? "No Purchase Bill" : "Nil Return";
        const noBillStatusId = getLovId("Task Status", statusValue2);
        if (!noBillStatusId) { setModalError(`LOV '${statusValue2}' not found`); setSubmitting(false); return; }
        updates.push({
          where: { task_id: { _eq: selectedTask.parent_task_id } },
          _set: { status_id: noBillStatusId, last_updated_by: userId, last_updated_date: nowISO },
        });
      }

      const updateResult = await gql(MUTATION_BULK_UPDATE, { updates });
      if (updateResult?.errors) {
        setModalError("Task update failed");
        setSubmitting(false);
        return;
      }

      // ── Build task update logs ──
      const logs: any[] = [
        {
          task_id: selectedTask.task_id,
          u_sub: "Update",
          u_desc: description.trim(),
          sub_status_id: Number(statusValue),
          time_spent: spendTime ? Number(spendTime) : null,
          created_by: userId,
        },
      ];

      if (isDocReceive && isChild) {
        logs.push({
          task_id: selectedTask.parent_task_id,
          u_sub: "Document Received",
          u_desc: description.trim(),
          created_by: userId,
        });
      }

      if (isNoBill && isChild) {
        const subLabel =
          selectedTask.bill_type === "Purchase"
            ? "No Purchase Bill Receive"
            : "No Sales Invoice Receive";
        logs.push({
          task_id: selectedTask.parent_task_id,
          u_sub: subLabel,
          u_desc: description.trim(),
          created_by: userId,
        });
      }

      const logResult = await gql(MUTATION_INSERT_TASK_UPDATE, { objects: logs });
      if (logResult?.errors) {
        setModalError("Task update log insertion failed");
        setSubmitting(false);
        return;
      }

      const insertedIds: { task_update_id: number }[] =
        logResult?.insert_task_task_update_t?.returning ?? [];

      // ── Upload file if present ──
      if (attachFile && insertedIds.length > 0) {
        const firstId = insertedIds[0].task_update_id;
        const cleanName = attachFile.name.replace(/[^a-zA-Z0-9.\-_]/g, "");
        const fd = new FormData();
        fd.append("file", attachFile);
        fd.append("bucket", "task-docs");
        fd.append("filePath", String(firstId));
        fd.append("fileName", cleanName);

        const uploadRes = await fetch("/api/files/upload", { method: "POST", body: fd });
        const uploadRaw = await uploadRes.text();
        const uploadData = JSON.parse(await decrypt(uploadRaw));
        if (uploadData?.error) {
          setModalError(`File upload failed: ${uploadData.error}`);
          setSubmitting(false);
          return;
        }

        const url: string = uploadData.url ?? "";
        const bucket: string = uploadData.bucket ?? "task-docs";
        const path: string = uploadData.key ?? "";
        const typId = getLovId("Attachment Type", "No Bill Proof");
        if (!typId) { setModalError("Attachment type 'No Bill Proof' not found"); setSubmitting(false); return; }

        await gql(MUTATION_INSERT_ATTACHMENT, {
          objects: insertedIds.map((row) => ({
            ref_id: row.task_update_id,
            ref_table: "task_update_t",
            attach_bkt: bucket,
            attach_path: path,
            attach_url: url,
            doc_hash: fileHash,
            attachment_type_id: typId,
            added_by: userId ?? null,
          })),
        });
      }

      await fetchTasks();
      closeModal();
    } catch (e) {
      console.error(e);
      setModalError("An unexpected error occurred");
    } finally {
      setSubmitting(false);
    }
  }

  // ─── Render ───────────────────────────────────────────────────────────────

  const isReady = sessionStatus === "authenticated" && !lovLoading;

  return (
    <div className="flex flex-col min-h-0 h-full">
      <PageHeader category="GST" title="Pending Documents" sticky />

      {/* ── Filter Bar ───────────────────────────────────────────────────── */}
      <div className="shrink-0 bg-white border-b border-slate-100 px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-40">
            <SearchSelect
              label="Client Group"
              value={groupFilter}
              options={[{ label: "All Groups", value: "" }, ...groupOptions]}
              onChange={(v) => { setGroupFilter(v); setClientFilter(""); }}
              placeholder="All Groups"
              loading={loading}
            />
          </div>
          <div className="flex-1 min-w-[160px]">
            <SearchSelect
              label="Client Name"
              value={clientFilter}
              options={[{ label: "All Clients", value: "" }, ...clientOptions]}
              onChange={setClientFilter}
              placeholder="All Clients"
              loading={loading}
            />
          </div>
          <div className="w-36">
            <SearchSelect
              label="Bill Type"
              value={billTypeFilter}
              options={[{ label: "All", value: "" }, ...BILL_TYPE_OPTIONS]}
              onChange={setBillTypeFilter}
              placeholder="All"
            />
          </div>
          <div className="w-40">
            <SearchSelect
              label="Task Filter"
              value={taskFilter}
              options={TASK_FILTER_OPTIONS}
              onChange={setTaskFilter}
            />
          </div>
          <button
            onClick={fetchTasks}
            disabled={loading || !isReady}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold text-white
              bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800
              disabled:opacity-50 disabled:cursor-not-allowed shadow-sm shadow-indigo-200 transition"
          >
            {loading ? (
              <span className="animate-spin h-3.5 w-3.5 border-2 border-white border-t-transparent rounded-full" />
            ) : (
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round"
                  d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
              </svg>
            )}
            Refresh
          </button>
          <span className="ml-auto text-xs text-slate-400 font-medium self-center">{period} · FY {finYear}</span>
        </div>
      </div>

      <div className="flex-1 overflow-auto px-6 py-5 space-y-5">

        {/* ── Stat Cards ──────────────────────────────────────────────────── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <StatCard
            label="Total Pending"
            value={totalCount}
            color="indigo"
            loading={loading}
          />
          <StatCard
            label="Action Required"
            value={actionCount}
            color="rose"
            loading={loading}
          />
          <StatCard
            label="Follow Tasks"
            value={totalCount - actionCount}
            color="amber"
            loading={loading}
          />
          <StatCard
            label="Showing"
            value={displayTasks.length}
            color="emerald"
            loading={loading}
          />
        </div>

        {/* ── Error ───────────────────────────────────────────────────────── */}
        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-4 text-sm">
            {error}
          </div>
        )}

        {/* ── Table ───────────────────────────────────────────────────────── */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          {loading && !displayTasks.length ? (
            <div className="flex items-center justify-center py-16">
              <SmallSpinner />
              <span className="ml-3 text-sm text-slate-500">Loading tasks…</span>
            </div>
          ) : displayTasks.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 gap-2">
              <span className="text-3xl">📭</span>
              <p className="text-sm text-slate-500">No pending documents found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    {[
                      "Client Group",
                      "Client Name",
                      "Bill Type",
                      "Period",
                      "Contact Person",
                      "Contact Number",
                      "Subject",
                      "Next Follow Up",
                      "Action",
                    ].map((h) => (
                      <th
                        key={h}
                        className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayTasks.map((t) => {
                    const due = isDue(t.nxt_flw_up, now);
                    return (
                      <tr
                        key={`${t.task_id}`}
                        className={`hover:bg-slate-50 transition-colors cursor-pointer ${due ? "bg-rose-50/40" : ""}`}
                        onClick={() => openModal(t)}
                      >
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700">
                            {t.client_group ?? "—"}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">
                          {t.client_name}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <BillTypeBadge type={t.bill_type} />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                          {t.period}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                          {t.contact_person ?? "—"}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                          {t.contact_number ?? "—"}
                        </td>
                        <td className="px-4 py-3 text-slate-600 max-w-xs truncate">
                          {t.subject}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {t.nxt_flw_up ? (
                            <span
                              className={`text-xs font-medium ${due ? "text-rose-600" : "text-slate-500"}`}
                            >
                              {formatDateTime(t.nxt_flw_up)}
                            </span>
                          ) : (
                            <span className="text-xs text-rose-500 font-semibold">
                              Overdue
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            onClick={(e) => { e.stopPropagation(); openModal(t); }}
                            className="px-3 py-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition-colors"
                          >
                            Update
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* ── Update Modal ──────────────────────────────────────────────────── */}
      {modalOpen && selectedTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            onClick={closeModal}
          />

          <div className="relative z-10 w-full max-w-xl mx-4 bg-white rounded-2xl shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <div>
                <p className="text-xs text-slate-500 font-semibold uppercase tracking-widest">
                  Update Task
                </p>
                <p className="text-base font-bold text-slate-800 leading-tight">
                  {selectedTask.client_name}
                </p>
              </div>
              <button
                onClick={closeModal}
                className="p-2 rounded-lg hover:bg-slate-200 transition-colors text-slate-500"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            {/* Task info strip */}
            <div className="flex gap-3 px-6 py-3 bg-indigo-50/60 border-b border-indigo-100 text-xs text-indigo-700 font-medium flex-wrap">
              <span>Period: {selectedTask.period}</span>
              <span className="text-indigo-300">|</span>
              <span>Bill: {selectedTask.bill_type ?? "—"}</span>
              <span className="text-indigo-300">|</span>
              <span>Task ID: {selectedTask.task_id}</span>
              {selectedTask.parent_task_id && (
                <>
                  <span className="text-indigo-300">|</span>
                  <span>Parent: {selectedTask.parent_task_id}</span>
                </>
              )}
            </div>

            {/* Form */}
            <div className="px-6 py-5 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                {/* Status */}
                <div>
                  <label className="block text-xs font-semibold text-indigo-700 mb-1.5 uppercase tracking-wide">
                    Status *
                  </label>
                  <SearchSelect
                    value={statusValue}
                    options={subStatusOptions}
                    onChange={handleStatusChange}
                    placeholder="Select status"
                    loading={lovLoading}
                  />
                </div>

                {/* Follow Up Date */}
                <div>
                  <label className="block text-xs font-semibold text-indigo-700 mb-1.5 uppercase tracking-wide">
                    Follow Up Date{(statusLabel === "Follow Up" || statusLabel === "Partial Document") ? " *" : ""}
                  </label>
                  <input
                    type="datetime-local"
                    value={followUpDate}
                    onChange={(e) => setFollowUpDate(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-700"
                  />
                </div>
              </div>

              {/* Spend Time */}
              <div>
                <label className="block text-xs font-semibold text-indigo-700 mb-1.5 uppercase tracking-wide">
                  Time Spent (minutes)
                </label>
                <input
                  type="number"
                  value={spendTime}
                  onChange={(e) => setSpendTime(e.target.value)}
                  placeholder="e.g. 30"
                  min={0}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-700"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-semibold text-indigo-700 mb-1.5 uppercase tracking-wide">
                  Description *
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  placeholder="Enter update description…"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-700 resize-none"
                />
              </div>

              {/* File Upload — visible only when status is "No Bill" */}
              {showFileUpload && (
                <div>
                  <label className="block text-xs font-semibold text-indigo-700 mb-1.5 uppercase tracking-wide">
                    No Bill Proof *
                  </label>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-2 px-4 py-2 border-2 border-dashed border-indigo-300 rounded-lg cursor-pointer hover:border-indigo-500 transition-colors text-sm text-indigo-600 font-medium">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="17 8 12 3 7 8" />
                        <line x1="12" y1="3" x2="12" y2="15" />
                      </svg>
                      {attachFile ? attachFile.name : "Choose file"}
                      <input
                        ref={fileInputRef}
                        type="file"
                        className="sr-only"
                        onChange={(e) => setAttachFile(e.target.files?.[0] ?? null)}
                      />
                    </label>
                    {attachFile && (
                      <button
                        onClick={() => { setAttachFile(null); if (fileInputRef.current) fileInputRef.current.value = ""; }}
                        className="text-xs text-rose-500 hover:text-rose-700"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Error */}
              {modalError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-lg px-4 py-3 text-sm">
                  {modalError}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50">
              <button
                onClick={closeModal}
                disabled={submitting}
                className="px-5 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-100 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleSubmit}
                disabled={submitting}
                className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors flex items-center gap-2 disabled:opacity-50"
              >
                {submitting ? <SmallSpinner /> : null}
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatCard({
  label,
  value,
  color,
  loading,
}: {
  label: string;
  value: number;
  color: "indigo" | "rose" | "amber" | "emerald";
  loading: boolean;
}) {
  const colors = {
    indigo: "from-indigo-500 to-indigo-600",
    rose: "from-rose-500 to-rose-600",
    amber: "from-amber-500 to-amber-600",
    emerald: "from-emerald-500 to-emerald-600",
  };
  return (
    <div className={`bg-gradient-to-br ${colors[color]} rounded-xl p-4 text-white shadow-sm`}>
      <p className="text-xs font-semibold uppercase tracking-wider opacity-80">{label}</p>
      {loading ? (
        <div className="mt-2 h-7 w-12 rounded bg-white/30 animate-pulse" />
      ) : (
        <p className="mt-1 text-2xl font-bold">{value}</p>
      )}
    </div>
  );
}

function BillTypeBadge({ type }: { type: string | null }) {
  if (!type) return <span className="text-slate-400">—</span>;
  const styles: Record<string, string> = {
    Sales: "bg-emerald-50 text-emerald-700",
    Purchase: "bg-blue-50 text-blue-700",
    Both: "bg-purple-50 text-purple-700",
  };
  return (
    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-semibold ${styles[type] ?? "bg-slate-100 text-slate-600"}`}>
      {type}
    </span>
  );
}
