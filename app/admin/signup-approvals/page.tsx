"use client";

import { useState, useEffect } from "react";
import { useLOV } from "@/app/hooks/useLOV";

export default function SignupApprovalsPage() {
  const [approvals, setApprovals] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedApproval, setSelectedApproval] = useState<any>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<any>({});
  const [ksvLogo, setKsvLogo] = useState<string | null>(null);
  const [caLogo, setCaLogo] = useState<string | null>(null);
  const [showApprovalModal, setShowApprovalModal] = useState(false);
  const [approvalForm, setApprovalForm] = useState<any>({
    employee_category: "",
    employee_role: "",
    official_email: "",
    password: "",
    start_date: "",
  });

  // Fetch LOV data
  const { data: lovData } = useLOV([
    "Blood Group",
    "Marital Status",
    "Employee Type",//Employee Category
    "Role",//Employee Role
  ]);

  const bloodGroups = lovData["Blood Group"] || [];
  const maritalStatuses = lovData["Marital Status"] || [];
  const employeeCategories = lovData["Employee Type"] || [];
  const employeeRoles = lovData["Role"] || [];

  useEffect(() => {
    fetchLogos();
    fetchApprovals();
  }, []);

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
      console.error("Logo fetch failed", err);
    }
  };

  const fetchApprovals = async () => {
    try {
      setLoading(true);
      
      // GraphQL query to fetch pending employee applications
      const query = `
        query GetPendingApprovals {
          hr_emp_appl_t(where: {status: {_eq: "Pending"}}) {
            int_id
            first_name
            middle_name
            last_name
            date_of_birth
          }
        }
      `;

      const response = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });

      const result = await response.json();

      if (result.data?.hr_emp_appl_t) {
        // Format the data to match component requirements
        const formattedApprovals = result.data.hr_emp_appl_t.map((item: any) => ({
          int_id: item.int_id,
          first_name: item.first_name,
          middle_name: item.middle_name,
          last_name: item.last_name,
          dob: item.date_of_birth,
          status: "Pending",
        }));

        setApprovals(formattedApprovals);
        if (formattedApprovals.length > 0) {
          setSelectedApproval(formattedApprovals[0]);
          // Fetch full details for selected approval
          fetchApprovalDetails(formattedApprovals[0].int_id);
        }
      } else if (result.errors) {
        console.error("GraphQL errors:", result.errors);
        console.error("Full response:", result);
      }
    } catch (err) {
      console.error("Failed to fetch approvals:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchApprovalDetails = async (intId: number) => {
    try {
      const query = `
        query GetApprovalDetails($intid: Int) {
          hr_emp_appl_t(where: {int_id: {_eq: $intid}}) {
            first_name
            middle_name
            last_name
            date_of_birth
            marital_status
            sex
            blood_type
            pan
            ct_number
            ct_email
            fk_emp_int_docs_v {
              attachment_id
              attach_bkt
              attach_path
              attach_url
              attachment_type_id
              fk_12_emp_int_doc_typ_v {
                value
              }
            }
          }
        }
      `;

      const response = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          query,
          variables: { intid: intId }
        }),
      });

      const result = await response.json();

      if (result.data?.hr_emp_appl_t?.[0]) {
        const item = result.data.hr_emp_appl_t[0];
        
        // Extract photo and resume from attachments based on document type
        let photoUrl = "";
        let resumeUrl = "";
        const attachments = item.fk_emp_int_docs_v || [];
        
        attachments.forEach((attachment: any) => {
          const docType = attachment.fk_12_emp_int_doc_typ_v?.value?.toLowerCase() || "";
          const fileUrl = attachment.attach_url; // Minio returns full pre-signed URL
          
          if (docType.includes("photo")) {
            photoUrl = fileUrl;
          } else if (docType.includes("resume")) {
            resumeUrl = fileUrl;
          }
        });
        
        const detailedApproval = {
          int_id: intId,
          first_name: item.first_name,
          middle_name: item.middle_name,
          last_name: item.last_name,
          dob: item.date_of_birth,
          marital_status: item.marital_status,
          sex: item.sex,
          blood_group: item.blood_type,
          pan: item.pan,
          contact_no: item.ct_number,
          office_email: item.ct_email,
          employee_category: "",
          employee_role: "",
          official_email: "",
          password: "",
          start_date: "",
          photo_url: photoUrl,
          resume_url: resumeUrl,
          attachments: attachments,
          status: "Pending",
        };
        setSelectedApproval(detailedApproval);
        setEditForm(detailedApproval);
      } else if (result.errors) {
        console.error("Full GraphQL Response:", JSON.stringify(result, null, 2));
        console.error("GraphQL Error Details:", result.errors.map((e: any) => ({
          message: e.message,
          extensions: e.extensions
        })));
        alert(`Failed to load application details: ${result.errors[0]?.message || 'Unknown error'}`);
      }
    } catch (err) {
      console.error("Failed to fetch approval details:", err);
      alert("Error loading application details");
    }
  };

  const handleEditChange = (field: string, value: any) => {
    setEditForm({ ...editForm, [field]: value });
  };

  const handleSaveApproval = () => {
    // Update the selectedApproval with edited values
    const updatedApproval = {
      ...selectedApproval,
      first_name: editForm.first_name,
      middle_name: editForm.middle_name,
      last_name: editForm.last_name,
      dob: editForm.dob,
      marital_status: editForm.marital_status,
      sex: editForm.sex,
      blood_group: editForm.blood_group,
      pan: editForm.pan,
      contact_no: editForm.contact_no,
      office_email: editForm.office_email,
    };
    setSelectedApproval(updatedApproval);
    
    // Update the approvals list to reflect the change in the sidebar
    setApprovals(approvals.map(app => 
      app.int_id === selectedApproval.int_id 
        ? { ...app, first_name: editForm.first_name, middle_name: editForm.middle_name, last_name: editForm.last_name }
        : app
    ));
    
    setIsEditing(false);
    alert("Changes saved successfully!");
  };

  const handleApproveClick = () => {
    setShowApprovalModal(true);
  };

  const handleApprovalModalChange = (field: string, value: any) => {
    setApprovalForm({ ...approvalForm, [field]: value });
  };

  const handleApprove = async () => {
    try {
      if (!approvalForm.employee_category || !approvalForm.employee_role || !approvalForm.official_email || !approvalForm.password || !approvalForm.start_date) {
        alert("Please fill in all employee details before approving!");
        return;
      }

      // Step 1: Create employee record in hr_employee_t
      const createEmployeeMutation = `
        mutation CreateEmployee(
          $firstName: String!
          $middleName: String
          $lastName: String!
          $dob: date
          $maritalStatus: Int
          $sex: String
          $bloodType: Int
          $pan: String
          $ctNumber: bigint!
          $ctEmail: String!
        ) {
          insert_hr_employee_t(objects: [{
            first_name: $firstName
            middle_name: $middleName
            last_name: $lastName
            date_of_birth: $dob
            marital_status: $maritalStatus
            sex: $sex
            blood_type: $bloodType
            pan: $pan
            ct_number: $ctNumber
            ct_email: $ctEmail
          }]) {
            returning {
              employee_id
            }
          }
        }
      `;

      const employeeResponse = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: createEmployeeMutation,
          variables: {
            firstName: selectedApproval.first_name,
            middleName: selectedApproval.middle_name,
            lastName: selectedApproval.last_name,
            dob: selectedApproval.dob,
            maritalStatus: selectedApproval.marital_status,
            sex: selectedApproval.sex,
            bloodType: selectedApproval.blood_group,
            pan: selectedApproval.pan,
            ctNumber: parseInt(selectedApproval.contact_no) || 0,
            ctEmail: approvalForm.official_email,
          },
        }),
      });

      const employeeResult = await employeeResponse.json();

      if (!employeeResult.data?.insert_hr_employee_t) {
        console.error("Failed to create employee - Full Response:", JSON.stringify(employeeResult, null, 2));
        const errorMsg = employeeResult.errors?.[0]?.message || "Unknown error";
        alert(`Failed to create employee: ${errorMsg}`);
        return;
      }

      const employeeId = employeeResult.data.insert_hr_employee_t.returning[0].employee_id;

      // Step 2: Create user record in user_t
      const createUserMutation = `
        mutation CreateUser($userName: String!, $startDate: date!, $employeeId: Int!) {
          insert_sysadmin_user_t(objects: [{
            user_name: $userName
            start_date: $startDate
            employee_id: $employeeId
          }]) {
            returning {
              user_id
            }
          }
        }
      `;

      // Format date to sv-SE format (YYYY-MM-DD)
      const formattedStartDate = new Date(approvalForm.start_date).toLocaleDateString("sv-SE");

      const userResponse = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: createUserMutation,
          variables: {
            userName: approvalForm.official_email,
            startDate: formattedStartDate,
            employeeId: employeeId,
          },
        }),
      });

      const userResult = await userResponse.json();

      if (!userResult.data?.insert_sysadmin_user_t) {
        console.error("Failed to create user - Full Response:", JSON.stringify(userResult, null, 2));
        const errorMsg = userResult.errors?.[0]?.message || "Unknown error";
        alert(`Failed to create user: ${errorMsg}`);
        return;
      }

      // Step 3: Create employee role mapping in hr_emp_role_map_t
      const createRoleMutation = `
        mutation CreateEmployeeRole($empId: Int!, $roleId: Int!, $startDate: date!) {
          insert_hr_emp_role_map_t(objects: [{
            emp_id: $empId
            role_id: $roleId
            start_date: $startDate
          }]) {
            returning {
              role_map_id
            }
          }
        }
      `;

      const roleResponse = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: createRoleMutation,
          variables: {
            empId: employeeId,
            roleId: parseInt(approvalForm.employee_role) || 0,
            startDate: formattedStartDate,
          },
        }),
      });

      const roleResult = await roleResponse.json();

      if (!roleResult.data?.insert_hr_emp_role_map_t) {
        console.error("Failed to create employee role mapping - Full Response:", JSON.stringify(roleResult, null, 2));
        const roleErrorMsg = roleResult.errors?.[0]?.message || "Unknown error";
        console.error(`Error: ${roleErrorMsg}`);
        console.error("However, employee and user were created. Continuing with approval...");
      }

      // Step 4: Update application status to Approved
      const approveApplicationMutation = `
        mutation ApproveApplication($intid: Int!, $empId: Int!) {
          update_hr_emp_appl_t_by_pk(
            pk_columns: { int_id: $intid }
            _set: { status: "Approved", employee_id: $empId }
          ) {
            int_id
            status
          }
        }
      `;

      const approveResponse = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: approveApplicationMutation,
          variables: {
            intid: selectedApproval.int_id,
            empId: employeeId,
          },
        }),
      });

      const approveResult = await approveResponse.json();

      if (approveResult.data?.update_hr_emp_appl_t_by_pk) {
        alert("Application approved! Employee records created successfully.");
        setSelectedApproval(null);
        setShowApprovalModal(false);
        setApprovalForm({
          employee_category: "",
          employee_role: "",
          official_email: "",
          password: "",
          start_date: "",
        });
        fetchApprovals();
      } else if (approveResult.errors) {
        console.error("GraphQL errors:", approveResult.errors);
        alert("Application approved with some errors. Please verify employee records.");
      }
    } catch (err) {
      console.error("Failed to approve:", err);
      alert("Error approving application");
    }
  };

  const handleReject = async () => {
    try {
      // GraphQL mutation to reject application and update status
      const rejectionReason = prompt("Enter rejection reason (optional):");
      
      const mutation = `
        mutation RejectApplication($intid: Int!, $reason: String) {
          update_hr_emp_appl_t_by_pk(
            pk_columns: { int_id: $intid }
            _set: { status: "Rejected", rejection_reason: $reason }
          ) {
            int_id
            status
            rejection_reason
          }
        }
      `;

      const response = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: mutation,
          variables: {
            intid: selectedApproval.int_id,
            reason: rejectionReason,
          },
        }),
      });

      const result = await response.json();

      if (result.data?.update_hr_emp_appl_t_by_pk) {
        alert("Application rejected");
        setSelectedApproval(null);
        fetchApprovals();
      } else if (result.errors) {
        console.error("GraphQL errors:", result.errors);
        alert("Failed to reject application");
      }
    } catch (err) {
      console.error("Failed to reject:", err);
      alert("Error rejecting application");
    }
  };

  // Helper function to get LOV label from value
  const getLOVLabel = (lovArray: any[], value: any) => {
    if (!value && value !== 0) return "—";
    const item = lovArray.find(lov => String(lov.value) === String(value));
    return item?.label || value;
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return "—";
    try {
      const date = new Date(dateString);
      const day = String(date.getDate()).padStart(2, "0");
      const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const month = months[date.getMonth()];
      const year = date.getFullYear();
      return `${day}-${month}-${year}`;
    } catch (err) {
      return dateString;
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-indigo-500"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-50">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-white/80 backdrop-blur-xl border-b border-gray-200 shadow-sm">
        <div className="px-6 py-4 flex justify-between items-center">
          <div className="flex items-center gap-3">
            {ksvLogo && (
              <img src={ksvLogo} className="h-8 object-contain" />
            )}
            <div>
              <h1 className="text-xl font-bold text-gray-900">
                Signup Approvals
              </h1>
              <p className="text-xs text-gray-500">
                Review and approve signup applications
              </p>
            </div>
          </div>
        </div>
      </header>

      <div className="p-6 md:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Pending Approvals List */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100 max-h-[calc(100vh-200px)] overflow-y-auto">
              <h2 className="text-lg font-bold text-gray-900 mb-4">
                Pending Applications
              </h2>
              {approvals.length === 0 ? (
                <p className="text-gray-500 text-sm">
                  No pending applications
                </p>
              ) : (
                <div className="space-y-2">
                  {approvals.map((approval) => (
                    <button
                      key={approval.int_id}
                      onClick={() => {
                        setSelectedApproval(approval);
                        fetchApprovalDetails(approval.int_id);
                        setIsEditing(false);
                      }}
                      className={`w-full text-left p-3 rounded-lg transition-all border-2 ${
                        selectedApproval?.int_id === approval.int_id
                          ? "border-indigo-600 bg-indigo-50"
                          : "border-gray-200 hover:border-indigo-300 bg-white"
                      }`}
                    >
                      <p className="font-semibold text-gray-900 text-sm">
                        {approval.first_name} {approval.middle_name} {approval.last_name}
                      </p>
                      <p className="text-xs text-gray-400 mt-1">
                        ID: {approval.int_id}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Approval Detail View */}
          {selectedApproval && (
            <div className="lg:col-span-2 space-y-6">
              {/* Personal Information */}
              <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
                <div className="flex justify-between items-center mb-6">
                  <h2 className="text-lg font-bold text-gray-900">
                    Personal Information
                  </h2>
                  <button
                    onClick={() => {
                      if (isEditing) {
                        setEditForm(selectedApproval);
                      }
                      setIsEditing(!isEditing);
                    }}
                    className="px-4 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition-all text-sm font-medium"
                  >
                    {isEditing ? "Cancel" : "Edit"}
                  </button>
                </div>

                {isEditing ? (
                  <div className="flex gap-6 mb-6">
                    {selectedApproval.photo_url && (
                      <div className="flex-shrink-0">
                        <img
                          src={selectedApproval.photo_url}
                          alt="Applicant Photo"
                          className="w-24 h-24 rounded-lg object-cover border-2 border-gray-200 shadow-md"
                          onError={(e) => {
                            e.currentTarget.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='96' height='96'%3E%3Crect fill='%23e5e7eb' width='96' height='96'/%3E%3Ctext x='50%25' y='50%25' text-anchor='middle' dy='.3em' fill='%23999' font-size='12'%3ENo Photo%3C/text%3E%3C/svg%3E";
                          }}
                        />
                      </div>
                    )}
                    <div className="flex-grow space-y-4">
                    {/* First Name & Last Name & Middle Name */}
                    <div className="grid grid-cols-3 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          First Name
                        </label>
                        <input
                          type="text"
                          value={editForm.first_name || ""}
                          onChange={(e) =>
                            handleEditChange("first_name", e.target.value)
                          }
                          className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Middle Name
                        </label>
                        <input
                          type="text"
                          value={editForm.middle_name || ""}
                          onChange={(e) =>
                            handleEditChange("middle_name", e.target.value)
                          }
                          className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Last Name
                        </label>
                        <input
                          type="text"
                          value={editForm.last_name || ""}
                          onChange={(e) =>
                            handleEditChange("last_name", e.target.value)
                          }
                          className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900 bg-white"
                        />
                      </div>
                    </div>

                    {/* Date of Birth & Sex */}
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Date of Birth
                        </label>
                        <input
                          type="date"
                          value={editForm.dob || ""}
                          onChange={(e) =>
                            handleEditChange("dob", e.target.value)
                          }
                          className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Sex
                        </label>
                        <select
                          value={editForm.sex || ""}
                          onChange={(e) =>
                            handleEditChange("sex", e.target.value)
                          }
                          className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900 bg-white"
                        >
                          <option value="">Select Sex</option>
                          <option value="M">Male</option>
                          <option value="F">Female</option>
                        </select>
                      </div>
                    </div>

                    {/* Blood Group & Marital Status */}
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Blood Group
                        </label>
                        <select
                          value={editForm.blood_group || ""}
                          onChange={(e) =>
                            handleEditChange("blood_group", e.target.value)
                          }
                          className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900 bg-white"
                        >
                          <option value="">Select Blood Group</option>
                          {bloodGroups.map((bg: any) => (
                            <option key={bg.value} value={bg.value}>
                              {bg.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Marital Status
                        </label>
                        <select
                          value={editForm.marital_status || ""}
                          onChange={(e) =>
                            handleEditChange("marital_status", e.target.value)
                          }
                          className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900 bg-white"
                        >
                          <option value="">Select Marital Status</option>
                          {maritalStatuses.map((ms: any) => (
                            <option key={ms.value} value={ms.value}>
                              {ms.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* PAN & Contact Number */}
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          PAN
                        </label>
                        <input
                          type="text"
                          value={editForm.pan || ""}
                          onChange={(e) =>
                            handleEditChange("pan", e.target.value)
                          }
                          className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Contact Number
                        </label>
                        <input
                          type="tel"
                          value={editForm.contact_no || ""}
                          onChange={(e) =>
                            handleEditChange("contact_no", e.target.value)
                          }
                          className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900 bg-white"
                        />
                      </div>
                    </div>

                    {/* Office Email */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Office Email
                      </label>
                      <input
                        type="email"
                        value={editForm.office_email || ""}
                        onChange={(e) =>
                          handleEditChange("office_email", e.target.value)
                        }
                        className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900 bg-white"
                        placeholder="employee@company.com"
                      />
                    </div>

                    <button
                      onClick={handleSaveApproval}
                      className="w-full px-4 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition-all font-medium"
                    >
                      Save Changes
                    </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex gap-6">
                    {/* Left: Personal Information Fields */}
                    <div className="flex-grow grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-xs text-gray-500 font-medium">
                          First Name
                        </p>
                        <p className="text-sm font-medium text-gray-900">
                          {selectedApproval.first_name}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 font-medium">
                          Middle Name
                        </p>
                        <p className="text-sm font-medium text-gray-900">
                          {selectedApproval.middle_name || "—"}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 font-medium">
                          Last Name
                        </p>
                        <p className="text-sm font-medium text-gray-900">
                          {selectedApproval.last_name}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 font-medium">DOB</p>
                        <p className="text-sm font-medium text-gray-900">
                          {formatDate(selectedApproval.dob)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 font-medium">Sex</p>
                        <p className="text-sm font-medium text-gray-900">
                          {selectedApproval.sex === "M" ? "Male" : selectedApproval.sex === "F" ? "Female" : selectedApproval.sex}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 font-medium">
                          Blood Group
                        </p>
                        <p className="text-sm font-medium text-gray-900">
                          {getLOVLabel(bloodGroups, selectedApproval.blood_group)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 font-medium">PAN</p>
                        <p className="text-sm font-medium text-gray-900">
                          {selectedApproval.pan}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 font-medium">
                          Marital Status
                        </p>
                        <p className="text-sm font-medium text-gray-900">
                          {getLOVLabel(maritalStatuses, selectedApproval.marital_status)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 font-medium">
                          Contact Number
                        </p>
                        <p className="text-sm font-medium text-gray-900">
                          {selectedApproval.contact_no}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 font-medium">
                          Office Email
                        </p>
                        <p className="text-sm font-medium text-gray-900">
                          {selectedApproval.office_email}
                        </p>
                      </div>
                    </div>

                    {/* Right: Photo Display */}
                    <div className="flex-shrink-0">
                      {selectedApproval.photo_url ? (
                        <img
                          src={selectedApproval.photo_url}
                          alt="Applicant Photo"
                          className="w-32 h-32 rounded-lg object-cover border-2 border-gray-200 shadow-md"
                          onError={(e) => {
                            e.currentTarget.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='128' height='128'%3E%3Crect fill='%23e5e7eb' width='128' height='128'/%3E%3Ctext x='50%25' y='50%25' text-anchor='middle' dy='.3em' fill='%23999' font-size='12'%3ENo Photo%3C/text%3E%3C/svg%3E";
                          }}
                        />
                      ) : (
                        <div className="w-32 h-32 rounded-lg border-2 border-dashed border-gray-300 flex items-center justify-center bg-gray-50">
                          <p className="text-gray-400 text-xs text-center">No photo</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Attachments Section */}
              {!isEditing && selectedApproval?.attachments && selectedApproval.attachments.length > 0 && (
                <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
                  <h2 className="text-lg font-bold text-gray-900 mb-6">
                    Attachments
                  </h2>
                  <div className="space-y-3">
                    {selectedApproval.attachments.map((attachment: any) => (
                      <div
                        key={attachment.attachment_id}
                        className="flex items-center justify-between p-3 rounded-lg border border-gray-200 hover:border-indigo-300 transition-all"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-gray-600 text-sm font-medium">
                            {attachment.fk_12_emp_int_doc_typ_v?.value || "Document"}
                          </span>
                        </div>
                        <a
                          href={attachment.attach_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1 rounded-lg bg-indigo-100 text-indigo-700 hover:bg-indigo-200 transition-all text-xs font-medium"
                        >
                          View
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              {!isEditing && (
                <div className="flex gap-3">
                  <button
                    onClick={handleApproveClick}
                    className="flex-1 px-6 py-3 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition-all font-medium"
                  >
                    ✓ Approve
                  </button>
                  <button
                    onClick={handleReject}
                    className="flex-1 px-6 py-3 rounded-lg bg-red-600 text-white hover:bg-red-700 transition-all font-medium"
                  >
                    ✕ Reject
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Approval Modal */}
      {showApprovalModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6">
            <h2 className="text-xl font-bold text-gray-900 mb-6">Approve Application</h2>
            <p className="text-sm text-gray-600 mb-6">Please provide employee details to complete the approval</p>

            <div className="space-y-4">
              {/* Row 1: Employee Type & Role */}
              <div className="grid grid-cols-2 gap-4">
                {/* Employee Category */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Employee Type *
                  </label>
                  <select
                    value={approvalForm.employee_category || ""}
                    onChange={(e) => handleApprovalModalChange("employee_category", e.target.value)}
                    className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-emerald-500 focus:border-transparent text-gray-900 bg-white"
                  >
                    <option value="">Select Type</option>
                    {employeeCategories.map((cat: any) => (
                      <option key={cat.value} value={cat.value}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Employee Role */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Role *
                  </label>
                  <select
                    value={approvalForm.employee_role || ""}
                    onChange={(e) => handleApprovalModalChange("employee_role", e.target.value)}
                    className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-emerald-500 focus:border-transparent text-gray-900 bg-white"
                  >
                    <option value="">Select Role</option>
                    {employeeRoles.map((role: any) => (
                      <option key={role.value} value={role.value}>
                        {role.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Row 2: Official Email & Password */}
              <div className="grid grid-cols-2 gap-4">
                {/* Official Email */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Official Email *
                  </label>
                  <input
                    type="email"
                    value={approvalForm.official_email || ""}
                    onChange={(e) => handleApprovalModalChange("official_email", e.target.value)}
                    className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-emerald-500 focus:border-transparent text-gray-900 bg-white"
                    placeholder="employee@company.com"
                  />
                </div>

                {/* Password */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Password *
                  </label>
                  <input
                    type="password"
                    value={approvalForm.password || ""}
                    onChange={(e) => handleApprovalModalChange("password", e.target.value)}
                    className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-emerald-500 focus:border-transparent text-gray-900 bg-white"
                    placeholder="••••••••"
                  />
                </div>
              </div>

              {/* Row 3: Start Date (Full Width) */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Start Date *
                </label>
                <input
                  type="date"
                  value={approvalForm.start_date || ""}
                  onChange={(e) => handleApprovalModalChange("start_date", e.target.value)}
                  className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-emerald-500 focus:border-transparent text-gray-900 bg-white"
                />
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex gap-3 mt-8">
              <button
                onClick={() => setShowApprovalModal(false)}
                className="flex-1 px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 transition-all font-medium"
              >
                Cancel
              </button>
              <button
                onClick={handleApprove}
                className="flex-1 px-4 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition-all font-medium"
              >
                Approve & Create
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
