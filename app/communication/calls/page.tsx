"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { useSession } from "next-auth/react";
import { useLOV } from "@/app/hooks/useLOV";

type ViewMode = "unassigned" | "my-calls" | "team-calls" | "advanced-search";

export default function CallsDashboardPage() {
  const { data: session } = useSession();

  // ===== View Mode =====
  const [viewMode, setViewMode] = useState<ViewMode>("unassigned");

  // ===== LOV Data =====
  const { data: lovData, loading: lovLoading } = useLOV(
    ["Task Status", "Services", "Group", "Mail Status"]
  );

  // ===== Employee List =====
  const [employeeList, setEmployeeList] = useState<any[]>([]);

  // ===== Filters =====
  const [selectedStatus, setSelectedStatus] = useState<string[]>(["Open"]);
  const [statusDropdownOpen, setStatusDropdownOpen] = useState(false);
  const [selectedSubStatus, setSelectedSubStatus] = useState<any[]>([]);
  const [subStatusDropdownOpen, setSubStatusDropdownOpen] = useState(false);
  const [selectedAssignedTo, setSelectedAssignedTo] = useState<any[]>([]);
  const [assignedToDropdownOpen, setAssignedToDropdownOpen] = useState(false);

  // Filter refs for outside click
  const statusDropdownRef = useRef<HTMLDivElement>(null);
  const subStatusDropdownRef = useRef<HTMLDivElement>(null);
  const assignedToDropdownRef = useRef<HTMLDivElement>(null);

  // ===== Call List =====
  const [callsData, setCallsData] = useState<any[]>([]);
  const [callsLoading, setCallsLoading] = useState(false);
  const [callsError, setCallsError] = useState<string | null>(null);
  const [searchText, setSearchText] = useState("");

  // ===== Call Detail View =====
  const [isDetailViewOpen, setIsDetailViewOpen] = useState(false);
  const [selectedCall, setSelectedCall] = useState<any>(null);
  const [editableAssignedTo, setEditableAssignedTo] = useState<string>("");
  const [editableStatus, setEditableStatus] = useState<string>("");
  const [editableJunk, setEditableJunk] = useState(false);
  const [callUpdateSaving, setCallUpdateSaving] = useState(false);
  const [isTaskCreated, setIsTaskCreated] = useState(false);

  // ===== Call Updates =====
  const [callUpdates, setCallUpdates] = useState<any[]>([]);
  const [callUpdatesLoading, setCallUpdatesLoading] = useState(false);

  // ===== Multi-Select =====
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedCallIds, setSelectedCallIds] = useState<Set<number>>(new Set());

  // ===== Internal Update Modal =====
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [updateText, setUpdateText] = useState("");
  const [updateStatus, setUpdateStatus] = useState("");
  const [updateLoading, setUpdateLoading] = useState(false);

  // ===== Bulk Operation State =====
  const [bulkOperationType, setBulkOperationType] = useState<"create-task" | "update-task" | "internal-update" | null>(null);

  // ===== Create Task Modal =====
  const [showCreateTaskModal, setShowCreateTaskModal] = useState(false);
  const [taskLoading, setTaskLoading] = useState(false);
  const [taskGroup, setTaskGroup] = useState("");
  const [taskClient, setTaskClient] = useState("");
  const [taskClients, setTaskClients] = useState<any[]>([]);
  const [taskTargetDate, setTaskTargetDate] = useState("");
  const [taskService, setTaskService] = useState("");
  const [taskAssignedTo, setTaskAssignedTo] = useState("");
  const [taskStatus, setTaskStatus] = useState("");
  const [taskFinYear, setTaskFinYear] = useState("");
  const [taskPeriod, setTaskPeriod] = useState("");
  const [taskSubTask, setTaskSubTask] = useState(false);
  const [taskParentTask, setTaskParentTask] = useState("");
  const [taskParentTasks, setTaskParentTasks] = useState<any[]>([]);
  const [taskSubject, setTaskSubject] = useState("");
  const [taskDescription, setTaskDescription] = useState("");

  // ===== Update Task Modal =====
  const [showTaskUpdateModal, setShowTaskUpdateModal] = useState(false);
  const [taskUpdateLoading, setTaskUpdateLoading] = useState(false);
  const [updateTaskGroup, setUpdateTaskGroup] = useState("");
  const [updateTaskClient, setUpdateTaskClient] = useState("");
  const [updateTaskClients, setUpdateTaskClients] = useState<any[]>([]);
  const [openTasks, setOpenTasks] = useState<any[]>([]);
  const [openTasksLoading, setOpenTasksLoading] = useState(false);
  const [selectedTask, setSelectedTask] = useState<any>(null);
  const [updateTaskSubject, setUpdateTaskSubject] = useState("");
  const [updateTaskDescription, setUpdateTaskDescription] = useState("");
  const [updateFollowupFlag, setUpdateFollowupFlag] = useState(false);
  const [updateFollowupDate, setUpdateFollowupDate] = useState("");

  // ===== Logos =====
  const [ksvLogo, setKsvLogo] = useState<string | null>(null);
  const [caLogo, setCaLogo] = useState<string | null>(null);

  // =================== COMPUTED ===================

  const distinctStatuses = useMemo(() => {
    const statusSet = new Set<string>();
    if (lovData["Mail Status"]) {
      lovData["Mail Status"].forEach((item: any) => {
        if (item.addl_value1) statusSet.add(item.addl_value1);
      });
    }
    return Array.from(statusSet).sort();
  }, [lovData]);

  const getStatusLabel = (statusId: any): string => {
    if (!statusId || !lovData["Mail Status"]) return "—";
    const statusItem = lovData["Mail Status"].find((item: any) => item.value === statusId);
    return statusItem?.label || "—";
  };

  const getEmployeeName = (employeeId: any): string => {
    if (!employeeId || !employeeList.length) return "—";
    const emp = employeeList.find((e: any) => e.employee_id === employeeId);
    return emp ? `${emp.first_name}${emp.last_name ? " " + emp.last_name : ""}` : "—";
  };

  const filteredMailStatuses = useMemo(() => {
    if (!lovData["Mail Status"] || selectedStatus.length === 0) return [];
    return lovData["Mail Status"].filter((item: any) =>
      selectedStatus.includes(item.addl_value1)
    );
  }, [lovData, selectedStatus]);

  const filteredCalls = useMemo(() => {
    let filtered = callsData;
    if (searchText.trim()) {
      const s = searchText.toLowerCase();
      filtered = filtered.filter((c: any) =>
        (c.ct_name && c.ct_name.toLowerCase().includes(s)) ||
        (c.frm_num && c.frm_num.toLowerCase().includes(s)) ||
        (c.to_num && c.to_num.toLowerCase().includes(s)) ||
        (c.call_type && c.call_type.toLowerCase().includes(s)) ||
        (c.status_id && getStatusLabel(c.status_id).toLowerCase().includes(s))
      );
    }
    return filtered;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callsData, searchText, employeeList, lovData]);

  // =================== HELPERS ===================

  const generateUUID = (): string => {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  };

  const getTargetDate = () => {
    const date = new Date();
    date.setDate(date.getDate() + 3);
    return date.toLocaleDateString("en-US", { day: "2-digit", month: "short", year: "numeric" });
  };

  const formatCallDate = (timestamp: string): string => {
    if (!timestamp) return "—";
    try {
      const date = new Date(timestamp);
      return date.toLocaleString("en-IN", {
        day: "2-digit", month: "short", year: "numeric",
        hour: "2-digit", minute: "2-digit", hour12: true,
      });
    } catch { return "—"; }
  };

  const formatDuration = (seconds: number | null | undefined): string => {
    if (!seconds && seconds !== 0) return "—";
    if (seconds < 60) return `${seconds}s`;
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}m ${s}s`;
  };

  const requiresFinYear = (serviceId: string): boolean => {
    if (!serviceId) return false;
    const svc = lovData["Services"]?.find((s: any) => s.value === parseInt(serviceId));
    if (!svc) return false;
    const l = svc.label.toUpperCase();
    return l.includes("IT FILING") || l.includes("BOOK KEEPING") || l.includes("TAX AUDIT") || l.includes("GST");
  };

  const requiresPeriod = (serviceId: string): boolean => {
    if (!serviceId) return false;
    const svc = lovData["Services"]?.find((s: any) => s.value === parseInt(serviceId));
    if (!svc) return false;
    return svc.label.toUpperCase().includes("GST");
  };

  // =================== API CALLS ===================

  const gqlFetch = async (query: string, variables?: any) => {
    const res = await fetch("/api/graphql", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
    });
    if (!res.ok) throw new Error(`GraphQL request failed: ${res.statusText}`);
    const result = await res.json();
    if (result.errors) throw new Error(result.errors[0]?.message || "GraphQL error");
    return result.data;
  };

  // Fetch employees
  const fetchEmployees = async () => {
    try {
      const data = await gqlFetch(`
        query { hr_employee_t(where: {active_flag: {_eq: true}}) { employee_id first_name last_name } }
      `);
      setEmployeeList(data?.hr_employee_t || []);
    } catch { setEmployeeList([]); }
  };

  // Fetch logos
  const fetchLogos = async () => {
    try {
      const res = await fetch("/api/files/list?bucket=common");
      const data = await res.json();
      if (data.success) {
        const ksv = data.files.find((f: any) => f.fileName.toLowerCase().includes("ksv"));
        const ca = data.files.find((f: any) => f.fileName.toLowerCase().includes("ca"));
        if (ksv) setKsvLogo(ksv.url);
        if (ca) setCaLogo(ca.url);
      }
    } catch {}
  };

  // Build where condition
  const buildWhereCondition = () => {
    const conditions: any[] = [];

    switch (viewMode) {
      case "unassigned": {
        // Get "Unassigned" status IDs from Mail Status LOV
        const unassignedIds = lovData["Mail Status"]
          ?.filter((item: any) => item.label === "Unassigned")
          .map((item: any) => item.value) || [];
        if (unassignedIds.length > 0) {
          conditions.push({ status_id: { _in: unassignedIds } });
        }
        break;
      }
      case "my-calls":
        if (selectedSubStatus.length > 0) {
          conditions.push({ status_id: { _in: selectedSubStatus.map((s: any) => s.value) } });
        } else if (selectedStatus.length > 0) {
          const allIdsForStatus = lovData["Mail Status"]?.filter((item: any) => selectedStatus.includes(item.addl_value1)).map((item: any) => item.value) || [];
          if (allIdsForStatus.length > 0) conditions.push({ status_id: { _in: allIdsForStatus } });
        }
        if (selectedAssignedTo.length > 0) {
          conditions.push({ assigned_to: { _in: selectedAssignedTo.map((e: any) => e.employee_id) } });
        }
        break;
      case "team-calls":
        if (selectedSubStatus.length > 0) {
          conditions.push({ status_id: { _in: selectedSubStatus.map((s: any) => s.value) } });
        } else if (selectedStatus.length > 0) {
          const allIdsForStatus = lovData["Mail Status"]?.filter((item: any) => selectedStatus.includes(item.addl_value1)).map((item: any) => item.value) || [];
          if (allIdsForStatus.length > 0) conditions.push({ status_id: { _in: allIdsForStatus } });
        }
        if (selectedAssignedTo.length > 0) {
          conditions.push({ assigned_to: { _in: selectedAssignedTo.map((e: any) => e.employee_id) } });
        }
        break;
      case "advanced-search":
        if (selectedSubStatus.length > 0) {
          conditions.push({ status_id: { _in: selectedSubStatus.map((s: any) => s.value) } });
        } else if (selectedStatus.length > 0) {
          const allIdsForStatus = lovData["Mail Status"]?.filter((item: any) => selectedStatus.includes(item.addl_value1)).map((item: any) => item.value) || [];
          if (allIdsForStatus.length > 0) conditions.push({ status_id: { _in: allIdsForStatus } });
        }
        if (selectedAssignedTo.length > 0) {
          conditions.push({ assigned_to: { _in: selectedAssignedTo.map((e: any) => e.employee_id) } });
        }
        break;
    }

    return conditions.length > 0 ? { _and: conditions } : {};
  };

  // Fetch calls
  const fetchCalls = async () => {
    try {
      setCallsLoading(true);
      setCallsError(null);
      const where = buildWhereCondition();
      const data = await gqlFetch(`
        query GetCallLogs($where: comms_call_logs_t_bool_exp = {}) {
          comms_call_logs_t(order_by: {time_stamp: desc}, where: $where) {
            call_id
            call_org_id
            call_type
            ct_name
            ct_no_label
            ct_no_type
            frm_num
            to_num
            duration_sec
            type
            time_stamp
            status_id
            assigned_to
            junk
          }
        }
      `, { where });
      setCallsData(data?.comms_call_logs_t || []);
    } catch (err) {
      setCallsError(err instanceof Error ? err.message : "Failed to fetch calls");
    } finally {
      setCallsLoading(false);
    }
  };

  // Load call detail
  const loadCallDetail = (call: any) => {
    if (multiSelectMode) {
      toggleCallSelection(call.call_id);
      return;
    }
    setSelectedCall(call);
    setEditableAssignedTo(call.assigned_to ? String(call.assigned_to) : "");
    setEditableStatus(call.status_id ? String(call.status_id) : "");
    setEditableJunk(call.junk || false);

    const statusLabel = getStatusLabel(call.status_id);
    setIsTaskCreated(statusLabel === "Task Created" || statusLabel === "Task Updated");

    fetchCallUpdates(call.call_id);
    setIsDetailViewOpen(true);
  };

  // Fetch call updates
  const fetchCallUpdates = async (callId: number) => {
    try {
      setCallUpdatesLoading(true);
      const data = await gqlFetch(`
        query($call_id: Int) {
          comms_call_upts_t(where: {call_id: {_eq: $call_id}}, order_by: {creation_date: desc}) {
            call_upt_id
            body_html
            body_preview
            creation_date
          }
        }
      `, { call_id: callId });
      setCallUpdates(data?.comms_call_upts_t || []);
    } catch { setCallUpdates([]); }
    finally { setCallUpdatesLoading(false); }
  };

  // Save call detail (assigned_to, status, junk)
  const submitCallUpdate = async () => {
    if (!selectedCall) return;
    try {
      setCallUpdateSaving(true);
      const currentUserId = (session?.user as any)?.userId ?? null;

      // Validate
      if (!editableAssignedTo) { alert("Assigned To is required"); return; }
      if (!editableJunk && !editableStatus) { alert("Status is required"); return; }
      const statusLabel = getStatusLabel(parseInt(editableStatus));
      if (statusLabel === "Unassigned") { alert("'Unassigned' is not a valid status"); return; }

      await gqlFetch(`
        mutation($call_id: Int_comparison_exp = {}, $_set: comms_call_logs_t_set_input = {}) {
          update_comms_call_logs_t(where: {call_id: $call_id}, _set: $_set) {
            returning { call_id }
          }
        }
      `, {
        call_id: { _eq: selectedCall.call_id },
        _set: {
          assigned_to: parseInt(editableAssignedTo),
          status_id: editableStatus ? parseInt(editableStatus) : null,
          junk: editableJunk,
          updated_by: currentUserId,
          last_updated_date: new Date().toISOString(),
        },
      });

      alert("Call updated successfully!");
      setIsDetailViewOpen(false);
      fetchCalls();
    } catch (err) {
      alert("Failed to update: " + (err instanceof Error ? err.message : "Unknown error"));
    } finally {
      setCallUpdateSaving(false);
    }
  };

  // Submit internal update
  const submitInternalUpdate = async () => {
    if (!updateText.trim() && !updateStatus) {
      alert("Please enter an update message or select a status");
      return;
    }

    try {
      setUpdateLoading(true);
      const currentUserId = (session?.user as any)?.userId ?? null;

      if (multiSelectMode && selectedCallIds.size > 0) {
        // Bulk update
        const ids = Array.from(selectedCallIds);

        if (updateText.trim()) {
          const objects = ids.map((id) => ({
            call_upt_id: generateUUID(),
            call_id: id,
            body_preview: updateText.replace(/<p>(.*?)<\/p>/g, "$1\n").trim(),
            body_html: updateText,
            created_by: currentUserId,
          }));
          await gqlFetch(`
            mutation($objects: [comms_call_upts_t_insert_input!] = {}) {
              insert_comms_call_upts_t(objects: $objects) { returning { call_id } }
            }
          `, { objects });
        }

        if (updateStatus) {
          await gqlFetch(`
            mutation($call_id: Int_comparison_exp = {}, $_set: comms_call_logs_t_set_input = {}) {
              update_comms_call_logs_t(where: {call_id: $call_id}, _set: $_set) {
                returning { call_id }
              }
            }
          `, {
            call_id: { _in: ids },
            _set: {
              status_id: parseInt(updateStatus),
              updated_by: currentUserId,
              last_updated_date: new Date().toISOString(),
            },
          });
        }

        alert(`Updated ${ids.length} call(s) successfully!`);
        fetchCalls();
      } else if (selectedCall) {
        // Single update
        if (updateText.trim()) {
          await gqlFetch(`
            mutation($objects: [comms_call_upts_t_insert_input!] = {}) {
              insert_comms_call_upts_t(objects: $objects) { returning { call_id } }
            }
          `, {
            objects: [{
              call_upt_id: generateUUID(),
              call_id: selectedCall.call_id,
              body_preview: updateText.replace(/<p>(.*?)<\/p>/g, "$1\n").trim(),
              body_html: updateText,
              created_by: currentUserId,
            }],
          });
        }

        if (updateStatus) {
          await gqlFetch(`
            mutation($call_id: Int_comparison_exp = {}, $_set: comms_call_logs_t_set_input = {}) {
              update_comms_call_logs_t(where: {call_id: $call_id}, _set: $_set) {
                returning { call_id }
              }
            }
          `, {
            call_id: { _eq: selectedCall.call_id },
            _set: {
              status_id: parseInt(updateStatus),
              updated_by: currentUserId,
              last_updated_date: new Date().toISOString(),
            },
          });
        }

        await fetchCallUpdates(selectedCall.call_id);
        alert("Update added successfully!");
      }

      setUpdateText("");
      setUpdateStatus("");
      setShowUpdateModal(false);
    } catch (err) {
      alert("Failed to add update: " + (err instanceof Error ? err.message : "Unknown error"));
    } finally {
      setUpdateLoading(false);
    }
  };

  // ===== Fetch clients for group =====
  const fetchClientsForGroup = async (groupId: string, target: "create" | "update") => {
    try {
      const data = await gqlFetch(`
        query($groupId: Int!) {
          party_client_t(where: {group_id: {_eq: $groupId}, active_flag: {_eq: true}}) {
            client_id
            legal_name
          }
        }
      `, { groupId: parseInt(groupId) });
      const clients = data?.party_client_t || [];
      if (target === "create") setTaskClients(clients);
      else setUpdateTaskClients(clients);
    } catch {
      if (target === "create") setTaskClients([]);
      else setUpdateTaskClients([]);
    }
  };

  // ===== Fetch customer info from phone number =====
  const fetchCustomerFromPhone = async (phoneNum: string) => {
    try {
      const data = await gqlFetch(`
        query($ctNum: String = "") {
          party_client_ct_v(where: {ct_number: {_eq: $ctNum}}) {
            client_id
            fk_client_t { group_id }
          }
        }
      `, { ctNum: phoneNum });
      return data?.party_client_ct_v?.[0] || null;
    } catch { return null; }
  };

  // ===== Fetch open tasks for client =====
  const fetchOpenTasksForClient = async (clientId: string) => {
    try {
      setOpenTasksLoading(true);
      const data = await gqlFetch(`
        query($client_id: Int) {
          task_task_t(where: {client_id: {_eq: $client_id}, lovTByStatusId: {addl_value1: {_eq: "Open"}}}) {
            task_id
            subject
            status_id
            assigned_to_id
          }
        }
      `, { client_id: parseInt(clientId) });
      setOpenTasks(data?.task_task_t || []);
    } catch { setOpenTasks([]); }
    finally { setOpenTasksLoading(false); }
  };

  // ===== Fetch parent tasks =====
  const fetchParentTasks = async (clientId: string) => {
    try {
      const data = await gqlFetch(`
        query($client_id: Int) {
          task_task_t(where: {client_id: {_eq: $client_id}, lovTByStatusId: {addl_value1: {_eq: "Open"}}}) {
            task_id
            subject
          }
        }
      `, { client_id: parseInt(clientId) });
      setTaskParentTasks(data?.task_task_t || []);
    } catch { setTaskParentTasks([]); }
  };

  // ===== Open Create Task Modal =====
  const openCreateTaskModal = async () => {
    setTaskTargetDate(getTargetDate());
    setTaskSubject("");
    setTaskDescription("");

    // Auto-detect customer from phone
    if (selectedCall?.to_num) {
      const cust = await fetchCustomerFromPhone(selectedCall.to_num);
      if (cust) {
        const groupId = cust.fk_client_t?.group_id;
        if (groupId) {
          setTaskGroup(String(groupId));
          await fetchClientsForGroup(String(groupId), "create");
          setTaskClient(String(cust.client_id));
        }
      }
    }

    setTaskAssignedTo(editableAssignedTo);
    setShowCreateTaskModal(true);
    setBulkOperationType(null);
  };

  // ===== Submit Create Task =====
  const submitCreateTask = async () => {
    if (!taskGroup || !taskClient || !taskService || !taskAssignedTo || !taskStatus || !taskSubject || !taskDescription) {
      alert("Please fill all required fields");
      return;
    }
    if (requiresFinYear(taskService) && !taskFinYear) { alert("Financial Year is mandatory for this service type"); return; }
    if (requiresPeriod(taskService) && !taskPeriod) { alert("Period is mandatory for GST Filing"); return; }

    try {
      setTaskLoading(true);
      const currentUserId = (session?.user as any)?.userId ?? null;
      const taskCreatedStatus = lovData["Mail Status"]?.find((s: any) => s.label === "Task Created");
      const taskCreatedStatusId = taskCreatedStatus?.value || "";

      // For bulk operation
      const callIds = bulkOperationType === "create-task"
        ? Array.from(selectedCallIds)
        : selectedCall ? [selectedCall.call_id] : [];

      const data = await gqlFetch(`
        mutation InsertTask($objects: [task_task_t_insert_input!]!) {
          insert_task_task_t(objects: $objects) { returning { task_id } }
        }
      `, {
        objects: [{
          client_id: parseInt(taskClient),
          service_id: parseInt(taskService),
          target_date: taskTargetDate,
          parent_task_id: taskSubTask && taskParentTask ? parseInt(taskParentTask) : null,
          assigned_to_id: parseInt(taskAssignedTo),
          status_id: parseInt(taskStatus),
          subject: taskSubject,
          description: taskDescription,
          fin_year: taskFinYear || null,
          period: taskPeriod || null,
          created_by: currentUserId,
          last_updated_by: currentUserId,
        }],
      });

      const newTaskId = data?.insert_task_task_t?.returning?.[0]?.task_id;
      if (!newTaskId) { alert("Error creating task"); return; }

      // Add call update entries
      if (callIds.length > 0) {
        const updateObjects = callIds.map((id) => ({
          call_upt_id: generateUUID(),
          call_id: id,
          body_preview: "Task Created",
          body_html: `Task Created with Task Id ${newTaskId}`,
          created_by: currentUserId,
        }));
        await gqlFetch(`
          mutation($objects: [comms_call_upts_t_insert_input!] = {}) {
            insert_comms_call_upts_t(objects: $objects) { returning { call_id } }
          }
        `, { objects: updateObjects });

        // Update call status to "Task Created"
        if (taskCreatedStatusId) {
          await gqlFetch(`
            mutation($call_id: Int_comparison_exp = {}, $_set: comms_call_logs_t_set_input = {}) {
              update_comms_call_logs_t(where: {call_id: $call_id}, _set: $_set) {
                returning { call_id }
              }
            }
          `, {
            call_id: callIds.length === 1 ? { _eq: callIds[0] } : { _in: callIds },
            _set: {
              status_id: parseInt(String(taskCreatedStatusId)),
              updated_by: currentUserId,
              last_updated_date: new Date().toISOString(),
            },
          });
        }
      }

      // Insert task update record
      await gqlFetch(`
        mutation($objects: [task_task_update_t_insert_input!] = {}) {
          insert_task_task_update_t(objects: $objects) { returning { task_update_id } }
        }
      `, {
        objects: [{
          task_id: newTaskId,
          u_sub: "New Task Created",
          u_desc: `New Task Created for Call${callIds.length > 1 ? "s" : ""} ${callIds.join(", ")}`,
          created_by: currentUserId,
        }],
      });

      alert(`Task created successfully! Task ID: ${newTaskId}`);
      setShowCreateTaskModal(false);
      resetTaskForm();
      if (selectedCall) fetchCallUpdates(selectedCall.call_id);
      fetchCalls();
    } catch (err) {
      alert("Failed to create task: " + (err instanceof Error ? err.message : "Unknown error"));
    } finally {
      setTaskLoading(false);
    }
  };

  // ===== Open Update Task Modal =====
  const openUpdateTaskModal = () => {
    setUpdateTaskGroup("");
    setUpdateTaskClient("");
    setUpdateTaskClients([]);
    setOpenTasks([]);
    setSelectedTask(null);
    setUpdateTaskSubject("");
    setUpdateTaskDescription("");
    setUpdateFollowupFlag(false);
    setUpdateFollowupDate("");

    // Auto-detect from phone
    if (selectedCall?.to_num) {
      fetchCustomerFromPhone(selectedCall.to_num).then((cust) => {
        if (cust) {
          const groupId = cust.fk_client_t?.group_id;
          if (groupId) {
            setUpdateTaskGroup(String(groupId));
            fetchClientsForGroup(String(groupId), "update").then(() => {
              setUpdateTaskClient(String(cust.client_id));
              fetchOpenTasksForClient(String(cust.client_id));
            });
          }
        }
      });
    }

    setShowTaskUpdateModal(true);
    setBulkOperationType(null);
  };

  // ===== Submit Update Task =====
  const submitTaskUpdate = async () => {
    if (!selectedTask) { alert("Please select a task"); return; }
    if (!updateTaskSubject.trim()) { alert("Please enter update subject"); return; }

    try {
      setTaskUpdateLoading(true);
      const currentUserId = (session?.user as any)?.userId ?? null;

      const callIds = bulkOperationType === "update-task"
        ? Array.from(selectedCallIds)
        : selectedCall ? [selectedCall.call_id] : [];

      // Update task
      await gqlFetch(`
        mutation UpdateTask($task_id: Int!, $status_id: Int, $subject: String, $description: String, $nxt_flw_up: date, $last_updated_by: Int, $last_updated_date: timestamptz) {
          update_task_task_t_by_pk(pk_columns: {task_id: $task_id}, _set: {status_id: $status_id, subject: $subject, description: $description, nxt_flw_up: $nxt_flw_up, last_updated_by: $last_updated_by, last_updated_date: $last_updated_date}) {
            task_id
          }
        }
      `, {
        task_id: selectedTask.task_id,
        subject: updateTaskSubject,
        description: updateTaskDescription,
        nxt_flw_up: updateFollowupFlag ? updateFollowupDate : null,
        last_updated_by: currentUserId,
        last_updated_date: new Date().toISOString(),
      });

      // Update call status to "Task Updated"
      const taskUpdatedMailStatus = lovData["Mail Status"]?.find((s: any) => s.label === "Task Updated");
      if (taskUpdatedMailStatus && callIds.length > 0) {
        await gqlFetch(`
          mutation($call_id: Int_comparison_exp = {}, $_set: comms_call_logs_t_set_input = {}) {
            update_comms_call_logs_t(where: {call_id: $call_id}, _set: $_set) {
              returning { call_id }
            }
          }
        `, {
          call_id: callIds.length === 1 ? { _eq: callIds[0] } : { _in: callIds },
          _set: {
            status_id: parseInt(String(taskUpdatedMailStatus.value)),
            updated_by: currentUserId,
            last_updated_date: new Date().toISOString(),
          },
        });
      }

      // Add call update entries
      if (callIds.length > 0) {
        const updateObjects = callIds.map((id) => ({
          call_upt_id: generateUUID(),
          call_id: id,
          body_preview: `Task Updated - Task ID: ${selectedTask.task_id}`,
          body_html: `<p><strong>Task Updated</strong></p><p>Task ID: ${selectedTask.task_id}</p>`,
          created_by: currentUserId,
        }));
        await gqlFetch(`
          mutation($objects: [comms_call_upts_t_insert_input!] = {}) {
            insert_comms_call_upts_t(objects: $objects) { returning { call_id } }
          }
        `, { objects: updateObjects });
      }

      // Insert task update record
      await gqlFetch(`
        mutation($objects: [task_task_update_t_insert_input!] = {}) {
          insert_task_task_update_t(objects: $objects) { returning { task_update_id } }
        }
      `, {
        objects: [{
          task_id: selectedTask.task_id,
          u_sub: updateTaskSubject,
          u_desc: updateTaskDescription,
          time_spent: 0,
          created_by: currentUserId,
        }],
      });

      alert("Task updated successfully!");
      setShowTaskUpdateModal(false);
      if (selectedCall) fetchCallUpdates(selectedCall.call_id);
      fetchCalls();
    } catch (err) {
      alert("Failed to update task: " + (err instanceof Error ? err.message : "Unknown error"));
    } finally {
      setTaskUpdateLoading(false);
    }
  };

  const resetTaskForm = () => {
    setTaskGroup(""); setTaskClient(""); setTaskClients([]);
    setTaskTargetDate(getTargetDate()); setTaskService("");
    setTaskAssignedTo(editableAssignedTo); setTaskStatus("");
    setTaskFinYear(""); setTaskPeriod(""); setTaskSubTask(false);
    setTaskParentTask(""); setTaskParentTasks([]);
    setTaskSubject(""); setTaskDescription("");
  };

  // ===== Multi-Select =====
  const toggleCallSelection = (callId: number) => {
    const ns = new Set(selectedCallIds);
    if (ns.has(callId)) ns.delete(callId);
    else ns.add(callId);
    setSelectedCallIds(ns);
  };

  const handleSelectAll = () => {
    const all = new Set<number>();
    filteredCalls.forEach((c: any) => all.add(c.call_id));
    setSelectedCallIds(all);
  };

  const openBulkCreateTask = () => {
    setBulkOperationType("create-task");
    setTaskTargetDate(getTargetDate());
    setShowCreateTaskModal(true);
  };

  const openBulkUpdateTask = () => {
    setBulkOperationType("update-task");
    setShowTaskUpdateModal(true);
  };

  const openBulkInternalUpdate = () => {
    setBulkOperationType("internal-update");
    setShowUpdateModal(true);
  };

  // =================== EFFECTS ===================

  useEffect(() => {
    fetchLogos();
    fetchEmployees();
  }, []);

  useEffect(() => {
    if (!lovLoading) fetchCalls();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, selectedStatus, selectedSubStatus, selectedAssignedTo, lovData]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (statusDropdownRef.current && !statusDropdownRef.current.contains(e.target as Node)) setStatusDropdownOpen(false);
      if (subStatusDropdownRef.current && !subStatusDropdownRef.current.contains(e.target as Node)) setSubStatusDropdownOpen(false);
      if (assignedToDropdownRef.current && !assignedToDropdownRef.current.contains(e.target as Node)) setAssignedToDropdownOpen(false);
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setStatusDropdownOpen(false); setSubStatusDropdownOpen(false); setAssignedToDropdownOpen(false); }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEsc);
    return () => { document.removeEventListener("mousedown", handleClickOutside); document.removeEventListener("keydown", handleEsc); };
  }, []);

  useEffect(() => {
    if (lovData["Task Status"] && !taskStatus) {
      const yts = lovData["Task Status"].find((s: any) => s.label === "Yet to Start");
      if (yts) setTaskStatus(yts.value || yts.lov_id || "");
    }
  }, [lovData, taskStatus]);

  // =================== RENDER ===================

  const showFilters = viewMode === "my-calls" || viewMode === "team-calls" || viewMode === "advanced-search";

  const finYearOptions = Array.from({ length: 7 }, (_, i) => {
    const y = new Date().getFullYear() - 3 + i;
    return { label: `${y}-${y + 1}`, value: `${y}-${y + 1}` };
  });
  const periodOptions = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"].map((m) => ({ label: m, value: m }));

  return (
    <div className="h-full w-full flex flex-col bg-slate-100 overflow-hidden">

      {/* ===== TOP BAR ===== */}
      <div className="bg-white border-b border-slate-200 shadow-sm px-6 py-2 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          {ksvLogo ? <img src={ksvLogo} alt="KSV" className="h-8 object-contain" /> : <span className="font-bold text-indigo-700 text-sm">KSV</span>}
          <div className="h-5 w-px bg-slate-300" />
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest">Communication</p>
            <p className="text-sm font-bold text-slate-800 leading-tight">Call Management</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500">Logged in as <span className="font-semibold text-slate-700">{session?.user?.name || "User"}</span></span>
          {caLogo && <img src={caLogo} alt="CA" className="h-8 object-contain" />}
        </div>
      </div>

      {/* ===== MAIN CONTENT ===== */}
      <main className="flex-1 overflow-y-auto p-4">
        <div className="space-y-3">

          {!isDetailViewOpen ? (
            <>
              {/* ===== VIEW MODE TABS ===== */}
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200 px-4 py-3 flex items-center justify-between">
                <div className="flex gap-1">
                  {([
                    { key: "unassigned" as ViewMode, label: "Unassigned" },
                    { key: "my-calls" as ViewMode, label: "My Calls" },
                    { key: "team-calls" as ViewMode, label: "Team Calls" },
                    { key: "advanced-search" as ViewMode, label: "Advanced Search" },
                  ]).map(({ key, label }) => (
                    <button key={key} onClick={() => setViewMode(key)}
                      className={`px-4 py-1.5 rounded-lg text-xs font-bold transition ${
                        viewMode === key ? "bg-indigo-700 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}>{label}</button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 cursor-pointer select-none">
                    <div className={`relative w-9 h-5 rounded-full transition ${multiSelectMode ? "bg-indigo-600" : "bg-slate-300"}`}
                      onClick={() => { setMultiSelectMode(!multiSelectMode); setSelectedCallIds(new Set()); }}>
                      <div className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${multiSelectMode ? "translate-x-4" : ""}`} />
                    </div>
                    Multi Select
                  </label>
                </div>
              </div>

              {/* ===== FILTERS ===== */}
              {showFilters && (
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 px-4 py-3 flex flex-wrap gap-3 items-center">
                  {/* Status */}
                  <div className="relative" ref={statusDropdownRef}>
                    <button onClick={() => setStatusDropdownOpen(!statusDropdownOpen)}
                      className="px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 min-w-32">
                      Status {selectedStatus.length > 0 && `(${selectedStatus.length})`}
                      <svg className={`w-3 h-3 ml-auto transition-transform ${statusDropdownOpen ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                    </button>
                    {statusDropdownOpen && (
                      <div className="absolute left-0 mt-1 w-56 bg-white border border-slate-200 rounded-xl shadow-lg z-20 p-3 space-y-1 max-h-64 overflow-y-auto">
                        <label className="flex items-center cursor-pointer hover:bg-slate-50 p-1.5 rounded text-xs font-semibold border-b pb-2">
                          <input type="checkbox" checked={selectedStatus.length === distinctStatuses.length && distinctStatuses.length > 0}
                            onChange={(e) => { if (e.target.checked) setSelectedStatus(distinctStatuses); else { setSelectedStatus([]); setSelectedSubStatus([]); } }}
                            className="w-3.5 h-3.5 text-indigo-700" />
                          <span className="ml-2 text-slate-700">Select All</span>
                        </label>
                        {distinctStatuses.map((s) => (
                          <label key={s} className="flex items-center cursor-pointer hover:bg-slate-50 p-1.5 rounded text-xs">
                            <input type="checkbox" checked={selectedStatus.includes(s)}
                              onChange={(e) => { if (e.target.checked) setSelectedStatus([...selectedStatus, s]); else { setSelectedStatus(selectedStatus.filter((x) => x !== s)); setSelectedSubStatus([]); } }}
                              className="w-3.5 h-3.5 text-indigo-700" />
                            <span className="ml-2 text-slate-700">{s}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Sub Status */}
                  <div className="relative" ref={subStatusDropdownRef}>
                    <button onClick={() => setSubStatusDropdownOpen(!subStatusDropdownOpen)}
                      className="px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 min-w-32">
                      Sub Status {selectedSubStatus.length > 0 && `(${selectedSubStatus.length})`}
                      <svg className={`w-3 h-3 ml-auto transition-transform ${subStatusDropdownOpen ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                    </button>
                    {subStatusDropdownOpen && (
                      <div className="absolute left-0 mt-1 w-56 bg-white border border-slate-200 rounded-xl shadow-lg z-20 p-3 space-y-1 max-h-64 overflow-y-auto">
                        {filteredMailStatuses.length === 0 ? (
                          <p className="text-xs text-slate-400 p-2">Select a Status first</p>
                        ) : (
                          <>
                            <label className="flex items-center cursor-pointer hover:bg-slate-50 p-1.5 rounded text-xs font-semibold border-b pb-2">
                              <input type="checkbox" checked={selectedSubStatus.length === filteredMailStatuses.length && filteredMailStatuses.length > 0}
                                onChange={(e) => { if (e.target.checked) setSelectedSubStatus(filteredMailStatuses); else setSelectedSubStatus([]); }}
                                className="w-3.5 h-3.5 text-indigo-700" />
                              <span className="ml-2 text-slate-700">Select All</span>
                            </label>
                            {filteredMailStatuses.map((item: any) => (
                              <label key={item.value} className="flex items-center cursor-pointer hover:bg-slate-50 p-1.5 rounded text-xs">
                                <input type="checkbox" checked={selectedSubStatus.some((s: any) => s.value === item.value)}
                                  onChange={(e) => {
                                    if (e.target.checked) setSelectedSubStatus([...selectedSubStatus, item]);
                                    else setSelectedSubStatus(selectedSubStatus.filter((s: any) => s.value !== item.value));
                                  }}
                                  className="w-3.5 h-3.5 text-indigo-700" />
                                <span className="ml-2 text-slate-700">{item.label}</span>
                              </label>
                            ))}
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Assigned To */}
                  {(viewMode === "team-calls" || viewMode === "advanced-search") && (
                    <div className="relative" ref={assignedToDropdownRef}>
                      <button onClick={() => setAssignedToDropdownOpen(!assignedToDropdownOpen)}
                        className="px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 min-w-32">
                        Assigned To {selectedAssignedTo.length > 0 && `(${selectedAssignedTo.length})`}
                        <svg className={`w-3 h-3 ml-auto transition-transform ${assignedToDropdownOpen ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                      </button>
                      {assignedToDropdownOpen && (
                        <div className="absolute left-0 mt-1 w-64 bg-white border border-slate-200 rounded-xl shadow-lg z-20 p-3 space-y-1 max-h-64 overflow-y-auto">
                          <label className="flex items-center cursor-pointer hover:bg-slate-50 p-1.5 rounded text-xs font-semibold border-b pb-2">
                            <input type="checkbox" checked={selectedAssignedTo.length === employeeList.length && employeeList.length > 0}
                              onChange={(e) => { if (e.target.checked) setSelectedAssignedTo(employeeList); else setSelectedAssignedTo([]); }}
                              className="w-3.5 h-3.5 text-indigo-700" />
                            <span className="ml-2 text-slate-700">Select All</span>
                          </label>
                          {employeeList.map((emp: any) => (
                            <label key={emp.employee_id} className="flex items-center cursor-pointer hover:bg-slate-50 p-1.5 rounded text-xs">
                              <input type="checkbox" checked={selectedAssignedTo.some((e: any) => e.employee_id === emp.employee_id)}
                                onChange={(e) => {
                                  if (e.target.checked) setSelectedAssignedTo([...selectedAssignedTo, emp]);
                                  else setSelectedAssignedTo(selectedAssignedTo.filter((e: any) => e.employee_id !== emp.employee_id));
                                }}
                                className="w-3.5 h-3.5 text-indigo-700" />
                              <span className="ml-2 text-slate-700">{emp.first_name} {emp.last_name}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="ml-auto" />

                  {/* Search */}
                  <div className="relative">
                    <input type="text" value={searchText} onChange={(e) => setSearchText(e.target.value)}
                      placeholder="Search calls…" className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:ring-2 focus:ring-indigo-400 focus:outline-none w-52" />
                    <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" /></svg>
                  </div>
                </div>
              )}

              {/* ===== BULK ACTIONS BAR ===== */}
              {multiSelectMode && selectedCallIds.size > 0 && (
                <div className="bg-indigo-50 border-2 border-indigo-200 rounded-xl p-3 flex items-center justify-between">
                  <span className="text-xs font-bold text-indigo-900">{selectedCallIds.size} call{selectedCallIds.size !== 1 ? "s" : ""} selected</span>
                  <div className="flex gap-2">
                    <button onClick={handleSelectAll} className="px-3 py-1 text-xs font-bold rounded-lg bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-100">Select All</button>
                    <button onClick={openBulkInternalUpdate} className="px-3 py-1 text-xs font-bold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700">📝 Int Update</button>
                    <button onClick={openBulkCreateTask} className="px-3 py-1 text-xs font-bold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700">✓ Create Task</button>
                    <button onClick={openBulkUpdateTask} className="px-3 py-1 text-xs font-bold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700">📋 Update Task</button>
                  </div>
                </div>
              )}

              {/* ===== CALLS TABLE ===== */}
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                {callsLoading ? (
                  <div className="flex items-center justify-center py-16">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-700" />
                    <span className="ml-3 text-sm text-slate-500">Loading calls…</span>
                  </div>
                ) : callsError ? (
                  <div className="p-6 text-center">
                    <div className="bg-red-50 border border-red-200 rounded-xl p-4 inline-block">
                      <p className="text-sm text-red-600 font-medium">{callsError}</p>
                      <button onClick={fetchCalls} className="mt-2 text-xs text-red-500 underline">Retry</button>
                    </div>
                  </div>
                ) : filteredCalls.length === 0 ? (
                  <div className="py-16 text-center">
                    <p className="text-slate-400 text-sm">No calls found</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-gradient-to-r from-indigo-600 to-indigo-700 text-white">
                          {multiSelectMode && <th className="px-3 py-2.5 text-left font-semibold w-8"><input type="checkbox" checked={selectedCallIds.size === filteredCalls.length && filteredCalls.length > 0} onChange={(e) => { if (e.target.checked) handleSelectAll(); else setSelectedCallIds(new Set()); }} className="w-3.5 h-3.5" /></th>}
                          <th className="px-3 py-2.5 text-left font-semibold">Contact Name</th>
                          <th className="px-3 py-2.5 text-left font-semibold">Call Time</th>
                          <th className="px-3 py-2.5 text-left font-semibold">Office Phone</th>
                          <th className="px-3 py-2.5 text-left font-semibold">Client Phone</th>
                          <th className="px-3 py-2.5 text-left font-semibold">Type</th>
                          <th className="px-3 py-2.5 text-left font-semibold">Duration</th>
                          <th className="px-3 py-2.5 text-left font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredCalls.map((call: any, idx: number) => {
                          const isSelected = selectedCallIds.has(call.call_id);
                          return (
                            <tr key={call.call_id} onClick={() => loadCallDetail(call)}
                              className={`border-b border-slate-100 cursor-pointer transition ${
                                isSelected ? "bg-indigo-100 hover:bg-indigo-150" : idx % 2 === 0 ? "bg-white hover:bg-indigo-50" : "bg-slate-50/50 hover:bg-indigo-50"
                              }`}>
                              {multiSelectMode && <td className="px-3 py-2"><input type="checkbox" checked={isSelected} onChange={() => toggleCallSelection(call.call_id)} onClick={(e) => e.stopPropagation()} className="w-3.5 h-3.5" /></td>}
                              <td className="px-3 py-2 font-medium text-slate-800">{call.ct_name || "—"}</td>
                              <td className="px-3 py-2 text-slate-600">{formatCallDate(call.time_stamp)}</td>
                              <td className="px-3 py-2 text-slate-600">{call.frm_num || "—"}</td>
                              <td className="px-3 py-2 text-slate-600">{call.to_num || "—"}</td>
                              <td className="px-3 py-2">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  call.call_type === "Incoming" ? "bg-green-100 text-green-700" : call.call_type === "Outgoing" ? "bg-blue-100 text-blue-700" : call.call_type === "Missed" ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-600"
                                }`}>{call.call_type || "—"}</span>
                              </td>
                              <td className="px-3 py-2 text-slate-600">{formatDuration(call.duration_sec)}</td>
                              <td className="px-3 py-2">
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">{getStatusLabel(call.status_id)}</span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                {/* Table footer */}
                <div className="px-4 py-2 border-t border-slate-100 flex justify-between items-center bg-slate-50/50">
                  <span className="text-[10px] text-slate-400">{filteredCalls.length} call{filteredCalls.length !== 1 ? "s" : ""}</span>
                </div>
              </div>
            </>
          ) : (
            /* ===== DETAIL VIEW ===== */
            <div className="space-y-3">
              {/* Action Buttons Bar */}
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200 px-4 py-2.5 flex items-center gap-2 flex-wrap">
                <button onClick={() => { setIsDetailViewOpen(false); setSelectedCall(null); }}
                  className="px-4 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200"
                >← Call List</button>
                <div className="flex-1" />
                {selectedCall && getStatusLabel(selectedCall.status_id) !== "Task Created" && getStatusLabel(selectedCall.status_id) !== "Task Updated" && (
                  <>
                    <button onClick={openCreateTaskModal}
                      className="px-4 py-1.5 rounded-lg text-xs font-bold bg-indigo-700 text-white hover:bg-indigo-800"
                    >✓ Create Task</button>
                    <button onClick={openUpdateTaskModal}
                      className="px-4 py-1.5 rounded-lg text-xs font-bold bg-indigo-700 text-white hover:bg-indigo-800"
                    >📋 Update Task</button>
                  </>
                )}
                <button onClick={() => { setBulkOperationType(null); setUpdateText(""); setUpdateStatus(""); setShowUpdateModal(true); }}
                  className="px-4 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200"
                >📝 Internal Update</button>
              </div>

              <div className="grid grid-cols-2 gap-4">
                {/* Left: Call Detail */}
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 space-y-4">
                  <h3 className="text-sm font-bold text-slate-800 border-b border-slate-100 pb-2">Call Details</h3>

                  {/* Info row */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase">Contact Name</span>
                      <p className="text-sm font-medium text-slate-800">{selectedCall?.ct_name || "—"}</p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase">Call Time</span>
                      <p className="text-sm text-slate-700">{formatCallDate(selectedCall?.time_stamp)}</p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase">Office Phone</span>
                      <p className="text-sm text-slate-700">{selectedCall?.frm_num || "—"}</p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase">Client Phone</span>
                      <p className="text-sm text-slate-700">{selectedCall?.to_num || "—"}</p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase">Call Type</span>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        selectedCall?.call_type === "Incoming" ? "bg-green-100 text-green-700" : selectedCall?.call_type === "Outgoing" ? "bg-blue-100 text-blue-700" : selectedCall?.call_type === "Missed" ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-600"
                      }`}>{selectedCall?.call_type || "—"}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase">Duration</span>
                      <p className="text-sm text-slate-700">{formatDuration(selectedCall?.duration_sec)}</p>
                    </div>
                  </div>

                  {/* Editable fields */}
                  <div className="border-t border-slate-100 pt-4 space-y-3">
                    <FloatingSelect label="Assigned To *" value={editableAssignedTo}
                      options={employeeList.map((e: any) => ({ label: `${e.first_name}${e.last_name ? " " + e.last_name : ""}`, value: String(e.employee_id) }))}
                      onChange={setEditableAssignedTo} />
                    <FloatingSelect label="Status *" value={editableStatus}
                      options={(lovData["Mail Status"] || []).map((s: any) => ({ label: s.label, value: String(s.value) }))}
                      onChange={setEditableStatus} disabled={isTaskCreated} />
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <div className={`relative w-9 h-5 rounded-full transition ${editableJunk ? "bg-red-500" : "bg-slate-300"}`}
                        onClick={() => setEditableJunk(!editableJunk)}>
                        <div className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${editableJunk ? "translate-x-4" : ""}`} />
                      </div>
                      <span className="text-xs font-bold text-slate-700">Junk / Spam</span>
                    </label>
                  </div>

                  {/* Save Changes */}
                  <div className="border-t border-slate-100 pt-4 flex flex-wrap gap-2">
                    <button onClick={submitCallUpdate} disabled={callUpdateSaving}
                      className="px-4 py-1.5 rounded-lg text-xs font-bold bg-gradient-to-r from-indigo-600 to-indigo-700 text-white hover:shadow-lg hover:shadow-indigo-600/20 disabled:opacity-50 transition">
                      {callUpdateSaving ? <><span className="animate-spin rounded-full h-3 w-3 border-b-2 border-white inline-block mr-1.5" /> Saving…</> : "✓ Save Changes"}
                    </button>
                  </div>
                </div>

                {/* Right: Call Updates */}
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
                  <h3 className="text-sm font-bold text-slate-800 border-b border-slate-100 pb-2 mb-3">Updates</h3>

                  {callUpdatesLoading ? (
                    <div className="flex items-center justify-center py-8">
                      <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-indigo-600" />
                    </div>
                  ) : callUpdates.length === 0 ? (
                    <p className="text-slate-400 text-xs text-center py-8">No updates yet</p>
                  ) : (
                    <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                      {callUpdates.map((upt: any, idx: number) => (
                        <div key={upt.call_upt_id || idx} className="border border-slate-100 rounded-xl p-3 bg-slate-50/50">
                          <div className="text-[10px] text-slate-400 mb-1">
                            {upt.creation_date ? formatCallDate(upt.creation_date) : "—"}
                          </div>
                          {upt.body_html ? (
                            <div className="text-xs text-slate-700 prose prose-xs max-w-none" dangerouslySetInnerHTML={{ __html: upt.body_html }} />
                          ) : (
                            <p className="text-xs text-slate-700">{upt.body_preview || "—"}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* ===== INTERNAL UPDATE MODAL ===== */}
      {showUpdateModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowUpdateModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full border border-slate-200" onClick={(e) => e.stopPropagation()}>
            <div className="bg-emerald-50 px-6 py-4 flex items-center justify-between border-b border-slate-200 rounded-t-2xl">
              <h2 className="text-sm font-bold text-indigo-900">
                {bulkOperationType === "internal-update" ? `Internal Update (${selectedCallIds.size} calls)` : "Add Internal Update"}
              </h2>
              <button onClick={() => setShowUpdateModal(false)} className="text-slate-400 hover:text-slate-600 text-lg">✕</button>
            </div>
            <div className="p-6 space-y-4">
              <textarea value={updateText} onChange={(e) => setUpdateText(e.target.value)} rows={5}
                placeholder="Enter your update details here…"
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-xs text-slate-800 focus:ring-2 focus:ring-indigo-400 focus:outline-none resize-none" />
              <FloatingSelect label="Change Status (Optional)" value={updateStatus}
                options={(lovData["Mail Status"] || []).map((s: any) => ({ label: s.label, value: String(s.value) }))}
                onChange={setUpdateStatus} />
            </div>
            <div className="flex gap-2 justify-end px-6 py-4 border-t border-slate-100">
              <button onClick={() => setShowUpdateModal(false)} className="px-4 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200">Cancel</button>
              <button onClick={submitInternalUpdate} disabled={updateLoading}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-gradient-to-r from-indigo-600 to-indigo-700 text-white hover:shadow-lg disabled:opacity-50">
                {updateLoading ? "Submitting…" : "Submit"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== CREATE TASK MODAL ===== */}
      {showCreateTaskModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowCreateTaskModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full border border-slate-200 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="bg-emerald-50 px-6 py-4 flex items-center justify-between border-b border-slate-200 rounded-t-2xl sticky top-0 z-10">
              <h2 className="text-sm font-bold text-indigo-900">
                {bulkOperationType === "create-task" ? `Create Task (${selectedCallIds.size} calls)` : "Create Task"}
              </h2>
              <button onClick={() => setShowCreateTaskModal(false)} className="text-slate-400 hover:text-slate-600 text-lg">✕</button>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-4 gap-3">
                <FloatingSelect label="Group *" value={taskGroup}
                  options={(lovData["Group"] || []).map((g: any) => ({ label: g.label, value: String(g.value) }))}
                  onChange={(v) => { setTaskGroup(v); setTaskClient(""); setTaskClients([]); if (v) fetchClientsForGroup(v, "create"); }} />
                <FloatingSelect label="Client *" value={taskClient}
                  options={taskClients.map((c: any) => ({ label: c.legal_name, value: String(c.client_id) }))}
                  onChange={(v) => { setTaskClient(v); if (v) fetchParentTasks(v); }} disabled={!taskGroup} />
                <FloatingInput label="Target Date" value={taskTargetDate} onChange={setTaskTargetDate} readOnly />
                <FloatingSelect label="Service *" value={taskService}
                  options={(lovData["Services"] || []).map((s: any) => ({ label: s.label, value: String(s.value) }))}
                  onChange={setTaskService} />
              </div>
              <div className="grid grid-cols-4 gap-3">
                <FloatingSelect label="Assigned To *" value={taskAssignedTo}
                  options={employeeList.map((e: any) => ({ label: `${e.first_name}${e.last_name ? " " + e.last_name : ""}`, value: String(e.employee_id) }))}
                  onChange={setTaskAssignedTo} />
                <FloatingSelect label="Status *" value={taskStatus}
                  options={(lovData["Task Status"] || []).map((s: any) => ({ label: s.label, value: String(s.value) }))}
                  onChange={setTaskStatus} />
                <FloatingSelect label="Fin Year" value={taskFinYear} options={finYearOptions} onChange={setTaskFinYear} />
                <FloatingSelect label="Period" value={taskPeriod} options={periodOptions} onChange={setTaskPeriod} />
              </div>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={taskSubTask} onChange={(e) => { setTaskSubTask(e.target.checked); if (e.target.checked && taskClient) fetchParentTasks(taskClient); }} className="w-3.5 h-3.5 text-indigo-700" />
                  <span className="text-xs font-bold text-slate-700">Is Sub Task</span>
                </label>
                {taskSubTask && (
                  <div className="flex-1">
                    <FloatingSelect label="Parent Task" value={taskParentTask}
                      options={taskParentTasks.map((t: any) => ({ label: `[${t.task_id}] ${t.subject}`, value: String(t.task_id) }))}
                      onChange={setTaskParentTask} />
                  </div>
                )}
              </div>
              <FloatingInput label="Subject *" value={taskSubject} onChange={setTaskSubject} />
              <textarea value={taskDescription} onChange={(e) => setTaskDescription(e.target.value)} rows={4}
                placeholder="Task description…"
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-xs text-slate-800 focus:ring-2 focus:ring-indigo-400 focus:outline-none resize-none" />
            </div>
            <div className="flex gap-2 justify-end px-6 py-4 border-t border-slate-100 sticky bottom-0 bg-white rounded-b-2xl">
              <button onClick={resetTaskForm} className="px-4 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200">Reset</button>
              <button onClick={() => setShowCreateTaskModal(false)} className="px-4 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200">Cancel</button>
              <button onClick={submitCreateTask} disabled={taskLoading}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-gradient-to-r from-indigo-600 to-indigo-700 text-white hover:shadow-lg disabled:opacity-50">
                {taskLoading ? "Creating…" : "Create Task"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== UPDATE TASK MODAL ===== */}
      {showTaskUpdateModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowTaskUpdateModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full border border-slate-200 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="bg-indigo-50 px-6 py-4 flex items-center justify-between border-b border-slate-200 rounded-t-2xl sticky top-0 z-10">
              <h2 className="text-sm font-bold text-indigo-900">
                {bulkOperationType === "update-task" ? `Update Task (${selectedCallIds.size} calls)` : "Update Task"}
              </h2>
              <button onClick={() => setShowTaskUpdateModal(false)} className="text-slate-400 hover:text-slate-600 text-lg">✕</button>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <FloatingSelect label="Group *" value={updateTaskGroup}
                  options={(lovData["Group"] || []).map((g: any) => ({ label: g.label, value: String(g.value) }))}
                  onChange={(v) => { setUpdateTaskGroup(v); setUpdateTaskClient(""); setUpdateTaskClients([]); setOpenTasks([]); setSelectedTask(null); if (v) fetchClientsForGroup(v, "update"); }} />
                <FloatingSelect label="Client *" value={updateTaskClient}
                  options={updateTaskClients.map((c: any) => ({ label: c.legal_name, value: String(c.client_id) }))}
                  onChange={(v) => { setUpdateTaskClient(v); setSelectedTask(null); setOpenTasks([]); if (v) fetchOpenTasksForClient(v); }} disabled={!updateTaskGroup} />
              </div>

              {updateTaskClient && (
                <FloatingSelect label="Select Open Task *" value={selectedTask ? String(selectedTask.task_id) : ""}
                  options={openTasks.map((t: any) => ({ label: `[${t.task_id}] ${t.subject}`, value: String(t.task_id) }))}
                  onChange={(v) => {
                    const task = openTasks.find((t: any) => t.task_id === parseInt(v));
                    if (task) {
                      setSelectedTask(task);
                      setUpdateTaskSubject("");
                      setUpdateTaskDescription("");
                      setUpdateFollowupFlag(false);
                      setUpdateFollowupDate("");
                    }
                  }} />
              )}

              {selectedTask && (
                <div className="space-y-3 border-t border-slate-100 pt-4">
                  <FloatingInput label="Update Subject *" value={updateTaskSubject} onChange={setUpdateTaskSubject} />
                  <textarea value={updateTaskDescription} onChange={(e) => setUpdateTaskDescription(e.target.value)} rows={4}
                    placeholder="Update description…"
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-xs text-slate-800 focus:ring-2 focus:ring-indigo-400 focus:outline-none resize-none" />
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={updateFollowupFlag} onChange={(e) => setUpdateFollowupFlag(e.target.checked)} className="w-3.5 h-3.5 text-indigo-700" />
                      <span className="text-xs font-bold text-slate-700">Follow-up Required</span>
                    </label>
                    {updateFollowupFlag && (
                      <input type="date" value={updateFollowupDate} onChange={(e) => setUpdateFollowupDate(e.target.value)}
                        className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs focus:ring-2 focus:ring-indigo-400 focus:outline-none" />
                    )}
                  </div>
                </div>
              )}

              {openTasksLoading && (
                <div className="flex items-center gap-2 py-4">
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-indigo-600" />
                  <span className="text-xs text-slate-500">Loading tasks…</span>
                </div>
              )}
            </div>
            <div className="flex gap-2 justify-end px-6 py-4 border-t border-slate-100 sticky bottom-0 bg-white rounded-b-2xl">
              <button onClick={() => setShowTaskUpdateModal(false)} className="px-4 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200">Cancel</button>
              <button onClick={submitTaskUpdate} disabled={taskUpdateLoading || !selectedTask}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-gradient-to-r from-indigo-600 to-indigo-700 text-white hover:shadow-lg disabled:opacity-50">
                {taskUpdateLoading ? "Updating…" : "Update Task"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ===== REUSABLE COMPONENTS =====

function FloatingInput({ label, value, onChange, type = "text", error, disabled, readOnly }: {
  label: string; value: string; onChange: (v: string) => void;
  type?: string; error?: string; disabled?: boolean; readOnly?: boolean;
}) {
  const hasAsterisk = label.includes("*");
  const text = label.replace("*", "").trim();
  return (
    <div className="relative">
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder=" " disabled={disabled} readOnly={readOnly}
        className={`peer w-full border rounded-lg px-3 pt-5 pb-2 bg-white text-indigo-900 text-xs focus:ring-2 focus:outline-none transition
          ${disabled || readOnly ? "bg-gray-50 cursor-not-allowed opacity-70" : ""}
          ${error ? "border-red-500 focus:ring-red-400" : "border-gray-300 focus:ring-indigo-400"}`} />
      <label className="absolute left-3 top-1.5 text-indigo-900 font-bold text-[10px] transition-all pointer-events-none
        peer-placeholder-shown:top-3.5 peer-placeholder-shown:text-xs peer-focus:top-1.5 peer-focus:text-[10px]">
        {text}{hasAsterisk && <span className="text-red-600 font-bold ml-0.5">*</span>}
      </label>
      {error && <p className="text-red-500 text-[10px] mt-0.5">{error}</p>}
    </div>
  );
}

function FloatingSelect({ label, value, options, onChange, error, disabled }: {
  label: string; value: string;
  options: Array<{ label: string; value: string }>;
  onChange: (v: string) => void; error?: string; disabled?: boolean;
}) {
  const hasAsterisk = label.includes("*");
  const text = label.replace("*", "").trim();
  return (
    <div className="relative">
      <select value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}
        className={`w-full border rounded-lg px-3 pt-5 pb-2 bg-white text-indigo-900 text-xs focus:ring-2 focus:outline-none transition appearance-none
          ${disabled ? "bg-gray-50 cursor-not-allowed opacity-70" : ""}
          ${error ? "border-red-500 focus:ring-red-400" : "border-gray-300 focus:ring-indigo-400"}`}>
        <option value="" />
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
      <label className="absolute left-3 top-1.5 text-indigo-900 font-bold text-[10px] pointer-events-none">
        {text}{hasAsterisk && <span className="text-red-600 font-bold ml-0.5">*</span>}
      </label>
      {error && <p className="text-red-500 text-[10px] mt-0.5">{error}</p>}
    </div>
  );
}
