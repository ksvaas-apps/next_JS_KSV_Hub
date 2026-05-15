"use client";

import { useState, useEffect } from "react";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import PageHeader from "../../components/PageHeader";

interface Employee {
  employee_id: number;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  start_date: string;
  emp_number: string | null;
}

interface EmployeeDetails extends Employee {
  end_date: string | null;
  active_flag: boolean;
  terminated_flag: boolean;
  ct_email: string | null;
  pan: string | null;
}

interface UserRecord {
  user_id: number;
  user_name: string;
  start_date: string | null;
  end_date: string | null;
  active_flag: boolean;
}

interface RoleMapRecord {
  role_map_id: number;
  role_id: number;
  role_name: string;
  start_date: string | null;
  end_date: string | null;
  active_flag: boolean;
}

export default function EmployeeDeactivationPage() {
  const { data: session } = useSession();
  const userId = (session?.user as any)?.userId ?? null;

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [filteredEmployees, setFilteredEmployees] = useState<Employee[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeDetails | null>(null);
  const [userRecords, setUserRecords] = useState<UserRecord[]>([]);
  const [roleMapRecords, setRoleMapRecords] = useState<RoleMapRecord[]>([]);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);

  // Deactivation form
  const [endDate, setEndDate] = useState("");
  const [msLoginDeactivated, setMsLoginDeactivated] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  useEffect(() => {
    fetchActiveEmployees();
  }, []);

  useEffect(() => {
    if (searchTerm.trim() === "") {
      setFilteredEmployees(employees);
    } else {
      const lower = searchTerm.toLowerCase();
      setFilteredEmployees(
        employees.filter(
          (e) =>
            e.first_name?.toLowerCase().includes(lower) ||
            e.middle_name?.toLowerCase().includes(lower) ||
            e.last_name?.toLowerCase().includes(lower) ||
            e.emp_number?.toLowerCase().includes(lower)
        )
      );
    }
  }, [searchTerm, employees]);

  const fetchActiveEmployees = async () => {
    try {
      setLoading(true);
      const query = `
        query GetActiveEmployees {
          hr_employee_t(where: {active_flag: {_eq: true}}, order_by: {first_name: asc}) {
            employee_id
            first_name
            middle_name
            last_name
            start_date
            emp_number
          }
        }
      `;
      const result = await gql(query);
      if (result?.hr_employee_t) {
        setEmployees(result.hr_employee_t);
        setFilteredEmployees(result.hr_employee_t);
      }
    } catch (err) {
      console.error("Failed to fetch employees:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchEmployeeDetails = async (empId: number) => {
    try {
      setDetailsLoading(true);
      setDetailsError(null);
      setSelectedEmployee(null);
      setUserRecords([]);
      setRoleMapRecords([]);
      setEndDate("");
      setMsLoginDeactivated(false);

      // ── Query 1: employee + role map + LOV (no sysadmin tables) ─────────────
      const mainQuery = `
        query GetEmployeeDetails($empId: Int!) {
          hr_employee_t_by_pk(employee_id: $empId) {
            employee_id
            first_name
            middle_name
            last_name
            start_date
            end_date
            active_flag
            terminated_flag
            ct_email
            pan
            emp_number
          }
          hr_emp_role_map_t(where: {emp_id: {_eq: $empId}, active_flag: {_eq: true}}) {
            role_map_id
            role_id
            start_date
            end_date
            active_flag
          }
          common_lov_t(where: {field_name: {_eq: "Role"}, active_flag: {_eq: true}}) {
            lov_id
            value
          }
        }
      `;

      const result = await gql(mainQuery, { empId });

      if (!result?.hr_employee_t_by_pk) {
        setDetailsError("Could not load employee details.");
        return;
      }
      setSelectedEmployee(result.hr_employee_t_by_pk);
      const roleLov: any[] = result?.common_lov_t || [];
      setRoleMapRecords(
        (result?.hr_emp_role_map_t || []).map((r: any) => ({
          ...r,
          role_name: roleLov.find((l) => l.lov_id === r.role_id)?.value ?? `Role ID ${r.role_id}`,
        }))
      );

      // ── Query 2: sysadmin user account (separate — requires admin Hasura role) ──
      try {
        const userQuery = `
          query GetEmployeeUsers($empId: Int!) {
            sysadmin_user_t(where: {employee_id: {_eq: $empId}, active_flag: {_eq: true}}) {
              user_id
              user_name
              start_date
              end_date
              active_flag
            }
          }
        `;
        const userResult = await gql(userQuery, { empId });
        setUserRecords(userResult?.sysadmin_user_t || []);
      } catch (userErr) {
        // Non-blocking: user account info is informational only.
        // If the Hasura role doesn't have access to sysadmin_user_t, ignore.
        console.warn("Could not load user account records:", userErr);
      }
    } catch (err) {
      console.error("Failed to fetch employee details:", err);
      setDetailsError("Error loading employee details. Please try again.");
    } finally {
      setDetailsLoading(false);
    }
  };

  const handleDeactivateClick = () => {
    if (!endDate) {
      alert("Please enter an end date.");
      return;
    }
    if (!msLoginDeactivated) {
      alert("Please confirm that the Microsoft login has been deactivated before proceeding.");
      return;
    }
    setShowConfirmModal(true);
  };

  const handleConfirmDeactivation = async () => {
    if (!selectedEmployee) return;
    setShowConfirmModal(false);
    setDeactivating(true);

    try {
      const now = new Date().toISOString();

      // Step 1: End-date and deactivate employee_t
      const deactivateEmployeeMutation = `
        mutation DeactivateEmployee($empId: Int!, $endDate: date!, $updatedBy: Int, $now: timestamptz!) {
          update_hr_employee_t_by_pk(
            pk_columns: { employee_id: $empId }
            _set: {
              end_date: $endDate
              active_flag: false
              terminated_flag: true
              last_updated_by: $updatedBy
              last_updated_date: $now
            }
          ) {
            employee_id
          }
        }
      `;

      const empResult = await gql(deactivateEmployeeMutation, {
        empId: selectedEmployee.employee_id,
        endDate,
        updatedBy: userId,
        now,
      });

      if (!empResult?.update_hr_employee_t_by_pk) {
        alert("Failed to deactivate employee record. Please try again.");
        return;
      }

      // Step 2: End-date and deactivate user_t
      const deactivateUserMutation = `
          mutation DeactivateUser($empId: Int!, $endDate: date!, $updatedBy: Int, $now: timestamptz!) {
            update_sysadmin_user_t(
              where: { employee_id: { _eq: $empId } }
              _set: {
                end_date: $endDate
                active_flag: false
                last_updated_by: $updatedBy
                last_updated_date: $now
              }
            ) {
              affected_rows
            }
          }
        `;
      await gql(deactivateUserMutation, {
        empId: selectedEmployee.employee_id,
        endDate,
        updatedBy: userId,
        now,
      });

      // Step 3: End-date and deactivate role mappings
      const deactivateRolesMutation = `
          mutation DeactivateRoles($empId: Int!, $endDate: date!, $updatedBy: Int, $now: timestamptz!) {
            update_hr_emp_role_map_t(
              where: { emp_id: { _eq: $empId } }
              _set: {
                end_date: $endDate
                active_flag: false
                last_updated_by: $updatedBy
                last_updated_date: $now
              }
            ) {
              affected_rows
            }
          }
        `;
      await gql(deactivateRolesMutation, {
        empId: selectedEmployee.employee_id,
        endDate,
        updatedBy: userId,
        now,
      });

      alert(
        `Employee ${selectedEmployee.first_name} ${selectedEmployee.last_name} has been successfully deactivated.`
      );
      setSelectedEmployee(null);
      setUserRecords([]);
      setRoleMapRecords([]);
      setEndDate("");
      setMsLoginDeactivated(false);
      fetchActiveEmployees();
    } catch (err) {
      console.error("Deactivation failed:", err);
      alert("An error occurred during deactivation. Please check and try again.");
    } finally {
      setDeactivating(false);
    }
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return "—";
    try {
      const date = new Date(dateString);
      const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      return `${String(date.getDate()).padStart(2, "0")}-${months[date.getMonth()]}-${date.getFullYear()}`;
    } catch {
      return dateString;
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-red-600 mx-auto mb-3"></div>
          <p className="text-slate-500 text-xs">Loading employees...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-50">
      <PageHeader category="Admin" title="Employee Deactivation" sticky />

      <div className="p-6 md:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Active Employees List */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
              <h2 className="text-lg font-bold text-gray-900 mb-4">Active Employees</h2>
              <input
                type="text"
                placeholder="Search by name or emp no..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full px-4 py-2 rounded-lg border border-gray-300 text-sm mb-4 focus:ring-2 focus:ring-red-400 focus:border-transparent text-gray-900 bg-white"
              />
              <div className="space-y-2 max-h-[calc(100vh-300px)] overflow-y-auto">
                {filteredEmployees.length === 0 ? (
                  <p className="text-gray-500 text-sm">No active employees found.</p>
                ) : (
                  filteredEmployees.map((emp) => (
                    <button
                      key={emp.employee_id}
                      onClick={() => fetchEmployeeDetails(emp.employee_id)}
                      className={`w-full text-left p-3 rounded-lg transition-all border-2 ${
                        selectedEmployee?.employee_id === emp.employee_id
                          ? "border-red-500 bg-red-50"
                          : "border-gray-200 hover:border-red-300 bg-white"
                      }`}
                    >
                      <p className="font-semibold text-gray-900 text-sm">
                        {emp.first_name}
                        {emp.middle_name ? ` ${emp.middle_name}` : ""} {emp.last_name}
                      </p>
                      <p className="text-xs text-gray-400 mt-1">
                        {emp.emp_number ? `Emp #: ${emp.emp_number}` : `ID: ${emp.employee_id}`}
                        {emp.start_date && ` · Since ${formatDate(emp.start_date)}`}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Deactivation Detail Panel */}
          <div className="lg:col-span-2 space-y-6">
            {!selectedEmployee && !detailsLoading && !detailsError && (
              <div className="bg-white rounded-2xl shadow-lg p-10 border border-gray-100 flex items-center justify-center min-h-[300px]">
                <p className="text-gray-400 text-sm">Select an employee to begin deactivation.</p>
              </div>
            )}

            {!selectedEmployee && !detailsLoading && detailsError && (
              <div className="bg-white rounded-2xl shadow-lg p-10 border border-red-100 flex items-center justify-center min-h-[300px]">
                <div className="text-center">
                  <p className="text-red-600 text-sm font-semibold">{detailsError}</p>
                  <p className="text-gray-400 text-xs mt-1">Please select the employee again to retry.</p>
                </div>
              </div>
            )}

            {detailsLoading && (
              <div className="bg-white rounded-2xl shadow-lg p-10 border border-gray-100 flex items-center justify-center min-h-[300px]">
                <div className="text-center">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-red-600 mx-auto mb-3"></div>
                  <p className="text-slate-500 text-xs">Loading details...</p>
                </div>
              </div>
            )}

            {selectedEmployee && !detailsLoading && (
              <>
                {/* Employee Info */}
                <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
                  <h2 className="text-lg font-bold text-gray-900 mb-4">Employee Information</h2>
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <p className="text-gray-500 text-xs font-medium uppercase tracking-wide">Full Name</p>
                      <p className="text-gray-900 font-semibold mt-1">
                        {selectedEmployee.first_name}
                        {selectedEmployee.middle_name ? ` ${selectedEmployee.middle_name}` : ""}{" "}
                        {selectedEmployee.last_name}
                      </p>
                    </div>
                    <div>
                      <p className="text-gray-500 text-xs font-medium uppercase tracking-wide">Employee ID</p>
                      <p className="text-gray-900 font-semibold mt-1">
                        {selectedEmployee.emp_number || `#${selectedEmployee.employee_id}`}
                      </p>
                    </div>
                    <div>
                      <p className="text-gray-500 text-xs font-medium uppercase tracking-wide">Start Date</p>
                      <p className="text-gray-900 font-semibold mt-1">{formatDate(selectedEmployee.start_date)}</p>
                    </div>
                    <div>
                      <p className="text-gray-500 text-xs font-medium uppercase tracking-wide">Email</p>
                      <p className="text-gray-900 font-semibold mt-1">{selectedEmployee.ct_email || "—"}</p>
                    </div>
                    <div>
                      <p className="text-gray-500 text-xs font-medium uppercase tracking-wide">PAN</p>
                      <p className="text-gray-900 font-semibold mt-1">{selectedEmployee.pan || "—"}</p>
                    </div>
                    <div>
                      <p className="text-gray-500 text-xs font-medium uppercase tracking-wide">Status</p>
                      <span className="inline-block mt-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
                        Active
                      </span>
                    </div>
                  </div>
                </div>

                {/* User Account Records */}
                <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
                  <h2 className="text-lg font-bold text-gray-900 mb-4">
                    User Account{" "}
                    <span className="text-sm font-normal text-gray-400">({userRecords.length} active)</span>
                  </h2>
                  {userRecords.length === 0 ? (
                    <p className="text-gray-400 text-sm">No active user accounts found.</p>
                  ) : (
                    <div className="space-y-2">
                      {userRecords.map((u) => (
                        <div
                          key={u.user_id}
                          className="flex items-center justify-between bg-gray-50 rounded-lg px-4 py-3 text-sm"
                        >
                          <div>
                            <p className="font-medium text-gray-900">{u.user_name}</p>
                            <p className="text-xs text-gray-400">
                              User ID: {u.user_id} · Start: {formatDate(u.start_date)}
                            </p>
                          </div>
                          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
                            Active
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Role Mapping Records */}
                <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
                  <h2 className="text-lg font-bold text-gray-900 mb-4">
                    Role Mappings{" "}
                    <span className="text-sm font-normal text-gray-400">({roleMapRecords.length} active)</span>
                  </h2>
                  {roleMapRecords.length === 0 ? (
                    <p className="text-gray-400 text-sm">No active role mappings found.</p>
                  ) : (
                    <div className="space-y-2">
                      {roleMapRecords.map((r) => (
                        <div
                          key={r.role_map_id}
                          className="flex items-center justify-between bg-gray-50 rounded-lg px-4 py-3 text-sm"
                        >
                          <div>
                            <p className="font-medium text-gray-900">{r.role_name}</p>
                            <p className="text-xs text-gray-400">
                              Map ID: {r.role_map_id} · Start: {formatDate(r.start_date)}
                            </p>
                          </div>
                          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
                            Active
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Deactivation Form */}
                <div className="bg-white rounded-2xl shadow-lg p-6 border border-red-100">
                  <h2 className="text-lg font-bold text-red-700 mb-6">Deactivation</h2>

                  {/* End Date */}
                  <div className="mb-5">
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      End Date <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full max-w-xs px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-red-400 focus:border-transparent text-gray-900 bg-white text-sm"
                    />
                    <p className="text-xs text-gray-400 mt-1">
                      Applied to: employee record, user account, and all active role mappings.
                    </p>
                  </div>

                  {/* Deactivation Checklist */}
                  <div className="mb-6">
                    <p className="text-sm font-medium text-gray-700 mb-3">Deactivation Checklist</p>
                    <div className="bg-gray-50 rounded-xl p-4 space-y-3 border border-gray-200">
                      {/* Employee record – auto */}
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked
                          readOnly
                          className="mt-0.5 h-4 w-4 rounded border-gray-300 text-indigo-600 cursor-default"
                        />
                        <div>
                          <p className="text-sm font-medium text-gray-700">Employee Record</p>
                          <p className="text-xs text-gray-400">
                            Set end date · active_flag = false · terminated_flag = true
                          </p>
                        </div>
                      </div>

                      {/* User account – auto */}
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked
                          readOnly
                          className="mt-0.5 h-4 w-4 rounded border-gray-300 text-indigo-600 cursor-default"
                        />
                        <div>
                          <p className="text-sm font-medium text-gray-700">User Account</p>
                          <p className="text-xs text-gray-400">
                            Set end date · active_flag = false ({userRecords.length} account
                            {userRecords.length !== 1 ? "s" : ""})
                          </p>
                        </div>
                      </div>

                      {/* Role mappings – auto */}
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked
                          readOnly
                          className="mt-0.5 h-4 w-4 rounded border-gray-300 text-indigo-600 cursor-default"
                        />
                        <div>
                          <p className="text-sm font-medium text-gray-700">Role Mappings</p>
                          <p className="text-xs text-gray-400">
                            Set end date · active_flag = false ({roleMapRecords.length} mapping
                            {roleMapRecords.length !== 1 ? "s" : ""})
                          </p>
                        </div>
                      </div>

                      {/* Microsoft login – manual confirmation */}
                      <label className="flex items-start gap-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={msLoginDeactivated}
                          onChange={(e) => setMsLoginDeactivated(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-gray-300 text-red-600"
                        />
                        <div>
                          <p
                            className={`text-sm font-medium ${
                              msLoginDeactivated ? "text-gray-700" : "text-red-600"
                            }`}
                          >
                            Microsoft Login Deactivated{" "}
                            <span className="text-red-500">*</span>
                          </p>
                          <p className="text-xs text-gray-400">
                            Confirm the employee&apos;s Microsoft / Azure AD account has been manually
                            deactivated in the admin portal.
                          </p>
                        </div>
                      </label>
                    </div>
                  </div>

                  <button
                    onClick={handleDeactivateClick}
                    disabled={deactivating || !endDate || !msLoginDeactivated}
                    className="px-6 py-2.5 rounded-lg bg-red-600 text-white font-semibold text-sm hover:bg-red-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {deactivating ? "Deactivating…" : "Deactivate Employee"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Confirmation Modal */}
      {showConfirmModal && selectedEmployee && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-md w-full mx-4">
            <h3 className="text-xl font-bold text-gray-900 mb-2">Confirm Deactivation</h3>
            <p className="text-sm text-gray-600 mb-4">
              You are about to deactivate{" "}
              <span className="font-semibold text-red-600">
                {selectedEmployee.first_name} {selectedEmployee.last_name}
              </span>
              . This will:
            </p>
            <ul className="text-sm text-gray-700 mb-4 space-y-1 list-disc pl-5">
              <li>
                Set end date to <span className="font-medium">{formatDate(endDate)}</span> on the employee record
              </li>
              <li>
                Deactivate {userRecords.length} user account{userRecords.length !== 1 ? "s" : ""}
              </li>
              <li>
                End-date {roleMapRecords.length} role mapping{roleMapRecords.length !== 1 ? "s" : ""}
              </li>
            </ul>
            <p className="text-xs text-red-600 font-medium mb-6">
              This action is difficult to reverse. Proceed?
            </p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setShowConfirmModal(false)}
                className="px-5 py-2 rounded-lg border border-gray-300 text-gray-700 text-sm font-medium hover:bg-gray-50 transition-all"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDeactivation}
                className="px-5 py-2 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-700 transition-all"
              >
                Yes, Deactivate
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
