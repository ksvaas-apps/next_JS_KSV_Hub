"use client";

import { useState, useEffect, useCallback } from "react";
import { useSecureSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import PageHeader from "../../components/PageHeader";
import SearchSelect from "@/app/components/SearchSelect";

// ─── Types ────────────────────────────────────────────────────────────────────
interface Employee {
  employee_id: number;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  emp_number: string | null;
  ct_email: string | null;
  active_flag: boolean;
}

interface RoleMapping {
  role_map_id: number;
  emp_id: number;
  role_id: number;
  role_name: string;
  start_date: string | null;
  end_date: string | null;
  active_flag: boolean;
}

interface RoleLov {
  label: string;
  value: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const fmtDate = (d: string | null) => {
  if (!d) return "—";
  try {
    const dt = new Date(d);
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
                    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return `${String(dt.getDate()).padStart(2, "0")}-${months[dt.getMonth()]}-${dt.getFullYear()}`;
  } catch {
    return d;
  }
};

const fullName = (emp: Pick<Employee, "first_name" | "middle_name" | "last_name">) =>
  [emp.first_name, emp.middle_name, emp.last_name].filter(Boolean).join(" ");

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function RoleAssignmentPage() {
  const { data: session } = useSecureSession();
  const userId = (session?.user as any)?.userId ?? null;

  // ── Employee list state ──
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [filteredEmployees, setFilteredEmployees] = useState<Employee[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [listLoading, setListLoading] = useState(true);

  // ── Selected employee & roles state ──
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
  const [roleMappings, setRoleMappings] = useState<RoleMapping[]>([]);
  const [detailsLoading, setDetailsLoading] = useState(false);

  // ── LOV ──
  const [roleLov, setRoleLov] = useState<RoleLov[]>([]);

  // ── Add role form ──
  const [newRoleId, setNewRoleId] = useState<number | null>(null);
  const [newStartDate, setNewStartDate] = useState("");
  const [adding, setAdding] = useState(false);

  // ── Remove confirmation modal ──
  const [removeTarget, setRemoveTarget] = useState<RoleMapping | null>(null);
  const [removeEndDate, setRemoveEndDate] = useState("");
  const [removing, setRemoving] = useState(false);

  // ── Error / success banner ──
  const [banner, setBanner] = useState<{ type: "success" | "error"; msg: string } | null>(null);

  // ── Load employees + role LOV on mount ──
  useEffect(() => {
    fetchEmployees();
    fetchRoleLov();
  }, []);

  // ── Filter employees on search ──
  useEffect(() => {
    if (!searchTerm.trim()) {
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

  // ── Auto-dismiss banner ──
  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 4000);
    return () => clearTimeout(t);
  }, [banner]);

  // ── Data fetchers ──────────────────────────────────────────────────────────
  const fetchEmployees = async () => {
    setListLoading(true);
    try {
      const result = await gql(`
        query GetActiveEmployees {
          hr_employee_t(
            where: { active_flag: { _eq: true } }
            order_by: [{ first_name: asc }, { last_name: asc }]
          ) {
            employee_id
            first_name
            middle_name
            last_name
            emp_number
            ct_email
            active_flag
          }
        }
      `);
      const list: Employee[] = result?.hr_employee_t ?? [];
      setEmployees(list);
      setFilteredEmployees(list);
    } catch (err) {
      console.error("Failed to fetch employees:", err);
      setBanner({ type: "error", msg: "Failed to load employees." });
    } finally {
      setListLoading(false);
    }
  };

  const fetchRoleLov = async () => {
    try {
      const result = await gql(`
        query GetRoleLov {
          common_lov_t(
            where: { field_name: { _eq: "Role" }, active_flag: { _eq: true } }
            order_by: { value: asc }
          ) {
            lov_id
            value
          }
        }
      `);
      setRoleLov(
        (result?.common_lov_t ?? []).map((r: any) => ({
          label: r.value,
          value: r.lov_id,
        }))
      );
    } catch (err) {
      console.error("Failed to fetch role LOV:", err);
    }
  };

  const fetchEmployeeRoles = useCallback(
    async (empId: number) => {
      setDetailsLoading(true);
      setRoleMappings([]);
      setNewRoleId(null);
      setNewStartDate("");
      try {
        const result = await gql(
          `
          query GetEmployeeRoles($empId: Int!) {
            hr_emp_role_map_t(
              where: { emp_id: { _eq: $empId } }
              order_by: { start_date: desc }
            ) {
              role_map_id
              emp_id
              role_id
              start_date
              end_date
              active_flag
            }
          }
        `,
          { empId }
        );

        const maps: any[] = result?.hr_emp_role_map_t ?? [];
        setRoleMappings(
          maps.map((m) => ({
            ...m,
            role_name:
              roleLov.find((r) => r.value === m.role_id)?.label ?? `Role ID ${m.role_id}`,
          }))
        );
      } catch (err) {
        console.error("Failed to fetch role mappings:", err);
        setBanner({ type: "error", msg: "Failed to load role assignments." });
      } finally {
        setDetailsLoading(false);
      }
    },
    [roleLov]
  );

  // ── Employee select ────────────────────────────────────────────────────────
  const handleSelectEmployee = (emp: Employee) => {
    setSelectedEmployee(emp);
    fetchEmployeeRoles(emp.employee_id);
  };

  // ── Add role ───────────────────────────────────────────────────────────────
  const handleAddRole = async () => {
    if (!selectedEmployee) return;
    if (!newRoleId) {
      setBanner({ type: "error", msg: "Please select a role to assign." });
      return;
    }
    if (!newStartDate) {
      setBanner({ type: "error", msg: "Please provide a start date." });
      return;
    }

    // Prevent duplicate active role
    const alreadyActive = roleMappings.some(
      (m) => m.role_id === newRoleId && m.active_flag
    );
    if (alreadyActive) {
      setBanner({ type: "error", msg: "This role is already actively assigned to the employee." });
      return;
    }

    setAdding(true);
    try {
      const now = new Date().toISOString();
      const result = await gql(
        `
        mutation InsertRoleMapping(
          $empId: Int!
          $roleId: Int!
          $startDate: date!
          $createdBy: Int
          $now: timestamptz!
        ) {
          insert_hr_emp_role_map_t_one(
            object: {
              emp_id: $empId
              role_id: $roleId
              start_date: $startDate
              active_flag: true
              created_by: $createdBy
              creation_date: $now
            }
          ) {
            role_map_id
          }
        }
      `,
        {
          empId: selectedEmployee.employee_id,
          roleId: newRoleId,
          startDate: newStartDate,
          createdBy: userId,
          now,
        }
      );

      if (!result?.insert_hr_emp_role_map_t_one) {
        setBanner({ type: "error", msg: "Failed to assign role. Please try again." });
        return;
      }

      setBanner({ type: "success", msg: "Role assigned successfully." });
      setNewRoleId(null);
      setNewStartDate("");
      fetchEmployeeRoles(selectedEmployee.employee_id);
    } catch (err: any) {
      console.error("Insert role error:", err);
      setBanner({ type: "error", msg: err.message ?? "Error assigning role." });
    } finally {
      setAdding(false);
    }
  };

  // ── Remove (end-date) role ─────────────────────────────────────────────────
  const handleRemoveConfirm = async () => {
    if (!removeTarget || !selectedEmployee) return;
    if (!removeEndDate) {
      setBanner({ type: "error", msg: "Please provide an end date." });
      return;
    }

    setRemoving(true);
    try {
      const now = new Date().toISOString();
      const result = await gql(
        `
        mutation EndDateRoleMapping(
          $roleMapId: Int!
          $endDate: date!
          $updatedBy: Int
          $now: timestamptz!
        ) {
          update_hr_emp_role_map_t_by_pk(
            pk_columns: { role_map_id: $roleMapId }
            _set: {
              end_date: $endDate
              active_flag: false
              last_updated_by: $updatedBy
              last_updated_date: $now
            }
          ) {
            role_map_id
          }
        }
      `,
        {
          roleMapId: removeTarget.role_map_id,
          endDate: removeEndDate,
          updatedBy: userId,
          now,
        }
      );

      if (!result?.update_hr_emp_role_map_t_by_pk) {
        setBanner({ type: "error", msg: "Failed to remove role. Please try again." });
        return;
      }

      setBanner({ type: "success", msg: `Role "${removeTarget.role_name}" removed successfully.` });
      setRemoveTarget(null);
      setRemoveEndDate("");
      fetchEmployeeRoles(selectedEmployee.employee_id);
    } catch (err: any) {
      console.error("Remove role error:", err);
      setBanner({ type: "error", msg: err.message ?? "Error removing role." });
    } finally {
      setRemoving(false);
    }
  };

  // ── Derived data ───────────────────────────────────────────────────────────
  const activeRoles = roleMappings.filter((m) => m.active_flag);
  const inactiveRoles = roleMappings.filter((m) => !m.active_flag);

  // ── Render ─────────────────────────────────────────────────────────────────
  if (listLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600 mx-auto mb-3"></div>
          <p className="text-slate-500 text-xs">Loading employees...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-50">
      <PageHeader category="Admin" title="Role Assignment Management" sticky />

      {/* Banner */}
      {banner && (
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-50 px-6 py-3 rounded-xl shadow-lg text-sm font-medium transition-all ${
            banner.type === "success"
              ? "bg-green-100 text-green-800 border border-green-200"
              : "bg-red-100 text-red-800 border border-red-200"
          }`}
        >
          {banner.type === "success" ? "✓ " : "✗ "}
          {banner.msg}
        </div>
      )}

      <div className="p-6 md:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* ── Left: Employee List ─────────────────────────────────────────── */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
              <h2 className="text-lg font-bold text-gray-900 mb-4">
                Employees
                <span className="ml-2 text-sm font-normal text-gray-400">
                  ({filteredEmployees.length})
                </span>
              </h2>
              <input
                type="text"
                placeholder="Search by name or emp no..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full px-4 py-2 rounded-lg border border-gray-300 text-sm mb-4 focus:ring-2 focus:ring-indigo-400 focus:border-transparent text-gray-900 bg-white"
              />
              <div className="space-y-2 max-h-[calc(100vh-320px)] overflow-y-auto pr-1">
                {filteredEmployees.length === 0 ? (
                  <p className="text-gray-400 text-sm text-center py-6">No employees found.</p>
                ) : (
                  filteredEmployees.map((emp) => (
                    <button
                      key={emp.employee_id}
                      onClick={() => handleSelectEmployee(emp)}
                      className={`w-full text-left p-3 rounded-xl transition-all border-2 ${
                        selectedEmployee?.employee_id === emp.employee_id
                          ? "border-indigo-500 bg-indigo-50"
                          : "border-gray-200 hover:border-indigo-300 bg-white"
                      }`}
                    >
                      <p className="font-semibold text-gray-900 text-sm">
                        {fullName(emp)}
                      </p>
                      <p className="text-xs text-gray-400 mt-0.5">
                        {emp.emp_number ? `Emp #: ${emp.emp_number}` : `ID: ${emp.employee_id}`}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* ── Right: Detail Panel ─────────────────────────────────────────── */}
          <div className="lg:col-span-2 space-y-6">
            {/* Empty state */}
            {!selectedEmployee && !detailsLoading && (
              <div className="bg-white rounded-2xl shadow-lg p-10 border border-gray-100 flex items-center justify-center min-h-[300px]">
                <p className="text-gray-400 text-sm">
                  Select an employee to manage their role assignments.
                </p>
              </div>
            )}

            {/* Loading state */}
            {detailsLoading && (
              <div className="bg-white rounded-2xl shadow-lg p-10 border border-gray-100 flex items-center justify-center min-h-[300px]">
                <div className="text-center">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600 mx-auto mb-3"></div>
                  <p className="text-slate-500 text-xs">Loading role assignments...</p>
                </div>
              </div>
            )}

            {selectedEmployee && !detailsLoading && (
              <>
                {/* ── Employee Info Card ───────────────────────────────────── */}
                <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
                  <h2 className="text-lg font-bold text-gray-900 mb-4">Employee Information</h2>
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <p className="text-gray-500 text-xs font-medium uppercase tracking-wide">
                        Full Name
                      </p>
                      <p className="text-gray-900 font-semibold mt-1">{fullName(selectedEmployee)}</p>
                    </div>
                    <div>
                      <p className="text-gray-500 text-xs font-medium uppercase tracking-wide">
                        Employee ID
                      </p>
                      <p className="text-gray-900 font-semibold mt-1">
                        {selectedEmployee.emp_number || `#${selectedEmployee.employee_id}`}
                      </p>
                    </div>
                    <div className="col-span-2">
                      <p className="text-gray-500 text-xs font-medium uppercase tracking-wide">
                        Email
                      </p>
                      <p className="text-gray-900 font-semibold mt-1">
                        {selectedEmployee.ct_email || "—"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* ── Active Role Assignments ──────────────────────────────── */}
                <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
                  <h2 className="text-lg font-bold text-gray-900 mb-4">
                    Active Roles
                    <span className="ml-2 text-sm font-normal text-gray-400">
                      ({activeRoles.length})
                    </span>
                  </h2>

                  {activeRoles.length === 0 ? (
                    <p className="text-gray-400 text-sm py-2">No active roles assigned.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-gray-100">
                            <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide pb-2">
                              Role
                            </th>
                            <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide pb-2">
                              Start Date
                            </th>
                            <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide pb-2">
                              End Date
                            </th>
                            <th className="pb-2"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {activeRoles.map((rm) => (
                            <tr key={rm.role_map_id} className="hover:bg-gray-50 transition-colors">
                              <td className="py-3 font-medium text-gray-900">{rm.role_name}</td>
                              <td className="py-3 text-gray-600">{fmtDate(rm.start_date)}</td>
                              <td className="py-3 text-gray-600">{fmtDate(rm.end_date)}</td>
                              <td className="py-3 text-right">
                                <button
                                  onClick={() => {
                                    setRemoveTarget(rm);
                                    setRemoveEndDate("");
                                  }}
                                  className="px-3 py-1 rounded-lg text-xs font-medium bg-red-50 text-red-600 hover:bg-red-100 transition-colors border border-red-100"
                                >
                                  Remove
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* ── Add Role Form ────────────────────────────────────────── */}
                <div className="bg-white rounded-2xl shadow-lg p-6 border border-indigo-100">
                  <h2 className="text-lg font-bold text-indigo-700 mb-5">Assign New Role</h2>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Role dropdown */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Role <span className="text-red-500">*</span>
                      </label>
                      <SearchSelect
                        options={roleLov}
                        value={newRoleId !== null ? String(newRoleId) : ""}
                        onChange={(val) => setNewRoleId(val ? Number(val) : null)}
                        placeholder="Select a role..."
                      />
                    </div>

                    {/* Start date */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Start Date <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="date"
                        value={newStartDate}
                        onChange={(e) => setNewStartDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-transparent text-slate-800 bg-white text-xs"
                      />
                    </div>
                  </div>

                  <div className="mt-5">
                    <button
                      onClick={handleAddRole}
                      disabled={adding || !newRoleId || !newStartDate}
                      className="px-6 py-2.5 rounded-lg bg-indigo-600 text-white font-semibold text-sm hover:bg-indigo-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {adding ? "Assigning…" : "Assign Role"}
                    </button>
                  </div>
                </div>

                {/* ── Inactive / Historical Roles ──────────────────────────── */}
                {inactiveRoles.length > 0 && (
                  <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
                    <h2 className="text-lg font-bold text-gray-900 mb-4">
                      Role History
                      <span className="ml-2 text-sm font-normal text-gray-400">
                        ({inactiveRoles.length})
                      </span>
                    </h2>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-gray-100">
                            <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide pb-2">
                              Role
                            </th>
                            <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide pb-2">
                              Start Date
                            </th>
                            <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide pb-2">
                              End Date
                            </th>
                            <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide pb-2">
                              Status
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {inactiveRoles.map((rm) => (
                            <tr key={rm.role_map_id} className="opacity-70">
                              <td className="py-3 text-gray-700">{rm.role_name}</td>
                              <td className="py-3 text-gray-500">{fmtDate(rm.start_date)}</td>
                              <td className="py-3 text-gray-500">{fmtDate(rm.end_date)}</td>
                              <td className="py-3">
                                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-500">
                                  Inactive
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* ── Remove Role Confirmation Modal ────────────────────────────────────── */}
      {removeTarget && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-md w-full">
            <h3 className="text-xl font-bold text-gray-900 mb-2">Remove Role</h3>
            <p className="text-sm text-gray-600 mb-4">
              You are removing{" "}
              <span className="font-semibold text-indigo-600">{removeTarget.role_name}</span>{" "}
              from{" "}
              <span className="font-semibold">
                {selectedEmployee ? fullName(selectedEmployee) : "this employee"}
              </span>
              .
            </p>

            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                End Date <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                value={removeEndDate}
                onChange={(e) => setRemoveEndDate(e.target.value)}
                className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:ring-2 focus:ring-red-400 focus:border-transparent text-gray-900 bg-white text-sm"
              />
              <p className="text-xs text-gray-400 mt-1">
                The role mapping will be end-dated and marked inactive.
              </p>
            </div>

            <div className="flex gap-3 justify-end">
              <button
                onClick={() => {
                  setRemoveTarget(null);
                  setRemoveEndDate("");
                }}
                disabled={removing}
                className="px-5 py-2 rounded-lg border border-gray-300 text-gray-700 text-sm font-medium hover:bg-gray-50 transition-all"
              >
                Cancel
              </button>
              <button
                onClick={handleRemoveConfirm}
                disabled={removing || !removeEndDate}
                className="px-5 py-2 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {removing ? "Removing…" : "Confirm Remove"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
