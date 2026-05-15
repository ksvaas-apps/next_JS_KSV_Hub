"use client";

import { useState, useEffect, useMemo } from "react";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import PageHeader from "../../components/PageHeader";
import LoadingCard from "@/app/components/LoadingCard";

// ─── Types ────────────────────────────────────────────────────────────────────

interface RoleItem {
  lov_id: number;
  value: string;
}

interface FormItem {
  form_id: number;
  form_name: string;
  form_menu: string | null;
  menu_order: number | null;
}

interface AccessEntry {
  access_id: number;
  role_id: number;
  form_id: number;
  active_flag: boolean;
}

// ─── GQL ─────────────────────────────────────────────────────────────────────

const Q_DATA = `query PermMatrix {
  common_lov_t(where: { field_name: { _eq: "Role" }, active_flag: { _eq: true } }, order_by: { value: asc }) {
    lov_id
    value
  }
  sysadmin_form_t(where: { removed_flag: { _eq: false } }, order_by: [{ form_menu: asc }, { menu_order: asc }]) {
    form_id
    form_name
    form_menu
    menu_order
  }
  sysadmin_access_ctrl_mtrx_t(where: { active_flag: { _eq: true } }) {
    access_id
    role_id
    form_id
    active_flag
  }
}`;

// ─── Component ────────────────────────────────────────────────────────────────

export default function PermissionMatrixPage() {
  const { data: session, status: sessionStatus } = useSession();
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [forms, setForms] = useState<FormItem[]>([]);
  const [access, setAccess] = useState<AccessEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterMenu, setFilterMenu] = useState<string>("All");
  const [filterRole, setFilterRole] = useState<number | "All">("All");

  useEffect(() => {
    if (sessionStatus !== "authenticated") return;
    gql(Q_DATA, {}, "/admin/permission-matrix")
      .then((d: { common_lov_t: RoleItem[]; sysadmin_form_t: FormItem[]; sysadmin_access_ctrl_mtrx_t: AccessEntry[] }) => {
        setRoles(d.common_lov_t);
        setForms(d.sysadmin_form_t);
        setAccess(d.sysadmin_access_ctrl_mtrx_t);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Failed to load data"))
      .finally(() => setLoading(false));
  }, [sessionStatus]);

  // Build access map: formId -> Set<roleId>
  const accessMap = useMemo(() => {
    const m: Record<number, Set<number>> = {};
    access.forEach((a) => {
      if (!m[a.form_id]) m[a.form_id] = new Set();
      m[a.form_id].add(a.role_id);
    });
    return m;
  }, [access]);

  const menus = useMemo(
    () => ["All", ...Array.from(new Set(forms.map((f) => f.form_menu ?? "General"))).sort()],
    [forms]
  );

  const filteredForms = useMemo(
    () =>
      forms.filter((f) => {
        const menuMatch = filterMenu === "All" || (f.form_menu ?? "General") === filterMenu;
        if (!menuMatch) return false;
        if (filterRole === "All") return true;
        return !!(accessMap[f.form_id]?.has(filterRole as number));
      }),
    [forms, filterMenu, filterRole, accessMap]
  );

  const totalAccess = useMemo(() => access.length, [access]);
  const coveredForms = useMemo(
    () => new Set(access.map((a) => a.form_id)).size,
    [access]
  );

  if (sessionStatus === "loading" || loading) return <LoadingCard />;

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader title="Role & Permission Matrix" subtitle="View which roles have access to which forms" />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700 text-sm">{error}</div>
        )}

        {/* Summary tiles */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: "Total Roles", count: roles.length, cls: "bg-indigo-600 text-white" },
            { label: "Total Forms", count: forms.length, cls: "bg-slate-700 text-white" },
            { label: "Forms with Access", count: coveredForms, cls: "bg-emerald-100 text-emerald-800" },
            { label: "Total Grants", count: totalAccess, cls: "bg-sky-100 text-sky-800" },
          ].map((s) => (
            <div key={s.label} className={`rounded-xl p-4 text-center ${s.cls}`}>
              <div className="text-2xl font-bold">{s.count}</div>
              <div className="text-xs mt-1 font-medium">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 flex flex-wrap gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Menu Section</label>
            <select
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              value={filterMenu}
              onChange={(e) => setFilterMenu(e.target.value)}
            >
              {menus.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Show only role</label>
            <select
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              value={filterRole}
              onChange={(e) => setFilterRole(e.target.value === "All" ? "All" : Number(e.target.value))}
            >
              <option value="All">All Roles</option>
              {roles.map((r) => <option key={r.lov_id} value={r.lov_id}>{r.value}</option>)}
            </select>
          </div>
        </div>

        {/* Matrix Table */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-x-auto">
          <table className="text-sm w-full">
            <thead className="bg-slate-700 text-white">
              <tr>
                <th className="text-left px-4 py-3 sticky left-0 bg-slate-700 z-10 min-w-[200px]">Form</th>
                <th className="text-left px-4 py-3 min-w-[100px]">Menu</th>
                {roles.map((r) => (
                  <th key={r.lov_id} className="text-center px-3 py-3 whitespace-nowrap min-w-[100px]">
                    {r.value}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredForms.length === 0 ? (
                <tr>
                  <td colSpan={roles.length + 2} className="text-center py-12 text-gray-400">
                    No forms match the current filter
                  </td>
                </tr>
              ) : (
                filteredForms.map((form) => (
                  <tr key={form.form_id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium text-gray-800 sticky left-0 bg-white">
                      {form.form_name}
                    </td>
                    <td className="px-4 py-3 text-gray-500 text-xs">{form.form_menu ?? "General"}</td>
                    {roles.map((r) => {
                      const has = accessMap[form.form_id]?.has(r.lov_id);
                      return (
                        <td key={r.lov_id} className="px-3 py-3 text-center">
                          {has ? (
                            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 text-base">✓</span>
                          ) : (
                            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-gray-100 text-gray-300 text-base">–</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
