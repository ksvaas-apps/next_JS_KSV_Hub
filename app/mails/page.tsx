"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { useLOV } from "@/app/hooks/useLOV";
import { useFlowsApi } from "@/app/hooks/useFlowsApi";

export default function MailsPage() {
  const [ksvLogo, setKsvLogo] = useState<string | null>(null);
  const [caLogo, setCaLogo] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"my-mails" | "team-mails" | "unread-mails" | "advanced-search">("my-mails");

  // Fetch LOV data
  const { data: lovData, loading: lovLoading, error: lovError } = useLOV(
    ["Task Status", "Services", "Attachment Type", "Group", "Mail Status", "Doc Type"]
  );

  // Flows API hook for attachments
  const { call: callFlowsApi } = useFlowsApi();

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

  // Multi-select management
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedMailIds, setSelectedMailIds] = useState<Set<number>>(new Set());

  // Bulk operation modal state
  const [showBulkConfirmModal, setShowBulkConfirmModal] = useState(false);
  const [bulkOperationType, setBulkOperationType] = useState<'create-task' | 'update-task' | 'internal-update' | null>(null);
  const [bulkMailList, setBulkMailList] = useState<any[]>([]);

  // Attachments modal state
  const [showAttachmentsModal, setShowAttachmentsModal] = useState(false);
  const [attachmentsList, setAttachmentsList] = useState<any[]>([]);
  const [attachmentsLoading, setAttachmentsLoading] = useState(false);
  const [selectedAttachments, setSelectedAttachments] = useState<Set<number>>(new Set());

  // Reply modal state
  const [showReplyModal, setShowReplyModal] = useState(false);
  const [replyContent, setReplyContent] = useState<string>("");
  const [replyAll, setReplyAll] = useState(false);
  const [replyAttachments, setReplyAttachments] = useState<File[]>([]);
  const [replySending, setReplySending] = useState(false);

  // Compose mail modal state
  const [showComposeModal, setShowComposeModal] = useState(false);
  const [composeGroup, setComposeGroup] = useState<string>("");
  const [composeClient, setComposeClient] = useState<string>("");
  const [composeClients, setComposeClients] = useState<any[]>([]);
  const [composeToList, setComposeToList] = useState<any[]>([]);
  const [composeCcList, setComposeCcList] = useState<any[]>([]);
  const [composeSubject, setComposeSubject] = useState<string>("");
  const [composeBody, setComposeBody] = useState<string>("");
  const [composeAttachments, setComposeAttachments] = useState<File[]>([]);
  const [allContacts, setAllContacts] = useState<any[]>([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactsError, setContactsError] = useState<string | null>(null);
  const [composeSending, setComposeSending] = useState(false);
  const [composeToSearchText, setComposeToSearchText] = useState<string>("");
  const [composeCcSearchText, setComposeCcSearchText] = useState<string>("");
  const [composeGroupSearchText, setComposeGroupSearchText] = useState<string>("");
  const composeGroupDropdownRef = useRef<HTMLDivElement>(null);
  const composeClientDropdownRef = useRef<HTMLDivElement>(null);
  const [composeGroupDropdownOpen, setComposeGroupDropdownOpen] = useState(false);
  const [composeClientDropdownOpen, setComposeClientDropdownOpen] = useState(false);

  // Refs for click outside detection
  const statusDropdownRef = useRef<HTMLDivElement>(null);
  const subStatusDropdownRef = useRef<HTMLDivElement>(null);
  const assignedToDropdownRef = useRef<HTMLDivElement>(null);

  // Get distinct addl_value1 from Mail Status LOV data
  const distinctStatuses = useMemo(() => {
    const statusSet = new Set<string>();
    if (lovData["Mail Status"]) {
      lovData["Mail Status"].forEach((item: any) => {
        if (item.addl_value1) statusSet.add(item.addl_value1);
      });
    }
    return Array.from(statusSet).sort();
  }, [lovData]);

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
  const filteredMailStatuses = useMemo(() => {
    if (!lovData["Mail Status"] || selectedStatus.length === 0) return [];
    return lovData["Mail Status"].filter((item: any) =>
      selectedStatus.includes(item.addl_value1)
    );
  }, [lovData, selectedStatus]);

  // Filter mails based on search text and attachment checkbox
  const filteredMails = useMemo(() => {
    let filtered = mailsData;

    if (searchText.trim()) {
      const searchLower = searchText.toLowerCase();
      filtered = filtered.filter((mail: any) =>
        (mail.sender && mail.sender.toLowerCase().includes(searchLower)) ||
        (mail.recipients && mail.recipients.toLowerCase().includes(searchLower)) ||
        (mail.subject && mail.subject.toLowerCase().includes(searchLower)) ||
        (mail.assigned_to && getEmployeeName(mail.assigned_to).toLowerCase().includes(searchLower)) ||
        (mail.status_id && getStatusLabel(mail.status_id).toLowerCase().includes(searchLower))
      );
    }

    if (hasAttachmentsOnly) {
      filtered = filtered.filter((mail: any) => mail.has_attachments === true);
    }

    return filtered;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mailsData, searchText, hasAttachmentsOnly, assignedToData, lovData]);

  // Memoized filtered lists for compose modal - prevents recalculation on every render
  const toFilteredContacts = useMemo(() => {
    const selectedIds = new Set(composeToList.map(t => t.contact_id));
    const searchLower = composeToSearchText.toLowerCase();
    
    return allContacts.filter((contact: any) => 
      !selectedIds.has(contact.contact_id) &&
      (contact.contact_name.toLowerCase().includes(searchLower) || 
       contact.email_id.toLowerCase().includes(searchLower))
    );
  }, [allContacts, composeToList, composeToSearchText]);

  const ccFilteredContacts = useMemo(() => {
    const selectedToIds = new Set(composeToList.map(t => t.contact_id));
    const selectedCcIds = new Set(composeCcList.map(c => c.contact_id));
    const searchLower = composeCcSearchText.toLowerCase();
    
    return allContacts.filter((contact: any) => 
      !selectedToIds.has(contact.contact_id) &&
      !selectedCcIds.has(contact.contact_id) &&
      (contact.contact_name.toLowerCase().includes(searchLower) || 
       contact.email_id.toLowerCase().includes(searchLower))
    );
  }, [allContacts, composeToList, composeCcList, composeCcSearchText]);

  const groupFilteredOptions = useMemo(() => {
    const searchLower = composeGroupSearchText.toLowerCase();
    return lovData["Group"]?.filter((group: any) => 
      group.label.toLowerCase().includes(searchLower)
    ) || [];
  }, [lovData, composeGroupSearchText]);

  /* ================= FETCH LOGOS ================= */

  useEffect(() => {
    fetchLogos();
    fetchAssignedTo();
  }, []);

  // Fetch mails when view mode or filters change (also runs once on initial mount)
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

  // Effect: Fetch clients when compose group changes
  useEffect(() => {
    if (composeGroup) {
      fetchClients(composeGroup);
      setComposeClient(""); // Reset client selection
      setComposeToList([]); // Reset to list
      setComposeCcList([]); // Reset cc list
      setAllContacts([]); // Reset contacts
    }
  }, [composeGroup]);

  // Effect: Fetch contacts when client is selected
  useEffect(() => {
    if (composeClient) {
      const clientId = parseInt(composeClient);
      fetchContacts([clientId]);
    } else if (composeGroup && !composeClient && composeClients.length > 0) {
      // If group is selected but no specific client, fetch contacts for first client in group
      fetchContacts([composeClients[0].client_id]);
    }
  }, [composeClient, composeGroup, composeClients]);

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
        // Apply assigned to filter if selected
        if (selectedAssignedTo.length > 0) {
          const employeeIds = selectedAssignedTo.map((emp: any) => emp.employee_id);
          baseCondition.push({ assigned_to: { _in: employeeIds } });
        }
        break;

      case "my-mails":
        // My Mails: Apply status/sub_status filters if selected AND junk = false
        if (selectedSubStatus.length > 0) {
          const statusIds = selectedSubStatus.map((s: any) => s.value);
          baseCondition.push({ status_id: { _in: statusIds } });
        }
        baseCondition.push({ junk: { _eq: false } });
        // Apply assigned to filter if selected
        if (selectedAssignedTo.length > 0) {
          const employeeIds = selectedAssignedTo.map((emp: any) => emp.employee_id);
          baseCondition.push({ assigned_to: { _in: employeeIds } });
        }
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
      
      // Check if mail status is "Task Created" or "Task Updated" and disable status editing
      const statusLabel = getStatusLabel(mailDetail?.status_id);
      const isTaskProcessed = statusLabel === "Task Created" || statusLabel === "Task Updated";
      setIsTaskCreated(isTaskProcessed);
      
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

  // Fetch attachments for a mail
  const fetchAttachments = async (messageId: string) => {
    try {
      setAttachmentsLoading(true);
      setAttachmentsList([]);
      
      // Call flows API with message_id as query parameter
      const result = await callFlowsApi(`attach_list?id=${messageId}`, {
        method: "GET"
      });
      
      console.log("Attachments API Response:", result);
      
      // Check different possible response structures
      if (result && result.attachments) {
        setAttachmentsList(result.attachments);
      } else if (result && Array.isArray(result)) {
        setAttachmentsList(result);
      } else if (result && result.data && Array.isArray(result.data)) {
        setAttachmentsList(result.data);
      } else if (result && result.data && result.data.attachments) {
        setAttachmentsList(result.data.attachments);
      } else {
        console.warn("Unexpected response structure:", result);
        setAttachmentsList([]);
      }
    } catch (err) {
      console.error("Failed to fetch attachments:", err);
      setAttachmentsList([]);
    } finally {
      setAttachmentsLoading(false);
    }
  };

  // Download attachment
  const downloadAttachment = async (attachmentId: string, fileName: string) => {
    try {
      // Call our API route which handles JWT and binary response
      const response = await fetch(`/api/files/download-attachment?messageId=${selectedMailDetail.message_id}&attachId=${attachmentId}`);

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || `Download failed: ${response.statusText}`);
      }

      // Get the blob directly from response
      const blob = await response.blob();
      
      if (blob.size === 0) {
        throw new Error("Downloaded file is empty - the attachment server returned no data");
      }

      // Create a download link from the blob
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName || 'attachment';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "Unknown error";
      console.error("Download error:", errorMsg);
      alert("Failed to download attachment: " + errorMsg);
    }
  };

  // Download multiple attachments
  const downloadMultipleAttachments = async (indices: number[]) => {
    if (indices.length === 0) {
      alert("No attachments selected");
      return;
    }

    // Download each file sequentially with a small delay
    for (let i = 0; i < indices.length; i++) {
      const attachment = attachmentsList[indices[i]];
      await downloadAttachment(attachment.id || attachment.attachment_id, attachment.name || attachment.filename);
      
      // Add delay between downloads to allow browser to process
      if (i < indices.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }
    
    alert(`Downloaded ${indices.length} attachment(s) successfully!`);
  };

  // Toggle attachment selection
  const toggleAttachmentSelection = (index: number) => {
    const newSelected = new Set(selectedAttachments);
    if (newSelected.has(index)) {
      newSelected.delete(index);
    } else {
      newSelected.add(index);
    }
    setSelectedAttachments(newSelected);
  };

  // Download attachment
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

  // Convert File objects to base64 for API transmission
  const convertFilesToBase64 = async (files: File[]): Promise<any[]> => {
    const results: any[] = [];
    
    for (const file of files) {
      try {
        const base64String = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          
          reader.onload = () => {
            try {
              const result = reader.result as string;
              console.log(`[FileConvert] ${file.name} - readAsDataURL result type: ${typeof result}, starts with: ${result.substring(0, 50)}`);
              
              // Extract base64 from data URL
              if (!result.startsWith('data:')) {
                reject(new Error('Invalid data URL - does not start with data:'));
              }
              
              const base64Index = result.indexOf('base64,');
              if (base64Index === -1) {
                reject(new Error('Invalid data URL - no base64, marker found'));
              }
              
              const base64String = result.substring(base64Index + 7);
              console.log(`[FileConvert] ${file.name} - extracted base64 length: ${base64String.length}`);
              
              if (!base64String || base64String.trim().length === 0) {
                reject(new Error('Base64 string is empty after extraction'));
              }
              
              resolve(base64String);
            } catch (error) {
              reject(error);
            }
          };
          
          reader.onerror = () => {
            reject(new Error(`FileReader error: ${reader.error?.message || 'Unknown error'}`));
          };
          
          reader.onabort = () => {
            reject(new Error('FileReader aborted'));
          };
          
          console.log(`[FileConvert] Starting readAsDataURL for: ${file.name} (${file.size} bytes)`);
          reader.readAsDataURL(file);
        });
        
        const attachment = {
          name: file.name,
          type: file.type || 'application/octet-stream',
          size: file.size,
          data: base64String,
        };
        
        console.log(`[FileConvert] Successfully converted ${file.name}:`, {
          name: attachment.name,
          type: attachment.type,
          size: attachment.size,
          dataLength: attachment.data.length,
        });
        
        results.push(attachment);
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        console.error(`[FileConvert] Failed to convert ${file.name}: ${errorMsg}`);
        // Continue with other files, skip this one
      }
    }
    
    console.log(`[FileConvert] Total files converted: ${results.length} out of ${files.length}`);
    return results;
  };

  // Submit reply to mail
  const submitReply = async () => {
    if (!replyContent.trim()) {
      alert("Please enter reply message");
      return;
    }

    if (!selectedMailDetail) {
      alert("No mail selected");
      return;
    }

    try {
      setReplySending(true);

      // Get current user (default to 1 if not available)
      const currentUserId = 1; // TODO: Replace with actual user context

      // Convert attachments to base64 format
      let attachmentsData: any[] = [];
      if (replyAttachments.length > 0) {
        try {
          attachmentsData = await convertFilesToBase64(replyAttachments);
          console.log("Converted attachments:", attachmentsData);
        } catch (err) {
          console.warn("Failed to convert attachments:", err);
          // Continue without attachments if conversion fails
          attachmentsData = [];
        }
      }

      // Prepare reply payload for flows API
      const replyPayload = {
        mail_id: selectedMailDetail.message_id, // External message ID
        mail_id_pk: selectedMailDetail.id, // Primary key in our database
        rly_all: replyAll,
        message: replyContent,
        user: currentUserId,
        attachment: attachmentsData.length > 0 ? attachmentsData : [],
      };

      console.log("Reply Payload:", replyPayload);
      console.log("Attachment count:", attachmentsData.length);
      if (attachmentsData.length > 0) {
        console.log("First attachment data length:", attachmentsData[0].data?.length || "N/A");
        console.log("First attachment structure:", {
          name: attachmentsData[0].name,
          type: attachmentsData[0].type,
          size: attachmentsData[0].size,
          hasData: !!attachmentsData[0].data,
        });
      }

      // Call flows API to send reply
      const result = await callFlowsApi("mail_reply", {
        method: "PUT",
        body: replyPayload,
      });

      console.log("Mail Reply API Response:", result);
      console.log("Result type:", typeof result);
      console.log("Result keys:", result ? Object.keys(result) : "null");

      // Check if reply was successful - accept any non-null response or explicitly check for success
      if (result) {
        console.log("Reply API returned success");
        // Reload mail updates
        if (selectedMailDetail?.id) {
          await fetchMailUpdates(selectedMailDetail.id);
        }
        // Reset and close modal
        setReplyContent("");
        setReplyAll(false);
        setReplyAttachments([]);
        setShowReplyModal(false);
        alert("Reply sent successfully!");
      } else {
        throw new Error("Failed to send reply - no response from server");
      }
    } catch (err) {
      console.error("Error submitting reply:", err);
      const errorMsg = err instanceof Error ? err.message : String(err);
      alert("Failed to send reply: " + errorMsg);
    } finally {
      setReplySending(false);
    }
  };

  // Fetch clients based on group
  const fetchClients = async (groupId: string) => {
    try {
      const res = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `
            query GetClientsByGroup($groupId: Int!) {
              party_client_t(where: {group_id: {_eq: $groupId}}) {
                client_id
                legal_name
              }
            }
          `,
          variables: { groupId: parseInt(groupId) }
        })
      });

      const result = await res.json();

      if (result.errors) {
        console.error("Error fetching clients:", result.errors);
        setContactsError("Failed to fetch clients");
        return [];
      }

      const clients = result.data?.party_client_t || [];
      setComposeClients(clients);
      return clients;
    } catch (err) {
      console.error("Error fetching clients:", err);
      setContactsError("Failed to fetch clients");
      return [];
    }
  };

  // Fetch contacts based on client IDs
  const fetchContacts = async (clientIds: number[]) => {
    try {
      setContactsLoading(true);
      setContactsError(null);

      // When fetching all clients' contacts, pass first client ID only
      const clientIdToUse = clientIds.length === 1 ? clientIds[0] : clientIds[0];

      const res = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `
            query GetContactsByClient($client_id: Int) {
              common_contact_t(where: {ref_table: {_eq: "client_t"}, active_flag: {_eq: true}, ref_id: {_eq: $client_id}, ct_email: {_is_null: false}}) {
                ct_email
                ct_person
              }
            }
          `,
          variables: { client_id: clientIdToUse }
        })
      });

      const result = await res.json();

      if (result.errors) {
        console.error("Error fetching contacts:", result.errors);
        setContactsError("Failed to fetch contacts");
        setAllContacts([]);
        return;
      }

      // Filter out null emails and map to standardized format
      const contacts = (result.data?.common_contact_t || [])
        .filter((contact: any) => contact.ct_email)
        .map((contact: any) => ({
          contact_id: contact.ct_email, // Use email as unique ID
          contact_name: contact.ct_person,
          email_id: contact.ct_email
        }));
      
      setAllContacts(contacts);
    } catch (err) {
      console.error("Error fetching contacts:", err);
      setContactsError("Failed to fetch contacts");
    } finally {
      setContactsLoading(false);
    }
  };

  // Submit compose mail
  const submitCompose = async () => {
    if (!composeGroup || !composeSubject || !composeBody || composeToList.length === 0) {
      alert("Please fill in all required fields (Group, To, Subject, Body)");
      return;
    }

    try {
      setComposeSending(true);

      // Prepare recipients
      const toEmails = composeToList.map((contact: any) => contact.email_id).join(",");
      const ccEmails = composeCcList.length > 0 ? composeCcList.map((contact: any) => contact.email_id).join(",") : null;

      // Convert attachments to base64 format
      const attachmentsData = await Promise.all(
        composeAttachments.map(async (file: File) => {
          return new Promise<{filename: string; data: string; contentType: string}>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const base64 = (reader.result as string).split(',')[1]; // Remove data:..., prefix
              resolve({
                filename: file.name,
                data: base64,
                contentType: getContentType(file.name)
              });
            };
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
        })
      );

      // Build request payload matching send-email endpoint format
      const requestBody: any = {
        to: toEmails,
        subject: composeSubject,
        mail_body: composeBody
      };

      // Add CC if present
      if (ccEmails) {
        requestBody.cc = ccEmails;
      }

      // Add attachments if present
      if (attachmentsData.length > 0) {
        requestBody.attachments = attachmentsData;
      }

      const res = await callFlowsApi("send-email", {
        method: "POST",
        body: requestBody
      });

      if (res) {
        alert("Mail sent successfully!");
        // Reset form
        setComposeGroup("");
        setComposeClient("");
        setComposeClients([]);
        setComposeToList([]);
        setComposeCcList([]);
        setComposeSubject("");
        setComposeBody("");
        setComposeAttachments([]);
        setAllContacts([]);
        setShowComposeModal(false);
      } else {
        throw new Error("Failed to send mail - no response from server");
      }
    } catch (err) {
      console.error("Error submitting compose:", err);
      const errorMsg = err instanceof Error ? err.message : String(err);
      alert("Failed to send mail: " + errorMsg);
    } finally {
      setComposeSending(false);
    }
  };

  // Get content type based on file extension
  const getContentType = (filename: string): string => {
    const ext = filename.split('.').pop()?.toLowerCase();
    const mimeTypes: Record<string, string> = {
      'pdf': 'application/pdf',
      'doc': 'application/msword',
      'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'xls': 'application/vnd.ms-excel',
      'xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'txt': 'text/plain',
      'jpg': 'image/jpeg',
      'jpeg': 'image/jpeg',
      'png': 'image/png',
      'gif': 'image/gif',
      'zip': 'application/zip',
    };
    return mimeTypes[ext || ''] || 'application/octet-stream';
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

  // ================= MULTI-SELECT HANDLER FUNCTIONS =================

  // Toggle multi-select mode
  const toggleMultiSelectMode = () => {
    setMultiSelectMode(!multiSelectMode);
    setSelectedMailIds(new Set());
  };

  // Toggle mail selection
  const toggleMailSelection = (mailId: number) => {
    const newSelection = new Set(selectedMailIds);
    if (newSelection.has(mailId)) {
      newSelection.delete(mailId);
    } else {
      newSelection.add(mailId);
    }
    setSelectedMailIds(newSelection);
  };

  // Select all visible (filtered) mails
  const handleSelectAll = () => {
    const allIds = new Set<number>();
    filteredMails.forEach((mail: any) => allIds.add(mail.id));
    setSelectedMailIds(allIds);
  };

  // Deselect all mails
  const handleDeselectAll = () => {
    setSelectedMailIds(new Set());
  };

  // Get bulk mail list for operations
  const getBulkMailList = (): any[] => {
    return filteredMails.filter((mail: any) => selectedMailIds.has(mail.id));
  };

  // Open bulk create task
  const openBulkCreateTaskModal = () => {
    const bulkMails = getBulkMailList();
    if (bulkMails.length === 0) {
      alert("Please select at least one mail");
      return;
    }
    
    // Pre-fill task description with mail subjects
    const subjects = bulkMails.map((mail: any) => `• ${mail.subject}`).join('\n');
    setTaskDescription(`Linked Mails:\n${subjects}`);
    setTaskTargetDate(getTargetDate());
    setBulkOperationType('create-task');
    setBulkMailList(bulkMails);
    setShowCreateTaskModal(true);
  };

  // Open bulk update task
  const openBulkUpdateTaskModal = () => {
    const bulkMails = getBulkMailList();
    if (bulkMails.length === 0) {
      alert("Please select at least one mail");
      return;
    }
    setBulkOperationType('update-task');
    setBulkMailList(bulkMails);
    setShowTaskUpdateModal(true);
  };

  // Open bulk internal update
  const openBulkInternalUpdateModal = () => {
    const bulkMails = getBulkMailList();
    if (bulkMails.length === 0) {
      alert("Please select at least one mail");
      return;
    }
    setBulkOperationType('internal-update');
    setBulkMailList(bulkMails);
    setShowUpdateModal(true);
  };

  // Submit bulk mark as spam
  const submitBulkMarkAsSpam = async () => {
    const bulkMails = getBulkMailList();
    if (bulkMails.length === 0) {
      alert("No mails selected");
      return;
    }

    // Check validation status before proceeding
    const invalidStatuses = ['Task Created', 'Task Updated'];
    const invalidMails = bulkMails.filter((mail: any) => {
      const statusLabel = getStatusLabel(mail.status_id);
      return invalidStatuses.includes(statusLabel);
    });

    if (invalidMails.length > 0) {
      const subjects = invalidMails.map((m: any) => `• ${m.subject}`).join('\n');
      alert(`Cannot perform operation on mails with "Task Created" or "Task Updated" status:\n\n${subjects}`);
      return;
    }

    const alreadySpam = bulkMails.filter((mail: any) => mail.junk === true);
    if (alreadySpam.length === bulkMails.length) {
      alert("All selected mails are already marked as spam");
      return;
    }

    try {
      setMailUpdateSaving(true);
      const currentUserId = 1; // TODO: Replace with actual user context
      const mailIds = bulkMails.map((m: any) => m.id);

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
            in: mailIds,
            set: {
              junk: true,
              updated_by: currentUserId,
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

      alert(`${bulkMails.length} mail(s) marked as spam successfully!`);
      
      // Reset and close
      setMultiSelectMode(false);
      setSelectedMailIds(new Set());
      setBulkMailList([]);
      setBulkOperationType(null);
      
      // Refresh mails
      fetchMails();
    } catch (err) {
      alert("Failed to mark mails as spam: " + (err instanceof Error ? err.message : "Unknown error"));
    } finally {
      setMailUpdateSaving(false);
    }
  };

  // Validate selected mails don't have Task Created or Task Updated status
  const validateMailsNotTaskProcessed = (): boolean => {
    const invalidStatuses = ['Task Created', 'Task Updated'];
    const invalidMails = bulkMailList.filter((mail: any) => {
      const statusLabel = getStatusLabel(mail.status_id);
      return invalidStatuses.includes(statusLabel);
    });

    if (invalidMails.length > 0) {
      const subjects = invalidMails.map((m: any) => `• ${m.subject}`).join('\n');
      alert(`Cannot perform operation on mails with "Task Created" or "Task Updated" status:\n\n${subjects}`);
      return false;
    }
    return true;
  };

  // Check if any selected mails have Task Created or Task Updated status (for UI)
  const hasInvalidMailStatus = (): boolean => {
    const invalidStatuses = ['Task Created', 'Task Updated'];
    const bulkMails = getBulkMailList();
    return bulkMails.some((mail: any) => {
      const statusLabel = getStatusLabel(mail.status_id);
      return invalidStatuses.includes(statusLabel);
    });
  };

  // Get invalid mail count for tooltip
  const getInvalidMailCount = (): number => {
    const invalidStatuses = ['Task Created', 'Task Updated'];
    const bulkMails = getBulkMailList();
    return bulkMails.filter((mail: any) => {
      const statusLabel = getStatusLabel(mail.status_id);
      return invalidStatuses.includes(statusLabel);
    }).length;
  };

  // Submit bulk create task
  const submitBulkCreateTask = async () => {
    if (!taskGroup || !taskClient || !taskService || !taskAssignedTo || !taskStatus || !taskSubject) {
      alert("Please fill all required fields");
      return;
    }
    
    if (requiresFinYear(taskService) && !taskFinYear) {
      alert("Financial Year is mandatory for this service type");
      return;
    }
    
    if (requiresPeriod(taskService) && !taskPeriod) {
      alert("Period is mandatory for GST Filing");
      return;
    }

    if (bulkMailList.length === 0) {
      alert("No mails selected");
      return;
    }

    // Validate mails don't have Task Created or Task Updated status
    if (!validateMailsNotTaskProcessed()) {
      return;
    }

    try {
      setTaskLoading(true);
      const currentUserId = 1; // TODO: Replace with actual user context
      const taskCreatedStatus = lovData["Mail Status"]?.find((status: any) => status.label === "Task Created");
      const taskCreatedStatusId = taskCreatedStatus?.value || "";

      // Create task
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
              last_updated_by: currentUserId
            }]
          }
        })
      });

      const result = await res.json();

      if (result.errors) {
        alert("Failed to create task: " + result.errors[0]?.message);
        return;
      }

      const createdTaskId = result.data?.insert_task_task_t?.returning?.[0]?.task_id;
      if (!createdTaskId) {
        alert("Failed to create task");
        return;
      }

      // Update all selected mails with task created status
      if (taskCreatedStatusId) {
        const mailIds = bulkMailList.map((m: any) => m.id);
        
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
              in: mailIds,
              set: {
                status_id: parseInt(taskCreatedStatusId),
                updated_by: currentUserId,
                updated_at: new Date().toISOString()
              }
            }
          })
        });

        const updateMailResult = await updateMailRes.json();
        
        if (!updateMailResult.errors) {
          // Add mail update entries for each mail
          const mailUpdates = bulkMailList.map((mail: any) => ({
            mail_upt_id: generateUUID(),
            message_id: mail.message_id,
            conversation_id: mail.conversation_id,
            mail_id: mail.id,
            body_preview: `Task Created - Task ID: ${createdTaskId}`,
            body_html: `<p><strong>Task Created</strong></p><p>Task ID: ${createdTaskId}</p><p>Subject: ${taskSubject}</p>`,
            created_by: currentUserId,
          }));

          await fetch("/api/graphql", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              query: `
                mutation InsertMailUpdates($objects: [comms_email_repy_upts_t_insert_input!] = {}) {
                  insert_comms_email_repy_upts_t(objects: $objects) {
                    returning {
                      mail_id
                    }
                  }
                }
              `,
              variables: {
                objects: mailUpdates
              }
            })
          });
        }
      }

      alert(`Task created successfully! Linked to ${bulkMailList.length} mails.`);
      
      // Reset and close
      resetTaskForm();
      setShowCreateTaskModal(false);
      setMultiSelectMode(false);
      setSelectedMailIds(new Set());
      setBulkMailList([]);
      setBulkOperationType(null);
      
      // Refresh mails
      fetchMails();
    } catch (err) {
      alert("Failed to create task: " + (err instanceof Error ? err.message : "Unknown error"));
    } finally {
      setTaskLoading(false);
    }
  };

  // Submit bulk update task
  const submitBulkUpdateTask = async () => {
    if (!selectedTask) {
      alert("Please select a task");
      return;
    }

    if (bulkMailList.length === 0) {
      alert("No mails selected");
      return;
    }

    // Validate mails don't have Task Created or Task Updated status
    if (!validateMailsNotTaskProcessed()) {
      return;
    }

    try {
      setTaskUpdateLoading(true);
      const currentUserId = 1; // TODO: Replace with actual user context
      const taskUpdatedMailStatus = lovData["Mail Status"]?.find((status: any) => status.label === "Task Updated");
      const taskUpdatedMailStatusId = taskUpdatedMailStatus?.value || "";

      // Update all selected mails with task updated status
      const mailIds = bulkMailList.map((m: any) => m.id);
      
      if (taskUpdatedMailStatusId) {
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
              in: mailIds,
              set: {
                status_id: parseInt(taskUpdatedMailStatusId),
                updated_by: currentUserId,
                updated_at: new Date().toISOString()
              }
            }
          })
        });

        const updateMailResult = await updateMailRes.json();

        if (!updateMailResult.errors) {
          // Add mail update entries for each mail
          const mailUpdates = bulkMailList.map((mail: any) => ({
            mail_upt_id: generateUUID(),
            message_id: mail.message_id,
            conversation_id: mail.conversation_id,
            mail_id: mail.id,
            body_preview: `Task Updated - Task ID: ${selectedTask.task_id}`,
            body_html: `<p><strong>Task Updated</strong></p><p>Task ID: ${selectedTask.task_id}</p><p>Subject: ${updateTaskSubject}</p>`,
            created_by: currentUserId,
          }));

          await fetch("/api/graphql", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              query: `
                mutation InsertMailUpdates($objects: [comms_email_repy_upts_t_insert_input!] = {}) {
                  insert_comms_email_repy_upts_t(objects: $objects) {
                    returning {
                      mail_id
                    }
                  }
                }
              `,
              variables: {
                objects: mailUpdates
              }
            })
          });
        }
      }

      alert(`${bulkMailList.length} mails linked to task successfully!`);
      
      // Reset and close
      setShowTaskUpdateModal(false);
      setMultiSelectMode(false);
      setSelectedMailIds(new Set());
      setBulkMailList([]);
      setBulkOperationType(null);
      setUpdateTaskGroup("");
      setUpdateTaskClient("");
      setOpenTasks([]);
      setSelectedTask(null);
      
      // Refresh mails
      fetchMails();
    } catch (err) {
      alert("Failed to update mails: " + (err instanceof Error ? err.message : "Unknown error"));
    } finally {
      setTaskUpdateLoading(false);
    }
  };

  // Submit bulk internal update
  const submitBulkInternalUpdate = async () => {
    if (!updateText.trim()) {
      alert("Please enter an update message");
      return;
    }

    if (bulkMailList.length === 0) {
      alert("No mails selected");
      return;
    }

    try {
      setUpdateLoading(true);
      const currentUserId = 1; // TODO: Replace with actual user context

      // Create update for each mail
      const updateObjects = bulkMailList.map((mail: any) => ({
        mail_upt_id: generateUUID(),
        message_id: mail.message_id,
        conversation_id: mail.conversation_id,
        mail_id: mail.id,
        body_preview: updateText.replace(/<p>(.*?)<\/p>/g, '$1\n').trim(),
        body_html: updateText,
        created_by: currentUserId,
      }));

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
            objects: updateObjects
          }
        })
      });

      const result = await res.json();

      if (result.errors) {
        alert("Failed to submit update: " + result.errors[0]?.message);
        return;
      }

      alert(`Internal update posted to ${bulkMailList.length} mails successfully!`);
      
      // Reset and close
      setUpdateText("");
      setShowUpdateModal(false);
      setMultiSelectMode(false);
      setSelectedMailIds(new Set());
      setBulkMailList([]);
      setBulkOperationType(null);
      
      // Refresh mails - reload updates for all affected mails
      fetchMails();
    } catch (err) {
      alert("Failed to submit update: " + (err instanceof Error ? err.message : "Unknown error"));
    } finally {
      setUpdateLoading(false);
    }
  };

  // Open Create Task modal with pre-filled data
  const openCreateTaskModal = () => {
    if (bulkOperationType === 'create-task' && bulkMailList.length > 0) {
      // Bulk mode: already pre-filled
      return;
    }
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

      // Reload mail updates and mail detail to show updated status
      if (selectedMailDetail?.id) {
        await fetchMailUpdates(selectedMailDetail.id);
        await fetchMailDetail(selectedMailDetail.id);
      }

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
              {/* ================= VIEW MODE SELECTION & COMPOSE BUTTON ================= */}
              <div className="mb-4 flex gap-3 items-center justify-between">
                <div className="flex gap-3 items-center">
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

                <button
                  onClick={() => setShowComposeModal(true)}
                  className="px-6 py-2 rounded-lg font-medium transition bg-blue-600 text-white hover:bg-blue-700 flex items-center gap-2"
                >
                  <span>✉️</span> Compose New Mail
                </button>
              </div>

              {/* ================= FILTERS ================= */}
              {(viewMode === "my-mails" || viewMode === "team-mails" || viewMode === "advanced-search") && (
              <div className="mb-8 flex gap-4 items-center justify-between">
                <div className="flex gap-4">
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

            {/* Multi-Select Mode Toggle */}
            <button
              onClick={toggleMultiSelectMode}
              className={`px-4 py-2 rounded-lg font-medium transition flex items-center gap-2 relative ${
                multiSelectMode
                  ? "bg-indigo-900 text-white hover:bg-indigo-800"
                  : "bg-transparent border-2 border-indigo-900 text-indigo-900 hover:bg-indigo-50"
              }`}
            >
              <input
                type="checkbox"
                checked={multiSelectMode}
                onChange={() => {}}
                className="w-5 h-5 cursor-pointer accent-white"
              />
              Multi-Select Mode
              {selectedMailIds.size > 0 && (
                <span className="absolute -top-2 -right-2 bg-red-600 text-white text-xs rounded-full h-5 w-5 flex items-center justify-center font-bold">
                  {selectedMailIds.size}
                </span>
              )}
            </button>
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
              {/* Bulk Actions Toolbar - Show when multi-select ON and mails selected */}
              {multiSelectMode && selectedMailIds.size > 0 && (
                <div className="mb-4 p-4 bg-indigo-50 border-2 border-indigo-900 rounded-lg flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="font-semibold text-indigo-900">
                      {selectedMailIds.size} {selectedMailIds.size === 1 ? 'mail' : 'mails'} selected
                      {hasInvalidMailStatus() && (
                        <span className="ml-2 text-sm text-orange-600">
                          ({getInvalidMailCount()} with Task Created/Updated - Create/Update Task disabled)
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={openBulkCreateTaskModal}
                      disabled={hasInvalidMailStatus()}
                      title={hasInvalidMailStatus() ? `${getInvalidMailCount()} mail(s) with "Task Created" or "Task Updated" status cannot create task` : "Create task for selected mails"}
                      className={`px-4 py-2 rounded-lg font-medium transition ${
                        hasInvalidMailStatus()
                          ? 'bg-gray-400 text-white cursor-not-allowed opacity-60'
                          : 'bg-blue-600 text-white hover:bg-blue-700'
                      }`}
                    >
                      ✓ Create Task
                    </button>
                    <button
                      onClick={openBulkUpdateTaskModal}
                      disabled={hasInvalidMailStatus()}
                      title={hasInvalidMailStatus() ? `${getInvalidMailCount()} mail(s) with "Task Created" or "Task Updated" status cannot update task` : "Update task for selected mails"}
                      className={`px-4 py-2 rounded-lg font-medium transition ${
                        hasInvalidMailStatus()
                          ? 'bg-gray-400 text-white cursor-not-allowed opacity-60'
                          : 'bg-purple-600 text-white hover:bg-purple-700'
                      }`}
                    >
                      📋 Update Task
                    </button>
                    <button
                      onClick={openBulkInternalUpdateModal}
                      className="px-4 py-2 rounded-lg font-medium transition bg-emerald-600 text-white hover:bg-emerald-700"
                      title="Post internal update to selected mails (allowed for all statuses)"
                    >
                      📝 Internal Update
                    </button>
                    <button
                      onClick={submitBulkMarkAsSpam}
                      disabled={hasInvalidMailStatus()}
                      title={hasInvalidMailStatus() ? `${getInvalidMailCount()} mail(s) with "Task Created" or "Task Updated" status cannot mark as spam` : "Mark selected mails as spam"}
                      className={`px-4 py-2 rounded-lg font-medium transition ${
                        hasInvalidMailStatus()
                          ? 'bg-gray-400 text-white cursor-not-allowed opacity-60'
                          : 'bg-red-600 text-white hover:bg-red-700'
                      }`}
                    >
                      🚫 Mark as Spam
                    </button>
                    <button
                      onClick={handleDeselectAll}
                      className="px-4 py-2 rounded-lg font-medium transition bg-gray-300 text-indigo-900 hover:bg-gray-400"
                    >
                      ✕ Deselect All
                    </button>
                  </div>
                </div>
              )}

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
                        {multiSelectMode && (
                          <th className="px-4 py-3 text-center font-semibold border border-indigo-800 whitespace-nowrap">
                            <input
                              type="checkbox"
                              checked={selectedMailIds.size === filteredMails.length && filteredMails.length > 0}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  handleSelectAll();
                                } else {
                                  handleDeselectAll();
                                }
                              }}
                              className="w-5 h-5 cursor-pointer accent-white"
                              title="Select All"
                            />
                          </th>
                        )}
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
                          onClick={() => {
                            if (multiSelectMode) {
                              toggleMailSelection(mail.id);
                            } else {
                              fetchMailDetail(mail.id);
                            }
                          }}
                          className={`${
                            selectedMailIds.has(mail.id)
                              ? "bg-indigo-100 hover:bg-indigo-150"
                              : index % 2 === 0 ? "bg-white" : "bg-gray-50"
                          } border-b border-gray-200 ${multiSelectMode ? 'cursor-pointer hover:bg-indigo-100' : 'hover:bg-indigo-50 cursor-pointer'}`}
                        >
                          {multiSelectMode && (
                            <td className="px-4 py-4 text-center border border-gray-200">
                              <input
                                type="checkbox"
                                checked={selectedMailIds.has(mail.id)}
                                onChange={(e) => {
                                  e.stopPropagation();
                                  toggleMailSelection(mail.id);
                                }}
                                className="w-5 h-5 cursor-pointer accent-indigo-900"
                              />
                            </td>
                          )}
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
                  onClick={() => setShowReplyModal(true)}
                  className="px-6 py-2 rounded-lg font-medium transition bg-cyan-600 text-white hover:bg-cyan-700"
                >
                  ↩️ Reply
                </button>
                {selectedMailDetail?.has_attachments && (
                  <button
                    onClick={() => {
                      setShowAttachmentsModal(true);
                      fetchAttachments(selectedMailDetail.message_id);
                    }}
                    className="px-6 py-2 rounded-lg font-medium transition bg-orange-600 text-white hover:bg-orange-700"
                  >
                    📎 View Attachments
                  </button>
                )}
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
                        Cancel
                      </button>
                      <button
                        onClick={bulkOperationType === 'internal-update' ? submitBulkInternalUpdate : submitUpdate}
                        disabled={updateLoading}
                        className="px-6 py-2 rounded-lg font-medium transition bg-indigo-900 text-white hover:bg-indigo-800 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {updateLoading ? (
                          <>
                            <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white inline-block mr-2"></div>
                            Submitting...
                          </>
                        ) : (
                          bulkOperationType === 'internal-update' ? `Submit (${bulkMailList.length})` : 'Submit'
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

          {/* ================= ATTACHMENTS MODAL ================= */}
          {showAttachmentsModal && (
            <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
              <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full border-2 border-gray-200 max-h-[90vh] flex flex-col">
                {/* Modal Header */}
                <div className="bg-indigo-50 px-8 py-6 flex justify-between items-center border-b-2 border-gray-200 flex-shrink-0" style={{ borderTopLeftRadius: 'calc(1.5rem - 2px)', borderTopRightRadius: 'calc(1.5rem - 2px)' }}>
                  <h2 className="text-xl font-bold text-indigo-900">📎 Attachments</h2>
                  <button
                    onClick={() => {
                      setShowAttachmentsModal(false);
                      setAttachmentsList([]);
                    }}
                    className="text-indigo-900 hover:bg-gray-300 p-1 rounded transition"
                  >
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                {/* Modal Body - Scrollable */}
                <div className="p-8 flex-1 overflow-y-auto">
                  {attachmentsLoading && (
                    <div className="flex items-center justify-center py-12">
                      <div className="text-center">
                        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-900 mx-auto mb-4"></div>
                        <p className="text-indigo-900 font-semibold">Loading attachments...</p>
                      </div>
                    </div>
                  )}

                  {!attachmentsLoading && attachmentsList.length === 0 && (
                    <div className="text-center py-8">
                      <p className="text-gray-600">No attachments found</p>
                    </div>
                  )}

                  {!attachmentsLoading && attachmentsList.length > 0 && (
                    <div className="space-y-3">
                      {attachmentsList.map((attachment: any, index: number) => (
                        <div 
                          key={index} 
                          className={`flex items-center justify-between p-4 rounded-lg border transition cursor-pointer ${
                            selectedAttachments.has(index)
                              ? 'bg-indigo-100 border-indigo-300'
                              : 'bg-gray-50 border-gray-200 hover:bg-gray-100'
                          }`}
                          onClick={() => toggleAttachmentSelection(index)}
                        >
                          <div className="flex items-center flex-1">
                            <input
                              type="checkbox"
                              checked={selectedAttachments.has(index)}
                              onChange={() => {}}
                              className="w-5 h-5 mr-4 cursor-pointer accent-indigo-600"
                            />
                            <div className="flex-1">
                              <p className="text-indigo-900 font-semibold text-sm">{attachment.name || attachment.filename}</p>
                              <p className="text-gray-600 text-xs">{attachment.size ? `${(attachment.size / 1024).toFixed(2)} KB` : ''}</p>
                            </div>
                          </div>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              downloadAttachment(attachment.id || attachment.attachment_id, attachment.name || attachment.filename);
                            }}
                            className="px-4 py-2 rounded-lg font-medium transition bg-indigo-900 text-white hover:bg-indigo-800 text-sm ml-4"
                          >
                            ⬇ Download
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Modal Footer */}
                <div className="flex gap-3 justify-between p-8 border-t border-gray-200 flex-shrink-0">
                  <div className="flex gap-3">
                    {attachmentsList.length > 0 && (
                      <>
                        <button
                          onClick={() => downloadMultipleAttachments(Array.from(selectedAttachments))}
                          disabled={selectedAttachments.size === 0}
                          className={`px-6 py-2 rounded-lg font-medium transition ${
                            selectedAttachments.size === 0
                              ? 'bg-gray-300 text-gray-600 cursor-not-allowed'
                              : 'bg-blue-600 text-white hover:bg-blue-700'
                          }`}
                        >
                          ⬇ Download Selected ({selectedAttachments.size})
                        </button>
                        <button
                          onClick={() => downloadMultipleAttachments(Array.from({ length: attachmentsList.length }, (_, i) => i))}
                          className="px-6 py-2 rounded-lg font-medium transition bg-blue-600 text-white hover:bg-blue-700"
                        >
                          ⬇ Download All
                        </button>
                      </>
                    )}
                  </div>
                  <button
                    onClick={() => {
                      setShowAttachmentsModal(false);
                      setAttachmentsList([]);
                      setSelectedAttachments(new Set());
                    }}
                    className="px-6 py-2 rounded-lg font-medium transition bg-gray-300 text-indigo-900 hover:bg-gray-400"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ================= REPLY MODAL ================= */}
          {showReplyModal && (
            <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
              <div className="bg-indigo-50 rounded-3xl shadow-2xl max-w-2xl w-full border-2 border-gray-200 max-h-[90vh] flex flex-col">
                {/* Modal Header */}
                <div className="bg-indigo-50 px-8 py-6 flex justify-between items-center border-b-2 border-gray-200 flex-shrink-0" style={{ borderTopLeftRadius: 'calc(1.5rem - 2px)', borderTopRightRadius: 'calc(1.5rem - 2px)' }}>
                  <h2 className="text-xl font-bold text-indigo-900">↩️ Reply to Mail</h2>
                  <button
                    onClick={() => {
                      setShowReplyModal(false);
                      setReplyContent("");
                      setReplyAll(false);
                      setReplyAttachments([]);
                    }}
                    className="text-indigo-900 hover:bg-gray-300 p-1 rounded transition"
                  >
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                {/* Modal Body */}
                <div className="p-8 flex-1 overflow-y-auto">
                  {/* Recipient Info */}
                  <div className="mb-6 p-4 bg-blue-50 rounded-lg border-2 border-blue-200">
                    <p className="text-sm text-indigo-900">
                      <span className="font-bold">To:</span> {selectedMailDetail?.sender || "—"}
                    </p>
                    {replyAll && selectedMailDetail?.recipients && (
                      <p className="text-sm text-indigo-900 mt-2">
                        <span className="font-bold">CC:</span> {
                          Array.isArray(selectedMailDetail.recipients)
                            ? selectedMailDetail.recipients.join(", ")
                            : selectedMailDetail.recipients
                        }
                      </p>
                    )}
                  </div>

                  {/* Reply All Checkbox */}
                  <div className="mb-6 flex items-center">
                    <input
                      type="checkbox"
                      id="replyAll"
                      checked={replyAll}
                      onChange={(e) => setReplyAll(e.target.checked)}
                      className="w-5 h-5 rounded accent-indigo-600 cursor-pointer"
                    />
                    <label htmlFor="replyAll" className="ml-3 text-sm font-semibold text-indigo-900 cursor-pointer">
                      Reply All (include all recipients)
                    </label>
                  </div>

                  {/* Reply Content */}
                  <div className="mb-6">
                    <label className="block text-sm font-bold text-indigo-900 mb-2">Reply Message <span className="text-red-600">*</span></label>
                    <textarea
                      value={replyContent}
                      onChange={(e) => setReplyContent(e.target.value)}
                      placeholder="Type your reply message here..."
                      rows={8}
                      className="w-full px-4 py-3 border-2 border-indigo-900 rounded-lg text-indigo-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-900 focus:ring-offset-0 bg-transparent resize-none"
                    />
                  </div>

                  {/* File Attachments Section */}
                  <div className="mb-6">
                    <label className="block text-sm font-bold text-indigo-900 mb-2">Attachments</label>
                    <div className="border-2 border-dashed border-indigo-900 rounded-lg p-4 text-center hover:bg-indigo-50 transition cursor-pointer relative">
                      <input
                        type="file"
                        multiple
                        onChange={(e) => {
                          const files = Array.from(e.target.files || []);
                          setReplyAttachments(prev => [...prev, ...files]);
                        }}
                        className="hidden"
                        id="replyFileInput"
                      />
                      <label htmlFor="replyFileInput" className="cursor-pointer block">
                        <div className="text-indigo-900 font-semibold text-sm">📎 Click to browse or drag files</div>
                        <p className="text-gray-500 text-xs mt-1">You can select multiple files</p>
                      </label>
                    </div>

                    {/* Attachments List */}
                    {replyAttachments.length > 0 && (
                      <div className="mt-4 space-y-2">
                        <p className="text-xs font-bold text-indigo-900">Selected Files ({replyAttachments.length}):</p>
                        {replyAttachments.map((file, idx) => (
                          <div key={idx} className="flex items-center justify-between bg-gray-50 p-3 rounded-lg border border-gray-200">
                            <div className="flex items-center flex-1">
                              <span className="text-indigo-900 mr-2">📄</span>
                              <div className="flex-1">
                                <p className="text-sm font-semibold text-indigo-900">{file.name}</p>
                                <p className="text-xs text-gray-600">{(file.size / 1024).toFixed(2)} KB</p>
                              </div>
                            </div>
                            <button
                              onClick={() => {
                                setReplyAttachments(prev => prev.filter((_, i) => i !== idx));
                              }}
                              className="text-red-600 hover:text-red-800 transition text-sm font-bold"
                            >
                              ✕ Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Modal Footer with Buttons */}
                <div className="flex gap-3 justify-end p-8 border-t-2 border-gray-200 flex-shrink-0">
                  <button
                    onClick={() => {
                      setReplyContent("");
                      setReplyAll(false);
                      setReplyAttachments([]);
                      setShowReplyModal(false);
                    }}
                    className="px-6 py-2 rounded-lg font-medium transition bg-gray-300 text-indigo-900 hover:bg-gray-400"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={submitReply}
                    disabled={replySending || !replyContent.trim()}
                    className="px-6 py-2 rounded-lg font-medium transition bg-indigo-900 text-white hover:bg-indigo-800 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                  >
                    {replySending ? (
                      <>
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white inline-block"></div>
                        Sending...
                      </>
                    ) : (
                      "↩️ Send Reply"
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ================= COMPOSE MAIL MODAL ================= */}
          {showComposeModal && (
            <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
              <div className="bg-blue-50 rounded-3xl shadow-2xl max-w-3xl w-full border-2 border-gray-200 max-h-[90vh] flex flex-col">
                {/* Modal Header */}
                <div className="bg-blue-50 px-8 py-6 flex justify-between items-center border-b-2 border-gray-200 flex-shrink-0" style={{ borderTopLeftRadius: 'calc(1.5rem - 2px)', borderTopRightRadius: 'calc(1.5rem - 2px)' }}>
                  <h2 className="text-xl font-bold text-indigo-900">✉️ Compose New Mail</h2>
                  <button
                    onClick={() => {
                      setShowComposeModal(false);
                      setComposeGroup("");
                      setComposeClient("");
                      setComposeClients([]);
                      setComposeToList([]);
                      setComposeCcList([]);
                      setComposeSubject("");
                      setComposeBody("");
                      setComposeAttachments([]);
                      setAllContacts([]);
                      setComposeToSearchText("");
                      setComposeCcSearchText("");
                      setComposeGroupSearchText("");
                    }}
                    className="text-indigo-900 hover:bg-gray-300 p-1 rounded transition"
                  >
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                {/* Modal Body */}
                <div className="p-8 flex-1 overflow-y-auto">
                  {/* Group Selection */}
                  <div className="mb-6">
                    <label className="block text-sm font-bold text-indigo-900 mb-2">Group <span className="text-red-600">*</span></label>
                    <div className="relative" ref={composeGroupDropdownRef}>
                      <button
                        onClick={() => setComposeGroupDropdownOpen(!composeGroupDropdownOpen)}
                        className="w-full px-4 py-2 rounded-lg border-2 border-blue-600 text-indigo-900 bg-white text-left font-medium flex justify-between items-center hover:bg-blue-50 transition"
                      >
                        <span>{composeGroup ? lovData["Group"]?.find((g: any) => g.value === parseInt(composeGroup))?.label || "Select..." : "Select Group..."}</span>
                        <svg className={`w-4 h-4 transition-transform ${composeGroupDropdownOpen ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                        </svg>
                      </button>

                      {composeGroupDropdownOpen && (
                        <div className="absolute left-0 mt-2 w-full bg-white border-2 border-blue-600 rounded-lg shadow-lg z-20">
                          <input
                            type="text"
                            placeholder="Search groups..."
                            value={composeGroupSearchText}
                            onChange={(e) => setComposeGroupSearchText(e.target.value)}
                            className="w-full px-4 py-2 border-b border-blue-200 bg-white text-indigo-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-0 text-sm rounded-t-lg"
                          />
                        <div className="p-4 space-y-2 max-h-64 overflow-y-auto">
                            {groupFilteredOptions.length === 0 ? (
                              <p className="text-gray-400 text-sm text-center py-2">No groups found</p>
                            ) : (
                              groupFilteredOptions.map((group: any) => (
                              <label key={group.value} className="flex items-center cursor-pointer hover:bg-blue-50 p-2 rounded">
                                <input
                                  type="radio"
                                  name="group"
                                  value={group.value}
                                  checked={composeGroup === String(group.value)}
                                  onChange={(e) => {
                                    setComposeGroup(e.target.value);
                                    setComposeGroupDropdownOpen(false);
                                    setComposeGroupSearchText("");
                                  }}
                                  className="w-4 h-4 text-blue-600 cursor-pointer"
                                />
                                <span className="ml-2 text-indigo-900 text-sm">{group.label}</span>
                              </label>
                              ))
                            )}
                        </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Client Selection */}
                  <div className="mb-6">
                    <label className="block text-sm font-bold text-indigo-900 mb-2">Client (Optional)</label>
                    <div className="relative" ref={composeClientDropdownRef}>
                      <button
                        onClick={() => setComposeClientDropdownOpen(!composeClientDropdownOpen)}
                        disabled={!composeGroup}
                        className={`w-full px-4 py-2 rounded-lg border-2 text-indigo-900 text-left font-medium flex justify-between items-center transition ${
                          !composeGroup 
                            ? "border-gray-300 bg-gray-100 cursor-not-allowed opacity-50" 
                            : "border-blue-600 bg-white hover:bg-blue-50 cursor-pointer"
                        }`}
                      >
                        <span>{composeClient ? composeClients.find((c: any) => c.client_id === parseInt(composeClient))?.legal_name || "Select..." : "Select Client (All if not selected)..."}</span>
                        <svg className={`w-4 h-4 transition-transform ${composeClientDropdownOpen ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                        </svg>
                      </button>

                      {composeClientDropdownOpen && composeGroup && (
                        <div className="absolute left-0 mt-2 w-full bg-white border-2 border-blue-600 rounded-lg shadow-lg z-20">
                          <div className="p-4 space-y-2 max-h-64 overflow-y-auto">
                            <label className="flex items-center cursor-pointer hover:bg-blue-50 p-2 rounded">
                              <input
                                type="radio"
                                name="client"
                                value=""
                                checked={!composeClient}
                                onChange={() => {
                                  setComposeClient("");
                                  setComposeClientDropdownOpen(false);
                                }}
                                className="w-4 h-4 text-blue-600 cursor-pointer"
                              />
                              <span className="ml-2 text-indigo-900 text-sm font-semibold">All Clients in Group</span>
                            </label>
                            {composeClients.map((client: any) => (
                              <label key={client.client_id} className="flex items-center cursor-pointer hover:bg-blue-50 p-2 rounded">
                                <input
                                  type="radio"
                                  name="client"
                                  value={client.client_id}
                                  checked={composeClient === String(client.client_id)}
                                  onChange={() => {
                                    setComposeClient(String(client.client_id));
                                    setComposeClientDropdownOpen(false);
                                  }}
                                  className="w-4 h-4 text-blue-600 cursor-pointer"
                                />
                                <span className="ml-2 text-indigo-900 text-sm">{client.legal_name}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* TO Field */}
                  <div className="mb-6">
                    <label className="block text-sm font-bold text-indigo-900 mb-2">To <span className="text-red-600">*</span></label>
                    <div className={`border-2 rounded-lg p-3 min-h-10 max-h-24 overflow-y-auto transition ${
                      !composeGroup 
                        ? "border-gray-300 bg-gray-100" 
                        : "border-blue-600 bg-white"
                    }`}>
                      {composeToList.length === 0 ? (
                        <p className="text-gray-400 text-sm">No contacts selected</p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {composeToList.map((contact: any, idx: number) => (
                            <span key={idx} className="bg-blue-600 text-white px-3 py-1 rounded-full text-sm font-medium flex items-center gap-2">
                              {contact.contact_name} ({contact.email_id})
                              <button
                                onClick={() => setComposeToList(composeToList.filter((_, i) => i !== idx))}
                                className="hover:bg-blue-700 rounded-full p-0.5 transition"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                </svg>
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Available contacts to add to TO */}
                    {composeGroup && (contactsLoading ? (
                      <div className="mt-2 text-sm text-gray-500">Loading contacts...</div>
                    ) : (
                      <div className="mt-2 border border-blue-200 rounded-lg bg-blue-50">
                        <input
                          type="text"
                          placeholder="Search contacts..."
                          value={composeToSearchText}
                          onChange={(e) => setComposeToSearchText(e.target.value)}
                          className="w-full px-3 py-2 border-b border-blue-200 rounded-t-lg bg-white text-indigo-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-0 text-sm"
                        />
                        <div className="max-h-48 overflow-y-auto">
                          {toFilteredContacts.length === 0 ? (
                            <p className="text-gray-400 text-sm text-center py-3">
                              {composeToSearchText ? "No contacts found" : "All contacts already added"}
                            </p>
                          ) : (
                            toFilteredContacts.map((contact: any) => (
                              <button
                                key={contact.contact_id}
                                onClick={() => {
                                  setComposeToList([...composeToList, contact]);
                                  setComposeToSearchText("");
                                }}
                                className="w-full text-left px-3 py-2 hover:bg-blue-100 border-b border-blue-100 text-indigo-900 text-sm transition"
                              >
                                {contact.contact_name} - {contact.email_id}
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* CC Field */}
                  <div className="mb-6">
                    <label className="block text-sm font-bold text-indigo-900 mb-2">CC</label>
                    <div className={`border-2 rounded-lg p-3 min-h-10 max-h-24 overflow-y-auto transition ${
                      !composeGroup 
                        ? "border-gray-300 bg-gray-100" 
                        : "border-blue-600 bg-white"
                    }`}>
                      {composeCcList.length === 0 ? (
                        <p className="text-gray-400 text-sm">No contacts selected</p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {composeCcList.map((contact: any, idx: number) => (
                            <span key={idx} className="bg-indigo-600 text-white px-3 py-1 rounded-full text-sm font-medium flex items-center gap-2">
                              {contact.contact_name} ({contact.email_id})
                              <button
                                onClick={() => setComposeCcList(composeCcList.filter((_, i) => i !== idx))}
                                className="hover:bg-indigo-700 rounded-full p-0.5 transition"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                </svg>
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Available contacts to add to CC */}
                    {composeGroup && (contactsLoading ? (
                      <div className="mt-2 text-sm text-gray-500">Loading contacts...</div>
                    ) : (
                      <div className="mt-2 border border-blue-200 rounded-lg bg-blue-50">
                        <input
                          type="text"
                          placeholder="Search contacts..."
                          value={composeCcSearchText}
                          onChange={(e) => setComposeCcSearchText(e.target.value)}
                          className="w-full px-3 py-2 border-b border-blue-200 rounded-t-lg bg-white text-indigo-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-0 text-sm"
                        />
                        <div className="max-h-48 overflow-y-auto">
                          {ccFilteredContacts.length === 0 ? (
                            <p className="text-gray-400 text-sm text-center py-3">
                              {composeCcSearchText ? "No contacts found" : "All contacts already added"}
                            </p>
                          ) : (
                            ccFilteredContacts.map((contact: any) => (
                              <button
                                key={contact.contact_id}
                                onClick={() => {
                                  setComposeCcList([...composeCcList, contact]);
                                  setComposeCcSearchText("");
                                }}
                                className="w-full text-left px-3 py-2 hover:bg-blue-100 border-b border-blue-100 text-indigo-900 text-sm transition"
                              >
                                {contact.contact_name} - {contact.email_id}
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Subject */}
                  <div className="mb-6">
                    <label className="block text-sm font-bold text-indigo-900 mb-2">Subject <span className="text-red-600">*</span></label>
                    <input
                      type="text"
                      value={composeSubject}
                      onChange={(e) => setComposeSubject(e.target.value)}
                      disabled={!composeGroup}
                      placeholder="Enter subject..."
                      className={`w-full px-4 py-2 border-2 rounded-lg text-indigo-900 placeholder-gray-400 focus:outline-none transition ${
                        !composeGroup 
                          ? "border-gray-300 bg-gray-100 cursor-not-allowed" 
                          : "border-blue-600 bg-white focus:ring-2 focus:ring-blue-600 focus:ring-offset-0"
                      }`}
                    />
                  </div>

                  {/* Body */}
                  <div className="mb-6">
                    <label className="block text-sm font-bold text-indigo-900 mb-2">Body <span className="text-red-600">*</span></label>
                    <textarea
                      value={composeBody}
                      onChange={(e) => setComposeBody(e.target.value)}
                      disabled={!composeGroup}
                      placeholder="Type your mail content here..."
                      rows={6}
                      className={`w-full px-4 py-3 border-2 rounded-lg text-indigo-900 placeholder-gray-400 focus:outline-none resize-none transition ${
                        !composeGroup 
                          ? "border-gray-300 bg-gray-100 cursor-not-allowed" 
                          : "border-blue-600 bg-white focus:ring-2 focus:ring-blue-600 focus:ring-offset-0"
                      }`}
                    />
                  </div>

                  {/* Attachments */}
                  <div className="mb-6">
                    <label className="block text-sm font-bold text-indigo-900 mb-2">Attachments</label>
                    <div className={`border-2 border-dashed rounded-lg p-4 text-center transition cursor-pointer relative ${
                      !composeGroup
                        ? "border-gray-300 bg-gray-100 opacity-50 cursor-not-allowed"
                        : "border-blue-600 hover:bg-blue-100"
                    }`}>
                      <input
                        type="file"
                        multiple
                        disabled={!composeGroup}
                        onChange={(e) => {
                          const files = Array.from(e.target.files || []);
                          setComposeAttachments(prev => [...prev, ...files]);
                        }}
                        className="hidden"
                        id="composeFileInput"
                      />
                      <label htmlFor="composeFileInput" className={`cursor-pointer block ${!composeGroup ? "cursor-not-allowed" : ""}`}>
                        <div className={`font-semibold text-sm ${!composeGroup ? "text-gray-400" : "text-blue-600"}`}>📎 Click to browse or drag files</div>
                        <p className={`text-xs mt-1 ${!composeGroup ? "text-gray-400" : "text-gray-500"}`}>You can select multiple files</p>
                      </label>
                    </div>

                    {/* Attachments List */}
                    {composeAttachments.length > 0 && (
                      <div className="mt-4 space-y-2">
                        <p className="text-xs font-bold text-indigo-900">Selected Files ({composeAttachments.length}):</p>
                        {composeAttachments.map((file, idx) => (
                          <div key={idx} className="flex items-center justify-between bg-gray-50 p-3 rounded-lg border border-gray-200">
                            <div className="flex items-center flex-1">
                              <span className="text-blue-600 mr-2">📄</span>
                              <div className="flex-1">
                                <p className="text-sm font-semibold text-indigo-900">{file.name}</p>
                                <p className="text-xs text-gray-600">{(file.size / 1024).toFixed(2)} KB</p>
                              </div>
                            </div>
                            <button
                              onClick={() => {
                                setComposeAttachments(prev => prev.filter((_, i) => i !== idx));
                              }}
                              className="text-red-600 hover:text-red-800 transition text-sm font-bold"
                            >
                              ✕ Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Modal Footer with Buttons */}
                <div className="flex gap-3 justify-end p-8 border-t-2 border-gray-200 flex-shrink-0">
                  <button
                    onClick={() => {
                      setShowComposeModal(false);
                      setComposeGroup("");
                      setComposeClient("");
                      setComposeClients([]);
                      setComposeToList([]);
                      setComposeCcList([]);
                      setComposeSubject("");
                      setComposeBody("");
                      setComposeAttachments([]);
                      setAllContacts([]);
                      setComposeToSearchText("");
                      setComposeCcSearchText("");
                      setComposeGroupSearchText("");
                    }}
                    className="px-6 py-2 rounded-lg font-medium transition bg-gray-300 text-indigo-900 hover:bg-gray-400"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={submitCompose}
                    disabled={composeSending || !composeGroup || composeToList.length === 0 || !composeSubject.trim() || !composeBody.trim()}
                    className="px-6 py-2 rounded-lg font-medium transition bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                  >
                    {composeSending ? (
                      <>
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white inline-block"></div>
                        Sending...
                      </>
                    ) : (
                      "✉️ Send Mail"
                    )}
                  </button>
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
                          if (bulkOperationType === 'create-task') {
                            setBulkOperationType(null);
                            setBulkMailList([]);
                          }
                        }}
                        className="px-4 py-1.5 rounded-lg text-sm font-medium transition bg-gray-300 text-indigo-900 hover:bg-gray-400"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={bulkOperationType === 'create-task' ? submitBulkCreateTask : submitCreateTask}
                        disabled={taskLoading}
                        className="px-4 py-1.5 rounded-lg text-sm font-medium transition bg-indigo-900 text-white hover:bg-indigo-800 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {taskLoading ? (
                          <>
                            <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white inline-block mr-2"></div>
                            {bulkOperationType === 'create-task' ? 'Creating...' : 'Creating...'}
                          </>
                        ) : (
                          bulkOperationType === 'create-task' ? `Create Task (${bulkMailList.length})` : 'Create Task'
                        )}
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
                            onClick={bulkOperationType === 'update-task' ? submitBulkUpdateTask : submitTaskUpdate}
                            disabled={taskUpdateLoading || !selectedTask}
                            className="px-4 py-1.5 rounded-lg text-sm font-medium transition bg-indigo-900 text-white hover:bg-indigo-800 disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {taskUpdateLoading ? (
                              <>
                                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white inline-block mr-2"></div>
                                Updating...
                              </>
                            ) : (
                              bulkOperationType === 'update-task' ? `Update Task (${bulkMailList.length})` : 'Update Task'
                            )}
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