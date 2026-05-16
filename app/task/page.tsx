
"use client";


import { useState, useEffect, useRef, useMemo, useCallback, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { decrypt } from "@/app/lib/crypto";
import { nowTimestamp } from "@/app/lib/utils";
import { useLOV } from "@/app/hooks/useLOV";
import PageHeader from "../components/PageHeader";
import SmallSpinner from "@/app/components/SmallSpinner";
import SearchSelect from "@/app/components/SearchSelect";

// ─── Flat-style FloatingInput ────────────────────────────────────────────────
function FloatingInput({
  label, value, onChange, placeholder, disabled, type = "text",
}: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; disabled?: boolean; type?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{label}</label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder || ""}
        disabled={disabled}
        className={`px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white transition ${disabled ? "opacity-50 cursor-not-allowed bg-slate-50" : ""}`}
      />
    </div>
  );
}

// ─── Flat-style FloatingSelect ───────────────────────────────────────────────
function FloatingSelect({
  label, value, options, onChange, disabled,
}: { label: string; value: string; options: { label: string; value: string }[]; onChange: (v: string) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className={`px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400 transition ${disabled ? "opacity-50 cursor-not-allowed bg-slate-50" : ""}`}
      >
        <option value="">— Select —</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

// ─── Status Badge ─────────────────────────────────────────────────────────────
function StatusBadge({ label }: { label: string }) {
  const lower = label?.toLowerCase() || "";
  let cls = "bg-slate-100 text-slate-600";
  if (lower.includes("open") || lower.includes("new")) cls = "bg-blue-100 text-blue-700";
  else if (lower.includes("progress")) cls = "bg-yellow-100 text-yellow-700";
  else if (lower.includes("review submitted")) cls = "bg-orange-100 text-orange-700";
  else if (lower.includes("review completed") || lower.includes("completed") || lower.includes("done")) cls = "bg-green-100 text-green-700";
  else if (lower.includes("return") || lower.includes("correction")) cls = "bg-red-100 text-red-700";
  else if (lower.includes("closed")) cls = "bg-gray-100 text-gray-500";
  return <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${cls}`}>{label || "—"}</span>;
}

// ─── Fin Year options ─────────────────────────────────────────────────────────
const FIN_YEAR_OPTIONS = Array.from({ length: 8 }, (_, i) => {
  const start = new Date().getFullYear() - 2 + i;
  const label = `${start}-${String(start + 1).slice(-2)}`;
  return { label, value: label };
});

const PERIOD_OPTIONS = [
  "January","February","March","April","May","June",
  "July","August","September","October","November","December",
].map((m) => ({ label: m, value: m }));

const SERVICES_REQUIRING_FIN_YEAR = ["GST Filing","IT Filing","Tax Audit","Book Keeping"];
const SERVICES_REQUIRING_PERIOD = ["GST Filing"];

// Statuses that cannot be selected manually in the task edit form (system-driven)
const MANUAL_BLOCKED_STATUSES = [
  "Payment Received","Payment Pending",
  "Review Submitted","Review Completed","Review Return",
  "First Validation","Second Validation","Count Mismatch",
  "Reopen First Level Validation","Reopen Second Level Validation",
  "Nil Return","No Purchase Bill","Filing",
];

// Statuses that lock the entire edit form (no manual changes allowed)
const NON_EDITABLE_STATUSES = [
  "Task Completed",
  "Payment Received","Payment Pending",
  "Review Submitted","Review Completed","Review Return",
  "First Validation","Second Validation","Count Mismatch",
  "Reopen First Level Validation","Reopen Second Level Validation",
];

// ─── Attachment row type ──────────────────────────────────────────────────────
interface AttachRow { id: string; file: File; type: string; desc: string; }

// ─── Drag-and-drop file zone ──────────────────────────────────────────────────
function FileDropZone({ onFiles }: { onFiles: (files: File[]) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length) onFiles(files);
  };

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      onClick={() => inputRef.current?.click()}
      className={`flex flex-col items-center justify-center gap-1 px-4 py-3 rounded-xl border-2 border-dashed cursor-pointer transition-colors text-xs ${
        isDragging
          ? "border-indigo-400 bg-indigo-50 text-indigo-600"
          : "border-slate-200 bg-slate-50 text-slate-500 hover:border-indigo-300 hover:bg-indigo-50/50"
      }`}
    >
      <span className="text-base leading-none">{isDragging ? "📂" : "📎"}</span>
      <span className="font-semibold">{isDragging ? "Drop files here" : "Drop files or click to browse"}</span>
      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) onFiles(files);
          e.target.value = "";
        }}
      />
    </div>
  );
}

// ─── Period helpers ────────────────────────────────────────────────────────────
// Convert task period ("January") + finYear ("2024-25") → invoice page format ("Jan-25")
function taskPeriodToInvFmt(period: string, finYear: string): string {
  const full = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  const short = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const idx = full.indexOf(period);
  if (idx < 0) return "";
  const parts = (finYear || "").split("-");
  if (parts.length < 2) return "";
  const fyStart = parseInt(parts[0], 10); // e.g. 2024
  const fyEnd   = 2000 + parseInt(parts[1], 10); // e.g. 2025
  // Jan(0) Feb(1) Mar(2) fall in the FY end year; Apr–Dec in start year
  const yr = idx < 3 ? String(fyEnd).slice(-2) : String(fyStart).slice(-2);
  return `${short[idx]}-${yr}`;
}

// Extract GSTIN from a text string (e.g. task subject "GSTIN: 29ABCDE1234F1Z5")
// Returns the 15-character GSTIN or null if not found.
function extractGstinFromText(text: string | null | undefined): string | null {
  if (!text) return null;
  const m = text.match(/\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1})\b/i);
  return m ? m[1].toUpperCase() : null;
}

// Resolve reg_typ_id from a client's reg_nos list by matching GSTIN text.
function resolveRegTypId(
  gstin: string | null,
  regNos: { reg_typ_id: number; reg_no: string }[] | null | undefined
): number | null {
  if (!gstin || !regNos?.length) return null;
  const upper = gstin.toUpperCase();
  const found = regNos.find((r) => r.reg_no.toUpperCase() === upper);
  return found ? found.reg_typ_id : null;
}

// ─── Main Page ────────────────────────────────────────────────────────────────
function TaskPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();

  // LOV data
  const { data: lovData } = useLOV(["Task Status", "Services", "Attachment Type", "Group"]);

  // Role check — data-entry users only see their own tasks
  const isDataEntry = useMemo(
    () => (session?.user?.permissions ?? []).find((p: any) => p.form_route === "/task")?.perm_level === "view",
    [session]
  );

  // Reference data
  const [employees, setEmployees] = useState<any[]>([]);
  const [reviewers, setReviewers] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [userIdNameMap, setUserIdNameMap] = useState<Map<number, string>>(new Map());

  // View mode
  const [viewMode, setViewMode] = useState<"my-tasks" | "all-tasks">("my-tasks");

  // Open/Closed toggle for status filter
  const [openClosedFilter, setOpenClosedFilter] = useState<"open" | "closed">("open");

  // Filter state
  const [filterGroup, setFilterGroup] = useState("");
  const [filterClient, setFilterClient] = useState("");
  const [filterStatus, setFilterStatus] = useState<string[]>([]);
  const [filterAssignedTo, setFilterAssignedTo] = useState("");
  const [searchText, setSearchText] = useState("");
  const [statusDropdownOpen, setStatusDropdownOpen] = useState(false);
  const statusDropdownRef = useRef<HTMLDivElement>(null);
  const statusFilterInitialized = useRef(false);

  // Tasks list
  const [tasks, setTasks] = useState<any[]>([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [tasksError, setTasksError] = useState<string | null>(null);

  // Detail view
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<any>(null);
  const [taskDetail, setTaskDetail] = useState<any>(null);
  const [taskDetailLoading, setTaskDetailLoading] = useState(false);
  const [taskEditMode, setTaskEditMode] = useState(false);

  // Editable fields in detail
  const [editGroup, setEditGroup] = useState("");
  const [editClient, setEditClient] = useState("");
  const [editClients, setEditClients] = useState<any[]>([]);
  const [editService, setEditService] = useState("");
  const [editStatus, setEditStatus] = useState("");
  const [editAssignedTo, setEditAssignedTo] = useState("");
  const [editReviewer, setEditReviewer] = useState("");
  const [editTargetDate, setEditTargetDate] = useState("");
  const [editFinYear, setEditFinYear] = useState("");
  const [editPeriod, setEditPeriod] = useState("");
  const [editSubject, setEditSubject] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editIsSubTask, setEditIsSubTask] = useState(false);
  const [editParentTask, setEditParentTask] = useState("");
  const [parentTaskOptions, setParentTaskOptions] = useState<any[]>([]);
  const [taskSaving, setTaskSaving] = useState(false);

  // Task updates
  const [taskUpdates, setTaskUpdates] = useState<any[]>([]);
  const [taskAttachments, setTaskAttachments] = useState<any[]>([]);

  // Create Task modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newGroup, setNewGroup] = useState("");
  const [newClient, setNewClient] = useState("");
  const [newClients, setNewClients] = useState<any[]>([]);
  const [newService, setNewService] = useState("");
  const [newStatus, setNewStatus] = useState("");
  const [newAssignedTo, setNewAssignedTo] = useState("");
  const [newReviewer, setNewReviewer] = useState("");
  const [newTargetDate, setNewTargetDate] = useState("");
  const [newFinYear, setNewFinYear] = useState("");
  const [newPeriod, setNewPeriod] = useState("");
  const [newSubject, setNewSubject] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newIsSubTask, setNewIsSubTask] = useState(false);
  const [newParentTask, setNewParentTask] = useState("");
  const [newParentTaskOptions, setNewParentTaskOptions] = useState<any[]>([]);
  const [createLoading, setCreateLoading] = useState(false);
  const [newAttachments, setNewAttachments] = useState<AttachRow[]>([]);

  // Add Update modal
  const [showAddUpdateModal, setShowAddUpdateModal] = useState(false);
  const [updateSubject, setUpdateSubject] = useState("");
  const [updateDescription, setUpdateDescription] = useState("");
  const [updateTimeSpent, setUpdateTimeSpent] = useState("");
  const [addUpdateLoading, setAddUpdateLoading] = useState(false);
  const [updateAttachments, setUpdateAttachments] = useState<AttachRow[]>([]);

  // Review modals
  const [showReviewSubmitModal, setShowReviewSubmitModal] = useState(false);
  const [showCompleteReviewModal, setShowCompleteReviewModal] = useState(false);
  const [showCorrectionModal, setShowCorrectionModal] = useState(false);
  const [reviewNote, setReviewNote] = useState("");
  const [reviewReviewerId, setReviewReviewerId] = useState("");
  const [reviewRemarks, setReviewRemarks] = useState("");
  const [reviewTimeSpent, setReviewTimeSpent] = useState("");
  const [correctionNotes, setCorrectionNotes] = useState("");
  const [correctionTimeSpent, setCorrectionTimeSpent] = useState("");
  const [reviewLoading, setReviewLoading] = useState(false);

  // ── Fetch employees ─────────────────────────────────────────────────────────
  useEffect(() => {
    gql(`query { hr_employee_t(where: {active_flag: {_eq: true}}) { employee_id first_name last_name user_ts { user_id } } }`)
      .then((d) => setEmployees(d?.hr_employee_t || []))
      .catch(console.error);
  }, []);

  // ── Derive logged-in user's employee_id; default Assigned To filter ─────────
  const [myEmpId, setMyEmpId] = useState("");
  useEffect(() => {
    if (!employees.length || !session?.user) return;
    const uid = (session.user as any).userId;
    const myEmp = employees.find((e: any) => (e.user_ts || []).some((u: any) => Number(u.user_id) === Number(uid)));
    if (!myEmp) return;
    const empId = String(myEmp.employee_id);
    setMyEmpId(empId);
    // Default Assigned To to the logged-in user (My Tasks mode)
    setFilterAssignedTo(empId);
  }, [employees, session]);

  // ── Init filterStatus to all "Open" statuses when LOV first loads ───────────
  useEffect(() => {
    const statuses = lovData["Task Status"];
    if (!statuses?.length || statusFilterInitialized.current) return;
    const openIds = statuses.filter((s: any) => s.addl_value1 === "Open").map((s: any) => String(s.value));
    if (openIds.length) {
      setFilterStatus(openIds);
      statusFilterInitialized.current = true;
    }
  }, [lovData]);

  // ── Sync filterStatus when Open/Closed toggle changes ───────────────────────
  useEffect(() => {
    const statuses = lovData["Task Status"];
    if (!statuses?.length) return;
    const label = openClosedFilter === "open" ? "Open" : "Closed";
    const ids = statuses.filter((s: any) => s.addl_value1 === label).map((s: any) => String(s.value));
    setFilterStatus(ids);
  }, [openClosedFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Build user_id → employee name map ───────────────────────────────────────
  useEffect(() => {
    if (employees.length === 0) return;
    // Try user_ts relation first (Hasura relationship hr_employee_t → sysadmin.user_t)
    const mapFromRelation = new Map<number, string>();
    employees.forEach((e: any) => {
      const name = `${e.first_name} ${e.last_name || ""}`.trim();
      (e.user_ts || []).forEach((u: any) => {
        if (u.user_id != null) mapFromRelation.set(Number(u.user_id), name);
      });
    });
    if (mapFromRelation.size > 0) {
      setUserIdNameMap(mapFromRelation);
      return;
    }
    // Fallback: directly query sysadmin_user_t for user_id + employee_id
    gql(`query { sysadmin_user_t { user_id employee_id } }`)
      .then((d) => {
        const m = new Map<number, string>();
        (d?.sysadmin_user_t || []).forEach((u: any) => {
          const emp = employees.find((e: any) => e.employee_id === Number(u.employee_id));
          if (emp) m.set(Number(u.user_id), `${emp.first_name} ${emp.last_name || ""}`.trim());
        });
        setUserIdNameMap(m);
      })
      .catch(console.error);
  }, [employees]);

  // ── Fetch reviewers (employees who are managers) ────────────────────────────
  useEffect(() => {
    gql(`query { hr_employee_t(where: {report_to: {_gt: 0}}, distinct_on: report_to) { employee_t { employee_id first_name last_name } } }`)
      .then((d) => {
        const revs = (d?.hr_employee_t || []).map((e: any) => e.employee_t).filter(Boolean);
        setReviewers(revs);
      })
      .catch(console.error);
  }, []);

  // ── Fetch tasks ─────────────────────────────────────────────────────────────
  const fetchTasks = useCallback(async () => {
    setTasksLoading(true);
    setTasksError(null);
    try {
      const conditions: any[] = [];

      if (filterGroup) conditions.push({ client_t: { group_id: { _eq: parseInt(filterGroup) } } });
      if (filterClient) conditions.push({ client_id: { _eq: parseInt(filterClient) } });
      if (filterStatus.length > 0) conditions.push({ status_id: { _in: filterStatus.map(Number) } });
      if (filterAssignedTo) conditions.push({ assigned_to_id: { _eq: parseInt(filterAssignedTo) } });
      if (searchText.trim()) conditions.push({ subject: { _ilike: `%${searchText.trim()}%` } });

      if (viewMode === "my-tasks" && session?.user) {
        // Filter by session employee - for now show all if no emp_id
      }

      const where = conditions.length > 0 ? { _and: conditions } : {};

      const data = await gql(
        `query GetTasks($where: task_task_t_bool_exp!) {
          task_task_t(where: $where, order_by: {task_id: desc}, limit: 200) {
            task_id subject status_id service_id assigned_to_id reviewer_id
            target_date fin_year period parent_task_id client_id
            client_t { legal_name group_id }
          }
        }`,
        { where }
      );
      setTasks(data?.task_task_t || []);
    } catch (e: any) {
      setTasksError(e.message);
    } finally {
      setTasksLoading(false);
    }
  }, [filterGroup, filterClient, filterStatus, filterAssignedTo, searchText, viewMode]);

  useEffect(() => { fetchTasks(); }, [fetchTasks]);

  // ── Auto-open task from URL ?id= param ──────────────────────────────────────
  useEffect(() => {
    const idParam = searchParams?.get("id");
    if (!idParam) return;
    const taskId = parseInt(idParam);
    if (isNaN(taskId)) return;
    // Wait until tasks are loaded, then open the matching one
    const match = tasks.find((t: any) => t.task_id === taskId);
    if (match) {
      openTaskDetail(match);
    } else if (!tasksLoading) {
      // Task not in current list — fetch it directly
      gql(`query($id: Int!) { task_task_t(where: {task_id: {_eq: $id}}) { task_id subject status_id service_id assigned_to_id reviewer_id target_date fin_year period parent_task_id client_id client_t { legal_name group_id } } }`, { id: taskId })
        .then((d: any) => { const t = d?.task_task_t?.[0]; if (t) openTaskDetail(t); })
        .catch(console.error);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, tasks, tasksLoading]);

  // ── Fetch clients for a group ────────────────────────────────────────────────
  const fetchClients = useCallback(async (groupId: string, setter: (c: any[]) => void) => {
    if (!groupId) { setter([]); return; }
    try {
      const d = await gql(
        `query GetClients($group: Int!) { party_client_t(where: {group_id: {_eq: $group}, active_flag: {_eq: true}}) { client_id legal_name } }`,
        { group: parseInt(groupId) }
      );
      setter(d?.party_client_t || []);
    } catch (e) { setter([]); }
  }, []);

  // Filter group → reload clients
  useEffect(() => {
    fetchClients(filterGroup, setClients);
    setFilterClient("");
  }, [filterGroup, fetchClients]);

  // New task group → reload clients
  useEffect(() => {
    fetchClients(newGroup, setNewClients);
    setNewClient("");
    setNewParentTask("");
  }, [newGroup, fetchClients]);

  // Edit group → reload clients
  useEffect(() => {
    fetchClients(editGroup, setEditClients);
  }, [editGroup, fetchClients]);

  // ── Sub-task: fetch parent tasks ─────────────────────────────────────────────
  const fetchParentTasks = useCallback(async (clientId: string, setter: (t: any[]) => void) => {
    if (!clientId) { setter([]); return; }
    try {
      const d = await gql(
        `query { task_task_t(where: {client_id: {_eq: ${parseInt(clientId)}}}) { task_id subject } }`
      );
      setter(d?.task_task_t || []);
    } catch (e) { setter([]); }
  }, []);

  // ── Reload updates with their attachments ────────────────────────────────────
  const reloadUpdates = useCallback(async (taskId: number) => {
    const updData = await gql(
      `query($id: Int!) { task_task_update_t(where: {task_id: {_eq: $id}}, order_by: {task_update_id: desc}) { task_update_id u_sub u_desc creation_date time_spent created_by } }`,
      { id: taskId }
    );
    const updList: any[] = updData?.task_task_update_t || [];
    if (updList.length > 0) {
      const ids = updList.map((u: any) => u.task_update_id);
      const attData = await gql(
        `query($ids: [Int!]!) { common_attachment_t(where: {ref_id: {_in: $ids}, ref_table: {_eq: "task_task_update_t"}}) { attachment_id ref_id attach_bkt attach_path attach_url attachment_type_id } }`,
        { ids }
      );
      const atts: any[] = attData?.common_attachment_t || [];
      setTaskUpdates(updList.map((u: any) => ({ ...u, attachments: atts.filter((a: any) => a.ref_id === u.task_update_id) })));
    } else {
      setTaskUpdates([]);
    }
  }, []);

  // ── Open task detail ─────────────────────────────────────────────────────────
  const openTaskDetail = useCallback(async (task: any) => {
    setSelectedTask(task);
    setIsDetailOpen(true);
    setTaskEditMode(false);
    setTaskDetailLoading(true);
    setTaskUpdates([]);
    setTaskAttachments([]);
    try {
      const [detailData, clientsData, taskAttData] = await Promise.all([
        gql(`query($id: Int!) { task_task_t(where: {task_id: {_eq: $id}}) { task_id client_id service_id target_date assigned_to_id status_id parent_task_id subject description fin_year period reviewer_id gst_reg_id bill_type client_t { group_id legal_name reg_typ_ts { reg_typ_id reg_no } } } }`, { id: task.task_id }),
        gql(`query GetClients($group: Int!) { party_client_t(where: {group_id: {_eq: $group}, active_flag: {_eq: true}}) { client_id legal_name } }`, { group: task.client_t?.group_id || 0 }),
        gql(`query($id: Int!) { common_attachment_t(where: {ref_id: {_eq: $id}, ref_table: {_eq: "task_task_t"}}) { attachment_id attach_bkt attach_path attach_url attachment_type_id } }`, { id: task.task_id }),
      ]);
      const td = detailData?.task_task_t?.[0];
      if (td) {
        setTaskDetail(td);
        setEditGroup(String(td.client_t?.group_id || ""));
        setEditClients(clientsData?.party_client_t || []);
        setEditClient(String(td.client_id || ""));
        setEditService(String(td.service_id || ""));
        setEditStatus(String(td.status_id || ""));
        setEditAssignedTo(String(td.assigned_to_id || ""));
        setEditReviewer(String(td.reviewer_id || ""));
        setEditTargetDate(td.target_date ? td.target_date.slice(0, 10) : "");
        setEditFinYear(td.fin_year || "");
        setEditPeriod(td.period || "");
        setEditSubject(td.subject || "");
        setEditDescription(td.description || "");
        setEditIsSubTask(!!td.parent_task_id);
        setEditParentTask(td.parent_task_id ? String(td.parent_task_id) : "");
        if (td.parent_task_id) fetchParentTasks(String(td.client_id), setParentTaskOptions);
      }
      setTaskAttachments(taskAttData?.common_attachment_t || []);
      await reloadUpdates(task.task_id);
    } catch (e: any) {
      console.error("Failed to load task detail", e);
    } finally {
      setTaskDetailLoading(false);
    }
  }, [fetchParentTasks, reloadUpdates]);

  // ── Save task edits ──────────────────────────────────────────────────────────
  const saveTaskEdits = useCallback(async () => {
    if (!taskDetail) return;
    const svcLabel = lovData["Services"]?.find((s: any) => String(s.value) === editService)?.label || "";
    const needsFY = SERVICES_REQUIRING_FIN_YEAR.some(s => svcLabel.includes(s));
    const needsPeriod = SERVICES_REQUIRING_PERIOD.some(s => svcLabel.includes(s));
    const missing: string[] = [];
    if (!editClient) missing.push("Client");
    if (!editService) missing.push("Service");
    if (!editAssignedTo) missing.push("Assigned To");
    if (!editStatus) missing.push("Status");
    if (!editTargetDate) missing.push("Target Date");
    if (needsFY && !editFinYear) missing.push("Financial Year");
    if (needsPeriod && !editPeriod) missing.push("Period");
    if (missing.length > 0) { alert("Required: " + missing.join(", ")); return; }

    // ── Build change log ────────────────────────────────────────────────────
    const findEmp = (id: any) => {
      if (!id) return "None";
      const e = employees.find((e: any) => e.employee_id === Number(id));
      return e ? `${e.first_name} ${e.last_name || ""}`.trim() : String(id);
    };
    const findLov = (field: string, id: any) =>
      lovData[field]?.find((s: any) => String(s.value) === String(id))?.label || String(id ?? "—");
    const fmtDate = (d: string) =>
      d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";

    const changes: string[] = [];
    if (Number(editClient) !== Number(taskDetail.client_id)) {
      const oldName = taskDetail.client_t?.legal_name || String(taskDetail.client_id);
      const newClientObj = editClients.find((c: any) => String(c.client_id) === editClient);
      const newName = newClientObj?.legal_name || editClient;
      changes.push(`Client changed from "${oldName}" to "${newName}"`);
    }
    if (Number(editService) !== Number(taskDetail.service_id)) {
      changes.push(`Service changed from "${findLov("Services", taskDetail.service_id)}" to "${svcLabel}"`);
    }
    if (Number(editStatus) !== Number(taskDetail.status_id)) {
      changes.push(`Status changed from "${findLov("Task Status", taskDetail.status_id)}" to "${findLov("Task Status", editStatus)}"`);
    }
    if (Number(editAssignedTo) !== Number(taskDetail.assigned_to_id)) {
      changes.push(`Assigned To changed from "${findEmp(taskDetail.assigned_to_id)}" to "${findEmp(editAssignedTo)}"`);
    }
    const newReviewerId = editReviewer ? parseInt(editReviewer) : null;
    const oldReviewerId = taskDetail.reviewer_id ?? null;
    if (newReviewerId !== oldReviewerId) {
      changes.push(`Reviewer changed from "${findEmp(oldReviewerId)}" to "${findEmp(newReviewerId)}"`);
    }
    const oldDate = taskDetail.target_date ? taskDetail.target_date.slice(0, 10) : "";
    if (editTargetDate !== oldDate) {
      changes.push(`Target Date changed from "${fmtDate(oldDate)}" to "${fmtDate(editTargetDate)}"`);
    }
    if ((editFinYear || null) !== (taskDetail.fin_year || null)) {
      changes.push(`Financial Year changed from "${taskDetail.fin_year || "—"}" to "${editFinYear || "—"}"`);
    }
    if ((editPeriod || null) !== (taskDetail.period || null)) {
      changes.push(`Period changed from "${taskDetail.period || "—"}" to "${editPeriod || "—"}"`);
    }
    if (editSubject !== (taskDetail.subject || "")) {
      changes.push(`Subject changed from "${taskDetail.subject || "—"}" to "${editSubject}"`);
    }
    if (editDescription !== (taskDetail.description || "")) {
      changes.push(`Description updated`);
    }
    const newParentId = editIsSubTask && editParentTask ? parseInt(editParentTask) : null;
    const oldParentId = taskDetail.parent_task_id ?? null;
    if (newParentId !== oldParentId) {
      changes.push(`Parent Task changed from "${oldParentId ? `#${oldParentId}` : "None"}" to "${newParentId ? `#${newParentId}` : "None"}"`);
    }

    setTaskSaving(true);
    try {
      await gql(
        `mutation UpdateTask($id: Int!, $set: task_task_t_set_input!) { update_task_task_t(where: {task_id: {_eq: $id}}, _set: $set) { returning { task_id } } }`,
        {
          id: taskDetail.task_id,
          set: {
            client_id: parseInt(editClient),
            service_id: parseInt(editService),
            status_id: parseInt(editStatus),
            assigned_to_id: parseInt(editAssignedTo),
            reviewer_id: editReviewer ? parseInt(editReviewer) : null,
            target_date: editTargetDate,
            fin_year: editFinYear || null,
            period: editPeriod || null,
            subject: editSubject,
            description: editDescription,
            parent_task_id: editIsSubTask && editParentTask ? parseInt(editParentTask) : null,
            last_updated_by: session?.user?.userId ?? null,
            last_updated_date: nowTimestamp(),
          },
        }
      );
      if (changes.length > 0) {
        await gql(
          `mutation InsertTaskUpdate($objects: [task_task_update_t_insert_input!]!) { insert_task_task_update_t(objects: $objects) { returning { task_update_id } } }`,
          { objects: [{ task_id: taskDetail.task_id, u_sub: "Task Updated", u_desc: changes.join("\n"), time_spent: 0, created_by: session?.user?.userId ?? null }] }
        );
      }
      await fetchTasks();
      await reloadUpdates(taskDetail.task_id);
      // Refresh detail
      const updated = await gql(`query($id: Int!) { task_task_t(where: {task_id: {_eq: $id}}) { task_id subject status_id service_id assigned_to_id reviewer_id target_date fin_year period parent_task_id client_id gst_reg_id bill_type client_t { legal_name group_id reg_typ_ts { reg_typ_id reg_no } } } }`, { id: taskDetail.task_id });
      if (updated?.task_task_t?.[0]) {
        setSelectedTask(updated.task_task_t[0]);
        setTaskDetail(updated.task_task_t[0]);
      }
      setTaskEditMode(false);
    } catch (e: any) {
      alert("Save failed: " + e.message);
    } finally {
      setTaskSaving(false);
    }
  }, [taskDetail, editClient, editClients, editService, editStatus, editAssignedTo, editReviewer, editTargetDate, editFinYear, editPeriod, editSubject, editDescription, editIsSubTask, editParentTask, lovData, employees, fetchTasks, reloadUpdates, session]);

  const cancelTaskEdit = useCallback(() => {
    if (taskDetail) {
      setEditGroup(String(taskDetail.client_t?.group_id || ""));
      setEditClient(String(taskDetail.client_id || ""));
      setEditService(String(taskDetail.service_id || ""));
      setEditStatus(String(taskDetail.status_id || ""));
      setEditAssignedTo(String(taskDetail.assigned_to_id || ""));
      setEditReviewer(String(taskDetail.reviewer_id || ""));
      setEditTargetDate(taskDetail.target_date ? taskDetail.target_date.slice(0, 10) : "");
      setEditFinYear(taskDetail.fin_year || "");
      setEditPeriod(taskDetail.period || "");
      setEditSubject(taskDetail.subject || "");
      setEditDescription(taskDetail.description || "");
    }
    setTaskEditMode(false);
  }, [taskDetail]);

  // ── Upload attachments helper ───────────────────────────────────────────────
  const uploadAttachments = useCallback(async (attachments: AttachRow[], refId: number, refTable: string) => {
    for (const att of attachments) {
      const fd = new FormData();
      fd.append("file", att.file);
      fd.append("bucket", "task-docs");
      fd.append("filePath", String(refId));
      const upRes = await fetch("/api/files/upload", { method: "POST", body: fd });
      const upJson = JSON.parse(await decrypt(await upRes.text()));
      if (!upJson.success) throw new Error(upJson.error || "File upload failed");
      await gql(
        `mutation InsertAtt($obj: common_attachment_t_insert_input!) { insert_common_attachment_t(objects: [$obj]) { returning { attachment_id } } }`,
        {
          obj: {
            ref_id: refId,
            ref_table: refTable,
            attach_bkt: "task-docs",
            attach_path: upJson.filePath ? `${upJson.filePath}/${upJson.fileName}` : upJson.fileName,
            attach_url: upJson.url,
            attachment_type_id: att.type ? parseInt(att.type) : null,
            added_by: session?.user?.userId ?? null,
            added_at: nowTimestamp(),
          },
        }
      );
    }
  }, [session]);

  // ── Create new task ──────────────────────────────────────────────────────────
  const createTask = useCallback(async () => {
    const svcLabel = lovData["Services"]?.find((s: any) => String(s.value) === newService)?.label || "";
    const needsFY = SERVICES_REQUIRING_FIN_YEAR.some(s => svcLabel.includes(s));
    const needsPeriod = SERVICES_REQUIRING_PERIOD.some(s => svcLabel.includes(s));
    const missing: string[] = [];
    if (!newClient) missing.push("Client");
    if (!newService) missing.push("Service");
    if (!newAssignedTo) missing.push("Assigned To");
    if (!newStatus) missing.push("Status");
    if (!newTargetDate) missing.push("Target Date");
    if (!newSubject) missing.push("Subject");
    if (!newDescription) missing.push("Description");
    if (needsFY && !newFinYear) missing.push("Financial Year");
    if (needsPeriod && !newPeriod) missing.push("Period");
    if (newIsSubTask && !newParentTask) missing.push("Parent Task");
    if (missing.length > 0) { alert("Required: " + missing.join(", ")); return; }
    setCreateLoading(true);
    try {
      const insRes = await gql(
        `mutation InsertTask($objects: [task_task_t_insert_input!]!) { insert_task_task_t(objects: $objects) { returning { task_id } } }`,
        {
          objects: [{
            client_id: parseInt(newClient),
            service_id: parseInt(newService),
            assigned_to_id: parseInt(newAssignedTo),
            status_id: parseInt(newStatus),
            reviewer_id: newReviewer ? parseInt(newReviewer) : null,
            target_date: newTargetDate,
            fin_year: newFinYear || null,
            period: newPeriod || null,
            subject: newSubject,
            description: newDescription,
            parent_task_id: newIsSubTask && newParentTask ? parseInt(newParentTask) : null,
            created_by: session?.user?.userId ?? null,
            creation_date: nowTimestamp(),
            last_updated_by: session?.user?.userId ?? null,
            last_updated_date: nowTimestamp(),
          }],
        }
      );
      const createdTaskId = insRes?.insert_task_task_t?.returning?.[0]?.task_id;
      if (createdTaskId && newAttachments.length > 0) {
        await uploadAttachments(newAttachments, createdTaskId, "task_task_t");
      }
      if (createdTaskId) {
        const findClient = (id: string) => newClients.find((c: any) => String(c.client_id) === id)?.legal_name || id;
        const findEmp = (id: string) => { if (!id) return "None"; const e = employees.find((e: any) => e.employee_id === Number(id)); return e ? `${e.first_name} ${e.last_name || ""}`.trim() : id; };
        const findLov = (field: string, id: string) => lovData[field]?.find((s: any) => String(s.value) === id)?.label || id;
        const fmtDate = (d: string) => d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
        const creationDesc = [
          `Client: ${findClient(newClient)}`,
          `Service: ${findLov("Services", newService)}`,
          `Status: ${findLov("Task Status", newStatus)}`,
          `Assigned To: ${findEmp(newAssignedTo)}`,
          newReviewer ? `Reviewer: ${findEmp(newReviewer)}` : null,
          `Target Date: ${fmtDate(newTargetDate)}`,
          newFinYear ? `Financial Year: ${newFinYear}` : null,
          newPeriod ? `Period: ${newPeriod}` : null,
          newIsSubTask && newParentTask ? `Sub Task of: #${newParentTask}` : null,
          newDescription ? `Description: ${newDescription}` : null,
        ].filter(Boolean).join("\n");
        await gql(
          `mutation InsertTaskUpdate($objects: [task_task_update_t_insert_input!]!) { insert_task_task_update_t(objects: $objects) { returning { task_update_id } } }`,
          { objects: [{ task_id: createdTaskId, u_sub: "Task Created", u_desc: creationDesc, time_spent: 0, created_by: session?.user?.userId ?? null }] }
        );
      }
      setShowCreateModal(false);
      resetNewTaskForm();
      await fetchTasks();
    } catch (e: any) {
      alert("Create failed: " + e.message);
    } finally {
      setCreateLoading(false);
    }
  }, [newClient, newClients, newService, newAssignedTo, newStatus, newTargetDate, newSubject, newDescription, newIsSubTask, newParentTask, newReviewer, newFinYear, newPeriod, newAttachments, lovData, employees, fetchTasks, uploadAttachments, session]);

  const resetNewTaskForm = () => {
    setNewGroup(""); setNewClient(""); setNewService(""); setNewStatus("");
    setNewAssignedTo(""); setNewReviewer(""); setNewTargetDate(""); setNewFinYear("");
    setNewPeriod(""); setNewSubject(""); setNewDescription(""); setNewIsSubTask(false);
    setNewParentTask(""); setNewClients([]); setNewParentTaskOptions([]); setNewAttachments([]);
  };

  // ── Add task update ──────────────────────────────────────────────────────────
  const addTaskUpdate = useCallback(async () => {
    if (!taskDetail || !updateSubject.trim()) { alert("Subject is required"); return; }
    setAddUpdateLoading(true);
    try {
      const updRes = await gql(
        `mutation InsertTaskUpdate($objects: [task_task_update_t_insert_input!]!) { insert_task_task_update_t(objects: $objects) { returning { task_update_id } } }`,
        { objects: [{ task_id: taskDetail.task_id, u_sub: updateSubject, u_desc: updateDescription, time_spent: updateTimeSpent ? parseInt(updateTimeSpent) : 0, created_by: session?.user?.userId ?? null }] }
      );
      const newUpdateId = updRes?.insert_task_task_update_t?.returning?.[0]?.task_update_id;
      if (newUpdateId && updateAttachments.length > 0) {
        await uploadAttachments(updateAttachments, newUpdateId, "task_task_update_t");
      }
      setUpdateSubject(""); setUpdateDescription(""); setUpdateTimeSpent(""); setUpdateAttachments([]);
      setShowAddUpdateModal(false);
      await reloadUpdates(taskDetail.task_id);
    } catch (e: any) {
      alert("Update failed: " + e.message);
    } finally {
      setAddUpdateLoading(false);
    }
  }, [taskDetail, updateSubject, updateDescription, updateTimeSpent, updateAttachments, uploadAttachments, reloadUpdates, session]);

  // ── Review actions ────────────────────────────────────────────────────────────
  const submitReview = useCallback(async (type: "S" | "C" | "R") => {
    if (!taskDetail) return;
    const statusMap: Record<string, string> = { S: "Review Submitted", R: "Review Return", C: "Review Completed" };
    const descMap: Record<string, string> = { S: reviewNote, R: correctionNotes, C: reviewRemarks };
    const tsMap: Record<string, string> = { S: "0", R: correctionTimeSpent, C: reviewTimeSpent };
    const missing: string[] = [];
    if (type === "S") {
      if (!reviewReviewerId) missing.push("Reviewer");
      if (!reviewNote.trim()) missing.push("Note to Reviewer");
    }
    if (type === "R") {
      if (!correctionNotes.trim()) missing.push("Correction Notes");
      if (!correctionTimeSpent) missing.push("Time Spent");
    }
    if (type === "C") {
      if (!reviewRemarks.trim()) missing.push("Review Remarks");
      if (!reviewTimeSpent) missing.push("Time Spent");
    }
    if (missing.length > 0) { alert("Required: " + missing.join(", ")); return; }

    // Find the status id matching the status label
    const statusLabel = statusMap[type];
    const statusId = lovData["Task Status"]?.find((s: any) => s.label === statusLabel)?.value;
    if (!statusId) { alert("Status not found: " + statusLabel); return; }

    setReviewLoading(true);
    try {
      const set: any = { status_id: parseInt(statusId) };
      if (type === "S" && reviewReviewerId) set.reviewer_id = parseInt(reviewReviewerId);

      await gql(
        `mutation UpdateTask($id: Int!, $set: task_task_t_set_input!) { update_task_task_t(where: {task_id: {_eq: $id}}, _set: $set) { returning { task_id } } }`,
        { id: taskDetail.task_id, set }
      );
      // Add task update record
      await gql(
        `mutation InsertTaskUpdate($objects: [task_task_update_t_insert_input!]!) { insert_task_task_update_t(objects: $objects) { returning { task_update_id } } }`,
        { objects: [{ task_id: taskDetail.task_id, u_sub: statusLabel, u_desc: descMap[type], time_spent: tsMap[type] ? parseInt(tsMap[type]) : 0, created_by: session?.user?.userId ?? null }] }
      );

      // Close modals & reset
      setShowReviewSubmitModal(false); setShowCompleteReviewModal(false); setShowCorrectionModal(false);
      setReviewNote(""); setReviewRemarks(""); setCorrectionNotes(""); setReviewTimeSpent(""); setCorrectionTimeSpent(""); setReviewReviewerId("");

      // After "Submit for Review", close the detail and return to task list
      if (type === "S") {
        await fetchTasks();
        setIsDetailOpen(false);
        setSelectedTask(null);
        setTaskDetail(null);
        return;
      }

      await fetchTasks();
      // Reload updates + detail status
      const [, detRes] = await Promise.all([
        reloadUpdates(taskDetail.task_id),
        gql(`query($id: Int!) { task_task_t(where: {task_id: {_eq: $id}}) { task_id subject status_id service_id assigned_to_id reviewer_id target_date fin_year period parent_task_id client_id gst_reg_id bill_type client_t { legal_name group_id reg_typ_ts { reg_typ_id reg_no } } } }`, { id: taskDetail.task_id }),
      ]);
      if (detRes?.task_task_t?.[0]) {
        setEditStatus(String(detRes.task_task_t[0].status_id || ""));
        setSelectedTask(detRes.task_task_t[0]);
      }
    } catch (e: any) {
      alert("Action failed: " + e.message);
    } finally {
      setReviewLoading(false);
    }
  }, [taskDetail, reviewNote, reviewReviewerId, reviewRemarks, reviewTimeSpent, correctionNotes, correctionTimeSpent, lovData, fetchTasks, reloadUpdates, session]);

  // ── Close dropdowns on outside click ─────────────────────────────────────────
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (statusDropdownRef.current && !statusDropdownRef.current.contains(e.target as Node))
        setStatusDropdownOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // ── Helpers ──────────────────────────────────────────────────────────────────
  const getEmployeeName = (id: any) => {
    const e = employees.find((e) => e.employee_id === Number(id));
    return e ? `${e.first_name} ${e.last_name || ""}`.trim() : "—";
  };
  const getUserName = (userId: any) => {
    if (!userId) return "—";
    return userIdNameMap.get(Number(userId)) || `User #${userId}`;
  };
  const getLovLabel = (fieldName: string, id: any) => {
    return lovData[fieldName]?.find((s: any) => String(s.value) === String(id))?.label || "—";
  };
  const formatDate = (d: string) => d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
  const formatDateTime = (d: string) => d ? new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
  const minsToHHMM = (mins: number) => { const h = Math.floor(mins / 60); const m = mins % 60; return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`; };
  const getDownloadUrl = (att: any) => `/api/files/download?bucket=${encodeURIComponent(att.attach_bkt)}&key=${encodeURIComponent(att.attach_path)}&view=1`;
  const getFileName = (att: any) => { const parts = (att.attach_path || att.attach_url || "").split("/"); return decodeURIComponent(parts[parts.length - 1] || "File"); };

  const editServiceLabel = lovData["Services"]?.find((s: any) => String(s.value) === editService)?.label || "";
  const newServiceLabel = lovData["Services"]?.find((s: any) => String(s.value) === newService)?.label || "";
  const editNeedsFY = SERVICES_REQUIRING_FIN_YEAR.some(s => editServiceLabel.includes(s));
  const editNeedsPeriod = SERVICES_REQUIRING_PERIOD.some(s => editServiceLabel.includes(s));
  const newNeedsFY = SERVICES_REQUIRING_FIN_YEAR.some(s => newServiceLabel.includes(s));
  const newNeedsPeriod = SERVICES_REQUIRING_PERIOD.some(s => newServiceLabel.includes(s));

  const currentStatusLabel = getLovLabel("Task Status", editStatus);
  const isReviewSubmitted = currentStatusLabel === "Review Submitted";
  const isReviewCompleted = currentStatusLabel === "Review Completed" || currentStatusLabel === "Closed";
  const isTaskLocked = NON_EDITABLE_STATUSES.includes(currentStatusLabel);

  // ── GST-specific state derivations ───────────────────────────────────────────
  const isGstFiling      = editServiceLabel.toLowerCase().includes("gst");
  const isDocReceived    = currentStatusLabel === "Document Received";
  const isFirstValid     = currentStatusLabel === "First Validation" || currentStatusLabel === "Reopen First Level Validation";
  const isSecondValid    = currentStatusLabel === "Second Validation" || currentStatusLabel === "Reopen Second Level Validation";

  // Total time spent across all updates
  const totalTimeSpent = useMemo(() => taskUpdates.reduce((acc, u) => acc + (u.time_spent || 0), 0), [taskUpdates]);

  // Filtered tasks for display
  const displayTasks = useMemo(() => tasks, [tasks]);

  // ─────────────────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-screen bg-slate-100">
      {/* ── Header ── */}
      <PageHeader category="Tasks" title="Task Management" />

      {/* ── Main ── */}
      <main className="flex-1 overflow-y-auto p-4">
        <div className="space-y-3">
          {!isDetailOpen ? (
            <>
              {/* ── View toggle + New Task ── */}
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200 px-4 py-3 flex items-center justify-between">
                <div className="flex gap-1">
                  <button onClick={() => { setViewMode("my-tasks"); setFilterAssignedTo(myEmpId); }}
                    className={`px-4 py-1.5 rounded-lg text-xs font-bold transition ${viewMode === "my-tasks" ? "bg-indigo-700 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
                  >My Tasks</button>
                  {!isDataEntry && (
                    <button onClick={() => { setViewMode("all-tasks"); setFilterAssignedTo(""); }}
                      className={`px-4 py-1.5 rounded-lg text-xs font-bold transition ${viewMode === "all-tasks" ? "bg-indigo-700 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
                    >All Tasks</button>
                  )}
                </div>
                <button onClick={() => setShowCreateModal(true)}
                  className="px-4 py-1.5 rounded-lg text-xs font-bold bg-indigo-700 text-white hover:bg-indigo-800 flex items-center gap-1.5"
                >
                  + New Task
                </button>
              </div>

              {/* ── Filters ── */}
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200 px-4 py-3 flex flex-wrap gap-3 items-center">
                {/* Group */}
                <SearchSelect
                  value={filterGroup}
                  options={[{ label: "All Groups", value: "" }, ...(lovData["Group"] || []).map((g: any) => ({ label: g.label, value: String(g.value) }))]}
                  onChange={setFilterGroup}
                  placeholder="All Groups"
                  className="min-w-28"
                />

                {/* Client */}
                <SearchSelect
                  value={filterClient}
                  options={[{ label: "All Clients", value: "" }, ...clients.map((c) => ({ label: c.legal_name, value: String(c.client_id) }))]}
                  onChange={setFilterClient}
                  placeholder="All Clients"
                  disabled={!filterGroup}
                  className="min-w-32"
                />

                {/* Open / Closed toggle */}
                <div className="flex rounded-lg border border-slate-200 overflow-hidden text-xs font-bold">
                  {(["open", "closed"] as const).map((v) => (
                    <button key={v} onClick={() => setOpenClosedFilter(v)}
                      className={`px-3 py-1.5 transition capitalize ${openClosedFilter === v ? "bg-indigo-700 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
                    >{v}</button>
                  ))}
                </div>

                {/* Status multi-select (filtered by open/closed) */}
                <div className="relative" ref={statusDropdownRef}>
                  <button onClick={() => setStatusDropdownOpen(!statusDropdownOpen)}
                    className="px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 min-w-28"
                  >
                    Status {filterStatus.length > 0 && `(${filterStatus.length})`}
                    <svg className={`w-3.5 h-3.5 ml-auto transition-transform ${statusDropdownOpen ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>
                  {statusDropdownOpen && (() => {
                    const ocLabel = openClosedFilter === "open" ? "Open" : "Closed";
                    const visibleStatuses = (lovData["Task Status"] || []).filter((s: any) => s.addl_value1 === ocLabel);
                    const allSelected = visibleStatuses.every((s: any) => filterStatus.includes(String(s.value)));
                    return (
                      <div className="absolute left-0 mt-1 w-56 bg-white border border-slate-200 rounded-xl shadow-lg z-10">
                        <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100">
                          <span className="text-[10px] font-semibold text-slate-400 uppercase">{ocLabel} Statuses</span>
                          <button
                            onClick={() => allSelected
                              ? setFilterStatus(filterStatus.filter(x => !visibleStatuses.some((s: any) => String(s.value) === x)))
                              : setFilterStatus([...new Set([...filterStatus, ...visibleStatuses.map((s: any) => String(s.value))])])
                            }
                            className="text-[10px] font-semibold text-indigo-600 hover:text-indigo-800"
                          >{allSelected ? "Unselect All" : "Select All"}</button>
                        </div>
                        <div className="p-2 space-y-0.5 max-h-56 overflow-y-auto">
                          {visibleStatuses.map((s: any) => (
                            <label key={s.value} className="flex items-center cursor-pointer hover:bg-slate-50 px-2 py-1.5 rounded">
                              <input type="checkbox"
                                checked={filterStatus.includes(String(s.value))}
                                onChange={(e) => {
                                  if (e.target.checked) setFilterStatus([...filterStatus, String(s.value)]);
                                  else setFilterStatus(filterStatus.filter((x) => x !== String(s.value)));
                                }}
                                className="w-3.5 h-3.5 text-indigo-700 cursor-pointer"
                              />
                              <span className="ml-2 text-xs text-slate-700">{s.label}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Assigned To — only shown in All Tasks mode */}
                {viewMode === "all-tasks" && !isDataEntry && (
                  <SearchSelect
                    value={filterAssignedTo}
                    options={[{ label: "All Assignees", value: "" }, ...employees.map((e) => ({ label: `${e.first_name} ${e.last_name || ""}`.trim(), value: String(e.employee_id) }))]}
                    onChange={setFilterAssignedTo}
                    placeholder="All Assignees"
                    className="min-w-36"
                  />
                )}

                {/* Search */}
                <input type="text" placeholder="Search by subject..."
                  value={searchText} onChange={(e) => setSearchText(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400 min-w-48"
                />

                {(filterGroup || filterClient || (viewMode === "all-tasks" && filterAssignedTo) || searchText) && (
                  <button onClick={() => {
                    setFilterGroup(""); setFilterClient("");
                    if (viewMode === "all-tasks") setFilterAssignedTo("");
                    setSearchText("");
                    setOpenClosedFilter("open");
                  }}
                    className="px-2.5 py-1 text-xs rounded-lg bg-slate-100 text-slate-500 hover:bg-slate-200"
                  >✕ Clear All</button>
                )}
              </div>

              {/* ── Task Table ── */}
              {tasksLoading ? (
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 flex items-center justify-center py-16">
                  <div className="text-center">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600 mx-auto mb-3"></div>
                    <p className="text-slate-500 text-xs">Loading tasks...</p>
                  </div>
                </div>
              ) : tasksError ? (
                <div className="bg-red-50 border border-red-200 rounded-2xl p-4">
                  <p className="text-red-600 text-xs font-semibold">{tasksError}</p>
                </div>
              ) : (
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                  <table className="w-full text-left min-w-[900px]">
                    <thead>
                      <tr className="bg-indigo-700 text-white text-xs font-semibold">
                        <th className="px-4 py-2.5 w-16">ID</th>
                        <th className="px-4 py-2.5">Subject</th>
                        <th className="px-4 py-2.5">Client</th>
                        <th className="px-4 py-2.5">Service</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5">Assigned To</th>
                        <th className="px-4 py-2.5">Target Date</th>
                        <th className="px-4 py-2.5 w-20">Fin Year</th>
                        <th className="px-4 py-2.5 w-20">Period</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tasks.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="px-4 py-12 text-center text-slate-400 text-xs">No tasks found</td>
                        </tr>
                      ) : (
                        tasks.map((task) => (
                          <tr key={task.task_id}
                            onClick={() => openTaskDetail(task)}
                            className="hover:bg-indigo-50 transition-colors cursor-pointer text-xs"
                          >
                            <td className="px-4 py-2 font-mono text-slate-500">#{task.task_id}</td>
                            <td className="px-4 py-2 font-semibold text-slate-800 max-w-56 truncate">{task.subject || "—"}</td>
                            <td className="px-4 py-2 text-slate-600">{task.client_t?.legal_name || "—"}</td>
                            <td className="px-4 py-2 text-slate-600">{getLovLabel("Services", task.service_id)}</td>
                            <td className="px-4 py-2"><StatusBadge label={getLovLabel("Task Status", task.status_id)} /></td>
                            <td className="px-4 py-2 text-slate-600">{getEmployeeName(task.assigned_to_id)}</td>
                            <td className="px-4 py-2 text-slate-600">{formatDate(task.target_date)}</td>
                            <td className="px-4 py-2 text-slate-500">{task.fin_year || "—"}</td>
                            <td className="px-4 py-2 text-slate-500">{task.period || "—"}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                  <div className="px-4 py-2 bg-slate-50 border-t border-slate-100 text-xs text-slate-400">
                    {tasks.length} task{tasks.length !== 1 ? "s" : ""}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* ── DETAIL VIEW ── */
            <div className="space-y-3">
              {/* Action bar */}
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200 px-4 py-2.5 flex items-center gap-2 flex-wrap">
                <button onClick={() => { setIsDetailOpen(false); setSelectedTask(null); setTaskDetail(null); }}
                  className="px-4 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200"
                >← Task List</button>
                <div className="flex-1" />
                <button onClick={() => setShowAddUpdateModal(true)}
                  className="px-4 py-1.5 rounded-lg text-xs font-bold bg-indigo-700 text-white hover:bg-indigo-800"
                >+ Add Update</button>
                {/* GST Filing action buttons */}
                {isGstFiling && isDocReceived && taskDetail && (
                  <button
                    onClick={() => {
                      const params = new URLSearchParams({
                        task_id:     String(taskDetail.task_id),
                        client_id:   String(taskDetail.client_id),
                        task_period: editPeriod,
                        fin_year:    editFinYear,
                      });
                      // Prefer stored gst_reg_id; fall back to GSTIN extracted from subject
                      const regId = taskDetail.gst_reg_id
                        ?? resolveRegTypId(
                             extractGstinFromText(taskDetail.subject),
                             taskDetail.client_t?.reg_typ_ts
                           );
                      if (regId)              params.set("gst_reg_id", String(regId));
                      if (taskDetail.bill_type) params.set("bill_type", taskDetail.bill_type);
                      router.push(`/gst/invoices?${params.toString()}`);
                    }}
                    className="px-4 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 flex items-center gap-1.5"
                  >📤 Upload Invoices</button>
                )}
                {isGstFiling && isFirstValid && taskDetail && (
                  <button
                    onClick={() => {
                      const invPeriod = taskPeriodToInvFmt(editPeriod, editFinYear);
                      const params = new URLSearchParams({
                        task_id:   String(taskDetail.task_id),
                        client_id: String(taskDetail.client_id),
                        status:    currentStatusLabel,
                      });
                      if (invPeriod) params.set("period", invPeriod);
                      if (taskDetail.bill_type) params.set("bill_type", taskDetail.bill_type);
                      const regId = taskDetail.gst_reg_id
                        ?? resolveRegTypId(
                             extractGstinFromText(taskDetail.subject),
                             taskDetail.client_t?.reg_typ_ts
                           );
                      if (regId) params.set("gst_reg_id", String(regId));
                      router.push(`/gst/verification?${params.toString()}`);
                    }}
                    className="px-4 py-1.5 rounded-lg text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 flex items-center gap-1.5"
                  >✅ Verify L1 Invoices</button>
                )}
                {isGstFiling && isSecondValid && taskDetail && (
                  <button
                    onClick={() => {
                      const invPeriod = taskPeriodToInvFmt(editPeriod, editFinYear);
                      const params = new URLSearchParams({
                        task_id:   String(taskDetail.task_id),
                        client_id: String(taskDetail.client_id),
                        status:    currentStatusLabel,
                      });
                      if (invPeriod) params.set("period", invPeriod);
                      if (taskDetail.bill_type) params.set("bill_type", taskDetail.bill_type);
                      const regId = taskDetail.gst_reg_id
                        ?? resolveRegTypId(
                             extractGstinFromText(taskDetail.subject),
                             taskDetail.client_t?.reg_typ_ts
                           );
                      if (regId) params.set("gst_reg_id", String(regId));
                      router.push(`/gst/verification?${params.toString()}`);
                    }}
                    className="px-4 py-1.5 rounded-lg text-xs font-bold bg-violet-600 text-white hover:bg-violet-700 flex items-center gap-1.5"
                  >✅ Verify L2 Invoices</button>
                )}
                {!isReviewSubmitted && !isReviewCompleted && (
                  <button onClick={() => setShowReviewSubmitModal(true)}
                    className="px-4 py-1.5 rounded-lg text-xs font-bold bg-amber-600 text-white hover:bg-amber-700"
                  >Submit for Review</button>
                )}
                {isReviewSubmitted && (
                  <>
                    <button onClick={() => setShowCompleteReviewModal(true)}
                      className="px-4 py-1.5 rounded-lg text-xs font-bold bg-green-600 text-white hover:bg-green-700"
                    >Complete Review</button>
                    <button onClick={() => setShowCorrectionModal(true)}
                      className="px-4 py-1.5 rounded-lg text-xs font-bold bg-red-600 text-white hover:bg-red-700"
                    >Ask for Correction</button>
                  </>
                )}
              </div>

              {taskDetailLoading ? (
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 flex items-center justify-center py-16">
                  <div className="text-center">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600 mx-auto mb-3"></div>
                    <p className="text-slate-500 text-xs">Loading task details...</p>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {/* ── Left: Task Details ── */}
                  <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                    <div className="px-5 py-3 border-b border-slate-100 bg-indigo-50 flex items-center justify-between">
                      <h2 className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                        Task #{selectedTask?.task_id} — Details
                      </h2>
                      <div className="flex items-center gap-2">
                        <StatusBadge label={getLovLabel("Task Status", editStatus)} />
                        {!taskEditMode && (
                          <button onClick={() => setTaskEditMode(true)}
                            className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-indigo-600 text-white hover:bg-indigo-700"
                          >✏ Edit</button>
                        )}
                      </div>
                    </div>

                    {/* ── VIEW MODE ── */}
                    {!taskEditMode && (
                      <div className="p-4 space-y-3">
                        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Group</p>
                            <p className="text-xs font-medium text-slate-800 mt-0.5">{getLovLabel("Group", editGroup) || "—"}</p>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Client</p>
                            <p className="text-xs font-medium text-slate-800 mt-0.5">{editClients.find((c: any) => String(c.client_id) === editClient)?.legal_name || "—"}</p>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Service</p>
                            <p className="text-xs font-medium text-slate-800 mt-0.5">{getLovLabel("Services", editService) || "—"}</p>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Assigned To</p>
                            <p className="text-xs font-medium text-slate-800 mt-0.5">{(() => { const e = employees.find((e: any) => String(e.employee_id) === editAssignedTo); return e ? `${e.first_name} ${e.last_name || ""}`.trim() : "—"; })()}</p>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Reviewer</p>
                            <p className="text-xs font-medium text-slate-800 mt-0.5">{(() => { const e = reviewers.find((e: any) => String(e.employee_id) === editReviewer); return e ? `${e.first_name} ${e.last_name || ""}`.trim() : "—"; })()}</p>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Target Date</p>
                            <p className="text-xs font-medium text-slate-800 mt-0.5">{editTargetDate || "—"}</p>
                          </div>
                          {editNeedsFY && (
                            <div>
                              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Financial Year</p>
                              <p className="text-xs font-medium text-slate-800 mt-0.5">{editFinYear || "—"}</p>
                            </div>
                          )}
                          {editNeedsPeriod && (
                            <div>
                              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Period</p>
                              <p className="text-xs font-medium text-slate-800 mt-0.5">{editPeriod || "—"}</p>
                            </div>
                          )}
                          {editIsSubTask && (
                            <div className="col-span-2">
                              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Parent Task</p>
                              <p className="text-xs font-medium text-slate-800 mt-0.5">{parentTaskOptions.find((t: any) => String(t.task_id) === editParentTask)?.subject || `#${editParentTask}` || "—"}</p>
                            </div>
                          )}
                        </div>
                        <div className="border-t border-slate-100 pt-3">
                          <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide mb-1">Subject</p>
                          <p className="text-xs font-medium text-slate-800">{editSubject || "—"}</p>
                        </div>
                        {editDescription && (
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide mb-1">Description</p>
                            <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">{editDescription}</p>
                          </div>
                        )}
                        {taskAttachments.length > 0 && (
                          <div className="border-t border-slate-100 pt-3">
                            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Task Documents</p>
                            <div className="space-y-1">
                              {taskAttachments.map((att: any) => (
                                <a key={att.attachment_id} href={getDownloadUrl(att)} target="_blank" rel="noreferrer"
                                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 transition group"
                                >
                                  <svg className="w-3.5 h-3.5 text-indigo-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                                  </svg>
                                  <span className="text-xs text-slate-700 group-hover:text-indigo-700 truncate">{getFileName(att)}</span>
                                  {att.attachment_type_id && (
                                    <span className="ml-auto text-[10px] bg-indigo-100 text-indigo-600 px-1.5 py-0.5 rounded flex-shrink-0">{getLovLabel("Attachment Type", att.attachment_type_id)}</span>
                                  )}
                                </a>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* ── EDIT MODE ── */}
                    {taskEditMode && (
                      <div className="p-4 space-y-3">
                        {/* Group + Client */}
                        <div className="grid grid-cols-2 gap-3">
                          <SearchSelect label="Group" value={editGroup}
                            options={(lovData["Group"] || []).map((g: any) => ({ label: g.label, value: String(g.value) }))}
                            onChange={(v) => { setEditGroup(v); setEditClient(""); }}
                          />
                          <SearchSelect label="Client *" value={editClient}
                            options={editClients.map((c) => ({ label: c.legal_name, value: String(c.client_id) }))}
                            onChange={setEditClient} disabled={!editGroup}
                          />
                        </div>
                        {/* Service + Status */}
                        <div className="grid grid-cols-2 gap-3">
                          <SearchSelect label="Service *" value={editService}
                            options={(lovData["Services"] || []).map((s: any) => ({ label: s.label, value: String(s.value) }))}
                            onChange={setEditService}
                          />
                          <SearchSelect label="Status *" value={editStatus}
                            options={(lovData["Task Status"] || [])
                              .filter((s: any) => !MANUAL_BLOCKED_STATUSES.includes(s.label) || String(s.value) === editStatus)
                              .map((s: any) => ({ label: s.label, value: String(s.value) }))}
                            onChange={setEditStatus}
                            disabled={isTaskLocked}
                          />
                        </div>
                        {/* Assigned To + Reviewer */}
                        <div className="grid grid-cols-2 gap-3">
                          <SearchSelect label="Assigned To *" value={editAssignedTo}
                            options={employees.map((e) => ({ label: `${e.first_name} ${e.last_name || ""}`.trim(), value: String(e.employee_id) }))}
                            onChange={setEditAssignedTo}
                          />
                          <SearchSelect label="Reviewer" value={editReviewer}
                            options={reviewers.map((e) => ({ label: `${e.first_name} ${e.last_name || ""}`.trim(), value: String(e.employee_id) }))}
                            onChange={setEditReviewer}
                          />
                        </div>
                        {/* Target Date */}
                        <FloatingInput label="Target Date *" value={editTargetDate} onChange={setEditTargetDate} type="date" />
                        {/* Fin Year + Period (conditional) */}
                        {(editNeedsFY || editNeedsPeriod) && (
                          <div className="grid grid-cols-2 gap-3">
                            {editNeedsFY && (
                              <SearchSelect label="Financial Year *" value={editFinYear}
                                options={FIN_YEAR_OPTIONS} onChange={setEditFinYear}
                              />
                            )}
                            {editNeedsPeriod && (
                              <SearchSelect label="Period *" value={editPeriod}
                                options={PERIOD_OPTIONS} onChange={setEditPeriod}
                              />
                            )}
                          </div>
                        )}
                        {/* Sub Task (read-only) */}
                        {editIsSubTask && (
                          <SearchSelect label="Parent Task" value={editParentTask}
                            options={parentTaskOptions.map((t) => ({ label: `[${t.task_id}] ${t.subject}`, value: String(t.task_id) }))}
                            onChange={setEditParentTask}
                            disabled
                          />
                        )}
                        {/* Subject */}
                        <FloatingInput label="Subject *" value={editSubject} onChange={setEditSubject} placeholder="Task subject" />
                        {/* Description */}
                        <div className="flex flex-col gap-1">
                          <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Description</label>
                          <textarea value={editDescription} onChange={(e) => setEditDescription(e.target.value)}
                            rows={4} placeholder="Task description..."
                            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white resize-none"
                          />
                        </div>
                        {/* Save + Cancel */}
                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button onClick={cancelTaskEdit}
                            className="px-4 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 text-slate-600 hover:bg-slate-50"
                          >Cancel</button>
                          <button onClick={saveTaskEdits} disabled={taskSaving}
                            className="px-5 py-1.5 rounded-lg text-xs font-bold bg-indigo-700 text-white hover:bg-indigo-800 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                          >
                            {taskSaving ? (<><div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white"></div>Saving...</>) : "✓ Save Changes"}
                          </button>
                        </div>
                        {/* Task Documents */}
                        {taskAttachments.length > 0 && (
                          <div className="border-t border-slate-100 pt-3">
                            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Task Documents</p>
                            <div className="space-y-1">
                              {taskAttachments.map((att: any) => (
                                <a key={att.attachment_id} href={getDownloadUrl(att)} target="_blank" rel="noreferrer"
                                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 transition group"
                                >
                                  <svg className="w-3.5 h-3.5 text-indigo-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                                  </svg>
                                  <span className="text-xs text-slate-700 group-hover:text-indigo-700 truncate">{getFileName(att)}</span>
                                  {att.attachment_type_id && (
                                    <span className="ml-auto text-[10px] bg-indigo-100 text-indigo-600 px-1.5 py-0.5 rounded flex-shrink-0">{getLovLabel("Attachment Type", att.attachment_type_id)}</span>
                                  )}
                                </a>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* ── Right: Task Updates ── */}
                  <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                    <div className="px-5 py-3 border-b border-slate-100 bg-indigo-50 flex items-center justify-between">
                      <h2 className="text-xs font-bold text-slate-700 uppercase tracking-wide">Task Updates</h2>
                      {totalTimeSpent > 0 && (
                        <span className="flex items-center gap-1 text-xs font-semibold text-indigo-700 bg-indigo-100 px-2.5 py-1 rounded-lg">
                          ⏱ Total: {minsToHHMM(totalTimeSpent)}
                        </span>
                      )}
                    </div>
                    <div className="p-4">
                      {taskUpdates.length === 0 && (
                        <div className="text-center py-8 text-slate-400 text-xs">No updates yet</div>
                      )}
                      {taskUpdates.length > 0 && (
                        <div className="space-y-3 max-h-[520px] overflow-y-auto">
                          {taskUpdates.map((upd: any) => {
                            const isCreated = upd.u_sub === "Task Created";
                            const isSystemUpdate = isCreated || upd.u_sub === "Task Updated" || ["Review Submitted", "Review Completed", "Review Return"].some(s => upd.u_sub?.startsWith(s));
                            const cardCls = isCreated
                              ? "border-blue-200 bg-blue-50"
                              : isSystemUpdate
                              ? "border-violet-200 bg-violet-50"
                              : "border-slate-200 bg-slate-50";
                            const subjectCls = isCreated
                              ? "text-blue-700"
                              : isSystemUpdate
                              ? "text-violet-700"
                              : "text-slate-700";
                            return (
                            <div key={upd.task_update_id} className={`border rounded-xl p-3 ${cardCls}`}>
                              <div className="flex items-start justify-between mb-1 gap-2">
                                <span className={`text-xs font-bold ${subjectCls}`}>{upd.u_sub || "Update"}</span>
                                <div className="text-right flex-shrink-0">
                                  <div className="text-[10px] text-slate-400">{formatDateTime(upd.creation_date)}</div>
                                  {upd.created_by && (
                                    <div className="text-[10px] text-slate-500 font-medium">by {getUserName(upd.created_by)}</div>
                                  )}
                                </div>
                              </div>
                              {upd.u_desc && (
                                <p className="text-xs text-slate-600 whitespace-pre-wrap">{upd.u_desc}</p>
                              )}
                              {upd.time_spent > 0 && (
                                <div className="mt-1.5 text-[10px] text-slate-400">⏱ {minsToHHMM(upd.time_spent)}</div>
                              )}
                              {upd.attachments?.length > 0 && (
                                <div className="mt-2 space-y-1">
                                  {upd.attachments.map((att: any) => (
                                    <a key={att.attachment_id}
                                      href={getDownloadUrl(att)}
                                      target="_blank" rel="noreferrer"
                                      className="flex items-center gap-2 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-300 transition group"
                                    >
                                      <svg className="w-3 h-3 text-indigo-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                      </svg>
                                      <span className="text-[11px] text-slate-700 group-hover:text-indigo-700 truncate">{getFileName(att)}</span>
                                      {att.attachment_type_id && (
                                        <span className="ml-auto text-[10px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded flex-shrink-0">{getLovLabel("Attachment Type", att.attachment_type_id)}</span>
                                      )}
                                    </a>
                                  ))}
                                </div>
                              )}
                            </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* ─────────────────────── MODALS ─────────────────────────────────────── */}

      {/* ── Create Task Modal ── */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full border border-slate-200 max-h-[90vh] flex flex-col">
            <div className="px-5 py-3 flex justify-between items-center border-b border-slate-100 bg-indigo-50 rounded-t-2xl flex-shrink-0">
              <h2 className="text-sm font-bold text-slate-700">Create New Task</h2>
              <button onClick={() => { setShowCreateModal(false); resetNewTaskForm(); }}
                className="text-slate-400 hover:text-slate-700 p-1 rounded"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="p-5 space-y-3 flex-1 overflow-y-auto">
              {/* Group + Client */}
              <div className="grid grid-cols-2 gap-3">
                <SearchSelect label="Group" value={newGroup}
                  options={(lovData["Group"] || []).map((g: any) => ({ label: g.label, value: String(g.value) }))}
                  onChange={setNewGroup}
                />
                <SearchSelect label="Client *" value={newClient}
                  options={newClients.map((c) => ({ label: c.legal_name, value: String(c.client_id) }))}
                  onChange={setNewClient} disabled={!newGroup}
                />
              </div>
              {/* Service + Status */}
              <div className="grid grid-cols-2 gap-3">
                <SearchSelect label="Service *" value={newService}
                  options={(lovData["Services"] || []).map((s: any) => ({ label: s.label, value: String(s.value) }))}
                  onChange={setNewService}
                />
                <SearchSelect label="Status *" value={newStatus}
                  options={(lovData["Task Status"] || []).filter((s: any) => !MANUAL_BLOCKED_STATUSES.includes(s.label)).map((s: any) => ({ label: s.label, value: String(s.value) }))}
                  onChange={setNewStatus}
                />
              </div>
              {/* Assigned To + Reviewer */}
              <div className="grid grid-cols-2 gap-3">
                <SearchSelect label="Assigned To *" value={newAssignedTo}
                  options={employees.map((e) => ({ label: `${e.first_name} ${e.last_name || ""}`.trim(), value: String(e.employee_id) }))}
                  onChange={setNewAssignedTo}
                />
                <SearchSelect label="Reviewer" value={newReviewer}
                  options={reviewers.map((e) => ({ label: `${e.first_name} ${e.last_name || ""}`.trim(), value: String(e.employee_id) }))}
                  onChange={setNewReviewer}
                />
              </div>
              {/* Target Date */}
              <FloatingInput label="Target Date *" value={newTargetDate} onChange={setNewTargetDate} type="date" />
              {/* Fin Year + Period (conditional) */}
              {(newNeedsFY || newNeedsPeriod) && (
                <div className="grid grid-cols-2 gap-3">
                  {newNeedsFY && (
                    <SearchSelect label="Financial Year *" value={newFinYear}
                      options={FIN_YEAR_OPTIONS} onChange={setNewFinYear}
                    />
                  )}
                  {newNeedsPeriod && (
                    <SearchSelect label="Period *" value={newPeriod}
                      options={PERIOD_OPTIONS} onChange={setNewPeriod}
                    />
                  )}
                </div>
              )}
              {/* Sub Task */}
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={newIsSubTask}
                  onChange={(e) => {
                    setNewIsSubTask(e.target.checked);
                    if (e.target.checked && newClient) fetchParentTasks(newClient, setNewParentTaskOptions);
                  }}
                  className="w-4 h-4 cursor-pointer"
                />
                <span className="text-xs font-semibold text-slate-600">Sub Task</span>
              </label>
              {newIsSubTask && (
                <SearchSelect label="Parent Task *" value={newParentTask}
                  options={newParentTaskOptions.map((t) => ({ label: `[${t.task_id}] ${t.subject}`, value: String(t.task_id) }))}
                  onChange={setNewParentTask}
                />
              )}
              {/* Subject */}
              <FloatingInput label="Subject *" value={newSubject} onChange={setNewSubject} placeholder="Enter task subject" />
              {/* Description */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Description *</label>
                <textarea value={newDescription} onChange={(e) => setNewDescription(e.target.value)}
                  rows={4} placeholder="Enter task description..."
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white resize-none"
                />
              </div>
              {/* Attachments */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Attachments</label>
                <FileDropZone onFiles={(files) => setNewAttachments(prev => [...prev, ...files.map(f => ({ id: `${Date.now()}-${Math.random()}`, file: f, type: "", desc: "" }))])} />
                {newAttachments.length > 0 && (
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200">
                          <th className="px-3 py-1.5 text-left font-semibold text-slate-500">File</th>
                          <th className="px-3 py-1.5 text-left font-semibold text-slate-500 w-32">Type</th>
                          <th className="px-3 py-1.5 text-left font-semibold text-slate-500">Description</th>
                          <th className="px-3 py-1.5 w-8"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {newAttachments.map((att) => (
                          <tr key={att.id}>
                            <td className="px-3 py-1.5 text-slate-700 max-w-[140px] truncate" title={att.file.name}>{att.file.name}</td>
                            <td className="px-3 py-1.5">
                              <SearchSelect
                                value={att.type}
                                options={(lovData["Attachment Type"] || []).map((t: any) => ({ label: t.label, value: String(t.value) }))}
                                onChange={(v) => setNewAttachments(prev => prev.map(a => a.id === att.id ? { ...a, type: v } : a))}
                                placeholder="— Type —"
                              />
                            </td>
                            <td className="px-3 py-1.5">
                              <input type="text" value={att.desc}
                                onChange={(e) => setNewAttachments(prev => prev.map(a => a.id === att.id ? { ...a, desc: e.target.value } : a))}
                                placeholder="Description"
                                className="px-1.5 py-1 text-xs border border-slate-200 rounded text-slate-700 bg-white w-full"
                              />
                            </td>
                            <td className="px-3 py-1.5">
                              <button onClick={() => setNewAttachments(prev => prev.filter(a => a.id !== att.id))}
                                className="text-red-400 hover:text-red-600 font-bold"
                              >✕</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-100 flex justify-end gap-2 flex-shrink-0">
              <button onClick={() => { setShowCreateModal(false); resetNewTaskForm(); }}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200"
              >Cancel</button>
              <button onClick={createTask} disabled={createLoading}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-indigo-700 text-white hover:bg-indigo-800 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                {createLoading ? (<><div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white inline-block mr-1"></div>Creating...</>) : "✓ Create Task"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Add Update Modal ── */}
      {showAddUpdateModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full border border-slate-200 max-h-[90vh] flex flex-col">
            <div className="px-5 py-3 flex justify-between items-center border-b border-slate-100 bg-indigo-50 rounded-t-2xl flex-shrink-0">
              <h2 className="text-sm font-bold text-slate-700">Add Task Update</h2>
              <button onClick={() => { setShowAddUpdateModal(false); setUpdateSubject(""); setUpdateDescription(""); setUpdateTimeSpent(""); setUpdateAttachments([]); }}
                className="text-slate-400 hover:text-slate-700 p-1 rounded"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="p-5 space-y-3 flex-1 overflow-y-auto">
              {/* Task subject & description from task_t */}
              {(taskDetail?.subject || taskDetail?.description) && (
                <div className="border border-slate-200 bg-slate-50 rounded-xl px-3 py-2.5">
                  {taskDetail.subject && (
                    <span className="text-xs font-bold text-slate-700 block mb-1">{taskDetail.subject}</span>
                  )}
                  {taskDetail.description && (
                    <p className="text-xs text-slate-600 whitespace-pre-wrap">{taskDetail.description}</p>
                  )}
                </div>
              )}
              <FloatingInput label="Subject *" value={updateSubject} onChange={setUpdateSubject} placeholder="Update subject" />
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Description</label>
                <textarea value={updateDescription} onChange={(e) => setUpdateDescription(e.target.value)}
                  rows={4} placeholder="Update description..."
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white resize-none"
                />
              </div>
              <FloatingInput label="Time Spent (mins)" value={updateTimeSpent} onChange={setUpdateTimeSpent} placeholder="0" type="number" />
              {/* Attachments */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Attachments</label>
                <FileDropZone onFiles={(files) => setUpdateAttachments(prev => [...prev, ...files.map(f => ({ id: `${Date.now()}-${Math.random()}`, file: f, type: "", desc: "" }))])} />
                {updateAttachments.length > 0 && (
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200">
                          <th className="px-3 py-1.5 text-left font-semibold text-slate-500">File</th>
                          <th className="px-3 py-1.5 text-left font-semibold text-slate-500 w-32">Type</th>
                          <th className="px-3 py-1.5 text-left font-semibold text-slate-500">Description</th>
                          <th className="px-3 py-1.5 w-8"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {updateAttachments.map((att) => (
                          <tr key={att.id}>
                            <td className="px-3 py-1.5 text-slate-700 max-w-[140px] truncate" title={att.file.name}>{att.file.name}</td>
                            <td className="px-3 py-1.5">
                              <SearchSelect
                                value={att.type}
                                options={(lovData["Attachment Type"] || []).map((t: any) => ({ label: t.label, value: String(t.value) }))}
                                onChange={(v) => setUpdateAttachments(prev => prev.map(a => a.id === att.id ? { ...a, type: v } : a))}
                                placeholder="— Type —"
                              />
                            </td>
                            <td className="px-3 py-1.5">
                              <input type="text" value={att.desc}
                                onChange={(e) => setUpdateAttachments(prev => prev.map(a => a.id === att.id ? { ...a, desc: e.target.value } : a))}
                                placeholder="Description"
                                className="px-1.5 py-1 text-xs border border-slate-200 rounded text-slate-700 bg-white w-full"
                              />
                            </td>
                            <td className="px-3 py-1.5">
                              <button onClick={() => setUpdateAttachments(prev => prev.filter(a => a.id !== att.id))}
                                className="text-red-400 hover:text-red-600 font-bold"
                              >✕</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-100 flex justify-end gap-2 flex-shrink-0">
              <button onClick={() => { setShowAddUpdateModal(false); setUpdateSubject(""); setUpdateDescription(""); setUpdateTimeSpent(""); setUpdateAttachments([]); }}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200"
              >Cancel</button>
              <button onClick={addTaskUpdate} disabled={addUpdateLoading}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-indigo-700 text-white hover:bg-indigo-800 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                {addUpdateLoading ? (<><div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white inline-block mr-1"></div>Saving...</>) : "✓ Add Update"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Submit for Review Modal ── */}
      {showReviewSubmitModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200">
            <div className="px-5 py-3 flex justify-between items-center border-b border-slate-100 bg-amber-50 rounded-t-2xl">
              <h2 className="text-sm font-bold text-amber-800">Submit for Review</h2>
              <button onClick={() => { setShowReviewSubmitModal(false); setReviewNote(""); setReviewReviewerId(""); }}
                className="text-slate-400 hover:text-slate-700 p-1 rounded"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="p-5 space-y-3">
              <SearchSelect label="Reviewer *" value={reviewReviewerId}
                options={reviewers.map((e) => ({ label: `${e.first_name} ${e.last_name || ""}`.trim(), value: String(e.employee_id) }))}
                onChange={setReviewReviewerId}
              />
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Note to Reviewer *</label>
                <textarea value={reviewNote} onChange={(e) => setReviewNote(e.target.value)}
                  rows={3} placeholder="Add notes for the reviewer..."
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white resize-none"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-100 flex justify-end gap-2">
              <button onClick={() => { setShowReviewSubmitModal(false); setReviewNote(""); setReviewReviewerId(""); }}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200"
              >Cancel</button>
              <button onClick={() => submitReview("S")} disabled={reviewLoading}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                {reviewLoading ? (<><div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white inline-block mr-1"></div>Submitting...</>) : "Submit for Review"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Complete Review Modal ── */}
      {showCompleteReviewModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200">
            <div className="px-5 py-3 flex justify-between items-center border-b border-slate-100 bg-green-50 rounded-t-2xl">
              <h2 className="text-sm font-bold text-green-800">Complete Review</h2>
              <button onClick={() => { setShowCompleteReviewModal(false); setReviewRemarks(""); setReviewTimeSpent(""); }}
                className="text-slate-400 hover:text-slate-700 p-1 rounded"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Review Completion Remarks *</label>
                <textarea value={reviewRemarks} onChange={(e) => setReviewRemarks(e.target.value)}
                  rows={3} placeholder="Add completion remarks..."
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white resize-none"
                />
              </div>
              <FloatingInput label="Time Spent (mins) *" value={reviewTimeSpent} onChange={setReviewTimeSpent} placeholder="0" type="number" />
            </div>
            <div className="px-5 py-3 border-t border-slate-100 flex justify-end gap-2">
              <button onClick={() => { setShowCompleteReviewModal(false); setReviewRemarks(""); setReviewTimeSpent(""); }}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200"
              >Cancel</button>
              <button onClick={() => submitReview("C")} disabled={reviewLoading}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-green-600 text-white hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                {reviewLoading ? (<><div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white inline-block mr-1"></div>Saving...</>) : "✓ Complete Review"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Ask for Correction Modal ── */}
      {showCorrectionModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200">
            <div className="px-5 py-3 flex justify-between items-center border-b border-slate-100 bg-red-50 rounded-t-2xl">
              <h2 className="text-sm font-bold text-red-800">Ask for Correction</h2>
              <button onClick={() => { setShowCorrectionModal(false); setCorrectionNotes(""); setCorrectionTimeSpent(""); }}
                className="text-slate-400 hover:text-slate-700 p-1 rounded"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Correction Notes *</label>
                <textarea value={correctionNotes} onChange={(e) => setCorrectionNotes(e.target.value)}
                  rows={3} placeholder="Describe the corrections needed..."
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white resize-none"
                />
              </div>
              <FloatingInput label="Time Spent (mins) *" value={correctionTimeSpent} onChange={setCorrectionTimeSpent} placeholder="0" type="number" />
            </div>
            <div className="px-5 py-3 border-t border-slate-100 flex justify-end gap-2">
              <button onClick={() => { setShowCorrectionModal(false); setCorrectionNotes(""); setCorrectionTimeSpent(""); }}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200"
              >Cancel</button>
              <button onClick={() => submitReview("R")} disabled={reviewLoading}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                {reviewLoading ? (<><div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white inline-block mr-1"></div>Sending...</>) : "Send for Correction"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Footer ── */}
      <footer className="bg-white border-t border-slate-200 text-xs text-slate-400 text-center py-2 flex-shrink-0">
        © {new Date().getFullYear()} KSV Associates. All Rights Reserved.
      </footer>
    </div>
  );
}

export default function TaskPageWrapper() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" /></div>}>
      <TaskPage />
    </Suspense>
  );
}
