"use client";

// ─── REDESIGNED: checklist-based field tracking selection ─────────────────────
// Left panel: forms from form_t  |  Right panel: all fields from form_field_t
// User ticks fields to track; checked = row in proc_audit_field_config_t

import { useState, useEffect, useCallback, useMemo } from "react";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { nowTimestamp } from "@/app/lib/utils";
import PageHeader from "../../components/PageHeader";
import LoadingCard from "@/app/components/LoadingCard";

// ─── Types ────────────────────────────────────────────────────────────────────

interface AppForm {
  form_id: number;
  form_name: string;
  form_route: string;
  form_menu: string | null;
  menu_order: number | null;
}

interface FormField {
  field_reg_id: number;
  field_id: string;
  field_name: string;
  form_section: string | null;
  display_order: number | null;
  field_type: string | null;
  db_schema: string | null;
  table_name: string | null;
  column_name: string | null;
}

interface FieldConfig {
  field_config_id: number;
  form_id: number;
  field_name: string; // = field_id from form_field_t
  display_label: string;
  sort_order: number;
  active_flag: boolean;
}

// ─── GQL ─────────────────────────────────────────────────────────────────────

const Q_FORMS = `query PAC_Forms {
  sysadmin_form_t(
    where: { removed_flag: { _eq: false } }
    order_by: [{ form_menu: asc }, { menu_order: asc }, { form_name: asc }]
  ) {
    form_id
    form_name
    form_route
    form_menu
    menu_order
  }
}`;

const Q_ALL_CONFIGS = `query PAC_AllConfigs {
  sysadmin_proc_audit_field_config_t(
    order_by: [{ form_id: asc }, { sort_order: asc }, { field_name: asc }]
  ) {
    field_config_id
    form_id
    field_name
    display_label
    sort_order
    active_flag
  }
}`;

const Q_FORM_FIELDS = `query PAC_FormFields($formId: Int!) {
  sysadmin_form_field_t(
    where: { form_id: { _eq: $formId } }
    order_by: [{ form_section: asc }, { display_order: asc }]
  ) {
    field_reg_id
    field_id
    field_name
    form_section
    display_order
    field_type
    db_schema
    table_name
    column_name
  }
}`;

const M_INSERT_CONFIG = `mutation PAC_InsertConfig($object: sysadmin_proc_audit_field_config_t_insert_input!) {
  insert_sysadmin_proc_audit_field_config_t_one(object: $object) {
    field_config_id
    form_id
    field_name
    display_label
    sort_order
    active_flag
  }
}`;

const M_UPDATE_CONFIG = `mutation PAC_UpdateConfig($id: Int!, $set: sysadmin_proc_audit_field_config_t_set_input!) {
  update_sysadmin_proc_audit_field_config_t_by_pk(pk_columns: { field_config_id: $id }, _set: $set) {
    field_config_id
    display_label
    sort_order
    active_flag
  }
}`;

const M_DELETE_CONFIG = `mutation PAC_DeleteConfig($id: Int!) {
  delete_sysadmin_proc_audit_field_config_t_by_pk(field_config_id: $id) {
    field_config_id
  }
}`;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!value)}
      className={`relative inline-flex w-9 h-5 rounded-full transition-colors focus:outline-none ${value ? "bg-emerald-500" : "bg-slate-300"}`}
    >
      <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${value ? "translate-x-4" : "translate-x-0.5"}`} />
    </button>
  );
}

function FieldBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="ml-auto shrink-0 text-[10px] font-bold bg-indigo-100 text-indigo-600 px-1.5 py-0.5 rounded-full">
      {count}
    </span>
  );
}

function TypeBadge({ type }: { type: string | null }) {
  if (!type) return null;
  const palette: Record<string, string> = {
    text: "bg-sky-50 text-sky-600",
    number: "bg-purple-50 text-purple-600",
    date: "bg-orange-50 text-orange-600",
    select: "bg-teal-50 text-teal-600",
    checkbox: "bg-pink-50 text-pink-600",
    textarea: "bg-indigo-50 text-indigo-600",
  };
  return (
    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${palette[type] ?? "bg-slate-100 text-slate-500"}`}>
      {type}
    </span>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ProcAuditConfigPage() {
  const { data: session, status: sessionStatus } = useSession();
  const userId = (session?.user as { userId?: number })?.userId;

  // ── Core data ──
  const [forms, setForms] = useState<AppForm[]>([]);
  const [configs, setConfigs] = useState<FieldConfig[]>([]);
  const [loading, setLoading] = useState(true);

  // ── Left panel filters ──
  const [selectedFormId, setSelectedFormId] = useState<number | null>(null);
  const [menuFilter, setMenuFilter] = useState("All");
  const [searchForm, setSearchForm] = useState("");

  // ── Right panel ──
  const [formFields, setFormFields] = useState<FormField[]>([]);
  const [loadingFormFields, setLoadingFormFields] = useState(false);

  // ── Inline edit drafts (keyed by field_config_id) ──
  const [labelDrafts, setLabelDrafts] = useState<Map<number, string>>(new Map());
  const [orderDrafts, setOrderDrafts] = useState<Map<number, number>>(new Map());
  const [savingConfig, setSavingConfig] = useState<Set<number>>(new Set());

  // ── Check/uncheck in-flight field_ids ──
  const [togglingField, setTogglingField] = useState<Set<string>>(new Set());

  // ── Banner ──
  const [banner, setBanner] = useState<{ type: "success" | "error"; msg: string } | null>(null);

  // ─── Load forms + all configs on mount ───────────────────────────────────

  const loadAll = useCallback(() => {
    if (sessionStatus !== "authenticated") return;
    setLoading(true);
    const formsReq = gql(Q_FORMS, {}, "/admin/proc-audit-config")
      .then((fd: { sysadmin_form_t: AppForm[] }) => setForms(fd.sysadmin_form_t ?? []))
      .catch((e: unknown) =>
        setBanner({ type: "error", msg: `Failed to load forms: ${e instanceof Error ? e.message : String(e)}` })
      );
    const configsReq = gql(Q_ALL_CONFIGS, {}, "/admin/proc-audit-config")
      .then((cd: { sysadmin_proc_audit_field_config_t: FieldConfig[] }) =>
        setConfigs(cd.sysadmin_proc_audit_field_config_t ?? [])
      )
      .catch(() => setConfigs([]));
    Promise.all([formsReq, configsReq]).finally(() => setLoading(false));
  }, [sessionStatus]);

  useEffect(() => { loadAll(); }, [loadAll]);

  // ─── Derived data ─────────────────────────────────────────────────────────

  const configCountMap = useMemo(() => {
    const m = new Map<number, number>();
    configs.forEach((c) => {
      if (c.active_flag) m.set(c.form_id, (m.get(c.form_id) ?? 0) + 1);
    });
    return m;
  }, [configs]);

  const menus = useMemo(
    () => ["All", ...Array.from(new Set(forms.map((f) => f.form_menu ?? "General"))).sort()],
    [forms]
  );

  const filteredForms = useMemo(
    () =>
      forms.filter((f) => {
        const menuOk = menuFilter === "All" || (f.form_menu ?? "General") === menuFilter;
        const searchOk =
          searchForm.trim() === "" ||
          f.form_name.toLowerCase().includes(searchForm.toLowerCase()) ||
          f.form_route.toLowerCase().includes(searchForm.toLowerCase());
        return menuOk && searchOk;
      }),
    [forms, menuFilter, searchForm]
  );

  const groupedForms = useMemo(() => {
    const g: Record<string, AppForm[]> = {};
    filteredForms.forEach((f) => {
      const menu = f.form_menu ?? "General";
      if (!g[menu]) g[menu] = [];
      g[menu].push(f);
    });
    return g;
  }, [filteredForms]);

  const selectedForm = useMemo(
    () => forms.find((f) => f.form_id === selectedFormId) ?? null,
    [forms, selectedFormId]
  );

  const selectedConfigs = useMemo(
    () => configs.filter((c) => c.form_id === selectedFormId),
    [configs, selectedFormId]
  );

  // Quick lookup: field_id → FieldConfig for selected form
  const configByFieldId = useMemo(() => {
    const m = new Map<string, FieldConfig>();
    selectedConfigs.forEach((c) => m.set(c.field_name, c));
    return m;
  }, [selectedConfigs]);

  const sections = useMemo(
    () => Array.from(new Set(formFields.map((ff) => ff.form_section ?? "General"))),
    [formFields]
  );

  // ─── Select a form ────────────────────────────────────────────────────────

  const selectForm = (formId: number) => {
    setSelectedFormId(formId);
    setFormFields([]);
    setLabelDrafts(new Map());
    setOrderDrafts(new Map());
    setBanner(null);
    setLoadingFormFields(true);
    gql(Q_FORM_FIELDS, { formId }, "/admin/proc-audit-config")
      .then((d: { sysadmin_form_field_t: FormField[] }) => setFormFields(d.sysadmin_form_field_t ?? []))
      .catch((e: unknown) => {
        setFormFields([]);
        setBanner({ type: "error", msg: `Failed to load form fields: ${e instanceof Error ? e.message : String(e)}` });
      })
      .finally(() => setLoadingFormFields(false));
  };

  // Sync drafts whenever selectedConfigs changes
  useEffect(() => {
    const labels = new Map<number, string>();
    const orders = new Map<number, number>();
    selectedConfigs.forEach((c) => {
      labels.set(c.field_config_id, c.display_label);
      orders.set(c.field_config_id, c.sort_order);
    });
    setLabelDrafts(labels);
    setOrderDrafts(orders);
  }, [selectedConfigs]);

  // ─── Check / uncheck a field ──────────────────────────────────────────────

  const toggleField = async (ff: FormField) => {
    const existing = configByFieldId.get(ff.field_id);
    setTogglingField((prev) => new Set(prev).add(ff.field_id));
    setBanner(null);

    if (existing) {
      // Uncheck → DELETE
      setConfigs((prev) => prev.filter((c) => c.field_config_id !== existing.field_config_id));
      try {
        await gql(M_DELETE_CONFIG, { id: existing.field_config_id }, "/admin/proc-audit-config");
      } catch {
        setConfigs((prev) => [...prev, existing]);
        setBanner({ type: "error", msg: "Failed to remove field from tracking." });
      }
    } else {
      // Check → INSERT
      const nextOrder = (selectedConfigs.length + 1) * 10;
      const tempId = -Date.now();
      const optimistic: FieldConfig = {
        field_config_id: tempId,
        form_id: selectedFormId!,
        field_name: ff.field_id,
        display_label: ff.field_name,
        sort_order: nextOrder,
        active_flag: true,
      };
      setConfigs((prev) => [...prev, optimistic]);
      try {
        const res = await gql(
          M_INSERT_CONFIG,
          {
            object: {
              form_id: selectedFormId,
              field_name: ff.field_id,
              display_label: ff.field_name,
              sort_order: nextOrder,
              active_flag: true,
              created_by: userId ?? -1,
              created_date: nowTimestamp(),
            },
          },
          "/admin/proc-audit-config"
        ) as { insert_sysadmin_proc_audit_field_config_t_one: FieldConfig };
        const saved = res.insert_sysadmin_proc_audit_field_config_t_one;
        setConfigs((prev) => prev.map((c) => (c.field_config_id === tempId ? saved : c)));
      } catch (e: unknown) {
        setConfigs((prev) => prev.filter((c) => c.field_config_id !== tempId));
        setBanner({ type: "error", msg: e instanceof Error ? e.message : "Failed to track field." });
      }
    }

    setTogglingField((prev) => { const s = new Set(prev); s.delete(ff.field_id); return s; });
  };

  // ─── Save display_label on blur ───────────────────────────────────────────

  const saveLabel = async (configId: number) => {
    const draft = labelDrafts.get(configId) ?? "";
    const current = selectedConfigs.find((c) => c.field_config_id === configId);
    if (!current || draft === current.display_label) return;
    setSavingConfig((prev) => new Set(prev).add(configId));
    try {
      await gql(
        M_UPDATE_CONFIG,
        { id: configId, set: { display_label: draft, last_updated_by: userId ?? -1, last_updated_date: nowTimestamp() } },
        "/admin/proc-audit-config"
      );
      setConfigs((prev) => prev.map((c) => (c.field_config_id === configId ? { ...c, display_label: draft } : c)));
    } catch {
      setBanner({ type: "error", msg: "Failed to save label." });
    } finally {
      setSavingConfig((prev) => { const s = new Set(prev); s.delete(configId); return s; });
    }
  };

  // ─── Save sort_order on blur ──────────────────────────────────────────────

  const saveOrder = async (configId: number) => {
    const draft = orderDrafts.get(configId) ?? 0;
    const current = selectedConfigs.find((c) => c.field_config_id === configId);
    if (!current || draft === current.sort_order) return;
    setSavingConfig((prev) => new Set(prev).add(configId));
    try {
      await gql(
        M_UPDATE_CONFIG,
        { id: configId, set: { sort_order: draft, last_updated_by: userId ?? -1, last_updated_date: nowTimestamp() } },
        "/admin/proc-audit-config"
      );
      setConfigs((prev) => prev.map((c) => (c.field_config_id === configId ? { ...c, sort_order: draft } : c)));
    } catch {
      setBanner({ type: "error", msg: "Failed to save order." });
    } finally {
      setSavingConfig((prev) => { const s = new Set(prev); s.delete(configId); return s; });
    }
  };

  // ─── Toggle active_flag ───────────────────────────────────────────────────

  const toggleActive = async (config: FieldConfig) => {
    const newVal = !config.active_flag;
    setConfigs((prev) => prev.map((c) => (c.field_config_id === config.field_config_id ? { ...c, active_flag: newVal } : c)));
    try {
      await gql(
        M_UPDATE_CONFIG,
        { id: config.field_config_id, set: { active_flag: newVal, last_updated_by: userId ?? -1, last_updated_date: nowTimestamp() } },
        "/admin/proc-audit-config"
      );
    } catch {
      setConfigs((prev) => prev.map((c) => (c.field_config_id === config.field_config_id ? { ...c, active_flag: !newVal } : c)));
      setBanner({ type: "error", msg: "Failed to toggle active." });
    }
  };

  // ─── Render ───────────────────────────────────────────────────────────────

  if (sessionStatus === "loading" || loading) return <LoadingCard />;

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader title="Proc Audit Field Configuration" />

      <div className="max-w-7xl mx-auto px-4 py-6">

        {banner && (
          <div className={`mb-4 px-4 py-3 rounded-xl text-sm font-medium border flex items-center justify-between ${banner.type === "success" ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-red-50 text-red-700 border-red-200"}`}>
            <span>{banner.msg}</span>
            <button onClick={() => setBanner(null)} className="ml-3 text-xs underline opacity-70 hover:opacity-100">Dismiss</button>
          </div>
        )}

        <div className="flex gap-5 items-start">

          {/* ── Left panel: Form list ─────────────────────────────────────── */}
          <div className="w-72 shrink-0 space-y-3">
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 space-y-2">
              <input
                type="text"
                value={searchForm}
                onChange={(e) => setSearchForm(e.target.value)}
                placeholder="Search forms…"
                className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-300"
              />
              <select
                value={menuFilter}
                onChange={(e) => setMenuFilter(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-2 py-1.5 text-xs text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-300"
              >
                {menus.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>

            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden max-h-[72vh] overflow-y-auto">
              {Object.keys(groupedForms).length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-slate-400">No forms found.</div>
              ) : (
                Object.entries(groupedForms).map(([menu, menuForms]) => (
                  <div key={menu}>
                    <div className="px-4 py-2 bg-slate-50 border-b border-slate-100 sticky top-0 z-10">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{menu}</span>
                    </div>
                    {menuForms.map((form) => (
                      <button
                        key={form.form_id}
                        onClick={() => selectForm(form.form_id)}
                        className={`w-full text-left px-4 py-2.5 transition-all hover:bg-indigo-50 border-l-4 border-b border-slate-50 ${selectedFormId === form.form_id ? "border-l-indigo-500 bg-indigo-50" : "border-l-transparent"}`}
                      >
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-xs font-medium text-slate-700 truncate flex-1">{form.form_name}</span>
                          <FieldBadge count={configCountMap.get(form.form_id) ?? 0} />
                        </div>
                        <span className="text-[10px] text-slate-400 font-mono truncate block mt-0.5">{form.form_route}</span>
                      </button>
                    ))}
                  </div>
                ))
              )}
            </div>

            <div className="text-xs text-slate-400 text-center">
              {forms.filter((f) => configCountMap.has(f.form_id)).length} of {forms.length} forms configured
            </div>
          </div>

          {/* ── Right panel ───────────────────────────────────────────────── */}
          {!selectedForm ? (
            <div className="flex-1 flex items-center justify-center min-h-96">
              <div className="text-center text-slate-400">
                <div className="text-5xl mb-3">📋</div>
                <p className="text-sm font-medium text-slate-600">Select a form to configure audit fields</p>
                <p className="text-xs mt-1">Tick the fields you want tracked — old value, new value, who, when</p>
              </div>
            </div>
          ) : (
            <div className="flex-1 min-w-0 space-y-4">

              {/* Form header */}
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200 px-5 py-4 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-bold text-slate-800">{selectedForm.form_name}</h2>
                    {selectedForm.form_menu && (
                      <span className="text-[10px] font-semibold bg-indigo-100 text-indigo-600 px-2 py-0.5 rounded-full">
                        {selectedForm.form_menu}
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-mono text-slate-400 mt-0.5">{selectedForm.form_route}</p>
                </div>
                <div className="shrink-0 text-right text-xs text-slate-500">
                  <div className="font-semibold text-lg text-slate-700 leading-none">
                    {selectedConfigs.filter((c) => c.active_flag).length}
                    <span className="text-sm text-slate-400"> / {formFields.length}</span>
                  </div>
                  <div className="mt-0.5">fields tracked</div>
                </div>
              </div>

              {/* Field checklist */}
              {loadingFormFields ? (
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 px-5 py-12 text-center text-xs text-slate-400">
                  Loading fields…
                </div>
              ) : formFields.length === 0 ? (
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 px-5 py-12 text-center text-xs text-slate-400">
                  No fields registered in <code className="font-mono bg-slate-100 px-1 rounded">form_field_t</code> for this form.
                </div>
              ) : (
                sections.map((section) => {
                  const sectionFields = formFields.filter((ff) => (ff.form_section ?? "General") === section);
                  const sectionTracked = sectionFields.filter((ff) => configByFieldId.has(ff.field_id)).length;
                  return (
                    <div key={section} className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">

                      {/* Section header */}
                      <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-600 uppercase tracking-wide">{section}</span>
                        <span className="text-[10px] text-slate-400">
                          {sectionTracked} / {sectionFields.length} tracked
                        </span>
                      </div>

                      {/* Field rows */}
                      <div className="divide-y divide-slate-100">
                        {sectionFields.map((ff) => {
                          const config = configByFieldId.get(ff.field_id);
                          const isTracked = !!config;
                          const isToggling = togglingField.has(ff.field_id);
                          const isSaving = config ? savingConfig.has(config.field_config_id) : false;
                          const dbTarget =
                            ff.db_schema && ff.table_name && ff.column_name
                              ? `${ff.db_schema}.${ff.table_name}.${ff.column_name}`
                              : null;

                          return (
                            <div
                              key={ff.field_reg_id}
                              className={`px-5 py-3 transition-colors ${isTracked ? "bg-emerald-50/50" : "hover:bg-slate-50"}`}
                            >
                              {/* Main field row */}
                              <div className="flex items-center gap-3">
                                <input
                                  type="checkbox"
                                  checked={isTracked}
                                  disabled={isToggling}
                                  onChange={() => toggleField(ff)}
                                  className="w-4 h-4 rounded accent-indigo-600 cursor-pointer disabled:opacity-40 shrink-0"
                                />
                                <code className="text-xs font-mono text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded shrink-0">
                                  {ff.field_id}
                                </code>
                                <span className="text-xs text-slate-600 flex-1 min-w-0 truncate">{ff.field_name}</span>
                                <TypeBadge type={ff.field_type} />
                                {dbTarget ? (
                                  <code className="text-[10px] font-mono text-slate-400 truncate max-w-[200px] hidden sm:block">
                                    {dbTarget}
                                  </code>
                                ) : (
                                  <span className="text-[10px] text-slate-300 italic shrink-0 hidden sm:block">UI only</span>
                                )}
                              </div>

                              {/* Config sub-row — visible only when tracked */}
                              {isTracked && config && (
                                <div className="mt-2 ml-7 flex items-center gap-4 flex-wrap">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[10px] text-slate-400 shrink-0">Audit label</span>
                                    <input
                                      type="text"
                                      value={labelDrafts.get(config.field_config_id) ?? config.display_label}
                                      onChange={(e) =>
                                        setLabelDrafts((prev) => new Map(prev).set(config.field_config_id, e.target.value))
                                      }
                                      onBlur={() => saveLabel(config.field_config_id)}
                                      className={`border rounded-lg px-2 py-1 text-xs w-44 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300 ${isSaving ? "border-indigo-200 bg-indigo-50" : "border-slate-200"}`}
                                    />
                                  </div>

                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[10px] text-slate-400 shrink-0">Order</span>
                                    <input
                                      type="number"
                                      value={orderDrafts.get(config.field_config_id) ?? config.sort_order}
                                      onChange={(e) =>
                                        setOrderDrafts((prev) => new Map(prev).set(config.field_config_id, Number(e.target.value)))
                                      }
                                      onBlur={() => saveOrder(config.field_config_id)}
                                      className={`border rounded-lg px-2 py-1 text-xs w-16 text-center text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300 ${isSaving ? "border-indigo-200 bg-indigo-50" : "border-slate-200"}`}
                                    />
                                  </div>

                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[10px] text-slate-400">Active</span>
                                    <Toggle value={config.active_flag} onChange={() => toggleActive(config)} />
                                  </div>

                                  {isSaving && (
                                    <span className="text-[10px] text-indigo-400 animate-pulse">saving…</span>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}

              {/* Summary footer */}
              {!loadingFormFields && formFields.length > 0 && (
                <div className="text-xs text-slate-400 text-center pb-4">
                  <strong className="text-emerald-600">{selectedConfigs.filter((c) => c.active_flag).length}</strong> active &nbsp;·&nbsp;
                  <strong className="text-slate-500">{selectedConfigs.filter((c) => !c.active_flag).length}</strong> inactive &nbsp;·&nbsp;
                  <strong className="text-slate-400">{formFields.length - selectedConfigs.length}</strong> not tracked
                </div>
              )}

            </div>
          )}
        </div>
      </div>
    </div>
  );
}
