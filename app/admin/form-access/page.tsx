"use client";

import { useState, useEffect, useCallback } from "react";
import { useSecureSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import PageHeader from "../../components/PageHeader";
import SearchSelect from "@/app/components/SearchSelect";

// ─── Types ────────────────────────────────────────────────────────────────────
interface AppForm {
  form_id: number;
  form_name: string;
  form_route: string;
  form_desc: string | null;
  form_menu: string | null;
  menu_order: number | null;
}

interface AccessGrant {
  access_id: number;
  form_id: number;
  role_id: number;
  role_name: string;
  perm_level: string;
  start_date: string | null;
  end_date: string | null;
  active_flag: boolean;
}

interface RoleLov {
  label: string;
  value: number;
}

const PERM_LEVELS = [
  { label: "View", value: "view" },
  { label: "Edit", value: "edit" },
  { label: "Admin", value: "admin" },
];

const PERM_BADGE: Record<string, string> = {
  admin: "bg-indigo-100 text-indigo-700",
  edit: "bg-amber-100 text-amber-700",
  view: "bg-slate-100 text-slate-600",
};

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

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function FormAccessManagementPage() {
  const { data: session } = useSecureSession();
  const userId = (session?.user as any)?.userId ?? null;

  // ── Forms list state ──
  const [forms, setForms] = useState<AppForm[]>([]);
  const [filteredForms, setFilteredForms] = useState<AppForm[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [listLoading, setListLoading] = useState(true);

  // ── Menu group expansion ──
  const [expandedMenus, setExpandedMenus] = useState<Set<string>>(new Set());

  // ── Selected form & grants ──
  const [selectedForm, setSelectedForm] = useState<AppForm | null>(null);
  const [grants, setGrants] = useState<AccessGrant[]>([]);
  const [detailsLoading, setDetailsLoading] = useState(false);

  // ── Role LOV ──
  const [roleLov, setRoleLov] = useState<RoleLov[]>([]);

  // ── Add grant form ──
  const [newRoleId, setNewRoleId] = useState<number | null>(null);
  const [newPermLevel, setNewPermLevel] = useState("admin");
  const [adding, setAdding] = useState(false);

  // ── Remove confirmation modal ──
  const [removeTarget, setRemoveTarget] = useState<AccessGrant | null>(null);
  const [removing, setRemoving] = useState(false);

  // ── Banner ──
  const [banner, setBanner] = useState<{ type: "success" | "error"; msg: string } | null>(null);

  // ── Load on mount ──
  useEffect(() => {
    fetchForms();
    fetchRoleLov();
  }, []);

  // ── Filter forms on search ──
  useEffect(() => {
    if (!searchTerm.trim()) {
      setFilteredForms(forms);
    } else {
      const lower = searchTerm.toLowerCase();
      setFilteredForms(
        forms.filter(
          (f) =>
            f.form_name?.toLowerCase().includes(lower) ||
            f.form_route?.toLowerCase().includes(lower) ||
            f.form_menu?.toLowerCase().includes(lower)
        )
      );
    }
  }, [searchTerm, forms]);

  // ── Auto-dismiss banner ──
  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 4000);
    return () => clearTimeout(t);
  }, [banner]);

  // ── Data fetchers ──────────────────────────────────────────────────────────
  const fetchForms = async () => {
    setListLoading(true);
    try {
      const result = await gql(`
        query GetAllForms {
          sysadmin_form_t(
            where: { removed_flag: { _neq: true } }
            order_by: [{ form_menu: asc }, { menu_order: asc }, { form_name: asc }]
          ) {
            form_id
            form_name
            form_route
            form_desc
            form_menu
            menu_order
          }
        }
      `);
      const list: AppForm[] = result?.sysadmin_form_t ?? [];
      setForms(list);
      setFilteredForms(list);
      // Auto-expand all menu groups
      const menus = new Set(list.map((f) => f.form_menu ?? "Other"));
      setExpandedMenus(menus);
    } catch (err) {
      console.error("Failed to fetch forms:", err);
      setBanner({ type: "error", msg: "Failed to load application forms." });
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

  const fetchGrants = useCallback(
    async (formId: number) => {
      setDetailsLoading(true);
      setGrants([]);
      setNewRoleId(null);
      setNewPermLevel("admin");
      try {
        const result = await gql(
          `
          query GetFormGrants($formId: Int!) {
            sysadmin_access_ctrl_mtrx_t(
              where: { form_id: { _eq: $formId } }
              order_by: [{ active_flag: desc }, { start_date: desc }]
            ) {
              access_id
              form_id
              role_id
              perm_level
              start_date
              end_date
              active_flag
            }
          }
        `,
          { formId }
        );

        const rows: any[] = result?.sysadmin_access_ctrl_mtrx_t ?? [];
        setGrants(
          rows.map((g) => ({
            ...g,
            role_name:
              roleLov.find((r) => r.value === g.role_id)?.label ?? `Role ID ${g.role_id}`,
          }))
        );
      } catch (err) {
        console.error("Failed to fetch grants:", err);
        setBanner({ type: "error", msg: "Failed to load access grants." });
      } finally {
        setDetailsLoading(false);
      }
    },
    [roleLov]
  );

  // ── Form select ────────────────────────────────────────────────────────────
  const handleSelectForm = (form: AppForm) => {
    setSelectedForm(form);
    fetchGrants(form.form_id);
  };

  // ── Add grant ──────────────────────────────────────────────────────────────
  const handleAddGrant = async () => {
    if (!selectedForm) return;
    if (!newRoleId) {
      setBanner({ type: "error", msg: "Please select a role." });
      return;
    }

    // Prevent duplicate active grant
    const alreadyActive = grants.some(
      (g) => g.role_id === newRoleId && g.active_flag
    );
    if (alreadyActive) {
      setBanner({ type: "error", msg: "This role already has an active grant on this form." });
      return;
    }

    setAdding(true);
    try {
      const now = new Date().toISOString();
      const result = await gql(
        `
        mutation InsertAccessGrant(
          $formId: Int!
          $roleId: Int!
          $permLevel: String!
          $createdBy: Int
          $now: timestamptz!
        ) {
          insert_sysadmin_access_ctrl_mtrx_t_one(
            object: {
              form_id: $formId
              role_id: $roleId
              perm_level: $permLevel
              active_flag: true
              start_date: "now()"
              created_by: $createdBy
              creation_date: $now
            }
          ) {
            access_id
          }
        }
      `,
        {
          formId: selectedForm.form_id,
          roleId: newRoleId,
          permLevel: newPermLevel,
          createdBy: userId,
          now,
        }
      );

      if (!result?.insert_sysadmin_access_ctrl_mtrx_t_one) {
        setBanner({ type: "error", msg: "Failed to add access grant. Please try again." });
        return;
      }

      setBanner({ type: "success", msg: "Access grant added successfully." });
      setNewRoleId(null);
      setNewPermLevel("admin");
      fetchGrants(selectedForm.form_id);
    } catch (err: any) {
      console.error("Insert grant error:", err);
      setBanner({ type: "error", msg: err.message ?? "Error adding grant." });
    } finally {
      setAdding(false);
    }
  };

  // ── Remove (deactivate) grant ──────────────────────────────────────────────
  const handleRemoveConfirm = async () => {
    if (!removeTarget || !selectedForm) return;

    setRemoving(true);
    try {
      const now = new Date().toISOString();
      const result = await gql(
        `
        mutation DeactivateAccessGrant(
          $accessId: Int!
          $updatedBy: Int
          $now: timestamptz!
        ) {
          update_sysadmin_access_ctrl_mtrx_t_by_pk(
            pk_columns: { access_id: $accessId }
            _set: {
              active_flag: false
              end_date: "now()"
              last_updated_by: $updatedBy
              last_updated_date: $now
            }
          ) {
            access_id
          }
        }
      `,
        {
          accessId: removeTarget.access_id,
          updatedBy: userId,
          now,
        }
      );

      if (!result?.update_sysadmin_access_ctrl_mtrx_t_by_pk) {
        setBanner({ type: "error", msg: "Failed to remove grant. Please try again." });
        return;
      }

      setBanner({
        type: "success",
        msg: `Access removed for role "${removeTarget.role_name}".`,
      });
      setRemoveTarget(null);
      fetchGrants(selectedForm.form_id);
    } catch (err: any) {
      console.error("Remove grant error:", err);
      setBanner({ type: "error", msg: err.message ?? "Error removing grant." });
    } finally {
      setRemoving(false);
    }
  };

  // ── Update perm level ─────────────────────────────────────────────────────
  const handleUpdatePermLevel = async (grant: AccessGrant, newLevel: string) => {
    if (grant.perm_level === newLevel) return;
    try {
      const now = new Date().toISOString();
      await gql(
        `
        mutation UpdatePermLevel(
          $accessId: Int!
          $permLevel: String!
          $updatedBy: Int
          $now: timestamptz!
        ) {
          update_sysadmin_access_ctrl_mtrx_t_by_pk(
            pk_columns: { access_id: $accessId }
            _set: {
              perm_level: $permLevel
              last_updated_by: $updatedBy
              last_updated_date: $now
            }
          ) {
            access_id
          }
        }
      `,
        { accessId: grant.access_id, permLevel: newLevel, updatedBy: userId, now }
      );
      setBanner({ type: "success", msg: `Permission updated to "${newLevel}" for "${grant.role_name}".` });
      fetchGrants(selectedForm!.form_id);
    } catch (err: any) {
      setBanner({ type: "error", msg: err.message ?? "Error updating permission level." });
    }
  };

  // ── Derived: group forms by menu ──────────────────────────────────────────
  const groupedForms = filteredForms.reduce<Record<string, AppForm[]>>((acc, form) => {
    const menu = form.form_menu ?? "Other";
    if (!acc[menu]) acc[menu] = [];
    acc[menu].push(form);
    return acc;
  }, {});

  const activeGrants = grants.filter((g) => g.active_flag);
  const inactiveGrants = grants.filter((g) => !g.active_flag);

  // ── Render ─────────────────────────────────────────────────────────────────
  if (listLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600 mx-auto mb-3"></div>
          <p className="text-slate-500 text-xs">Loading application forms...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-50">
      <PageHeader category="Admin" title="Form Access Management" sticky />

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
          {/* ── Left: Forms List ────────────────────────────────────────────── */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
              <h2 className="text-lg font-bold text-gray-900 mb-4">
                Application Forms
                <span className="ml-2 text-sm font-normal text-gray-400">
                  ({forms.length})
                </span>
              </h2>
              <input
                type="text"
                placeholder="Search forms..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full px-4 py-2 rounded-lg border border-gray-300 text-sm mb-4 focus:ring-2 focus:ring-indigo-400 focus:border-transparent text-gray-900 bg-white"
              />

              <div className="space-y-3 max-h-[calc(100vh-320px)] overflow-y-auto pr-1">
                {Object.keys(groupedForms).length === 0 ? (
                  <p className="text-gray-400 text-sm text-center py-6">No forms found.</p>
                ) : (
                  Object.entries(groupedForms).map(([menu, menuForms]) => (
                    <div key={menu}>
                      {/* Menu group header */}
                      <button
                        onClick={() => {
                          setExpandedMenus((prev) => {
                            const next = new Set(prev);
                            next.has(menu) ? next.delete(menu) : next.add(menu);
                            return next;
                          });
                        }}
                        className="w-full flex items-center justify-between px-2 py-1 text-xs font-semibold text-gray-500 uppercase tracking-widest hover:text-gray-700 transition-colors"
                      >
                        <span>{menu}</span>
                        <span className="text-gray-300">
                          {expandedMenus.has(menu) ? "▲" : "▼"}
                        </span>
                      </button>

                      {expandedMenus.has(menu) && (
                        <div className="space-y-1 mt-1">
                          {menuForms.map((form) => (
                            <button
                              key={form.form_id}
                              onClick={() => handleSelectForm(form)}
                              className={`w-full text-left px-3 py-2.5 rounded-xl transition-all border-2 ${
                                selectedForm?.form_id === form.form_id
                                  ? "border-indigo-500 bg-indigo-50"
                                  : "border-gray-100 hover:border-indigo-200 bg-gray-50 hover:bg-white"
                              }`}
                            >
                              <p className="font-medium text-gray-900 text-sm">{form.form_name}</p>
                              <p className="text-xs text-gray-400 mt-0.5 font-mono truncate">
                                {form.form_route}
                              </p>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* ── Right: Detail Panel ─────────────────────────────────────────── */}
          <div className="lg:col-span-2 space-y-6">
            {/* Empty state */}
            {!selectedForm && !detailsLoading && (
              <div className="bg-white rounded-2xl shadow-lg p-10 border border-gray-100 flex items-center justify-center min-h-[300px]">
                <p className="text-gray-400 text-sm">
                  Select a form on the left to manage its access permissions.
                </p>
              </div>
            )}

            {/* Loading state */}
            {detailsLoading && (
              <div className="bg-white rounded-2xl shadow-lg p-10 border border-gray-100 flex items-center justify-center min-h-[300px]">
                <div className="text-center">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600 mx-auto mb-3"></div>
                  <p className="text-slate-500 text-xs">Loading access grants...</p>
                </div>
              </div>
            )}

            {selectedForm && !detailsLoading && (
              <>
                {/* ── Form Info Card ───────────────────────────────────────── */}
                <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="text-lg font-bold text-gray-900">{selectedForm.form_name}</h2>
                      {selectedForm.form_desc && (
                        <p className="text-sm text-gray-500 mt-1">{selectedForm.form_desc}</p>
                      )}
                    </div>
                    <span className="shrink-0 px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600">
                      {selectedForm.form_menu ?? "Other"}
                    </span>
                  </div>
                  <p className="mt-3 text-xs font-mono text-indigo-600 bg-indigo-50 px-3 py-1.5 rounded-lg inline-block">
                    {selectedForm.form_route}
                  </p>
                </div>

                {/* ── Active Grants Table ──────────────────────────────────── */}
                <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
                  <h2 className="text-lg font-bold text-gray-900 mb-4">
                    Active Access Grants
                    <span className="ml-2 text-sm font-normal text-gray-400">
                      ({activeGrants.length} role{activeGrants.length !== 1 ? "s" : ""})
                    </span>
                  </h2>

                  {activeGrants.length === 0 ? (
                    <p className="text-gray-400 text-sm py-2">
                      No active grants. This form is not accessible by any role.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-gray-100">
                            <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide pb-2">
                              Role
                            </th>
                            <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide pb-2">
                              Permission
                            </th>
                            <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide pb-2">
                              Since
                            </th>
                            <th className="pb-2"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {activeGrants.map((grant) => (
                            <tr key={grant.access_id} className="hover:bg-gray-50 transition-colors">
                              <td className="py-3 font-medium text-gray-900">{grant.role_name}</td>
                              <td className="py-3">
                                <select
                                  value={grant.perm_level}
                                  onChange={(e) => handleUpdatePermLevel(grant, e.target.value)}
                                  className={`px-2.5 py-1 rounded-full text-xs font-semibold border-0 cursor-pointer focus:ring-2 focus:ring-indigo-400 ${
                                    PERM_BADGE[grant.perm_level] ?? "bg-gray-100 text-gray-600"
                                  }`}
                                >
                                  {PERM_LEVELS.map((p) => (
                                    <option key={p.value} value={p.value}>
                                      {p.label}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-3 text-gray-500 text-xs">{fmtDate(grant.start_date)}</td>
                              <td className="py-3 text-right">
                                <button
                                  onClick={() => setRemoveTarget(grant)}
                                  className="px-3 py-1 rounded-lg text-xs font-medium bg-red-50 text-red-600 hover:bg-red-100 transition-colors border border-red-100"
                                >
                                  Revoke
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* ── Add Grant Form ───────────────────────────────────────── */}
                <div className="bg-white rounded-2xl shadow-lg p-6 border border-indigo-100">
                  <h2 className="text-lg font-bold text-indigo-700 mb-5">Grant Access to Role</h2>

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

                    {/* Permission level */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Permission Level <span className="text-red-500">*</span>
                      </label>
                      <select
                        value={newPermLevel}
                        onChange={(e) => setNewPermLevel(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-transparent text-slate-800 bg-white text-xs"
                      >
                        {PERM_LEVELS.map((p) => (
                          <option key={p.value} value={p.value}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                      <p className="text-xs text-gray-400 mt-1">
                        View: read-only · Edit: can submit data · Admin: full access
                      </p>
                    </div>
                  </div>

                  <div className="mt-5">
                    <button
                      onClick={handleAddGrant}
                      disabled={adding || !newRoleId}
                      className="px-6 py-2.5 rounded-lg bg-indigo-600 text-white font-semibold text-sm hover:bg-indigo-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {adding ? "Granting…" : "Grant Access"}
                    </button>
                  </div>
                </div>

                {/* ── Grant History ────────────────────────────────────────── */}
                {inactiveGrants.length > 0 && (
                  <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
                    <h2 className="text-lg font-bold text-gray-900 mb-4">
                      Access History
                      <span className="ml-2 text-sm font-normal text-gray-400">
                        ({inactiveGrants.length} revoked)
                      </span>
                    </h2>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm opacity-70">
                        <thead>
                          <tr className="border-b border-gray-100">
                            <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide pb-2">
                              Role
                            </th>
                            <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide pb-2">
                              Permission
                            </th>
                            <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide pb-2">
                              Start
                            </th>
                            <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide pb-2">
                              End
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {inactiveGrants.map((grant) => (
                            <tr key={grant.access_id}>
                              <td className="py-3 text-gray-600">{grant.role_name}</td>
                              <td className="py-3">
                                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-500 capitalize">
                                  {grant.perm_level}
                                </span>
                              </td>
                              <td className="py-3 text-gray-400 text-xs">{fmtDate(grant.start_date)}</td>
                              <td className="py-3 text-gray-400 text-xs">{fmtDate(grant.end_date)}</td>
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

      {/* ── Revoke Confirmation Modal ─────────────────────────────────────────── */}
      {removeTarget && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-md w-full">
            <h3 className="text-xl font-bold text-gray-900 mb-2">Revoke Access</h3>
            <p className="text-sm text-gray-600 mb-6">
              You are revoking{" "}
              <span className="font-semibold capitalize text-indigo-600">
                {removeTarget.perm_level}
              </span>{" "}
              access for role{" "}
              <span className="font-semibold">{removeTarget.role_name}</span> on{" "}
              <span className="font-semibold">{selectedForm?.form_name}</span>.
              <br />
              <span className="text-xs text-gray-400 mt-1 block">
                The grant will be deactivated and end-dated to today. Users with this role
                will immediately lose access to this page.
              </span>
            </p>

            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setRemoveTarget(null)}
                disabled={removing}
                className="px-5 py-2 rounded-lg border border-gray-300 text-gray-700 text-sm font-medium hover:bg-gray-50 transition-all"
              >
                Cancel
              </button>
              <button
                onClick={handleRemoveConfirm}
                disabled={removing}
                className="px-5 py-2 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {removing ? "Revoking…" : "Confirm Revoke"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
