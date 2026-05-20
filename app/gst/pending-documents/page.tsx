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
  query PendingGSTDocs($period: String!, $finYear: String!, $statusId: Int!, $serviceId: Int!, $roleId: Int!) {
    task_task_t(
      where: {
        status_id: { _eq: $statusId }
        service_id: { _eq: $serviceId }
        fin_year: { _eq: $finYear }
        period: { _eq: $period }
        employee_t: { emp_role_map_ts: { role_id: { _eq: $roleId } } }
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
      task_update_ts(order_by: { creation_date: desc }, limit: 10) {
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

const QUERY_TASK_UPDATES = `
  query TaskUpdates($taskId: Int!) {
    task_task_update_t(
      where: { task_id: { _eq: $taskId } }
      order_by: { creation_date: desc }
    ) {
      task_update_id
      u_sub
      u_desc
      sub_status_id
      time_spent
      creation_date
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

interface TaskUpdateRecord {
  task_update_id: number;
  u_sub: string | null;
  u_desc: string | null;
  sub_status_id: number | null;
  time_spent: number | null;
  creation_date: string;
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

  // Count consecutive "Not Pick a Call" from the most recent update downwards
  let consecutive = 0;
  for (const u of recentUpdates) {
    if (u.sub_status_id === notPickId) consecutive++;
    else break;
  }

  const todayEOD = new Date(now);
  todayEOD.setHours(16, 30, 0, 0);

  const tomorrowMorning = new Date(now);
  tomorrowMorning.setDate(tomorrowMorning.getDate() + 1);
  tomorrowMorning.setHours(10, 0, 0, 0);

  const tomorrowEOD = new Date(now);
  tomorrowEOD.setDate(tomorrowEOD.getDate() + 1);
  tomorrowEOD.setHours(16, 30, 0, 0);

  const nextDayMorning = new Date(now);
  nextDayMorning.setDate(nextDayMorning.getDate() + 1);
  nextDayMorning.setHours(10, 0, 0, 0);

  switch (consecutive) {
    case 0: // 1st not-pick → +30 mins
      return new Date(now.getTime() + 30 * 60_000);
    case 1: // 2nd not-pick → +2 hours
      return new Date(now.getTime() + 120 * 60_000);
    case 2: // 3rd not-pick → today EOD (4:30 PM); if already past, tomorrow EOD
      return now < todayEOD ? todayEOD : tomorrowEOD;
    case 3: // 4th not-pick → tomorrow morning (10 AM)
      return tomorrowMorning;
    case 4: // 5th not-pick → tomorrow EOD (4:30 PM)
      return tomorrowEOD;
    default: // 6th+ not-pick → once a day, next day 10 AM
      return nextDayMorning;
  }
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
    "Role",
  ]);

  const subStatusOptions = useMemo(
    () => (lovData["Sub Status"] ?? []).map((l) => ({ label: l.label, value: l.value })),
    [lovData]
  );
  const notPickId = useMemo(() => {
    const item = (lovData["Sub Status"] ?? []).find((l) => l.label?.trim() === "Not Pick a Call");
    return item ? Number(item.value) : null;
  }, [lovData]);

  const getLovId = useCallback(
    (field: string, value: string): number | null => {
      const all = lovData[field] ?? [];
      const found = all.find((l) => l.label?.trim() === value.trim());
      if (!found) return null;
      const n = Number(found.value);
      return Number.isFinite(n) ? n : null;
    },
    [lovData]
  );

  // ─── Resolved LOV IDs (no hardcoding — survives migration) ───────────────
  const pendingStatusId      = useMemo(() => getLovId("Task Status", "Document Pending"),   [getLovId]);
  const docReceivedStatusId  = useMemo(() => getLovId("Task Status", "Document Received"),  [getLovId]);
  const taskCompletedStatusId= useMemo(() => getLovId("Task Status", "Task Completed"),     [getLovId]);
  const noPurchaseBillStatusId=useMemo(() => getLovId("Task Status", "No Purchase Bill"),   [getLovId]);
  const nilReturnStatusId    = useMemo(() => getLovId("Task Status", "Nil Return"),         [getLovId]);
  const attachTypeNoBillId   = useMemo(() => getLovId("Attachment Type", "No Bill Proof"),  [getLovId]);
  const gstServiceId         = useMemo(() => getLovId("Services",    "GST Filing"),         [getLovId]);
  const rmRoleId             = useMemo(() => getLovId("Role",        "Relationship Manager"),[getLovId]);
  // Sub Status LOV IDs — compare by ID in handleSubmit, not by label string
  const docReceiveSubStatusId= useMemo(() => getLovId("Sub Status",  "Document Received"),  [getLovId]);
  const noBillSubStatusId    = useMemo(() => getLovId("Sub Status",  "No Bill"),            [getLovId]);

  // ─── Task data ────────────────────────────────────────────────────────────

  const [rawTasks, setRawTasks] = useState<RawTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const period = useMemo(() => getPreviousPeriod(), []);
  const finYear = useMemo(() => getFinYear(), []);

  const fetchTasks = useCallback(async () => {
    // Block query while LOV is still loading — IDs won't be valid yet
    if (lovLoading) return;
    if (pendingStatusId == null || gstServiceId == null || rmRoleId == null) {
      setError("Required LOV values not found (Task Status / Services / Role). Please check LOV configuration.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await gql(QUERY_TASKS, {
        period,
        finYear,
        statusId:  pendingStatusId,
        serviceId: gstServiceId,
        roleId:    rmRoleId,
      });
      setRawTasks(data?.task_task_t ?? []);
    } catch (e) {
      setError("Failed to load tasks");
    } finally {
      setLoading(false);
    }
  }, [period, finYear, pendingStatusId, gstServiceId, rmRoleId, lovLoading]);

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
  const [taskUpdates, setTaskUpdates] = useState<TaskUpdateRecord[]>([]);
  const [updatesLoading, setUpdatesLoading] = useState(false);

  const statusLabel = useMemo(
    () => subStatusOptions.find((o) => o.value === statusValue)?.label ?? "",
    [subStatusOptions, statusValue]
  );

  const showFileUpload = noBillSubStatusId !== null && Number(statusValue) === noBillSubStatusId;

  function openModal(task: FlatTask) {
    setSelectedTask(task);
    setStatusValue("");
    setFollowUpDate("");
    setSpendTime("");
    setDescription("");
    setAttachFile(null);
    setModalError(null);
    setTaskUpdates([]);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setModalOpen(true);
    // Fetch update history in background
    setUpdatesLoading(true);
    gql(QUERY_TASK_UPDATES, { taskId: task.task_id })
      .then((data) => setTaskUpdates(data?.task_task_update_t ?? []))
      .catch(() => setTaskUpdates([]))
      .finally(() => setUpdatesLoading(false));
  }

  function closeModal() {
    setModalOpen(false);
    setSelectedTask(null);
    setTaskUpdates([]);
  }

  function handleCallAndOpen(e: React.MouseEvent, task: FlatTask) {
    e.stopPropagation();
    if (task.contact_number) {
      const link = document.createElement("a");
      link.href = `tel:${task.contact_number}`;
      link.click();
    }
    openModal(task);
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
    if (!description.trim() && statusLabel !== "Not Pick a Call") { setModalError("Description is required"); return; }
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
      // Compare by resolved LOV ID — avoids silent failures if DB label text ever differs
      const isDocReceive = docReceiveSubStatusId !== null && Number(statusValue) === docReceiveSubStatusId;
      const isNoBill     = noBillSubStatusId     !== null && Number(statusValue) === noBillSubStatusId;
      const isChild = !!selectedTask.parent_task_id;

      if ((isDocReceive || isNoBill) && taskCompletedStatusId === null) {
        setModalError("LOV 'Task Completed' not found"); setSubmitting(false); return;
      }
      if (isDocReceive && !docReceivedStatusId) {
        setModalError("LOV 'Document Received' not found"); setSubmitting(false); return;
      }

      const updates: any[] = [
        {
          where: { task_id: { _eq: selectedTask.task_id } },
          _set: {
            last_updated_by: userId,
            last_updated_date: nowISO,
            ...(followUpDate ? { nxt_flw_up: new Date(followUpDate).toISOString() } : {}),
            // If this task IS the parent (no parent_task_id): mark as Document Received (87)
            // If this task is a child (has parent_task_id): mark as Task Completed (90)
            ...(isDocReceive
              ? { status_id: isChild ? taskCompletedStatusId : docReceivedStatusId }
              : isNoBill && taskCompletedStatusId
              ? { status_id: taskCompletedStatusId }
              : {}),
          },
        },
      ];

      if (isDocReceive && isChild) {
        updates.push({
          where: { task_id: { _eq: selectedTask.parent_task_id } },
          _set: { status_id: docReceivedStatusId, last_updated_by: userId, last_updated_date: nowISO },
        });
      }

      if (isNoBill && isChild) {
        const noBillStatusId = selectedTask.bill_type === "Purchase" ? noPurchaseBillStatusId : nilReturnStatusId;
        const noBillLabel    = selectedTask.bill_type === "Purchase" ? "No Purchase Bill" : "Nil Return";
        if (!noBillStatusId) { setModalError(`LOV '${noBillLabel}' not found`); setSubmitting(false); return; }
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
      const isNotPick = statusLabel === "Not Pick a Call";
      const baseDesc = isNotPick && !description.trim() ? "Not Pick a Call" : description.trim();
      const descWithFollowUp = followUpDate
        ? `${baseDesc}\nFollow Up: ${new Date(followUpDate).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true })}`
        : baseDesc;

      const logs: any[] = [
        {
          task_id: selectedTask.task_id,
          u_sub: "Update",
          u_desc: descWithFollowUp,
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
        if (!attachTypeNoBillId) { setModalError("Attachment type 'No Bill Proof' not found"); setSubmitting(false); return; }

        await gql(MUTATION_INSERT_ATTACHMENT, {
          objects: insertedIds.map((row) => ({
            ref_id: row.task_update_id,
            ref_table: "task_update_t",
            attach_bkt: bucket,
            attach_path: path,
            attach_url: url,
            doc_hash: fileHash,
            attachment_type_id: attachTypeNoBillId,
            added_by: userId ?? null,
          })),
        });
      }

      // ── Remove completed tasks immediately; refetch silently in background ──
      if (isDocReceive || isNoBill) {
        // Build set of all task IDs to remove:
        // - always remove the child task itself
        // - if it has a parent, the parent's status also changed (Document Received /
        //   No Purchase Bill / Nil Return) so remove it too
        const idsToRemove = new Set<number>([selectedTask.task_id]);
        if (isChild && selectedTask.parent_task_id) {
          idsToRemove.add(selectedTask.parent_task_id);
        }
        setRawTasks((prev) => prev.filter((t) => !idsToRemove.has(t.task_id)));
      }
      closeModal();
      fetchTasks(); // background sync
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
            active={taskFilter === "A" && !groupFilter && !clientFilter && !billTypeFilter}
            onClick={() => { setTaskFilter("A"); setGroupFilter(""); setClientFilter(""); setBillTypeFilter(""); }}
          />
          <StatCard
            label="Action Required"
            value={actionCount}
            color="rose"
            loading={loading}
            active={taskFilter === "R" && !groupFilter && !clientFilter && !billTypeFilter}
            onClick={() => { setTaskFilter("R"); setGroupFilter(""); setClientFilter(""); setBillTypeFilter(""); }}
          />
          <StatCard
            label="Follow Tasks"
            value={totalCount - actionCount}
            color="amber"
            loading={loading}
            active={taskFilter === "F" && !groupFilter && !clientFilter && !billTypeFilter}
            onClick={() => { setTaskFilter("F"); setGroupFilter(""); setClientFilter(""); setBillTypeFilter(""); }}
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
          {(lovLoading || loading) && !displayTasks.length ? (
            <div className="flex items-center justify-center py-16">
              <SmallSpinner />
              <span className="ml-3 text-sm text-slate-500">{lovLoading ? "Initialising…" : "Loading tasks…"}</span>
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

      {/* ── Update Modal (split screen) ───────────────────────────────────── */}
      {modalOpen && selectedTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />

          <div className="relative z-10 w-full max-w-5xl bg-white rounded-2xl shadow-2xl flex flex-col max-h-[92vh]">

            {/* ── Header ── */}
            <div className="flex items-center justify-between px-6 py-3 bg-indigo-700 rounded-t-2xl shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                {selectedTask.client_group && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-white/20 text-white shrink-0">
                    {selectedTask.client_group}
                  </span>
                )}
                <p className="text-base font-bold text-white truncate">{selectedTask.client_name}</p>
                <span className="text-indigo-300 hidden sm:inline">·</span>
                <p className="text-sm text-indigo-200 truncate hidden sm:block">{selectedTask.subject}</p>
              </div>
              <button
                onClick={closeModal}
                className="p-1.5 rounded-lg hover:bg-white/20 transition-colors text-white shrink-0 ml-3"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            {/* ── Split body ── */}
            <div className="flex flex-1 min-h-0 divide-x divide-slate-200">

              {/* ── LEFT: Info + History ── */}
              <div className="flex flex-col w-1/2 min-w-0 overflow-y-auto">
                {/* Task meta */}
                <div className="px-5 py-3 bg-indigo-50/60 border-b border-indigo-100 shrink-0 space-y-1">
                  <p className="text-xs font-bold text-slate-700 sm:hidden">{selectedTask.subject}</p>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-indigo-700 font-medium">
                    <span>Period: <span className="text-slate-700">{selectedTask.period}</span></span>
                    <span>Bill: <span className="text-slate-700">{selectedTask.bill_type ?? "—"}</span></span>
                    <span>Task: <span className="text-slate-700">#{selectedTask.task_id}</span></span>
                    {selectedTask.parent_task_id && (
                      <span>Parent: <span className="text-slate-700">#{selectedTask.parent_task_id}</span></span>
                    )}
                  </div>
                  {selectedTask.contact_person && (
                    <div className="flex items-center gap-1.5 text-xs text-indigo-700 font-medium">
                      <svg className="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
                      </svg>
                      <span className="text-slate-700">{selectedTask.contact_person}</span>
                      {selectedTask.contact_number && (
                        <a
                          href={`tel:${selectedTask.contact_number}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-emerald-600 hover:text-emerald-800 font-semibold"
                          title={`Call ${selectedTask.contact_person}`}
                        >
                          <svg className="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" />
                          </svg>
                          {selectedTask.contact_number}
                        </a>
                      )}
                    </div>
                  )}
                </div>

                {/* Update history */}
                <div className="px-5 py-4 flex-1">
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Update History</p>
                  {updatesLoading ? (
                    <div className="flex items-center gap-2 text-sm text-slate-400 py-2">
                      <SmallSpinner /><span>Loading…</span>
                    </div>
                  ) : taskUpdates.length === 0 ? (
                    <p className="text-xs text-slate-400 italic py-1">No updates yet</p>
                  ) : (
                    <div className="space-y-2">
                      {taskUpdates.map((u) => {
                        const sLabel = subStatusOptions.find(
                          (o) => Number(o.value) === u.sub_status_id
                        )?.label;
                        return (
                          <div
                            key={u.task_update_id}
                            className="bg-slate-50 rounded-lg px-3 py-2 text-xs border border-slate-100"
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {sLabel && (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-semibold">{sLabel}</span>
                                )}
                                {u.u_sub && <span className="text-slate-500">{u.u_sub}</span>}
                              </div>
                              <div className="flex items-center gap-2 text-slate-400 shrink-0">
                                {u.time_spent != null && <span>{u.time_spent} min</span>}
                                <span>{formatDateTime(u.creation_date)}</span>
                              </div>
                            </div>
                            {u.u_desc && (
                              <p className="text-slate-600 whitespace-pre-wrap">{u.u_desc}</p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* ── RIGHT: Add Update ── */}
              <div className="flex flex-col w-1/2 min-w-0">
                <div className="px-5 py-4 flex-1 overflow-y-auto space-y-4">
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Add Update</p>

                  {/* Status */}
                  <div>
                    <label className="block text-xs font-semibold text-indigo-700 mb-1.5 uppercase tracking-wide">
                      Status *
                    </label>
                    {lovLoading ? (
                      <div className="flex items-center gap-2 text-xs text-slate-400"><SmallSpinner /> Loading…</div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {subStatusOptions.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => handleStatusChange(opt.value)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                              statusValue === opt.value
                                ? "bg-indigo-600 border-indigo-600 text-white shadow-sm"
                                : "bg-white border-slate-300 text-slate-700 hover:border-indigo-400 hover:text-indigo-700 hover:bg-indigo-50"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Follow Up Date */}
                  <div>
                    <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                      <label className="text-xs font-semibold text-indigo-700 uppercase tracking-wide shrink-0">
                        Follow Up{(statusLabel === "Follow Up" || statusLabel === "Partial Document") ? " *" : ""}
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { label: "½ hr", fn: () => { const d = new Date(); d.setMinutes(d.getMinutes() + 30); return d; } },
                          { label: "Today EOD", fn: () => { const d = new Date(); d.setHours(16, 30, 0, 0); return d; } },
                          { label: "Tomorrow", fn: () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); return d; } },
                          { label: "+2 Days", fn: () => { const d = new Date(); d.setDate(d.getDate() + 2); d.setHours(10, 0, 0, 0); return d; } },
                        ].map((preset) => {
                          const pad = (n: number) => String(n).padStart(2, "0");
                          const toInputVal = (d: Date) =>
                            `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
                          return (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => setFollowUpDate(toInputVal(preset.fn()))}
                              className="px-2.5 py-1 text-xs font-medium rounded-md border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 hover:border-indigo-400 transition-colors"
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <input
                      type="datetime-local"
                      value={followUpDate}
                      onChange={(e) => setFollowUpDate(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-700"
                    />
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
                      Description{statusLabel !== "Not Pick a Call" ? " *" : ""}
                    </label>
                    <textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      rows={4}
                      placeholder={statusLabel === "Not Pick a Call" ? "Optional…" : "Enter update description…"}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-700 resize-none"
                    />
                  </div>

                  {/* File Upload */}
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

                {/* Footer inside right panel */}
                <div className="flex justify-end gap-3 px-5 py-4 border-t border-slate-200 bg-slate-50 shrink-0 rounded-br-2xl">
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
                    Save Update
                  </button>
                </div>
              </div>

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
  active,
  onClick,
}: {
  label: string;
  value: number;
  color: "indigo" | "rose" | "amber" | "emerald";
  loading: boolean;
  active?: boolean;
  onClick?: () => void;
}) {
  const colors = {
    indigo: "from-indigo-500 to-indigo-600",
    rose: "from-rose-500 to-rose-600",
    amber: "from-amber-500 to-amber-600",
    emerald: "from-emerald-500 to-emerald-600",
  };
  return (
    <div
      onClick={onClick}
      className={`bg-gradient-to-br ${colors[color]} rounded-xl p-4 text-white shadow-sm transition-all
        ${onClick ? "cursor-pointer hover:scale-[1.02] hover:shadow-md" : ""}
        ${active ? "ring-2 ring-white/80 ring-offset-2 ring-offset-transparent scale-[1.02] shadow-md" : ""}`}
    >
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
