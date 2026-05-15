"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { formatDateLong as formatDate } from "@/app/lib/utils";
import PageHeader from "../../components/PageHeader";
import LoadingCard from "@/app/components/LoadingCard";
import SearchSelect from "@/app/components/SearchSelect";

// ─── Types ────────────────────────────────────────────────────────────────────

interface LeaveRow {
  leave_id: number;
  leave_from: string;
  leave_to: string;
  no_of_days: number;
  reason: string | null;
  approved_flag: boolean | null;
  remarks: string | null;
  creation_date: string;
  lovTByLeaveTypeId: { value: string } | null;
  hr_employee_t: { first_name: string; last_name: string | null; emp_number: string | null } | null;
  approver: { first_name: string; last_name: string | null } | null;
}

interface EmployeeOption { label: string; value: number }

// ─── GQL ─────────────────────────────────────────────────────────────────────

const Q_EMPLOYEES = `query AL_Employees {
  hr_employee_t(where: { active_flag: { _eq: true } }, order_by: { first_name: asc }) {
    employee_id
    first_name
    last_name
    emp_number
  }
}`;

const Q_LEAVES = `query AL_Leaves($where: hr_emp_leave_req_t_bool_exp!) {
  hr_emp_leave_req_t(where: $where, order_by: { leave_from: desc }) {
    leave_id
    leave_from
    leave_to
    no_of_days
    reason
    approved_flag
    remarks
    creation_date
    lovTByLeaveTypeId: lov_t { value }
    hr_employee_t: hr_employee_tByEmpId { first_name last_name emp_number }
    approver: hr_employee_tByApprovedBy { first_name last_name }
  }
  hr_emp_leave_req_t_aggregate(where: $where) {
    aggregate {
      count
      sum { no_of_days }
    }
  }
}`;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function approvalBadge(flag: boolean | null) {
  if (flag === true) return { label: "Approved", cls: "bg-emerald-100 text-emerald-800" };
  if (flag === false) return { label: "Rejected", cls: "bg-red-100 text-red-800" };
  return { label: "Pending", cls: "bg-amber-100 text-amber-800" };
}

const STATUS_OPTIONS = [
  { label: "All", value: "All" },
  { label: "Pending", value: "Pending" },
  { label: "Approved", value: "Approved" },
  { label: "Rejected", value: "Rejected" },
];

function buildWhere(empId: number | null, status: string) {
  const conds: unknown[] = [];
  if (empId) conds.push({ emp_id: { _eq: empId } });
  if (status === "Approved") conds.push({ approved_flag: { _eq: true } });
  else if (status === "Rejected") conds.push({ approved_flag: { _eq: false } });
  else if (status === "Pending") conds.push({ approved_flag: { _is_null: true } });
  return conds.length ? { _and: conds } : {};
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function AttendanceLeavePage() {
  const { data: session, status: sessionStatus } = useSession();
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [selectedEmp, setSelectedEmp] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState("All");
  const [leaves, setLeaves] = useState<LeaveRow[]>([]);
  const [totalDays, setTotalDays] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (sessionStatus !== "authenticated") return;
    gql(Q_EMPLOYEES, {}, "/hr/attendance")
      .then((d: { hr_employee_t: { employee_id: number; first_name: string; last_name: string | null; emp_number: string | null }[] }) =>
        setEmployees(
          d.hr_employee_t.map((e) => ({
            label: [e.first_name, e.last_name].filter(Boolean).join(" ") + (e.emp_number ? ` (${e.emp_number})` : ""),
            value: e.employee_id,
          }))
        )
      )
      .catch(() => {});
  }, [sessionStatus]);

  const loadLeaves = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const where = buildWhere(selectedEmp, statusFilter);
      const d = await gql(Q_LEAVES, { where }, "/hr/attendance");
      setLeaves(d.hr_emp_leave_req_t ?? []);
      setTotalDays(d.hr_emp_leave_req_t_aggregate?.aggregate?.sum?.no_of_days ?? 0);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load leave data");
    } finally {
      setLoading(false);
    }
  }, [selectedEmp, statusFilter]);

  useEffect(() => { loadLeaves(); }, [loadLeaves]);

  const stats = useMemo(() => ({
    total: leaves.length,
    approved: leaves.filter((l) => l.approved_flag === true).length,
    pending: leaves.filter((l) => l.approved_flag === null).length,
    rejected: leaves.filter((l) => l.approved_flag === false).length,
    totalDays,
  }), [leaves, totalDays]);

  if (sessionStatus === "loading") return <LoadingCard />;

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader title="Attendance & Leave Register" subtitle="View and track employee leave requests" />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Filters */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 flex flex-wrap gap-4 items-end">
          <div className="flex-1 min-w-[240px]">
            <label className="block text-xs font-medium text-gray-500 mb-1">Employee</label>
            <SearchSelect
              options={employees}
              value={selectedEmp}
              onChange={(v) => setSelectedEmp(v as number | null)}
              placeholder="All employees…"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Status</label>
            <div className="flex gap-1">
              {STATUS_OPTIONS.map((s) => (
                <button
                  key={s.value}
                  onClick={() => setStatusFilter(s.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    statusFilter === s.value
                      ? "bg-slate-700 text-white"
                      : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: "Total Requests", count: stats.total, cls: "bg-slate-700 text-white" },
            { label: "Approved", count: stats.approved, cls: "bg-emerald-100 text-emerald-800" },
            { label: "Pending", count: stats.pending, cls: "bg-amber-100 text-amber-800" },
            { label: "Rejected", count: stats.rejected, cls: "bg-red-100 text-red-800" },
            { label: "Total Days", count: stats.totalDays, cls: "bg-sky-100 text-sky-800" },
          ].map((s) => (
            <div key={s.label} className={`rounded-xl p-4 text-center ${s.cls}`}>
              <div className="text-2xl font-bold">{s.count}</div>
              <div className="text-xs mt-1 font-medium">{s.label}</div>
            </div>
          ))}
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700 text-sm">{error}</div>
        )}

        {loading ? (
          <LoadingCard />
        ) : leaves.length === 0 ? (
          <div className="text-center py-20 text-gray-400">No leave records found</div>
        ) : (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-700 text-white">
                <tr>
                  <th className="text-left px-4 py-3">Employee</th>
                  <th className="text-left px-4 py-3">Leave Type</th>
                  <th className="text-left px-4 py-3">From</th>
                  <th className="text-left px-4 py-3">To</th>
                  <th className="text-center px-4 py-3">Days</th>
                  <th className="text-left px-4 py-3">Reason</th>
                  <th className="text-left px-4 py-3">Status</th>
                  <th className="text-left px-4 py-3">Approved By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {leaves.map((leave) => {
                  const badge = approvalBadge(leave.approved_flag);
                  return (
                    <tr key={leave.leave_id} className="hover:bg-gray-50">
                      <td className="px-4 py-3">
                        <div className="font-medium text-gray-800">
                          {leave.hr_employee_t
                            ? [leave.hr_employee_t.first_name, leave.hr_employee_t.last_name].filter(Boolean).join(" ")
                            : "—"}
                        </div>
                        {leave.hr_employee_t?.emp_number && (
                          <div className="text-xs text-gray-400">{leave.hr_employee_t.emp_number}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {leave.lovTByLeaveTypeId?.value ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-gray-600">{formatDate(leave.leave_from)}</td>
                      <td className="px-4 py-3 text-gray-600">{formatDate(leave.leave_to)}</td>
                      <td className="px-4 py-3 text-center font-semibold text-gray-700">
                        {leave.no_of_days}
                      </td>
                      <td className="px-4 py-3 text-gray-500 text-xs max-w-xs truncate">
                        {leave.reason ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${badge.cls}`}>
                          {badge.label}
                        </span>
                        {leave.remarks && (
                          <div className="text-xs text-gray-400 mt-1 max-w-[120px] truncate">{leave.remarks}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {leave.approver
                          ? [leave.approver.first_name, leave.approver.last_name].filter(Boolean).join(" ")
                          : "—"}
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
  );
}
