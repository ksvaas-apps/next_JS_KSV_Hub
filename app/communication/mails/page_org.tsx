"use client";

import { useState, useEffect, useRef } from "react";
import { useLOV } from "@/app/hooks/useLOV";

export default function MailsPage() {
  const [ksvLogo, setKsvLogo] = useState<string | null>(null);
  const [caLogo, setCaLogo] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"my-mails" | "team-mails" | "unread-mails" | "advanced-search">("my-mails");

  // Fetch LOV data
  const { data: lovData, loading: lovLoading, error: lovError } = useLOV(
    ["Task Status", "Services", "Attachment Type", "Group", "Mail Status", "Doc Type"]
  );

  // Assigned To data
  const [assignedToData, setAssignedToData] = useState<any[]>([]);
  const [assignedToLoading, setAssignedToLoading] = useState(true);
  const [assignedToError, setAssignedToError] = useState<string | null>(null);

  // Status multi-select dropdown
  const [selectedStatus, setSelectedStatus] = useState<string[]>([]);
  const [statusDropdownOpen, setStatusDropdownOpen] = useState(false);

  // Sub Status multi-select dropdown
  const [selectedSubStatus, setSelectedSubStatus] = useState<any[]>([]);
  const [subStatusDropdownOpen, setSubStatusDropdownOpen] = useState(false);

  // Assigned To multi-select dropdown
  const [selectedAssignedTo, setSelectedAssignedTo] = useState<any[]>([]);
  const [assignedToDropdownOpen, setAssignedToDropdownOpen] = useState(false);

  // Mails data fetching
  const [mailsData, setMailsData] = useState<any[]>([]);
  const [mailsLoading, setMailsLoading] = useState(false);
  const [mailsError, setMailsError] = useState<string | null>(null);

  // Search state
  const [searchText, setSearchText] = useState<string>("");
  const [hasAttachmentsOnly, setHasAttachmentsOnly] = useState<boolean>(false);

  // Mail detail state
  const [selectedMailDetail, setSelectedMailDetail] = useState<any>(null);
  const [isDetailViewOpen, setIsDetailViewOpen] = useState(false);
  const [mailDetailLoading, setMailDetailLoading] = useState(false);
  const [mailDetailError, setMailDetailError] = useState<string | null>(null);

  // Editable detail fields
  const [editableAssignedTo, setEditableAssignedTo] = useState<string>("");
  const [editableStatus, setEditableStatus] = useState<string>("");
  const [editableJunk, setEditableJunk] = useState<boolean>(false);
  const [isTaskCreated, setIsTaskCreated] = useState<boolean>(false);
  const [mailUpdateSaving, setMailUpdateSaving] = useState(false);

  // Mail updates state
  const [mailUpdates, setMailUpdates] = useState<any[]>([]);
  const [mailUpdatesLoading, setMailUpdatesLoading] = useState(false);
  const [mailUpdatesError, setMailUpdatesError] = useState<string | null>(null);

  // Internal update modal state
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [updateText, setUpdateText] = useState<string>("");
  const [updateLoading, setUpdateLoading] = useState(false);

  // Create Task modal state
  const [showCreateTaskModal, setShowCreateTaskModal] = useState(false);
  const [taskLoading, setTaskLoading] = useState(false);
  
  // Task form fields
  const [taskGroup, setTaskGroup] = useState<string>("");
  const [taskClient, setTaskClient] = useState<string>("");
  const [taskClients, setTaskClients] = useState<any[]>([]);
  const [taskTargetDate, setTaskTargetDate] = useState<string>("");
  const [taskService, setTaskService] = useState<string>("");
  const [taskAssignedTo, setTaskAssignedTo] = useState<string>("");
  const [taskStatus, setTaskStatus] = useState<string>("");
  const [taskFinYear, setTaskFinYear] = useState<string>("");
  const [taskPeriod, setTaskPeriod] = useState<string>("");
  const [taskSubTask, setTaskSubTask] = useState(false);
  const [taskParentTask, setTaskParentTask] = useState<string>("");
  const [taskParentTasks, setTaskParentTasks] = useState<any[]>([]);
  const [taskSubject, setTaskSubject] = useState<string>("");
  const [taskDescription, setTaskDescription] = useState<string>("");

  // Task update modal state
  const [showTaskUpdateModal, setShowTaskUpdateModal] = useState(false);
  const [taskUpdateLoading, setTaskUpdateLoading] = useState(false);
  const [updateTaskGroup, setUpdateTaskGroup] = useState<string>("");
  const [updateTaskClient, setUpdateTaskClient] = useState<string>("");
  const [updateTaskClients, setUpdateTaskClients] = useState<any[]>([]);
  const [openTasks, setOpenTasks] = useState<any[]>([]);
  const [openTasksLoading, setOpenTasksLoading] = useState(false);
  const [selectedTask, setSelectedTask] = useState<any>(null);
  const [selectedTaskDetail, setSelectedTaskDetail] = useState<any>(null);
  const [updateTaskSubject, setUpdateTaskSubject] = useState<string>("");
  const [updateTaskDescription, setUpdateTaskDescription] = useState<string>("");
  const [updateFollowupFlag, setUpdateFollowupFlag] = useState(false);
  const [updateFollowupDate, setUpdateFollowupDate] = useState<string>("");

  // Refs for click outside detection
  const statusDropdownRef = useRef<HTMLDivElement>(null);
  const subStatusDropdownRef = useRef<HTMLDivElement>(null);
  const assignedToDropdownRef = useRef<HTMLDivElement>(null);

  // Get distinct addl_value1 from Mail Status LOV data
  const getDistinctStatusValues = () => {
    const statusSet = new Set<string>();
    if (lovData["Mail Status"]) {
      lovData["Mail Status"].forEach((item: any) => {
        if (item.addl_value1) {
          statusSet.add(item.addl_value1);
        }
      });
    }
    return Array.from(statusSet).sort();
  };

  const distinctStatuses = getDistinctStatusValues();

  // Get status label from Mail Status LOV using status_id
  const getStatusLabel = (statusId: any): string => {
    if (!statusId || !lovData["Mail Status"]) return "—";
    const statusItem = lovData["Mail Status"].find((item: any) => item.value === statusId);
    return statusItem?.label || "—";
  };

  // Get assigned to employee name using employee_id
  const getEmployeeName = (employeeId: any): string => {
    if (!employeeId || !assignedToData.length) return "—";
    const employee = assignedToData.find((emp: any) => emp.employee_id === employeeId);
    return employee ? `${employee.first_name} ${employee.last_name}` : "—";
  };

  // Get Mail Status items filtered by selected Status (addl_value1)
  const getFilteredMailStatuses = () => {
    if (!lovData["Mail Status"] || selectedStatus.length === 0) {
      return [];
    }
    return lovData["Mail Status"].filter((item: any) =>
      selectedStatus.includes(item.addl_value1)
    );
  };

  const filteredMailStatuses = getFilteredMailStatuses();

  // Filter mails based on search text and attachment checkbox
  const getFilteredMails = () => {
    let filtered = mailsData;

    // Apply search filter
    if (searchText.trim()) {
      const searchLower = searchText.toLowerCase();
      filtered = filtered.filter((mail: any) => {
        return (
          (mail.sender && mail.sender.toLowerCase().includes(searchLower)) ||
          (mail.recipients && mail.recipients.toLowerCase().includes(searchLower)) ||
          (mail.subject && mail.subject.toLowerCase().includes(searchLower)) ||
          (mail.assigned_to && getEmployeeName(mail.assigned_to).toLowerCase().includes(searchLower)) ||
          (mail.status_id && getStatusLabel(mail.status_id).toLowerCase().includes(searchLower))
        );
      });
    }

    // Apply attachment filter if checkbox is checked
    if (hasAttachmentsOnly) {
      filtered = filtered.filter((mail: any) => mail.has_attachments === true);
    }

    return filtered;
  };

  const filteredMails = getFilteredMails();

  /* ================= FETCH LOGOS ================= */

  useEffect(() => {
    fetchLogos();
    fetchAssignedTo();
    fetchMails();
  }, []);

  // Fetch mails when view mode or filters change
  useEffect(() => {
    fetchMails();
  }, [viewMode, selectedStatus, selectedSubStatus, selectedAssignedTo]);

  // Handle click outside to close dropdowns
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (statusDropdownRef.current && !statusDropdownRef.current.contains(event.target as Node)) {
        setStatusDropdownOpen(false);
      }
      if (subStatusDropdownRef.current && !subStatusDropdownRef.current.contains(event.target as Node)) {
        setSubStatusDropdownOpen(false);
      }
      if (assignedToDropdownRef.current && !assignedToDropdownRef.current.contains(event.target as Node)) {
        setAssignedToDropdownOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setStatusDropdownOpen(false);
        setSubStatusDropdownOpen(false);
        setAssignedToDropdownOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  // Set default task status to "Yet to Start" when lovData is available
  useEffect(() => {
    if (lovData["Task Status"] && !taskStatus) {
      const yetToStartStatus = lovData["Task Status"].find((status: any) => status.label === "Yet to Start" || status.lov_name === "Yet to Start");
      if (yetToStartStatus) {
        setTaskStatus(yetToStartStatus.value || yetToStartStatus.lov_id || "");
      }
    }
  }, [lovData, taskStatus]);

  const fetchAssignedTo = async () => {
    try {
      setAssignedToLoading(true);
      setAssignedToError(null);
      const res = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `
            query MyQuery {
              hr_employee_t(where: {active_flag: {_eq: true}}) {
                employee_id
                first_name
                last_name
              }
            }
          `,
        }),
      });

      if (!res.ok) {
        throw new Error(`GraphQL request failed: ${res.statusText}`);
      }

      const result = await res.json();

      if (result.errors) {
        throw new Error(result.errors[0]?.message || "GraphQL error");
      }

      setAssignedToData(result.data?.hr_employee_t || []);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Failed to fetch assigned to data";
      setAssignedToError(errorMessage);
      // console.error("Fetch Assigned To error:", err);
    } finally {
      setAssignedToLoading(false);
    }
  }

  // Build dynamic where condition based on view mode and filter selections
  const buildWhereCondition = () => {
    const baseCondition: any[] = [];

    switch (viewMode) {
      case "unread-mails":
        // Unread: assigned_to is null AND junk = false
        baseCondition.push({ assigned_to: { _is_null: true } });
        baseCondition.push({ junk: { _eq: false } });
        break;

      case "team-mails":
        // Team: assigned_to is NOT null AND junk = false
        baseCondition.push({ assigned_to: { _is_null: false } });
        baseCondition.push({ junk: { _eq: false } });
        break;

      case "my-mails":
        // My Mails: Apply status/sub_status filters if selected AND junk = false
        if (selectedSubStatus.length > 0) {
          const statusIds = selectedSubStatus.map((s: any) => s.value);
          baseCondition.push({ status_id: { _in: statusIds } });
        }
        baseCondition.push({ junk: { _eq: false } });
        break;

      case "advanced-search":
        // Advanced: Apply all selected filters AND junk = false
        if (selectedSubStatus.length > 0) {
          const statusIds = selectedSubStatus.map((s: any) => s.value);
          baseCondition.push({ status_id: { _in: statusIds } });
        }
        if (selectedAssignedTo.length > 0) {
          const employeeIds = selectedAssignedTo.map((emp: any) => emp.employee_id);
          baseCondition.push({ assigned_to: { _in: employeeIds } });
        }
        baseCondition.push({ junk: { _eq: false } });
        break;
    }

    return { _and: baseCondition };
  };

  // Fetch mails based on view mode and filters
  const fetchMails = async () => {
    try {
      setMailsLoading(true);
      setMailsError(null);

      const whereCondition = buildWhereCondition();

      const res = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `
            query Mails($where: comms_emails_t_bool_exp = {}) {
              comms_emails_t(order_by: {received_at: desc}, where: $where) {
                id
                sender
                recipients
                received_at
                subject
                has_attachments
                message_id
                conversation_id
                assigned_to
                status_id
                junk
              }
            }
          `,
          variables: {
            where: whereCondition,
          },
        }),
      });

      if (!res.ok) {
        throw new Error(`GraphQL request failed: ${res.statusText}`);
      }

      const result = await res.json();

      if (result.errors) {
        throw new Error(result.errors[0]?.message || "GraphQL error");
      }

      setMailsData(result.data?.comms_emails_t || []);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Failed to fetch mails";
      setMailsError(errorMessage);
      // console.error("Fetch mails error:", err);
    } finally {
      setMailsLoading(false);
    }
  };

  // Fetch mail detail
  const fetchMailDetail = async (mailId: number) => {
    try {
      setMailDetailLoading(true);
      setMailDetailError(null);

      const res = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `
            query MyQuery($id: Int!) {
              comms_emails_t_by_pk(id: $id) {
                id
                sender
                recipients
                received_at
                subject
                body_html
                has_attachments
                message_id
                conversation_id
                assigned_to
                status_id
                junk
              }
            }
          `,
          variables: {
            id: mailId,
          },
        }),
      });

      if (!res.ok) {
        throw new Error(`GraphQL request failed: ${res.statusText}`);
      }

      const result = await res.json();

      if (result.errors) {
        throw new Error(result.errors[0]?.message || "GraphQL error");
      }

      const mailDetail = result.data?.comms_emails_t_by_pk;
      setSelectedMailDetail(mailDetail);
      setIsTaskCreated(false);
      
      // Initialize editable fields
      setEditableAssignedTo(mailDetail?.assigned_to || "");
      setEditableStatus(mailDetail?.status_id || "");
      setEditableJunk(mailDetail?.junk || false);
      
      // Fetch mail updates
      if (mailDetail?.id) {
        fetchMailUpdates(mailDetail.id);
      }
      
      setIsDetailViewOpen(true);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Failed to fetch mail detail";
      setMailDetailError(errorMessage);
      // console.error("Fetch mail detail error:", err);
    } finally {
      setMailDetailLoading(false);
    }
  };

  // Fetch mail updates
  const fetchMailUpdates = async (mailId: number) => {
    try {
      setMailUpdatesLoading(true);
      setMailUpdatesError(null);

      const res = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `
            query mail_upt_lst($mail_id: Int) {
              comms_email_repy_upts_t(where: {mail_id: {_eq: $mail_id}}, order_by: {creation_date: desc}) {
                mail_upt_id
                body_html
                creation_date
              }
            }
          `,
          variables: {
            mail_id: mailId,
          },
        }),
      });

      if (!res.ok) {
        throw new Error(`GraphQL request failed: ${res.statusText}`);
      }

      const result = await res.json();

      if (result.errors) {
        throw new Error(result.errors[0]?.message || "GraphQL error");
      }

      setMailUpdates(result.data?.comms_email_repy_upts_t || []);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Failed to fetch mail updates";
      setMailUpdatesError(errorMessage);
      // console.error("Fetch mail updates error:", err);
    } finally {
      setMailUpdatesLoading(false);
    }
  };

  // Format date as "DD-Mon-YYYY HH:MM AM"
  const formatUpdateDate = (dateString: string): string => {
    if (!dateString) return "Added at N/A";
    try {
      const date = new Date(dateString);
      const day = String(date.getDate()).padStart(2, '0');
      const month = date.toLocaleString('default', { month: 'short' });
      const year = date.getFullYear();
      const hours = String(date.getHours() % 12 || 12).padStart(2, '0');
      const minutes = String(date.getMinutes()).padStart(2, '0');
      const ampm = date.getHours() >= 12 ? 'PM' : 'AM';
      return `Added at ${day}-${month}-${year} ${hours}:${minutes} ${ampm}`;
    } catch (err) {
      return "Added at N/A";
    }
  };

  // Generate UUID
  const generateUUID = (): string => {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  };

  // Submit mail update (Assigned To, Status, Junk)
  const submitMailUpdate = async () => {
    if (!selectedMailDetail?.id) {
      alert("No mail selected");
      return;
    }

    try {
      setMailUpdateSaving(true);

      const res = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `
            mutation mail_t_upt($set: comms_emails_t_set_input, $in: [Int!]) {
              update_comms_emails_t_many(updates: {where: {id: {_in: $in}}, _set: $set}) {
                returning {
                  id
                }
              }
            }
          `,
          variables: {
            in: [selectedMailDetail.id],
            set: {
              assigned_to: editableAssignedTo ? parseInt(editableAssignedTo) : null,
              status_id: editableStatus ? parseInt(editableStatus) : null,
              junk: editableJunk,
              updated_by: 1, // TODO: Replace with actual user context
              updated_at: new Date().toISOString()
            }
          }
        })
      });

      if (!res.ok) {
        throw new Error(`GraphQL request failed: ${res.statusText}`);
      }

      const result = await res.json();

      if (result.errors) {
        throw new Error(result.errors[0]?.message || "GraphQL error");
      }

      if (result.data?.update_comms_emails_t_many?.returning?.[0]?.id) {
        alert("Mail updated successfully!");
      }
    } catch (err) {
      // console.error("Error updating mail:", err);
      alert("Failed to update mail: " + (err instanceof Error ? err.message : "Unknown error"));
    } finally {
      setMailUpdateSaving(false);
    }
  };

  // Submit internal update
  const submitUpdate = async () => {
    if (!updateText.trim()) {
      alert("Please enter an update message");
      return;
    }

    if (!selectedMailDetail) {
      alert("No mail selected");
      return;
    }

    try {
      setUpdateLoading(true);

      // Get current user (default to 1 if not available)
      const currentUserId = 1; // TODO: Replace with actual user context

      const updateObject = {
        mail_upt_id: generateUUID(),
        message_id: selectedMailDetail.message_id,
        conversation_id: selectedMailDetail.conversation_id,
        mail_id: selectedMailDetail.id,
        body_preview: updateText.replace(/<p>(.*?)<\/p>/g, '$1\n').trim(),
        body_html: updateText,
        created_by: currentUserId,
      };

      console.log("Task Update Objects:", updateObject);

      const res = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `
            mutation MyMutation($objects: [comms_email_repy_upts_t_insert_input!] = {}) {
              insert_comms_email_repy_upts_t(objects: $objects) {
                returning {
                  mail_id
                }
              }
            }
          `,
          variables: {
            objects: [updateObject]
          }
        })
      });

      if (!res.ok) {
        throw new Error(`GraphQL request failed: ${res.statusText}`);
      }

      const result = await res.json();

      if (result.errors) {
        throw new Error(result.errors[0]?.message || "GraphQL error");
      }

      if (result.data?.insert_comms_email_repy_upts_t?.returning?.[0]?.mail_id) {
        // Reload mail updates
        if (selectedMailDetail?.id) {
          await fetchMailUpdates(selectedMailDetail.id);
        }
        // Reset and close modal
        setUpdateText("");
        setShowUpdateModal(false);
        alert("Update added successfully!");
      } else {
        // Reload mail updates
        if (selectedMailDetail?.id) {
          await fetchMailUpdates(selectedMailDetail.id);
        }
        alert("Update added successfully!");
        setUpdateText("");
        setShowUpdateModal(false);
      }
    } catch (err) {
      // console.error("Error submitting update:", err);
      alert("Failed to submit update: " + (err instanceof Error ? err.message : "Unknown error"));
    } finally {
      setUpdateLoading(false);
    }
  };

  // Get Fin Year options
  const getFinYearOptions = () => {
    return [...Array(8)].map((_, i) => {
      const startYear = new Date().getFullYear() - i - 1;
      const endYearShort = (startYear + 1).toString().slice(-2);
      return {
        label: `${startYear}-${endYearShort}`,
        value: `${startYear}-${endYearShort}`
      };
    });
  };

  // Get Period options (last 12 months)
  const getPeriodOptions = () => {
    const periods: any[] = [];
    for (let i = 0; i < 12; i++) {
      const date = new Date();
      date.setMonth(date.getMonth() - i);
      const monthShort = date.toLocaleString('default', { month: 'short' });
      const year = date.getFullYear().toString().slice(-2);
      periods.push({
        label: `${monthShort}-${year}`,
        value: `${monthShort}-${year}`
      });
    }
    return periods;
  };

  // Get target date (3 days from now)
  const getTargetDate = () => {
    const date = new Date();
    date.setDate(date.getDate() + 3);
    return date.toLocaleDateString('en-US', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  };

  // Open Create Task modal with pre-filled data
  const openCreateTaskModal = () => {
    setTaskSubject(selectedMailDetail?.subject || "");
    setTaskDescription(selectedMailDetail?.body_preview || selectedMailDetail?.body_html?.replace(/<[^>]*>/g, '') || "");
    setTaskAssignedTo(editableAssignedTo);
    setTaskTargetDate(getTargetDate());
    setShowCreateTaskModal(true);
  };

  // Fetch clients based on group
  const fetchClientsForGroup = async (groupId: string) => {
    try {
      if (!groupId) {
        setTaskClients([]);
        setTaskClient("");
        return;
      }

      const res = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `
            query Client($group: Int) {
              party_client_t(where: {group_id: {_eq: $group}}) {
                client_id
                legal_name
              }
            }
          `,
          variables: {
            group: parseInt(groupId)
          }
        })
      });

      const result = await res.json();
      if (result.errors) {
        // console.error("Error fetching clients:", result.errors);
        setTaskClients([]);
      } else {
        setTaskClients(result.data?.party_client_t || []);
      }
    } catch (err) {
      // console.error("Error fetching clients:", err);
      setTaskClients([]);
    }
  };

  // Fetch parent tasks based on client
  const fetchParentTasksForClient = async (clientId: string) => {
    try {
      if (!clientId) {
        setTaskParentTasks([]);
        setTaskParentTask("");
        return;
      }

      const res = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `
            query MyQuery($client_id: Int) {
              task_task_t(where: {client_id: {_eq: $client_id}, lovTByStatusId: {addl_value1: {_eq: "Open"}}}) {
                task_id
                subject
                status_id
                assigned_to_id
              }
            }
          `,
          variables: {
            client_id: parseInt(clientId)
          }
        })
      });

      const result = await res.json();
      if (result.errors) {
        // console.error("Error fetching parent tasks:", result.errors);
        setTaskParentTasks([]);
      } else {
        setTaskParentTasks(result.data?.task_task_t || []);
      }
    } catch (err) {
      // console.error("Error fetching parent tasks:", err);
      setTaskParentTasks([]);
    }
  };

  // Fetch clients for task update modal
  const fetchClientsForUpdateModal = async (groupId: string) => {
    try {
      if (!groupId) {
        setUpdateTaskClients([]);
        setUpdateTaskClient("");
        setOpenTasks([]);
        setSelectedTask(null);
        return;
      }

      const res = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `
            query Client($group: Int) {
              party_client_t(where: {group_id: {_eq: $group}}) {
                client_id
                legal_name
              }
            }
          `,
          variables: {
            group: parseInt(groupId)
          }
        })
      });

      const result = await res.json();
      if (result.errors) {
        setUpdateTaskClients([]);
      } else {
        setUpdateTaskClients(result.data?.party_client_t || []);
      }
    } catch (err) {
      setUpdateTaskClients([]);
    }
  };

  // Fetch open tasks for selected client in update modal
  const fetchOpenTasksForClient = async (clientId: string) => {
    try {
      setOpenTasksLoading(true);
      if (!clientId) {
        setOpenTasks([]);
        setSelectedTask(null);
        return;
      }

      const res = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `
            query task_det($client_id: Int) {
              task_task_t(where: {client_id: {_eq: $client_id}, lovTByStatusId: {addl_value1: {_eq: "Open"}}}) {
                task_id
                subject
                status_id
                assigned_to_id
              }
            }
          `,
          variables: {
            client_id: parseInt(clientId)
          }
        })
      });

      const result = await res.json();
      if (result.errors) {
        setOpenTasks([]);
      } else {
        setOpenTasks(result.data?.task_task_t || []);
      }
    } catch (err) {
      setOpenTasks([]);
    } finally {
      setOpenTasksLoading(false);
    }
  };

  // Helper function to detect if service requires Fin Year
  const requiresFinYear = (serviceId: string): boolean => {
    if (!serviceId) return false;
    const selectedServiceObj = lovData["Services"]?.find((s: any) => s.value === parseInt(serviceId));
    if (!selectedServiceObj) return false;
    const serviceLabel = selectedServiceObj.label.toUpperCase();
    // Fin Year is mandatory for: IT Filing, Book Keeping, Tax Audit, GST Filing
    return serviceLabel.includes('IT FILING') || 
           serviceLabel.includes('BOOK KEEPING') || 
           serviceLabel.includes('TAX AUDIT') ||
           serviceLabel.includes('GST FILING') ||
           serviceLabel.includes('GST');
  };

  // Helper function to detect if service requires Period
  const requiresPeriod = (serviceId: string): boolean => {
    if (!serviceId) return false;
    const selectedServiceObj = lovData["Services"]?.find((s: any) => s.value === parseInt(serviceId));
    if (!selectedServiceObj) return false;
    const serviceLabel = selectedServiceObj.label.toUpperCase();
    // Period is mandatory for: GST Filing
    return serviceLabel.includes('GST FILING') || serviceLabel.includes('GST');
  };

  // Handle task selection in update modal
  const handleTaskSelection = async (taskId: number) => {
    const task = openTasks.find((t: any) => t.task_id === taskId);
    if (task) {
      setSelectedTask(task);
      setSelectedTaskDetail(task);
      setUpdateTaskSubject(selectedMailDetail?.subject || "");
      setUpdateTaskDescription(selectedMailDetail?.body_preview || selectedMailDetail?.body_html?.replace(/<[^>]*>/g, '') || "");
      setUpdateFollowupFlag(false);
      setUpdateFollowupDate("");
    }
  };

  // Submit task update
  const submitTaskUpdate = async () => {
    if (!selectedTask) {
      alert("Please select a task");
      return;
    }

    if (!updateTaskSubject.trim()) {
      alert("Please enter update subject");
      return;
    }

    try {
      setTaskUpdateLoading(true);
      const currentUserId = 1; // TODO: Replace with actual user context

      // Find "Task Updated" status from Task Status LOV
      const taskUpdatedStatus = lovData["Task Status"]?.find((status: any) => status.label === "Task Updated" || status.lov_name === "Task Updated");
      const taskUpdatedStatusId = taskUpdatedStatus?.value || taskUpdatedStatus?.lov_id || "";

      // Update task status to "Task Updated"
      const updateTaskRes = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `
            mutation UpdateTask($task_id: Int!, $status_id: Int, $subject: String, $description: String, $nxt_flw_up: date, $last_updated_by: Int, $last_updated_date: timestamptz) {
              update_task_task_t_by_pk(
                pk_columns: {task_id: $task_id}
                _set: {status_id: $status_id, subject: $subject, description: $description, nxt_flw_up: $nxt_flw_up, last_updated_by: $last_updated_by, last_updated_date: $last_updated_date}
              ) {
                task_id
              }
            }
          `,
          variables: {
            task_id: selectedTask.task_id,
            status_id: taskUpdatedStatusId ? parseInt(taskUpdatedStatusId) : undefined,
            subject: updateTaskSubject,
            description: updateTaskDescription,
            nxt_flw_up: updateFollowupFlag ? updateFollowupDate : null,
            last_updated_by: currentUserId,
            last_updated_date: new Date().toISOString()
          }
        })
      });

      const updateTaskResult = await updateTaskRes.json();

      if (updateTaskResult.errors) {
        alert("Failed to update task: " + updateTaskResult.errors[0].message);
        return;
      }

      // Find "Task Updated" status from Mail Status LOV
      const taskUpdatedMailStatus = lovData["Mail Status"]?.find((status: any) => status.label === "Task Updated");
      const taskUpdatedMailStatusId = taskUpdatedMailStatus?.value || "";

      // Update mail status to "Task Updated"
      if (selectedMailDetail && taskUpdatedMailStatusId) {
        const updateMailRes = await fetch("/api/graphql", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: `
              mutation UpdateMail($id: Int!, $status_id: Int!, $updated_by: Int, $updated_at: timestamptz) {
                update_comms_emails_t_by_pk(
                  pk_columns: {id: $id}
                  _set: {status_id: $status_id, updated_by: $updated_by, updated_at: $updated_at}
                ) {
                  id
                }
              }
            `,
            variables: {
              id: selectedMailDetail.id,
              status_id: parseInt(taskUpdatedMailStatusId),
              updated_by: currentUserId,
              updated_at: new Date().toISOString()
            }
          })
        });

        const updateMailResult = await updateMailRes.json();

        if (updateMailResult.errors) {
          console.error("Failed to update mail status:", updateMailResult.errors);
        }
      }

      // Always add mail update entry with task updated information (regardless of mail status update)
      if (selectedMailDetail) {
        const mailUpdateObject = {
          mail_upt_id: generateUUID(),
          message_id: selectedMailDetail.message_id,
          conversation_id: selectedMailDetail.conversation_id,
          mail_id: selectedMailDetail.id,
          body_preview: `Task Updated - Task ID: ${selectedTask.task_id}`,
          body_html: `<p><strong>Task Updated</strong></p><p>Task ID: ${selectedTask.task_id}</p>`,
          created_by: currentUserId,
        };

        const mailUpdateRes = await fetch("/api/graphql", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: `
              mutation InsertMailUpdate($objects: [comms_email_repy_upts_t_insert_input!] = {}) {
                insert_comms_email_repy_upts_t(objects: $objects) {
                  returning {
                    mail_id
                  }
                }
              }
            `,
            variables: {
              objects: [mailUpdateObject]
            }
          })
        });

        const mailUpdateResult = await mailUpdateRes.json();

        if (mailUpdateResult.errors) {
          console.error("Failed to add mail update entry:", mailUpdateResult.errors);
        } else {
          console.log("Mail update entry inserted successfully");
        }
      }

      // Insert task update record in task_task_update_t
      const taskUpdateRecordRes = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `
            mutation InsertTaskUpdate($objects: [task_task_update_t_insert_input!] = {}) {
              insert_task_task_update_t(objects: $objects) {
                returning {
                  task_update_id
                }
              }
            }
          `,
          variables: {
            objects: [
              {
                task_id: selectedTask.task_id,
                u_sub: updateTaskSubject,
                u_desc: updateTaskDescription,
                time_spent: 0,
                created_by: currentUserId
              }
            ]
          }
        })
      });

      const taskUpdateRecordResult = await taskUpdateRecordRes.json();

      if (taskUpdateRecordResult.errors) {
        console.error("Failed to insert task update record:", taskUpdateRecordResult.errors);
      }

      // Reload mail updates
      await fetchMailUpdates(selectedMailDetail.id);

      alert("Task updated successfully!");
      setShowTaskUpdateModal(false);
      // Reset form
      setUpdateTaskGroup("");
      setUpdateTaskClient("");
      setUpdateTaskClients([]);
      setOpenTasks([]);
      setSelectedTask(null);
      setSelectedTaskDetail(null);
      setUpdateTaskSubject("");
      setUpdateTaskDescription("");
      setUpdateFollowupFlag(false);
      setUpdateFollowupDate("");
    } catch (err) {
      alert("Failed to update task: " + (err instanceof Error ? err.message : "Unknown error"));
    } finally {
      setTaskUpdateLoading(false);
    }
  };

  // Submit Create Task
  const submitCreateTask = async () => {
    // All fields are mandatory
    if (!taskGroup || !taskClient || !taskService || !taskAssignedTo || !taskStatus || !taskSubject || !taskDescription) {
      alert("Please fill all required fields");
      return;
    }
    
    // Fin Year is mandatory for: IT Filing, Book Keeping, Tax Audit
    if (requiresFinYear(taskService) && !taskFinYear) {
      alert("Financial Year is mandatory for this service type");
      return;
    }
    
    // Period is mandatory for: GST Filing
    if (requiresPeriod(taskService) && !taskPeriod) {
      alert("Period is mandatory for GST Filing");
      return;
    }

    try {
      setTaskLoading(true);
      
      // Get current user (default to 1 if not available)
      const currentUserId = 1; // TODO: Replace with actual user context

      // Find "Task Created" status from Mail Status LOV
      const taskCreatedStatus = lovData["Mail Status"]?.find((status: any) => status.label === "Task Created");
      const taskCreatedStatusId = taskCreatedStatus?.value || "";

      const res = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `
            mutation InsertTask($objects: [task_task_t_insert_input!]!) {
              insert_task_task_t(objects: $objects) {
                returning {
                  task_id
                }
              }
            }
          `,
          variables: {
            objects: [
              {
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
                last_updated_by: currentUserId
              }
            ]
          }
        })
      });

      const result = await res.json();

      if (result.errors) {
        // console.error("Error creating task:", result.errors);
        alert("Failed to create task: " + result.errors[0]?.message);
      } else if (result.data?.insert_task_task_t?.returning?.[0]?.task_id) {
        const createdTaskId = result.data.insert_task_task_t.returning[0].task_id;
        
        // Update mail status to "Task Created" and add mail update entry
        if (taskCreatedStatusId && selectedMailDetail?.id) {
          try {
            // Update mail status
            const updateMailRes = await fetch("/api/graphql", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                query: `
                  mutation mail_t_upt($set: comms_emails_t_set_input, $in: [Int!]) {
                    update_comms_emails_t_many(updates: {where: {id: {_in: $in}}, _set: $set}) {
                      returning {
                        id
                      }
                    }
                  }
                `,
                variables: {
                  in: [selectedMailDetail.id],
                  set: {
                    status_id: taskCreatedStatusId,
                    updated_by: currentUserId,
                    updated_at: new Date().toISOString()
                  }
                }
              })
            });

            const updateMailResult = await updateMailRes.json();
            
            if (!updateMailResult.errors) {
              // Add mail update entry with task created information
              const updateObject = {
                mail_upt_id: generateUUID(),
                message_id: selectedMailDetail.message_id,
                conversation_id: selectedMailDetail.conversation_id,
                mail_id: selectedMailDetail.id,
                body_preview: `Task Created - Task ID: ${createdTaskId}`,
                body_html: `<p><strong>Task Created</strong></p><p>Task ID: ${createdTaskId}</p>`,
                created_by: currentUserId,
              };

              await fetch("/api/graphql", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  query: `
                    mutation InsertUpdate($objects: [comms_email_repy_upts_t_insert_input!]!) {
                      insert_comms_email_repy_upts_t(objects: $objects) {
                        returning {
                          mail_upt_id
                        }
                      }
                    }
                  `,
                  variables: {
                    objects: [updateObject]
                  }
                })
              });

              // Update local state
              setSelectedMailDetail((prev: any) => ({
                ...prev,
                status_id: taskCreatedStatusId
              }));
              setEditableStatus(taskCreatedStatusId);
              setIsTaskCreated(true);
              
              // Refresh mail updates
              if (selectedMailDetail?.id) {
                fetchMailUpdates(selectedMailDetail.id);
              }
            }
          } catch (err) {
            // console.error("Error updating mail:", err);
          }
        }
        alert("Task created successfully!");
        setShowCreateTaskModal(false);
        resetTaskForm();
      } else {
        alert("Task created successfully!");
        setShowCreateTaskModal(false);
        resetTaskForm();
      }
    } catch (err) {
      // console.error("Error submitting task:", err);
      alert("Failed to create task");
    } finally {
      setTaskLoading(false);
    }
  };

  // Reset Task Form
  const resetTaskForm = () => {
    setTaskGroup("");
    setTaskClient("");
    setTaskClients([]);
    setTaskTargetDate(getTargetDate());
    setTaskService("");
    setTaskAssignedTo(editableAssignedTo);
    setTaskStatus("");
    setTaskFinYear("");
    setTaskPeriod("");
    setTaskSubTask(false);
    setTaskParentTask("");
    setTaskParentTasks([]);
    setTaskSubject(selectedMailDetail?.subject || "");
    setTaskDescription(selectedMailDetail?.body_preview || "");
  };

  const fetchLogos = async () => {
    try {
      const res = await fetch(`/api/files/list?bucket=common`);
      const data = await res.json();

      if (data.success) {
        const ksv = data.files.find((f: any) =>
          f.fileName.toLowerCase().includes("ksv")
        );
        const ca = data.files.find((f: any) =>
          f.fileName.toLowerCase().includes("ca")
        );

        if (ksv) setKsvLogo(ksv.url);
        if (ca) setCaLogo(ca.url);
      }
    } catch (err) {
      // console.error("Logo fetch failed", err);
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-emerald-100">

      {/* ================= HEADER ================= */}
      <header className="bg-emerald-100 shadow-sm">
        <div className="w-full px-6 py-4 flex justify-between items-center">
          {ksvLogo ? (
            <img src={ksvLogo} className="h-14 object-contain" />
          ) : (
            <div className="h-14 w-32 bg-emerald-200 animate-pulse rounded" />
          )}

          {caLogo ? (
            <img src={caLogo} className="h-12 object-contain" />
          ) : (
            <div className="h-12 w-24 bg-emerald-200 animate-pulse rounded" />
          )}
        </div>
      </header>

      {/* ================= MAIN ================= */}
      <main className="flex-1 p-8 bg-emerald-100">
        <div className="w-full h-full bg-emerald-50 rounded-3xl p-10 shadow-md">

          <h2 className="text-2xl font-semibold text-indigo-900 mb-10 text-center">
            Mails Management
          </h2>

          {/* ================= LIST VIEW ================= */}
          {!isDetailViewOpen ? (
            <>
              {/* ================= VIEW MODE SELECTION ================= */}
              <div className="mb-4 flex gap-3 items-center">
                <button
                  onClick={() => setViewMode("my-mails")}
                  className={`px-6 py-2 rounded-lg font-medium transition ${
                    viewMode === "my-mails"
                      ? "bg-indigo-900 text-white"
                      : "bg-gray-100 text-indigo-900 hover:bg-gray-200"
                  }`}
                >
                  My Mails
                </button>

                <button
                  onClick={() => setViewMode("team-mails")}
                  className={`px-6 py-2 rounded-lg font-medium transition ${
                    viewMode === "team-mails"
                      ? "bg-indigo-900 text-white"
                      : "bg-gray-100 text-indigo-900 hover:bg-gray-200"
                  }`}
                >
                  Team Mails
                </button>

                <button
                  onClick={() => setViewMode("unread-mails")}
                  className={`px-6 py-2 rounded-lg font-medium transition ${
                    viewMode === "unread-mails"
                      ? "bg-indigo-900 text-white"
                      : "bg-gray-100 text-indigo-900 hover:bg-gray-200"
                  }`}
                >
                  Unread Mails
                </button>

                <button
                  onClick={() => setViewMode("advanced-search")}
                  className={`px-6 py-2 rounded-lg font-medium transition ${
                    viewMode === "advanced-search"
                      ? "bg-indigo-900 text-white"
                      : "bg-gray-100 text-indigo-900 hover:bg-gray-200"
                  }`}
                >
                  Advanced Search
                </button>
              </div>

              {/* ================= FILTERS ================= */}
              {(viewMode === "my-mails" || viewMode === "team-mails" || viewMode === "advanced-search") && (
              <div className="mb-8 flex gap-4">
            {/* STATUS MULTI-SELECT */}
            <div className="relative w-64" ref={statusDropdownRef}>
              <button
                onClick={() => setStatusDropdownOpen(!statusDropdownOpen)}
                className="w-full px-6 py-2 rounded-lg font-medium transition bg-transparent border-2 border-indigo-900 text-indigo-900 hover:bg-indigo-50 flex items-center gap-2"
              >
                Status {selectedStatus.length > 0 && `(${selectedStatus.length})`}
                <svg
                  className={`w-4 h-4 transition-transform ml-auto ${
                    statusDropdownOpen ? "rotate-180" : ""
                  }`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                </svg>
              </button>

              {statusDropdownOpen && (
                <div className="absolute left-0 mt-2 w-64 bg-white border-2 border-indigo-900 rounded-lg shadow-lg z-10">
                  <div className="p-4 space-y-2 max-h-64 overflow-y-auto">
                    {distinctStatuses.length === 0 ? (
                      <p className="text-gray-500 text-sm">No status values available</p>
                    ) : (
                      <>
                        {/* Select All Option */}
                        <label className="flex items-center cursor-pointer hover:bg-gray-50 p-2 rounded font-semibold border-b border-gray-200 pb-3">
                          <input
                            type="checkbox"
                            checked={selectedStatus.length === distinctStatuses.length && distinctStatuses.length > 0}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedStatus(distinctStatuses);
                              } else {
                                setSelectedStatus([]);
                                setSelectedSubStatus([]);
                              }
                            }}
                            className="w-4 h-4 text-indigo-900 cursor-pointer"
                          />
                          <span className="ml-2 text-indigo-900 text-sm">Select All</span>
                        </label>

                        {/* Individual Status Options */}
                        {distinctStatuses.map((status) => (
                          <label key={status} className="flex items-center cursor-pointer hover:bg-gray-50 p-2 rounded">
                            <input
                              type="checkbox"
                              checked={selectedStatus.includes(status)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedStatus([...selectedStatus, status]);
                                } else {
                                  setSelectedStatus(selectedStatus.filter((s) => s !== status));
                                  setSelectedSubStatus([]);
                                }
                              }}
                              className="w-4 h-4 text-indigo-900 cursor-pointer"
                            />
                            <span className="ml-2 text-indigo-900 text-sm">{status}</span>
                          </label>
                        ))}
                      </>
                    )}
                  </div>
                  {selectedStatus.length > 0 && (
                    <div className="border-t border-gray-200 p-3 flex gap-2 justify-end">
                      <button
                        onClick={() => {
                          setSelectedStatus([]);
                          setSelectedSubStatus([]);
                        }}
                        className="px-3 py-1 text-sm rounded bg-gray-100 text-indigo-900 hover:bg-gray-200"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ================= SUB STATUS MULTI-SELECT ================= */}
            <div className="relative w-64" ref={subStatusDropdownRef}>
              <button
                onClick={() => setSubStatusDropdownOpen(!subStatusDropdownOpen)}
                disabled={selectedStatus.length === 0}
                className={`w-full px-6 py-2 rounded-lg font-medium transition flex items-center gap-2 ${
                  selectedStatus.length === 0
                    ? "bg-transparent text-gray-500 cursor-not-allowed border-2 border-gray-300"
                    : "bg-transparent border-2 border-indigo-900 text-indigo-900 hover:bg-indigo-50"
                }`}
              >
                Sub Status {selectedSubStatus.length > 0 && `(${selectedSubStatus.length})`}
                <svg
                  className={`w-4 h-4 transition-transform ml-auto ${
                    subStatusDropdownOpen ? "rotate-180" : ""
                  }`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                </svg>
              </button>

              {subStatusDropdownOpen && selectedStatus.length > 0 && (
                <div className="absolute left-0 mt-2 w-64 bg-white border-2 border-indigo-900 rounded-lg shadow-lg z-10">
                  <div className="p-4 space-y-2 max-h-64 overflow-y-auto">
                    {filteredMailStatuses.length === 0 ? (
                      <p className="text-gray-500 text-sm">No sub status values available</p>
                    ) : (
                      <>
                        {/* Select All Option */}
                        <label className="flex items-center cursor-pointer hover:bg-gray-50 p-2 rounded font-semibold border-b border-gray-200 pb-3">
                          <input
                            type="checkbox"
                            checked={selectedSubStatus.length === filteredMailStatuses.length && filteredMailStatuses.length > 0}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedSubStatus(filteredMailStatuses.map((item: any) => ({
                                  label: item.label,
                                  value: item.value,
                                })));
                              } else {
                                setSelectedSubStatus([]);
                              }
                            }}
                            className="w-4 h-4 text-indigo-900 cursor-pointer"
                          />
                          <span className="ml-2 text-indigo-900 text-sm">Select All</span>
                        </label>

                        {/* Individual Sub Status Options */}
                        {filteredMailStatuses.map((item: any) => (
                          <label key={item.value} className="flex items-center cursor-pointer hover:bg-gray-50 p-2 rounded">
                            <input
                              type="checkbox"
                              checked={selectedSubStatus.some((s: any) => s.value === item.value)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedSubStatus([
                                    ...selectedSubStatus,
                                    { label: item.label, value: item.value },
                                  ]);
                                } else {
                                  setSelectedSubStatus(selectedSubStatus.filter((s: any) => s.value !== item.value));
                                }
                              }}
                              className="w-4 h-4 text-indigo-900 cursor-pointer"
                            />
                            <span className="ml-2 text-indigo-900 text-sm">{item.label}</span>
                          </label>
                        ))}
                      </>
                    )}
                  </div>
                  {selectedSubStatus.length > 0 && (
                    <div className="border-t border-gray-200 p-3 flex gap-2 justify-end">
                      <button
                        onClick={() => setSelectedSubStatus([])}
                        className="px-3 py-1 text-sm rounded bg-gray-100 text-indigo-900 hover:bg-gray-200"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ================= ASSIGNED TO MULTI-SELECT ================= */}
            <div className="relative w-72" ref={assignedToDropdownRef}>
              <button
                onClick={() => setAssignedToDropdownOpen(!assignedToDropdownOpen)}
                disabled={assignedToLoading}
                className={`w-full px-6 py-2 rounded-lg font-medium transition flex items-center gap-2 ${
                  assignedToLoading
                    ? "bg-transparent text-gray-500 cursor-not-allowed border-2 border-gray-300"
                    : "bg-transparent border-2 border-indigo-900 text-indigo-900 hover:bg-indigo-50"
                }`}
              >
                Assigned To {selectedAssignedTo.length > 0 && `(${selectedAssignedTo.length})`}
                <svg
                  className={`w-4 h-4 transition-transform ml-auto ${
                    assignedToDropdownOpen ? "rotate-180" : ""
                  }`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                </svg>
              </button>

              {assignedToDropdownOpen && !assignedToLoading && (
                <div className="absolute left-0 mt-2 w-80 bg-white border-2 border-indigo-900 rounded-lg shadow-lg z-10">
                  <div className="p-4 space-y-2 max-h-64 overflow-y-auto">
                    {assignedToData.length === 0 ? (
                      <p className="text-gray-500 text-sm">No employees available</p>
                    ) : (
                      <>
                        {/* Select All Option */}
                        <label className="flex items-center cursor-pointer hover:bg-gray-50 p-2 rounded font-semibold border-b border-gray-200 pb-3">
                          <input
                            type="checkbox"
                            checked={selectedAssignedTo.length === assignedToData.length && assignedToData.length > 0}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedAssignedTo(assignedToData.map((emp: any) => ({
                                  employee_id: emp.employee_id,
                                  full_name: `${emp.first_name} ${emp.last_name}`,
                                })));
                              } else {
                                setSelectedAssignedTo([]);
                              }
                            }}
                            className="w-4 h-4 text-indigo-900 cursor-pointer"
                          />
                          <span className="ml-2 text-indigo-900 text-sm">Select All</span>
                        </label>

                        {/* Individual Employee Options */}
                        {assignedToData.map((employee: any) => (
                          <label key={employee.employee_id} className="flex items-center cursor-pointer hover:bg-gray-50 p-2 rounded">
                            <input
                              type="checkbox"
                              checked={selectedAssignedTo.some((emp: any) => emp.employee_id === employee.employee_id)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedAssignedTo([
                                    ...selectedAssignedTo,
                                    {
                                      employee_id: employee.employee_id,
                                      full_name: `${employee.first_name} ${employee.last_name}`,
                                    },
                                  ]);
                                } else {
                                  setSelectedAssignedTo(selectedAssignedTo.filter((emp: any) => emp.employee_id !== employee.employee_id));
                                }
                              }}
                              className="w-4 h-4 text-indigo-900 cursor-pointer"
                            />
                            <span className="ml-2 text-indigo-900 text-sm">
                              {employee.first_name} {employee.last_name}
                            </span>
                          </label>
                        ))}
                      </>
                    )}
                  </div>
                  {selectedAssignedTo.length > 0 && (
                    <div className="border-t border-gray-200 p-3 flex gap-2 justify-end">
                      <button
                        onClick={() => setSelectedAssignedTo([])}
                        className="px-3 py-1 text-sm rounded bg-gray-100 text-indigo-900 hover:bg-gray-200"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          )}

          {/* ================= MAILS TABLE ================= */}
          {mailsLoading && (
            <div className="flex items-center justify-center py-12">
              <div className="text-center">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-900 mx-auto mb-4"></div>
                <p className="text-indigo-900 font-semibold">Loading mails...</p>
              </div>
            </div>
          )}

          {mailsError && (
            <div className="bg-red-50 border-2 border-red-500 rounded-2xl p-6">
              <h3 className="text-red-900 font-bold text-lg mb-3">❌ Error Loading Mails</h3>
              <p className="text-red-700">{mailsError}</p>
            </div>
          )}

          {!mailsLoading && !mailsError && (
            <div>
              <div className="flex items-center justify-between mb-4 gap-4">
                <h3 className="text-lg font-semibold text-indigo-900">
                  Mails {mailsData.length > 0 && `(${filteredMails.length}/${mailsData.length})`}
                </h3>
                <div className="flex gap-4 flex-1 max-w-2xl">
                  <div className="flex-1 relative">
                    <input
                      type="text"
                      placeholder="Search by From, To, Subject, Assigned To, Status..."
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                      className="w-full px-4 py-2 pr-10 border-2 border-indigo-900 rounded-lg text-indigo-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-white"
                    />
                    {searchText && (
                      <button
                        onClick={() => setSearchText("")}
                        className="absolute right-3 top-1/2 transform -translate-y-1/2 text-indigo-900 hover:text-indigo-700 transition text-lg font-bold"
                        title="Clear search"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  <label className="flex items-center gap-2 px-4 py-2 border-2 border-indigo-900 rounded-lg cursor-pointer bg-white hover:bg-indigo-50 transition">
                    <input
                      type="checkbox"
                      checked={hasAttachmentsOnly}
                      onChange={(e) => setHasAttachmentsOnly(e.target.checked)}
                      className="w-5 h-5 rounded accent-indigo-900"
                    />
                    <span className="text-indigo-900 font-medium whitespace-nowrap">Has Attachments</span>
                  </label>
                </div>
              </div>
              {filteredMails.length === 0 ? (
                <div className="text-center py-12 bg-white rounded-lg border-2 border-gray-200">
                  <p className="text-gray-500 text-lg">No mails found</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="bg-indigo-900 text-white">
                        <th className="px-6 py-3 text-left font-semibold border border-indigo-800 whitespace-nowrap">From</th>
                        <th className="px-6 py-3 text-left font-semibold border border-indigo-800 whitespace-nowrap">To</th>
                        <th className="px-6 py-3 text-left font-semibold border border-indigo-800 whitespace-nowrap">Subject</th>
                        <th className="px-6 py-3 text-left font-semibold border border-indigo-800 whitespace-nowrap">Received At</th>
                        <th className="px-6 py-3 text-left font-semibold border border-indigo-800 whitespace-nowrap">Assigned To</th>
                        <th className="px-6 py-3 text-left font-semibold border border-indigo-800 whitespace-nowrap">Status</th>
                        <th className="px-6 py-3 text-center font-semibold border border-indigo-800 whitespace-nowrap">Attachments</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredMails.map((mail: any, index: number) => (
                        <tr 
                          key={mail.id} 
                          onClick={() => fetchMailDetail(mail.id)}
                          className={`${index % 2 === 0 ? "bg-white" : "bg-gray-50"} border-b border-gray-200 hover:bg-indigo-50 cursor-pointer`}
                        >
                          <td className="px-6 py-4 text-indigo-900 truncate max-w-xs border border-gray-200 text-sm">{mail.sender}</td>
                          <td className="px-6 py-4 text-indigo-900 truncate max-w-xs border border-gray-200 text-sm">{mail.recipients}</td>
                          <td className="px-6 py-4 text-indigo-900 truncate max-w-lg border border-gray-200 text-sm">{mail.subject}</td>
                          <td className="px-6 py-4 text-indigo-900 text-sm border border-gray-200 whitespace-nowrap">
                            {new Date(mail.received_at).toLocaleDateString('en-US', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                              hour12: true
                            })}
                          </td>
                          <td className="px-6 py-4 text-indigo-900 text-sm border border-gray-200 whitespace-nowrap">
                            {getEmployeeName(mail.assigned_to)}
                          </td>
                          <td className="px-6 py-4 text-indigo-900 text-sm border border-gray-200 whitespace-nowrap">
                            {getStatusLabel(mail.status_id)}
                          </td>
                          <td className="px-6 py-4 text-center border border-gray-200 whitespace-nowrap">
                            {mail.has_attachments ? (
                              <span className="inline-block px-3 py-1 bg-green-100 text-green-700 rounded-full text-sm font-medium">✓ Yes</span>
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
            </>
          ) : (
            /* ================= DETAIL VIEW (SPLIT SCREEN) ================= */
            <div>
              {/* Header with View Mail List Button */}
              <div className="flex justify-end gap-3 mb-4">
                {selectedMailDetail && getStatusLabel(selectedMailDetail.status_id) !== "Task Created" && getStatusLabel(selectedMailDetail.status_id) !== "Task Updated" && (
                  <>
                    <button
                      onClick={openCreateTaskModal}
                      className="px-6 py-2 rounded-lg font-medium transition bg-blue-600 text-white hover:bg-blue-700"
                    >
                      ✓ Create Task
                    </button>
                    <button
                      onClick={() => setShowTaskUpdateModal(true)}
                      className="px-6 py-2 rounded-lg font-medium transition bg-purple-600 text-white hover:bg-purple-700"
                    >
                      📋 Task Update
                    </button>
                  </>
                )}
                <button
                  onClick={() => setShowUpdateModal(true)}
                  className="px-6 py-2 rounded-lg font-medium transition bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  📝 Internal Update
                </button>
                <button
                  onClick={() => {
                    setIsDetailViewOpen(false);
                    setSelectedMailDetail(null);
                    setMailDetailError(null);
                  }}
                  className="px-6 py-2 rounded-lg font-medium transition bg-indigo-900 text-white hover:bg-indigo-800"
                >
                  ← View Mail List
                </button>
              </div>

              {/* Split Screen Layout */}
              <div className="grid grid-cols-2 gap-6">
                {/* Left Side: Mail Detail */}
                <div className="bg-transparent rounded-lg shadow-md p-8 border-2 border-gray-200">
                  <h2 className="text-2xl font-bold text-indigo-900 mb-6">Mail Details</h2>

                  {mailDetailLoading && (
                    <div className="flex items-center justify-center py-12">
                      <div className="text-center">
                        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-900 mx-auto mb-4"></div>
                        <p className="text-indigo-900 font-semibold">Loading mail details...</p>
                      </div>
                    </div>
                  )}

                  {mailDetailError && (
                    <div className="bg-red-50 border-2 border-red-500 rounded-lg p-4">
                      <h3 className="text-red-900 font-bold mb-2">❌ Error Loading Mail</h3>
                      <p className="text-red-700">{mailDetailError}</p>
                    </div>
                  )}

                  {!mailDetailLoading && !mailDetailError && selectedMailDetail && (
                    <div className="space-y-4">
                      {/* From and To in same line */}
                      <div className="grid grid-cols-2 gap-3">
                        <div className="border-b border-gray-200 pb-3">
                          <label className="block text-xs font-semibold text-gray-600 mb-1 uppercase tracking-wide">From</label>
                          <p className="text-indigo-900 text-sm break-words">{selectedMailDetail.sender || "—"}</p>
                        </div>
                        <div className="border-b border-gray-200 pb-3">
                          <label className="block text-xs font-semibold text-gray-600 mb-1 uppercase tracking-wide">To</label>
                          <p className="text-indigo-900 text-sm break-words">{selectedMailDetail.recipients || "—"}</p>
                        </div>
                      </div>

                      {/* Subject */}
                      <div className="border-b border-gray-200 pb-3">
                        <label className="block text-xs font-semibold text-gray-600 mb-1 uppercase tracking-wide">Subject</label>
                        <p className="text-indigo-900 text-sm break-words font-semibold">{selectedMailDetail.subject || "—"}</p>
                      </div>

                      {/* Received At and Spam in same line */}
                      <div className="grid grid-cols-2 gap-3">
                        <div className="border-b border-gray-200 pb-3">
                          <label className="block text-xs font-semibold text-gray-600 mb-1 uppercase tracking-wide">Received At</label>
                          <p className="text-indigo-900 text-sm">
                            {selectedMailDetail.received_at
                              ? new Date(selectedMailDetail.received_at).toLocaleDateString('en-US', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  hour12: true
                                })
                              : "—"}
                          </p>
                        </div>
                        <div className="border-b border-gray-200 pb-3">
                          <label className="flex items-center text-xs font-semibold text-gray-600 mb-2 uppercase tracking-wide cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editableJunk}
                              onChange={(e) => setEditableJunk(e.target.checked)}
                              className="w-4 h-4 mr-2 cursor-pointer"
                            />
                            Spam Mail
                          </label>
                          <p className="text-indigo-900 text-sm">
                            {editableJunk ? (
                              <span className="inline-block px-2 py-1 bg-red-100 text-red-700 rounded text-xs font-medium">⚠️ Yes (Spam)</span>
                            ) : (
                              <span className="inline-block px-2 py-1 bg-green-100 text-green-700 rounded text-xs font-medium">✓ No</span>
                            )}
                          </p>
                        </div>
                      </div>

                      {/* Assigned To and Status in same line */}
                      <div className="grid grid-cols-2 gap-3">
                        <div className="border-b border-gray-200 pb-3">
                          <label className="block text-xs font-semibold text-gray-600 mb-1 uppercase tracking-wide">Assigned To</label>
                          <select
                            value={editableAssignedTo}
                            onChange={(e) => setEditableAssignedTo(e.target.value)}
                            className="w-full px-3 py-2 border-2 border-indigo-900 rounded-lg text-indigo-900 bg-transparent text-sm focus:outline-none focus:ring-2 focus:ring-indigo-900"
                          >
                            <option value="">Select Employee</option>
                            {assignedToData.map((emp: any) => (
                              <option key={emp.employee_id} value={emp.employee_id}>
                                {emp.first_name} {emp.last_name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="border-b border-gray-200 pb-3">
                          <label className="block text-xs font-semibold text-gray-600 mb-1 uppercase tracking-wide">Status</label>
                          <select
                            value={editableStatus}
                            onChange={(e) => setEditableStatus(e.target.value)}
                            disabled={isTaskCreated}
                            className="w-full px-3 py-2 border-2 border-indigo-900 rounded-lg text-indigo-900 bg-transparent text-sm focus:outline-none focus:ring-2 focus:ring-indigo-900 disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <option value="">Select Status</option>
                            {lovData["Mail Status"] && lovData["Mail Status"].map((status: any) => (
                              <option key={status.value} value={status.value}>
                                {status.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Mail Body */}
                      <div className="pt-4">
                        <label className="block text-xs font-semibold text-gray-600 mb-2 uppercase tracking-wide">Mail Body</label>
                        <div className="border-2 border-gray-300 rounded-lg p-3 bg-transparent max-h-64 overflow-y-auto">
                          {selectedMailDetail.body_html ? (
                            <div 
                              className="text-indigo-900 text-xs prose prose-sm max-w-none"
                              dangerouslySetInnerHTML={{ __html: selectedMailDetail.body_html }}
                            />
                          ) : selectedMailDetail.body_preview ? (
                            <p className="text-indigo-900 text-xs whitespace-pre-wrap">{selectedMailDetail.body_preview}</p>
                          ) : (
                            <p className="text-gray-500 text-xs">No mail body available</p>
                          )}
                        </div>
                      </div>

                      {/* Save Button */}
                      <div className="pt-6 flex gap-3 justify-between">
                        <div className="flex-1"></div>
                        <button
                          onClick={submitMailUpdate}
                          disabled={mailUpdateSaving}
                          className="px-6 py-2 rounded-lg font-medium transition bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                        >
                          {mailUpdateSaving ? (
                            <>
                              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                              Saving...
                            </>
                          ) : (
                            "✓ Save Changes"
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Right Side: Updates */}
                <div className="bg-transparent rounded-lg shadow-md p-8 border-2 border-gray-200">
                  <h2 className="text-2xl font-bold text-indigo-900 mb-6">Mail Updates</h2>
                  
                  {mailUpdatesLoading && (
                    <div className="flex items-center justify-center py-12">
                      <div className="text-center">
                        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-indigo-900 mx-auto mb-3"></div>
                        <p className="text-indigo-900 font-semibold text-sm">Loading updates...</p>
                      </div>
                    </div>
                  )}
                  
                  {mailUpdatesError && (
                    <div className="bg-red-50 border-2 border-red-500 rounded-lg p-4">
                      <h3 className="text-red-900 font-bold text-sm mb-2">❌ Error Loading Updates</h3>
                      <p className="text-red-700 text-xs">{mailUpdatesError}</p>
                    </div>
                  )}
                  
                  {!mailUpdatesLoading && !mailUpdatesError && mailUpdates.length === 0 && (
                    <div className="text-center py-12 text-gray-400">
                      <p className="text-lg">No updates yet</p>
                    </div>
                  )}
                  
                  {!mailUpdatesLoading && !mailUpdatesError && mailUpdates.length > 0 && (
                    <div className="space-y-4 max-h-96 overflow-y-auto">
                      {mailUpdates.map((update: any) => (
                        <div key={update.mail_upt_id} className="border-b border-gray-300 pb-4">
                          <div className="text-xs text-gray-500 mb-2">{formatUpdateDate(update.creation_date)}</div>
                          <div className="border-2 border-gray-300 rounded-lg p-3 bg-gray-50 text-sm text-indigo-900 max-h-32 overflow-y-auto">
                            <div dangerouslySetInnerHTML={{ __html: update.body_html }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ================= INTERNAL UPDATE MODAL ================= */}
          {showUpdateModal && (
              <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
                <div className="bg-emerald-50 rounded-3xl shadow-2xl max-w-md w-full border-2 border-gray-200">
                  {/* Modal Header */}
                  <div className="bg-emerald-50 px-8 py-6 flex justify-between items-center border-b-2 border-gray-200" style={{ borderTopLeftRadius: 'calc(1.5rem - 2px)', borderTopRightRadius: 'calc(1.5rem - 2px)' }}>
                    <h2 className="text-xl font-bold text-indigo-900">Add Internal Update</h2>
                    <button
                      onClick={() => {
                        setShowUpdateModal(false);
                        setUpdateText("");
                      }}
                      className="text-indigo-900 hover:bg-gray-300 p-1 rounded transition"
                    >
                      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>

                  {/* Modal Body */}
                  <div className="p-8">
                    <div className="mb-4">
                      <label className="block text-sm font-bold text-indigo-900 mb-2">Update Details</label>
                      <textarea
                        value={updateText}
                        onChange={(e) => setUpdateText(e.target.value)}
                        placeholder="Enter your update details here..."
                        rows={6}
                        className="w-full px-4 py-3 border-2 border-indigo-900 rounded-lg text-indigo-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-transparent resize-none"
                      />
                    </div>

                    {/* Modal Footer with Buttons */}
                    <div className="flex gap-3 justify-end">
                      <button
                        onClick={() => {
                          setUpdateText("");
                          setShowUpdateModal(false);
                        }}
                        className="px-6 py-2 rounded-lg font-medium transition bg-gray-300 text-indigo-900 hover:bg-gray-400"
                      >
                        Reset
                      </button>
                      <button
                        onClick={submitUpdate}
                        disabled={updateLoading}
                        className="px-6 py-2 rounded-lg font-medium transition bg-indigo-900 text-white hover:bg-indigo-800 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {updateLoading ? "Submitting..." : "Submit"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

          {/* ================= CREATE TASK MODAL ================= */}
          {showCreateTaskModal && (
              <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
                <div className="bg-emerald-50 rounded-3xl shadow-2xl max-w-6xl w-full border-2 border-gray-200 max-h-[90vh] overflow-y-auto">
                  {/* Modal Header */}
                  <div className="bg-emerald-50 px-6 py-4 flex justify-between items-center border-b-2 border-gray-200 sticky top-0" style={{ borderTopLeftRadius: 'calc(1.5rem - 2px)', borderTopRightRadius: 'calc(1.5rem - 2px)' }}>
                    <h2 className="text-lg font-bold text-indigo-900">Create Task</h2>
                    <button
                      onClick={() => {
                        setShowCreateTaskModal(false);
                        resetTaskForm();
                      }}
                      className="text-indigo-900 hover:bg-gray-300 p-1 rounded transition"
                    >
                      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>

                  {/* Modal Body */}
                  <div className="p-5">
                    <div className="grid grid-cols-4 gap-3">
                      {/* Group */}
                      <div>
                        <label className="block text-sm font-bold text-indigo-900 mb-1">Group <span className="text-red-600">*</span></label>
                        <select
                          value={taskGroup}
                          onChange={(e) => {
                            setTaskGroup(e.target.value);
                            setTaskClient("");
                            setTaskClients([]);
                            if (e.target.value) {
                              fetchClientsForGroup(e.target.value);
                            }
                          }}
                          className="w-full px-2 py-1.5 text-sm border-2 border-indigo-900 rounded-lg text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-transparent"
                        >
                          <option value="">Select Group</option>
                          {lovData["Group"]?.map((group) => (
                            <option key={group.value} value={group.value}>
                              {group.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Client */}
                      <div>
                        <label className="block text-sm font-bold text-indigo-900 mb-1">Client <span className="text-red-600">*</span></label>
                        <select
                          value={taskClient}
                          onChange={(e) => {
                            setTaskClient(e.target.value);
                            setTaskParentTask("");
                            setTaskParentTasks([]);
                            if (e.target.value) {
                              fetchParentTasksForClient(e.target.value);
                            }
                          }}
                          disabled={!taskGroup}
                          className="w-full px-3 py-2 border-2 border-indigo-900 rounded-lg text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-transparent disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <option value="">Select Client</option>
                          {taskClients.map((client) => (
                            <option key={client.client_id} value={client.client_id}>
                              {client.legal_name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Target Date */}
                      <div>
                        <label className="block text-sm font-bold text-indigo-900 mb-1">Target Date</label>
                        <input
                          type="text"
                          value={taskTargetDate}
                          readOnly
                          className="w-full px-2 py-1.5 text-sm border-2 border-indigo-900 rounded-lg text-indigo-900 bg-transparent focus:outline-none"
                        />
                      </div>

                      {/* Service */}
                      <div>
                        <label className="block text-sm font-bold text-indigo-900 mb-1">Service <span className="text-red-600">*</span></label>
                        <select
                          value={taskService}
                          onChange={(e) => setTaskService(e.target.value)}
                          className="w-full px-2 py-1.5 text-sm border-2 border-indigo-900 rounded-lg text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-transparent"
                        >
                          <option value="">Select Service</option>
                          {lovData["Services"]?.map((service) => (
                            <option key={service.value} value={service.value}>
                              {service.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Assigned To */}
                      <div>
                        <label className="block text-sm font-bold text-indigo-900 mb-1">Assigned To <span className="text-red-600">*</span></label>
                        <select
                          value={taskAssignedTo}
                          onChange={(e) => setTaskAssignedTo(e.target.value)}
                          className="w-full px-2 py-1.5 text-sm border-2 border-indigo-900 rounded-lg text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-transparent"
                        >
                          <option value="">Select Employee</option>
                          {assignedToData?.map((emp) => (
                            <option key={emp.employee_id} value={emp.employee_id}>
                              {emp.first_name} {emp.last_name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Status */}
                      <div>
                        <label className="block text-sm font-bold text-indigo-900 mb-1">Status <span className="text-red-600">*</span></label>
                        <select
                          value={taskStatus}
                          onChange={(e) => setTaskStatus(e.target.value)}
                          className="w-full px-2 py-1.5 text-sm border-2 border-indigo-900 rounded-lg text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-transparent"
                        >
                          <option value="">Select Status</option>
                          {lovData["Task Status"]?.map((status) => (
                            <option key={status.value} value={status.value}>
                              {status.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Fin Year */}
                      <div>
                        <label className="block text-sm font-bold text-indigo-900 mb-1">Fin Year {requiresFinYear(taskService) && <span className="text-red-600">*</span>}</label>
                        <select
                          value={taskFinYear}
                          onChange={(e) => setTaskFinYear(e.target.value)}
                          className="w-full px-2 py-1.5 text-sm border-2 border-indigo-900 rounded-lg text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-transparent"
                        >
                          <option value="">Select Fin Year</option>
                          {getFinYearOptions().map((year) => (
                            <option key={year.value} value={year.value}>
                              {year.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Period */}
                      <div>
                        <label className="block text-sm font-bold text-indigo-900 mb-1">Period {requiresPeriod(taskService) && <span className="text-red-600">*</span>}</label>
                        <select
                          value={taskPeriod}
                          onChange={(e) => setTaskPeriod(e.target.value)}
                          className="w-full px-2 py-1.5 text-sm border-2 border-indigo-900 rounded-lg text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-transparent"
                        >
                          <option value="">Select Period</option>
                          {getPeriodOptions().map((period) => (
                            <option key={period.value} value={period.value}>
                              {period.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Sub Task Checkbox */}
                      <div className="flex items-center">
                        <input
                          type="checkbox"
                          id="taskSubTask"
                          checked={taskSubTask}
                          onChange={(e) => {
                            setTaskSubTask(e.target.checked);
                            setTaskParentTask("");
                          }}
                          className="w-4 h-4 text-indigo-900 rounded border-2 border-indigo-900 focus:ring-2 focus:ring-indigo-900 cursor-pointer"
                        />
                        <label htmlFor="taskSubTask" className="ml-2 text-xs font-bold text-indigo-900 cursor-pointer">
                          Is Sub Task
                        </label>
                      </div>

                      {/* Parent Task - Conditional */}
                      {taskSubTask && (
                        <div>
                          <label className="block text-sm font-bold text-indigo-900 mb-1">Parent Task</label>
                          <select
                            value={taskParentTask}
                            onChange={(e) => setTaskParentTask(e.target.value)}
                            disabled={!taskClient}
                            className="w-full px-2 py-1.5 text-sm border-2 border-indigo-900 rounded-lg text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-transparent disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <option value="">Select Parent Task</option>
                            {taskParentTasks.map((parentTask) => (
                              <option key={parentTask.task_id} value={parentTask.task_id}>
                                {parentTask.subject}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    {/* Subject */}
                    <div className="mt-3 col-span-full lg:col-span-2">
                      <label className="block text-sm font-bold text-indigo-900 mb-1">Subject <span className="text-red-600">*</span></label>
                      <textarea
                        value={taskSubject}
                        onChange={(e) => setTaskSubject(e.target.value)}
                        placeholder="Task subject..."
                        rows={2}
                        className="w-full px-2 py-1.5 text-sm border-2 border-indigo-900 rounded-lg text-indigo-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-transparent resize-none"
                      />
                    </div>

                    {/* Description */}
                    <div className="mt-2 col-span-full lg:col-span-2">
                      <label className="block text-sm font-bold text-indigo-900 mb-1">Description <span className="text-red-600">*</span></label>
                      <textarea
                        value={taskDescription}
                        onChange={(e) => setTaskDescription(e.target.value)}
                        placeholder="Task description..."
                        rows={6}
                        className="w-full px-2 py-1.5 text-sm border-2 border-indigo-900 rounded-lg text-indigo-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-transparent resize-none"
                      />
                    </div>

                    {/* Modal Footer with Buttons */}
                    <div className="flex gap-3 justify-end mt-3">
                      <button
                        onClick={() => {
                          resetTaskForm();
                          setShowCreateTaskModal(false);
                        }}
                        className="px-4 py-1.5 rounded-lg text-sm font-medium transition bg-gray-300 text-indigo-900 hover:bg-gray-400"
                      >
                        Reset
                      </button>
                      <button
                        onClick={submitCreateTask}
                        disabled={taskLoading}
                        className="px-4 py-1.5 rounded-lg text-sm font-medium transition bg-indigo-900 text-white hover:bg-indigo-800 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {taskLoading ? "Creating..." : "Create Task"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

          {/* ================= TASK UPDATE MODAL ================= */}
          {showTaskUpdateModal && (
              <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
                <div className="bg-emerald-50 rounded-3xl shadow-2xl max-w-2xl w-full border-2 border-gray-200 max-h-[90vh] overflow-y-auto">
                  {/* Modal Header */}
                  <div className="bg-emerald-50 px-6 py-4 flex justify-between items-center border-b-2 border-gray-200 sticky top-0" style={{ borderTopLeftRadius: 'calc(1.5rem - 2px)', borderTopRightRadius: 'calc(1.5rem - 2px)' }}>
                    <h2 className="text-xl font-bold text-indigo-900">Task Update</h2>
                    <button
                      onClick={() => {
                        setShowTaskUpdateModal(false);
                        setUpdateTaskGroup("");
                        setUpdateTaskClient("");
                        setOpenTasks([]);
                        setSelectedTask(null);
                      }}
                      className="text-indigo-900 hover:bg-gray-300 p-1 rounded transition"
                    >
                      ✕
                    </button>
                  </div>

                  {/* Modal Body */}
                  <div className="p-5">
                    <div className="grid grid-cols-2 gap-3 mb-4">
                      {/* Group */}
                      <div>
                        <label className="block text-sm font-bold text-indigo-900 mb-1">Group <span className="text-red-600">*</span></label>
                        <select
                          value={updateTaskGroup}
                          onChange={(e) => {
                            setUpdateTaskGroup(e.target.value);
                            setUpdateTaskClient("");
                            setOpenTasks([]);
                            setSelectedTask(null);
                            if (e.target.value) {
                              fetchClientsForUpdateModal(e.target.value);
                            }
                          }}
                          className="w-full px-2 py-1.5 text-sm border-2 border-indigo-900 rounded-lg text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-transparent"
                        >
                          <option value="">Select Group</option>
                          {lovData["Group"]?.map((group) => (
                            <option key={group.value} value={group.value}>
                              {group.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Client */}
                      <div>
                        <label className="block text-sm font-bold text-indigo-900 mb-1">Client <span className="text-red-600">*</span></label>
                        <select
                          value={updateTaskClient}
                          onChange={(e) => {
                            setUpdateTaskClient(e.target.value);
                            setOpenTasks([]);
                            setSelectedTask(null);
                            if (e.target.value) {
                              fetchOpenTasksForClient(e.target.value);
                            }
                          }}
                          disabled={!updateTaskGroup}
                          className="w-full px-2 py-1.5 text-sm border-2 border-indigo-900 rounded-lg text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-transparent disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <option value="">Select Client</option>
                          {updateTaskClients.map((client) => (
                            <option key={client.client_id} value={client.client_id}>
                              {client.legal_name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Task Selection */}
                    {updateTaskClient && (
                      <div className="mb-4">
                        <label className="block text-sm font-bold text-indigo-900 mb-1">Task <span className="text-red-600">*</span></label>
                        {openTasksLoading ? (
                          <div className="text-center py-4">
                            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-indigo-900 mx-auto"></div>
                          </div>
                        ) : (
                          <select
                            value={selectedTask?.task_id || ""}
                            onChange={(e) => {
                              handleTaskSelection(parseInt(e.target.value));
                            }}
                            className="w-full px-2 py-1.5 text-sm border-2 border-indigo-900 rounded-lg text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-transparent"
                          >
                            <option value="">Select Open Task</option>
                            {openTasks.map((task) => (
                              <option key={task.task_id} value={task.task_id}>
                                [{task.task_id}] {task.subject}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    )}

                    {/* Task Details Display */}
                    {selectedTaskDetail && (
                      <div className="mb-3 grid grid-cols-2 gap-3">
                        {/* Current Status */}
                        <div>
                          <label className="block text-sm font-bold text-indigo-900 mb-1">Current Status</label>
                          <select
                            value={String(selectedTaskDetail.status_id) || ""}
                            onChange={(e) => setSelectedTaskDetail({...selectedTaskDetail, status_id: parseInt(e.target.value)})}
                            className="w-full px-2 py-1.5 text-sm border-2 border-indigo-900 rounded-lg text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-transparent"
                          >
                            <option value="">Select Status</option>
                            {lovData["Task Status"]?.map((status: any) => (
                              <option key={status.value} value={status.value}>
                                {status.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Assigned To */}
                        <div>
                          <label className="block text-sm font-bold text-indigo-900 mb-1">Assigned To</label>
                          <select
                            value={String(selectedTaskDetail.assigned_to_id) || ""}
                            onChange={(e) => setSelectedTaskDetail({...selectedTaskDetail, assigned_to_id: e.target.value ? parseInt(e.target.value) : null})}
                            className="w-full px-2 py-1.5 text-sm border-2 border-indigo-900 rounded-lg text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-transparent"
                          >
                            <option value="">Select Employee</option>
                            {assignedToData?.map((emp: any) => (
                              <option key={emp.employee_id} value={emp.employee_id}>
                                {emp.first_name} {emp.last_name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}

                    {/* Update Details */}
                    {selectedTask && (
                      <>
                        {/* Subject */}
                        <div className="mb-3">
                          <label className="block text-sm font-bold text-indigo-900 mb-1">Update Subject <span className="text-red-600">*</span></label>
                          <input
                            type="text"
                            value={updateTaskSubject}
                            onChange={(e) => setUpdateTaskSubject(e.target.value)}
                            placeholder="Enter update subject..."
                            className="w-full px-2 py-1.5 text-sm border-2 border-indigo-900 rounded-lg text-indigo-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-transparent"
                          />
                        </div>

                        {/* Description */}
                        <div className="mb-3">
                          <label className="block text-sm font-bold text-indigo-900 mb-1">Description</label>
                          <textarea
                            value={updateTaskDescription}
                            onChange={(e) => setUpdateTaskDescription(e.target.value)}
                            placeholder="Enter update description..."
                            rows={4}
                            className="w-full px-2 py-1.5 text-sm border-2 border-indigo-900 rounded-lg text-indigo-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-transparent resize-none"
                          />
                        </div>

                        {/* Follow-up Flag */}
                        {/* Follow-up Required and Date */}
                        <div className="mb-3">
                          <div className="flex items-center gap-8 mb-3">
                            <div className="flex items-center">
                              <input
                                type="checkbox"
                                id="updateFollowup"
                                checked={updateFollowupFlag}
                                onChange={(e) => setUpdateFollowupFlag(e.target.checked)}
                                className="w-4 h-4 text-indigo-900 border-2 border-indigo-900 rounded focus:ring-2 focus:ring-indigo-900 cursor-pointer"
                              />
                              <label htmlFor="updateFollowup" className="ml-2 text-sm font-bold text-indigo-900 cursor-pointer">
                                Follow-up Required
                              </label>
                            </div>

                            {/* Follow-up Date - Conditional */}
                            {updateFollowupFlag && (
                              <div className="flex items-center gap-2">
                                <label className="text-sm font-bold text-indigo-900 whitespace-nowrap">Follow-up Date <span className="text-red-600">*</span></label>
                                <input
                                  type="date"
                                  value={updateFollowupDate}
                                  onChange={(e) => setUpdateFollowupDate(e.target.value)}
                                  className="w-40 px-2 py-1.5 text-sm border-2 border-indigo-900 rounded-lg text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-transparent"
                                />
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Modal Footer */}
                        <div className="flex gap-3 justify-end mt-4">
                          <button
                            onClick={() => {
                              setShowTaskUpdateModal(false);
                              setUpdateTaskGroup("");
                              setUpdateTaskClient("");
                              setOpenTasks([]);
                              setSelectedTask(null);
                            }}
                            className="px-4 py-1.5 rounded-lg text-sm font-medium transition bg-gray-300 text-indigo-900 hover:bg-gray-400"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={submitTaskUpdate}
                            disabled={taskUpdateLoading || !selectedTask}
                            className="px-4 py-1.5 rounded-lg text-sm font-medium transition bg-indigo-900 text-white hover:bg-indigo-800 disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {taskUpdateLoading ? "Updating..." : "Update Task"}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}

        </div>
      </main>

      {/* ================= FOOTER ================= */}
      <footer className="bg-emerald-100 text-center py-4 text-sm">
        © {new Date().getFullYear()} KSV Associates. All Rights Reserved.
      </footer>

    </div>
  );
}