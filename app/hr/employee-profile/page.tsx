"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSecureSession } from "@/app/hooks/useSecureSession";
import { useLOV } from "@/app/hooks/useLOV";
import { gql } from "@/app/lib/gql";
import { decrypt, encrypt } from "@/app/lib/crypto";
import PageHeader from "@/app/components/PageHeader";
import SearchSelect from "@/app/components/SearchSelect";

// ─── Types ─────────────────────────────────────────────────────────────────────

interface Employee {
  employee_id: number;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  emp_number: string | null;
  ct_email: string | null;
  active_flag: boolean;
}

interface Profile {
  first_name: string;
  middle_name: string;
  last_name: string;
  date_of_birth: string;
  sex: string;
  blood_type: string;
  marital_status: string;
  ct_number: string;
  ct_email: string;
  pan: string;
  emp_type_id: string;
  emp_number: string;
}

interface Contact {
  ct_id: number;
  ct_type_id: number | null;
  ct_person: string | null;
  ct_number: string | null;
  ct_email: string | null;
  primary_flag: boolean;
}

interface Address {
  address_id: number;
  address_type_id: number | null;
  door_no: string | null;
  street: string | null;
  address_line_1: string | null;
  address_line_2: string | null;
  area_locality: string | null;
  district: string | null;
  taluk_city: string | null;
  post: string | null;
  state: string | null;
  pincode: number | null;
}

interface Qualification {
  qualification_id: number;
  qualification: string | null;
  university_board: string | null;
  institution: string | null;
  percentage: string | null;
  grade: string | null;
  month_year_passing: string | null;
}

interface ChangeRequest {
  request_id: number;
  section: string;
  action: string;
  ref_id: number | null;
  change_data: Record<string, unknown>;
  status: "pending" | "approved" | "rejected";
  requested_at: string;
  reviewed_at: string | null;
  reviewer_remarks: string | null;
}

type Tab = "profile" | "contacts" | "addresses" | "qualifications" | "requests";

// ─── Constants ─────────────────────────────────────────────────────────────────

const EMPTY_PROFILE: Profile = {
  first_name: "", middle_name: "", last_name: "", date_of_birth: "",
  sex: "", blood_type: "", marital_status: "", ct_number: "",
  ct_email: "", pan: "", emp_type_id: "", emp_number: "",
};

const EMPTY_CONTACT = { ct_type_id: "", ct_person: "", ct_number: "", ct_email: "", primary_flag: false };
const EMPTY_ADDRESS = {
  address_type_id: "", door_no: "", street: "", address_line_1: "", address_line_2: "",
  area_locality: "", district: "", taluk_city: "", post: "", state: "", pincode: "",
};
const EMPTY_QUAL = {
  qualification: "", university_board: "", institution: "",
  percentage: "", grade: "", month_year_passing: "",
};

const FIELD_LABELS: Record<string, string> = {
  first_name: "First Name", middle_name: "Middle Name", last_name: "Last Name",
  date_of_birth: "Date of Birth", sex: "Gender", blood_type: "Blood Group",
  marital_status: "Marital Status", ct_number: "Phone", ct_email: "Email",
  pan: "PAN", emp_type_id: "Employee Type", emp_number: "Employee No.",
  ct_person: "Contact Person", ct_type_id: "Contact Type", primary_flag: "Primary",
  address_type_id: "Address Type", door_no: "Door No.", street: "Street",
  address_line_1: "Address Line 1", address_line_2: "Address Line 2",
  area_locality: "Area/Locality", district: "District", taluk_city: "Taluk/City",
  post: "Post", state: "State", pincode: "Pincode",
  qualification: "Qualification", university_board: "University/Board",
  institution: "Institution", percentage: "Percentage (%)",
  grade: "Grade", month_year_passing: "Month-Year of Passing",
};

const STATUS_COLOR: Record<string, string> = {
  pending:  "bg-amber-100 text-amber-700",
  approved: "bg-green-100 text-green-700",
  rejected: "bg-red-100 text-red-700",
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const fullName = (emp: Pick<Employee, "first_name" | "middle_name" | "last_name">) =>
  [emp.first_name, emp.middle_name, emp.last_name].filter(Boolean).join(" ");

// Normalise sex values that may have been migrated with abbreviations or other formats
const SEX_NORM: Record<string, string> = {
  male: "Male", female: "Female", other: "Other",
  m: "Male", f: "Female", o: "Other",
};
const normSex = (v: string | null) => {
  if (!v) return "";
  return SEX_NORM[v.toLowerCase()] ?? v;
};

const fmtDate = (d: string | null) => {
  if (!d) return "—";
  try {
    const dt = new Date(d);
    const m = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][dt.getMonth()];
    return `${String(dt.getDate()).padStart(2,"0")}-${m}-${dt.getFullYear()}`;
  } catch { return d; }
};

// ─── Shared form helpers (module-level to prevent focus-loss on re-render) ───────

const inputCls = "w-full px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-transparent text-slate-800 bg-white text-xs";
const inputErrCls = "w-full px-2.5 py-1.5 rounded-lg border border-red-400 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent text-slate-800 bg-white text-xs";
// Indian mobile: optional +91 / 0, then 10 digits starting 6-9
const PHONE_RE = /^(?:\+91|0)?[6-9]\d{9}$/;
const labelCls = "block text-xs font-medium text-gray-600 mb-1";

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label className={labelCls}>
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
    </div>
  );
}

function ContactForm({ form, setForm, onSave, onCancel, isEdit, saving, isPrivileged, contactTypes }: any) {
  const selectedTypeLabel = (contactTypes.find((t: any) => String(t.value) === String(form.ct_type_id))?.label ?? "").toLowerCase();
  const emailRequired = selectedTypeLabel === "self" || selectedTypeLabel === "office";
  return (
    <div className="mt-3 p-4 bg-white rounded-xl border border-slate-200 space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Field label="Contact Type" required>
          <SearchSelect options={contactTypes} value={form.ct_type_id ? String(form.ct_type_id) : ""} onChange={(v: string) => setForm((f: any) => ({ ...f, ct_type_id: v }))} placeholder="Select type..." />
        </Field>
        <Field label="Contact Person">
          <input className={inputCls} value={form.ct_person} onChange={(e) => setForm((f: any) => ({ ...f, ct_person: e.target.value }))} placeholder="Name" />
        </Field>
        <Field label="Phone Number">
          <input
            className={form.ct_number && !PHONE_RE.test(form.ct_number.trim()) ? inputErrCls : inputCls}
            value={form.ct_number}
            onChange={(e) => setForm((f: any) => ({ ...f, ct_number: e.target.value }))}
            placeholder="e.g. 9876543210"
            maxLength={13}
          />
          {form.ct_number && !PHONE_RE.test(form.ct_number.trim()) && (
            <p className="text-xs text-red-500 mt-1">Enter a valid 10-digit mobile number (6-9 start)</p>
          )}
        </Field>
        <Field label="Email" required={emailRequired}>
          <input className={inputCls} type="email" value={form.ct_email} onChange={(e) => setForm((f: any) => ({ ...f, ct_email: e.target.value }))} placeholder="Email" />
        </Field>
      </div>
      <p className="text-xs text-gray-400">
        {emailRequired ? "Email is required for this contact type." : "At least one of phone or email required."}
      </p>
      <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer">
        <input type="checkbox" checked={form.primary_flag} onChange={(e) => setForm((f: any) => ({ ...f, primary_flag: e.target.checked }))} className="rounded" />
        Primary contact
      </label>
      <div className="flex gap-2">
        <button onClick={() => onSave(isEdit)} disabled={saving} className="px-4 py-1.5 text-xs font-semibold bg-indigo-700 text-white rounded-lg hover:bg-indigo-800 disabled:opacity-50">
          {saving ? "Saving…" : isPrivileged ? (isEdit ? "Update" : "Add") : "Submit for Approval"}
        </button>
        <button onClick={onCancel} className="px-4 py-1.5 text-xs font-semibold border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 transition">Cancel</button>
      </div>
    </div>
  );
}

function AddressForm({ form, setForm, onSave, onCancel, isEdit, saving, isPrivileged, addressTypes }: any) {
  const [pincodeResults, setPincodeResults] = useState<{ state: string; district: string; taluk: string; village_locality: string; post: string }[]>([]);
  const [pincodeLoading, setPincodeLoading] = useState(false);

  const lookupPin = async (pin: string) => {
    if (pin.length !== 6) { setPincodeResults([]); return; }
    setPincodeLoading(true);
    try {
      const data = await gql(
        `query($pin: Int!) { common_postal_pin_det_t(where:{pincode:{_eq:$pin}}) { state district taluk village_locality post } }`,
        { pin: parseInt(pin) }
      );
      const results: { state: string; district: string; taluk: string; village_locality: string; post: string }[] = data.common_postal_pin_det_t ?? [];
      setPincodeResults(results);
      if (results.length > 0) {
        const r = results[0];
        setForm((f: any) => ({ ...f, state: r.state ?? f.state, district: r.district ?? f.district }));
      }
    } catch { /* ignore */ }
    finally { setPincodeLoading(false); }
  };

  // On mount (edit mode), trigger lookup if pincode already filled
  useEffect(() => {
    if (form.pincode && String(form.pincode).length === 6) lookupPin(String(form.pincode));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="mt-3 p-4 bg-white rounded-xl border border-slate-200 space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="md:col-span-2">
          <Field label="Address Type" required>
            <SearchSelect options={addressTypes} value={form.address_type_id ? String(form.address_type_id) : ""} onChange={(v: string) => setForm((f: any) => ({ ...f, address_type_id: v }))} placeholder="Select type..." />
          </Field>
        </div>

        {/* Pincode + State */}
        <Field label="Pincode" required>
          <div className="flex items-center gap-2">
            <input
              className={inputCls}
              value={form.pincode}
              onChange={(e) => {
                const p = e.target.value.replace(/\D/g, "").slice(0, 6);
                setForm((f: any) => ({ ...f, pincode: p }));
                lookupPin(p);
              }}
              placeholder="6-digit pincode"
              maxLength={6}
            />
            {pincodeLoading && <span className="h-4 w-4 border-b-2 border-indigo-600 rounded-full animate-spin shrink-0" />}
          </div>
        </Field>
        <Field label="State" required>
          {pincodeResults.length > 0 ? (
            <SearchSelect
              options={[...new Set(pincodeResults.map((r) => r.state))].map((s) => ({ label: s, value: s }))}
              value={form.state}
              onChange={(v: string) => setForm((f: any) => ({ ...f, state: v }))}
              placeholder="Select state"
            />
          ) : (
            <input className={inputCls} value={form.state} onChange={(e) => setForm((f: any) => ({ ...f, state: e.target.value }))} placeholder="State" />
          )}
        </Field>

        {/* District + Taluk */}
        <Field label="District" required>
          {pincodeResults.length > 0 ? (
            <SearchSelect
              options={[...new Set(pincodeResults.map((r) => r.district))].map((d) => ({ label: d, value: d }))}
              value={form.district}
              onChange={(v: string) => setForm((f: any) => ({ ...f, district: v }))}
              placeholder="Select district"
            />
          ) : (
            <input className={inputCls} value={form.district} onChange={(e) => setForm((f: any) => ({ ...f, district: e.target.value }))} placeholder="District" />
          )}
        </Field>
        <Field label="Taluk / City" required>
          {pincodeResults.length > 0 ? (
            <SearchSelect
              options={[...new Set(pincodeResults.map((r) => r.taluk))].filter(Boolean).map((t) => ({ label: t, value: t }))}
              value={form.taluk_city}
              onChange={(v: string) => setForm((f: any) => ({ ...f, taluk_city: v }))}
              placeholder="Select taluk"
            />
          ) : (
            <input className={inputCls} value={form.taluk_city} onChange={(e) => setForm((f: any) => ({ ...f, taluk_city: e.target.value }))} placeholder="Taluk or city" />
          )}
        </Field>

        {/* Area + Post */}
        <Field label="Area / Locality" required>
          {pincodeResults.length > 0 ? (
            <SearchSelect
              options={[...new Set(pincodeResults.map((r) => r.village_locality))].filter(Boolean).map((a) => ({ label: a, value: a }))}
              value={form.area_locality}
              onChange={(v: string) => setForm((f: any) => ({ ...f, area_locality: v }))}
              placeholder="Select area"
            />
          ) : (
            <input className={inputCls} value={form.area_locality} onChange={(e) => setForm((f: any) => ({ ...f, area_locality: e.target.value }))} placeholder="Area / Locality" />
          )}
        </Field>
        <Field label="Post" required>
          {pincodeResults.length > 0 ? (
            <SearchSelect
              options={[...new Set(pincodeResults.map((r) => r.post))].filter(Boolean).map((p) => ({ label: p, value: p }))}
              value={form.post}
              onChange={(v: string) => setForm((f: any) => ({ ...f, post: v }))}
              placeholder="Select post"
            />
          ) : (
            <input className={inputCls} value={form.post} onChange={(e) => setForm((f: any) => ({ ...f, post: e.target.value }))} placeholder="Post" />
          )}
        </Field>

        {/* Door / Street / Address lines */}
        <Field label="Door No." required>
          <input className={inputCls} value={form.door_no} onChange={(e) => setForm((f: any) => ({ ...f, door_no: e.target.value }))} placeholder="Door No. / Flat No." />
        </Field>
        <Field label="Street" required>
          <input className={inputCls} value={form.street} onChange={(e) => setForm((f: any) => ({ ...f, street: e.target.value }))} placeholder="Street" />
        </Field>
        <Field label="Address Line 1">
          <input className={inputCls} value={form.address_line_1} onChange={(e) => setForm((f: any) => ({ ...f, address_line_1: e.target.value }))} placeholder="Address Line 1" />
        </Field>
        <Field label="Address Line 2">
          <input className={inputCls} value={form.address_line_2} onChange={(e) => setForm((f: any) => ({ ...f, address_line_2: e.target.value }))} placeholder="Address Line 2" />
        </Field>
      </div>
      <div className="flex gap-2">
        <button onClick={() => onSave(isEdit)} disabled={saving} className="px-4 py-1.5 text-xs font-semibold bg-indigo-700 text-white rounded-lg hover:bg-indigo-800 disabled:opacity-50">
          {saving ? "Saving…" : isPrivileged ? (isEdit ? "Update" : "Add") : "Submit for Approval"}
        </button>
        <button onClick={onCancel} className="px-4 py-1.5 text-xs font-semibold border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 transition">Cancel</button>
      </div>
    </div>
  );
}

function QualForm({ form, setForm, onSave, onCancel, isEdit, saving, isPrivileged }: any) {
  return (
    <div className="mt-3 p-4 bg-white rounded-xl border border-slate-200 space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Field label="Qualification" required>
          <input className={inputCls} value={form.qualification} onChange={(e) => setForm((f: any) => ({ ...f, qualification: e.target.value }))} placeholder="e.g. B.Com, CA Final" />
        </Field>
        <Field label="University / Board" required>
          <input className={inputCls} value={form.university_board} onChange={(e) => setForm((f: any) => ({ ...f, university_board: e.target.value }))} placeholder="University / Board" />
        </Field>
        <Field label="Institution" required>
          <input className={inputCls} value={form.institution} onChange={(e) => setForm((f: any) => ({ ...f, institution: e.target.value }))} placeholder="Institution / College" />
        </Field>
        <Field label="Percentage (%)">
          <input className={inputCls} value={form.percentage} onChange={(e) => setForm((f: any) => ({ ...f, percentage: e.target.value }))} placeholder="e.g. 75.5" />
        </Field>
        <Field label="Grade">
          <input className={inputCls} value={form.grade} onChange={(e) => setForm((f: any) => ({ ...f, grade: e.target.value }))} placeholder="e.g. First Class" />
        </Field>
        <Field label="Month-Year of Passing" required>
          <input className={inputCls} value={form.month_year_passing} onChange={(e) => setForm((f: any) => ({ ...f, month_year_passing: e.target.value }))} placeholder="e.g. May-2022" />
        </Field>
      </div>
      <div className="flex gap-2">
        <button onClick={() => onSave(isEdit)} disabled={saving} className="px-4 py-1.5 text-xs font-semibold bg-indigo-700 text-white rounded-lg hover:bg-indigo-800 disabled:opacity-50">
          {saving ? "Saving…" : isPrivileged ? (isEdit ? "Update" : "Add") : "Submit for Approval"}
        </button>
        <button onClick={onCancel} className="px-4 py-1.5 text-xs font-semibold border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 transition">Cancel</button>
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function EmployeeProfilePage() {
  const { data: session } = useSecureSession();
  const userId = (session?.user as any)?.userId as number | null;

  // Determine if this user is a privileged user (admin/CA — direct save + approvals)
  const currentPerm = (session?.user?.permissions ?? []).find(
    (p) => p.form_route === "/hr/employee-profile"
  );
  const isPrivileged = currentPerm?.perm_level === "admin";

  // ── LOVs ──
  const { data: lovData } = useLOV([
    "Blood Group", "Marital Status", "Employee Type",
    "Employee Contact Type", "Employee Address Type",
  ]);
  const bloodGroups    = lovData["Blood Group"]            ?? [];
  const maritalOptions = lovData["Marital Status"]         ?? [];
  const empTypes       = lovData["Employee Type"]          ?? [];
  const contactTypes   = lovData["Employee Contact Type"]  ?? [];
  const addressTypes   = lovData["Employee Address Type"]  ?? [];

  const lovLabel = (arr: { label: string; value: string | number }[], id: number | string | null) =>
    arr.find((x) => String(x.value) === String(id))?.label ?? String(id ?? "—");

  // ── Employee list (admin/CA) ──
  const [employees, setEmployees]           = useState<Employee[]>([]);
  const [filteredEmps, setFilteredEmps]     = useState<Employee[]>([]);
  const [listSearch, setListSearch]         = useState("");
  const [listLoading, setListLoading]       = useState(false);

  // ── Selected employee ──
  const [myEmployeeId, setMyEmployeeId]     = useState<number | null>(null);
  const [selectedEmp, setSelectedEmp]       = useState<Employee | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  // ── Tab ──
  const [activeTab, setActiveTab]           = useState<Tab>("profile");
  const [viewMode, setViewMode]             = useState(true);

  // ── Profile form ──
  const [profile, setProfile]               = useState<Profile>(EMPTY_PROFILE);
  const [origProfile, setOrigProfile]       = useState<Profile>(EMPTY_PROFILE);
  const [profileDirty, setProfileDirty]     = useState(false);

  // ── Contacts ──
  const [contacts, setContacts]             = useState<Contact[]>([]);
  const [showAddContact, setShowAddContact] = useState(false);
  const [newContact, setNewContact]         = useState({ ...EMPTY_CONTACT });
  const [editContactId, setEditContactId]   = useState<number | null>(null);
  const [editContact, setEditContact]       = useState({ ...EMPTY_CONTACT });

  // ── Addresses ──
  const [addresses, setAddresses]           = useState<Address[]>([]);
  const [showAddAddr, setShowAddAddr]       = useState(false);
  const [newAddr, setNewAddr]               = useState({ ...EMPTY_ADDRESS });
  const [editAddrId, setEditAddrId]         = useState<number | null>(null);
  const [editAddr, setEditAddr]             = useState({ ...EMPTY_ADDRESS });

  // ── Qualifications ──
  const [quals, setQuals]                   = useState<Qualification[]>([]);
  const [showAddQual, setShowAddQual]       = useState(false);
  const [newQual, setNewQual]               = useState({ ...EMPTY_QUAL });
  const [editQualId, setEditQualId]         = useState<number | null>(null);
  const [editQual, setEditQual]             = useState({ ...EMPTY_QUAL });

  // ── Documents (photo + resume) ──
  const [photoUrl, setPhotoUrl]             = useState<string | null>(null);
  const [resumeUrl, setResumeUrl]           = useState<string | null>(null);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [resumeUploading, setResumeUploading] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const resumeInputRef = useRef<HTMLInputElement>(null);
  const [photoDragOver, setPhotoDragOver] = useState(false);
  const [resumeDragOver, setResumeDragOver] = useState(false);

  // ── Change requests ──
  const [requests, setRequests]             = useState<ChangeRequest[]>([]);
  const [reqFilter, setReqFilter]           = useState<"all"|"pending"|"approved"|"rejected">("pending");

  // ── Delete confirmation ──
  const [deleteTarget, setDeleteTarget]     = useState<{ section: "contact"|"address"|"qualification"; id: number; label: string } | null>(null);

  // ── Reject modal ──
  const [rejectModal, setRejectModal]       = useState<{ requestId: number } | null>(null);
  const [rejectRemarks, setRejectRemarks]   = useState("");

  // ── Saving / Banner ──
  const [saving, setSaving]                 = useState(false);
  const [banner, setBanner]                 = useState<{ type: "success"|"error"; msg: string } | null>(null);

  const showBanner = (type: "success"|"error", msg: string) => {
    setBanner({ type, msg });
    setTimeout(() => setBanner(null), 4000);
  };

  // ── Load current user's employee_id ──────────────────────────────────────────
  useEffect(() => {
    if (!userId) return;
    gql(`query MyEmpId($uid: Int!) { sysadmin_user_t(where:{user_id:{_eq:$uid}}) { employee_id } }`,
      { uid: userId }
    ).then((d) => {
      const empId = d?.sysadmin_user_t?.[0]?.employee_id ?? null;
      setMyEmployeeId(empId);
      if (!isPrivileged && empId) {
        // Auto-load own employee record
        gql(`query EmpById($id: Int!) { hr_employee_t_by_pk(employee_id: $id) { employee_id first_name middle_name last_name emp_number ct_email active_flag } }`,
          { id: empId }
        ).then((d2) => {
          const e = d2?.hr_employee_t_by_pk;
          if (e) setSelectedEmp(e);
        });
      }
    }).catch(console.error);
  }, [userId, isPrivileged]);

  // ── Load all employees for admin/CA ──────────────────────────────────────────
  useEffect(() => {
    if (!isPrivileged) return;
    setListLoading(true);
    gql(`query AllEmps { hr_employee_t(where:{active_flag:{_eq:true}}, order_by:[{first_name:asc}]) { employee_id first_name middle_name last_name emp_number ct_email active_flag } }`)
      .then((d) => { setEmployees(d?.hr_employee_t ?? []); setFilteredEmps(d?.hr_employee_t ?? []); })
      .catch(console.error)
      .finally(() => setListLoading(false));
  }, [isPrivileged]);

  // Filter employees list
  useEffect(() => {
    if (!listSearch.trim()) { setFilteredEmps(employees); return; }
    const q = listSearch.toLowerCase();
    setFilteredEmps(employees.filter((e) =>
      fullName(e).toLowerCase().includes(q) || (e.emp_number ?? "").toLowerCase().includes(q)
    ));
  }, [listSearch, employees]);

  // ── Load employee details when selected ──────────────────────────────────────
  const loadEmployeeDetails = useCallback(async (empId: number) => {
    setDetailsLoading(true);
    try {
      const [pRes, cRes, aRes, qRes, rRes, dRes] = await Promise.all([
        gql(`query EmpProf($id: Int!) { hr_employee_t_by_pk(employee_id: $id) { first_name middle_name last_name date_of_birth sex blood_type marital_status ct_number ct_email pan emp_type_id emp_number } }`, { id: empId }),
        gql(`query EmpContacts($id: Int!) { common_contact_t(where:{ref_table:{_eq:"employee_t"},ref_id:{_eq:$id},active_flag:{_eq:true}},order_by:[{primary_flag:desc},{ct_id:asc}]) { ct_id ct_type_id ct_person ct_number ct_email primary_flag } }`, { id: empId }),
        gql(`query EmpAddrs($id: Int!) { common_location_t(where:{ref_table:{_eq:"employee_t"},ref_id:{_eq:$id},active_flag:{_eq:true}}) { address_id address_type_id door_no street address_line_1 address_line_2 area_locality district taluk_city post state pincode } }`, { id: empId }),
        gql(`query EmpQuals($id: Int!) { hr_emp_qualification_t(where:{emp_id:{_eq:$id}},order_by:[{qualification_id:asc}]) { qualification_id qualification university_board institution percentage grade month_year_passing } }`, { id: empId }),
        gql(`query EmpReqs($id: Int!) { hr_emp_change_request_t(where:{employee_id:{_eq:$id}},order_by:[{requested_at:desc}]) { request_id section action ref_id change_data status requested_at reviewed_at reviewer_remarks } }`, { id: empId }),
        // Fetch active attachments + LOV IDs for Photo/Resume in one query (no Hasura relationship needed)
        gql(`query EmpDocs($id: Int!) {
          photoLov: common_lov_t(where:{field_name:{_eq:"Attachment Type"},value:{_eq:"Photo"}},limit:1) { lov_id }
          resumeLov: common_lov_t(where:{field_name:{_eq:"Attachment Type"},value:{_eq:"Resume"}},limit:1) { lov_id }
          common_attachment_t(where:{ref_table:{_eq:"employee_t"},ref_id:{_eq:$id},approved_flag:{_eq:true}},order_by:[{attachment_id:desc}]) { attach_url attachment_type_id }
        }`, { id: empId }),
      ]);

      const p = pRes?.hr_employee_t_by_pk ?? {};
      const prof: Profile = {
        first_name: p.first_name ?? "", middle_name: p.middle_name ?? "",
        last_name: p.last_name ?? "", date_of_birth: p.date_of_birth ? p.date_of_birth.split("T")[0] : "",
        sex: normSex(p.sex ?? ""), blood_type: p.blood_type ? String(p.blood_type) : "",
        marital_status: p.marital_status ? String(p.marital_status) : "",
        ct_number: p.ct_number ? String(p.ct_number) : "", ct_email: p.ct_email ?? "",
        pan: p.pan ?? "", emp_type_id: p.emp_type_id ? String(p.emp_type_id) : "",
        emp_number: p.emp_number ?? "",
      };
      setProfile(prof);
      setOrigProfile(prof);
      setProfileDirty(false);
      const photoLovId: number | undefined = dRes?.photoLov?.[0]?.lov_id;
      const resumeLovId: number | undefined = dRes?.resumeLov?.[0]?.lov_id;
      const docs: { attach_url: string; attachment_type_id: number }[] = dRes?.common_attachment_t ?? [];
      setPhotoUrl(docs.find(d => d.attachment_type_id === photoLovId)?.attach_url ?? null);
      setResumeUrl(docs.find(d => d.attachment_type_id === resumeLovId)?.attach_url ?? null);
      setContacts(cRes?.common_contact_t ?? []);
      setAddresses(aRes?.common_location_t ?? []);
      setQuals(qRes?.hr_emp_qualification_t ?? []);
      setRequests(rRes?.hr_emp_change_request_t ?? []);
    } catch (e) { console.error(e); }
    finally { setDetailsLoading(false); }
  }, []);

  useEffect(() => {
    if (selectedEmp) {
      setActiveTab("profile");
      setViewMode(true);
      loadEmployeeDetails(selectedEmp.employee_id);
    }
  }, [selectedEmp, loadEmployeeDetails]);

  // ─── Profile dirty check ──────────────────────────────────────────────────
  useEffect(() => {
    setProfileDirty(JSON.stringify(profile) !== JSON.stringify(origProfile));
  }, [profile, origProfile]);

  // ─── Profile change helper ────────────────────────────────────────────────
  const setField = (field: keyof Profile) => (val: string) =>
    setProfile((p) => ({ ...p, [field]: val }));

  // ─── Submit change request ────────────────────────────────────────────────
  async function submitRequest(
    section: string, action: string, changeData: Record<string, unknown>, refId?: number
  ) {
    await gql(
      `mutation InsertReq($d: hr_emp_change_request_t_insert_input!) { insert_hr_emp_change_request_t_one(object:$d) { request_id } }`,
      { d: { employee_id: selectedEmp!.employee_id, section, action, ref_id: refId ?? null, change_data: changeData, requested_by: userId, created_by: userId } }
    );
  }

  // ─── Profile save / submit ────────────────────────────────────────────────
  async function handleSaveProfile() {
    if (!selectedEmp || !profileDirty) return;
    const _profilePhone = (profile.ct_number ?? "").trim();
    if (_profilePhone && !PHONE_RE.test(_profilePhone)) {
      showBanner("error", "Invalid phone number. Enter a 10-digit mobile number starting with 6–9.");
      return;
    }
    const _profileEmail = (profile.ct_email ?? "").trim();
    if (_profileEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(_profileEmail)) {
      showBanner("error", "Invalid email format.");
      return;
    }
    setSaving(true);
    try {
      if (isPrivileged) {
        const updates: Record<string, unknown> = {};
        (Object.keys(profile) as (keyof Profile)[]).forEach((k) => {
          if (profile[k] !== origProfile[k]) updates[k] = profile[k] || null;
        });
        await gql(
          `mutation UpdProf($id: Int!, $d: hr_employee_t_set_input!) { update_hr_employee_t_by_pk(pk_columns:{employee_id:$id},_set:$d) { employee_id } }`,
          { id: selectedEmp.employee_id, d: { ...updates, last_updated_by: userId } }
        );
        setOrigProfile(profile);
        setProfileDirty(false);
        showBanner("success", "Profile updated successfully.");
      } else {
        const changes: Record<string, unknown> = {};
        (Object.keys(profile) as (keyof Profile)[]).forEach((k) => {
          if (profile[k] !== origProfile[k]) changes[k] = profile[k];
        });
        await submitRequest("profile", "upsert", changes);
        showBanner("success", "Change request submitted for approval.");
        await loadEmployeeDetails(selectedEmp.employee_id);
      }
    } catch { showBanner("error", "Failed to save. Please try again."); }
    finally { setSaving(false); }
  }

  // ─── Contact actions ──────────────────────────────────────────────────────
  async function handleSaveContact(isEdit: boolean) {
    if (!selectedEmp) return;
    const form = isEdit ? editContact : newContact;
    if (!form.ct_type_id) { showBanner("error", "Contact Type is required."); return; }
    const _selectedTypeLabel = (contactTypes.find((t: any) => String(t.value) === String(form.ct_type_id))?.label ?? "").toLowerCase();
    const _emailMandatory = _selectedTypeLabel === "self" || _selectedTypeLabel === "office";
    if (_emailMandatory && !form.ct_email?.trim()) { showBanner("error", "Email is required for Self and Office contact types."); return; }
    if (!form.ct_number?.trim() && !form.ct_email?.trim()) { showBanner("error", "At least a phone number or email is required."); return; }
    const _ctPhone = (form.ct_number ?? "").trim();
    if (_ctPhone && !PHONE_RE.test(_ctPhone)) {
      showBanner("error", "Invalid phone number. Enter a 10-digit mobile number starting with 6–9.");
      return;
    }
    const _ctEmail = (form.ct_email ?? "").trim();
    if (_ctEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(_ctEmail)) {
      showBanner("error", "Invalid email format.");
      return;
    }
    setSaving(true);
    try {
      const data = {
        ct_type_id: form.ct_type_id ? Number(form.ct_type_id) : null,
        ct_person: form.ct_person || null,
        ct_number: form.ct_number || null,
        ct_email: form.ct_email || null,
        primary_flag: form.primary_flag,
      };
      if (isPrivileged) {
        if (isEdit && editContactId) {
          await gql(`mutation UpdCt($id:Int!,$d:common_contact_t_set_input!){update_common_contact_t_by_pk(pk_columns:{ct_id:$id},_set:$d){ct_id}}`, { id: editContactId, d: { ...data, last_updated_by: userId } });
        } else {
          await gql(`mutation InsCt($d:common_contact_t_insert_input!){insert_common_contact_t_one(object:$d){ct_id}}`, { d: { ...data, ref_table: "employee_t", ref_id: selectedEmp.employee_id, active_flag: true, created_by: userId } });
        }
      } else {
        await submitRequest("contact", "upsert", data, isEdit && editContactId ? editContactId : undefined);
        showBanner("success", "Contact change submitted for approval.");
      }
      if (isPrivileged) showBanner("success", isEdit ? "Contact updated." : "Contact added.");
      setShowAddContact(false); setNewContact({ ...EMPTY_CONTACT });
      setEditContactId(null); setEditContact({ ...EMPTY_CONTACT });
      await loadEmployeeDetails(selectedEmp.employee_id);
    } catch { showBanner("error", "Failed to save contact."); }
    finally { setSaving(false); }
  }

  async function handleDeleteConfirmed() {
    if (!deleteTarget || !selectedEmp) return;
    setSaving(true);
    try {
      const { section, id } = deleteTarget;
      if (isPrivileged) {
        if (section === "contact") {
          await gql(`mutation DelCt($id: Int!) { update_common_contact_t_by_pk(pk_columns:{ct_id:$id},_set:{active_flag:false,last_updated_by:${userId}}) { ct_id } }`, { id });
        } else if (section === "address") {
          await gql(`mutation DelAddr($id: Int!) { update_common_location_t_by_pk(pk_columns:{address_id:$id},_set:{active_flag:false,last_updated_by:${userId}}) { address_id } }`, { id });
        } else if (section === "qualification") {
          await gql(`mutation DelQual($id: Int!) { delete_hr_emp_qualification_t_by_pk(qualification_id:$id) { qualification_id } }`, { id });
        }
        showBanner("success", "Record removed.");
      } else {
        await submitRequest(section, "delete", {}, id);
        showBanner("success", "Deletion request submitted for approval.");
      }
      setDeleteTarget(null);
      await loadEmployeeDetails(selectedEmp.employee_id);
    } catch { showBanner("error", "Failed to delete."); }
    finally { setSaving(false); }
  }

  // ─── Address actions ──────────────────────────────────────────────────────
  async function handleSaveAddr(isEdit: boolean) {
    if (!selectedEmp) return;
    const form = isEdit ? editAddr : newAddr;
    if (!form.address_type_id) { showBanner("error", "Address Type is required."); return; }
    if (!form.pincode?.toString().trim()) { showBanner("error", "Pincode is required."); return; }
    if (!form.state?.trim()) { showBanner("error", "State is required."); return; }
    if (!form.district?.trim()) { showBanner("error", "District is required."); return; }
    if (!form.taluk_city?.trim()) { showBanner("error", "Taluk / City is required."); return; }
    if (!form.area_locality?.trim()) { showBanner("error", "Area / Locality is required."); return; }
    if (!form.post?.trim()) { showBanner("error", "Post is required."); return; }
    if (!form.door_no?.trim()) { showBanner("error", "Door No. is required."); return; }
    if (!form.street?.trim()) { showBanner("error", "Street is required."); return; }
    setSaving(true);
    try {
      const data = {
        address_type_id: form.address_type_id ? Number(form.address_type_id) : null,
        door_no: form.door_no || null, street: form.street || null,
        address_line_1: form.address_line_1 || null, address_line_2: form.address_line_2 || null,
        area_locality: form.area_locality || null, district: form.district || null,
        taluk_city: form.taluk_city || null, post: form.post || null,
        state: form.state || null, pincode: form.pincode ? Number(form.pincode) : null,
      };
      if (isPrivileged) {
        if (isEdit && editAddrId) {
          await gql(`mutation UpdAddr($id:Int!,$d:common_location_t_set_input!){update_common_location_t_by_pk(pk_columns:{address_id:$id},_set:$d){address_id}}`, { id: editAddrId, d: { ...data, last_updated_by: userId } });
        } else {
          await gql(`mutation InsAddr($d:common_location_t_insert_input!){insert_common_location_t_one(object:$d){address_id}}`, { d: { ...data, ref_table: "employee_t", ref_id: selectedEmp.employee_id, active_flag: true, country: "India", created_by: userId } });
        }
        showBanner("success", isEdit ? "Address updated." : "Address added.");
      } else {
        await submitRequest("address", "upsert", data, isEdit && editAddrId ? editAddrId : undefined);
        showBanner("success", "Address change submitted for approval.");
      }
      setShowAddAddr(false); setNewAddr({ ...EMPTY_ADDRESS });
      setEditAddrId(null); setEditAddr({ ...EMPTY_ADDRESS });
      await loadEmployeeDetails(selectedEmp.employee_id);
    } catch { showBanner("error", "Failed to save address."); }
    finally { setSaving(false); }
  }

  // ─── Qualification actions ────────────────────────────────────────────────
  async function handleSaveQual(isEdit: boolean) {
    if (!selectedEmp) return;
    const form = isEdit ? editQual : newQual;
    if (!form.qualification?.trim()) { showBanner("error", "Qualification is required."); return; }
    if (!form.university_board?.trim()) { showBanner("error", "University / Board is required."); return; }
    if (!form.institution?.trim()) { showBanner("error", "Institution is required."); return; }
    if (!form.month_year_passing?.trim()) { showBanner("error", "Month-Year of Passing is required."); return; }
    setSaving(true);
    try {
      const data = {
        qualification: form.qualification || null, university_board: form.university_board || null,
        institution: form.institution || null, percentage: form.percentage || null,
        grade: form.grade || null, month_year_passing: form.month_year_passing || null,
      };
      if (isPrivileged) {
        if (isEdit && editQualId) {
          await gql(`mutation UpdQual($id:Int!,$d:hr_emp_qualification_t_set_input!){update_hr_emp_qualification_t_by_pk(pk_columns:{qualification_id:$id},_set:$d){qualification_id}}`, { id: editQualId, d: { ...data, last_updated_by: userId } });
        } else {
          await gql(`mutation InsQual($d:hr_emp_qualification_t_insert_input!){insert_hr_emp_qualification_t_one(object:$d){qualification_id}}`, { d: { ...data, emp_id: selectedEmp.employee_id, created_by: userId } });
        }
        showBanner("success", isEdit ? "Qualification updated." : "Qualification added.");
      } else {
        await submitRequest("qualification", "upsert", data, isEdit && editQualId ? editQualId : undefined);
        showBanner("success", "Qualification change submitted for approval.");
      }
      setShowAddQual(false); setNewQual({ ...EMPTY_QUAL });
      setEditQualId(null); setEditQual({ ...EMPTY_QUAL });
      await loadEmployeeDetails(selectedEmp.employee_id);
    } catch { showBanner("error", "Failed to save qualification."); }
    finally { setSaving(false); }
  }

  // ─── Approve / Reject ─────────────────────────────────────────────────────
  async function handleApprove(requestId: number) {
    setSaving(true);
    try {
      const res = await fetch("/api/hr/approve-change", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId, action: "approve" }) });
      if (!res.ok) throw new Error((await res.json()).error);
      showBanner("success", "Request approved and applied.");
      await loadEmployeeDetails(selectedEmp!.employee_id);
    } catch (e: any) { showBanner("error", e.message ?? "Failed to approve."); }
    finally { setSaving(false); }
  }

  async function handleReject() {
    if (!rejectModal) return;
    setSaving(true);
    try {
      const res = await fetch("/api/hr/approve-change", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId: rejectModal.requestId, action: "reject", remarks: rejectRemarks }) });
      if (!res.ok) throw new Error((await res.json()).error);
      showBanner("success", "Request rejected.");
      setRejectModal(null); setRejectRemarks("");
      await loadEmployeeDetails(selectedEmp!.employee_id);
    } catch (e: any) { showBanner("error", e.message ?? "Failed to reject."); }
    finally { setSaving(false); }
  }

  // ─── Photo / Resume upload ────────────────────────────────────────────────
  async function handleDocUpload(type: "photo" | "resume", file: File) {
    if (!selectedEmp) return;
    const isPhoto = type === "photo";
    const setUploading = isPhoto ? setPhotoUploading : setResumeUploading;
    setUploading(true);
    try {
      // Privileged: active immediately (active_flag=true, old record deactivated)
      // Non-privileged: stored as inactive (active_flag=false) until admin approves
      const meta = {
        ref_id:          String(selectedEmp.employee_id),
        ref_table:       "employee_t",
        attachment_type: isPhoto ? "Photo" : "Resume",
        bucket:          "master-docs",
        active_flag:     isPrivileged ? "true" : "false",
      };
      const fd = new FormData();
      fd.append("file", file);
      fd.append("meta", await encrypt(JSON.stringify(meta)));
      const res = await fetch("/api/files/attach", { method: "POST", body: fd });
      const json = JSON.parse(await decrypt(await res.text())) as {
        success: boolean; error?: string;
        change_request_created?: boolean;
        attachment?: { attachment_id: number; url: string };
      };
      if (!res.ok || !json.success) throw new Error(json.error ?? "Upload failed");

      if (isPrivileged) {
        // Active immediately — update local state
        if (isPhoto) setPhotoUrl(json.attachment!.url); else setResumeUrl(json.attachment!.url);
        showBanner("success", `${isPhoto ? "Photo" : "Resume"} updated.`);
      } else {
        // Change request created server-side in the attach route
        showBanner("success", `${isPhoto ? "Photo" : "Resume"} upload submitted for approval.`);
        await loadEmployeeDetails(selectedEmp.employee_id);
      }
    } catch (e: any) {
      showBanner("error", e.message ?? "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  // ─── Tab content ──────────────────────────────────────────────────────────

  function ProfileTab() {
    if (viewMode) {
      return (
        <div className="space-y-4">
          {/* Photo */}
          <div className="flex items-center gap-4 bg-gray-50 rounded-xl border border-gray-100 p-4">
            <div className="w-20 h-20 rounded-full overflow-hidden bg-indigo-100 flex items-center justify-center flex-shrink-0 border-2 border-indigo-200">
              {photoUrl
                ? <img src={photoUrl} alt="Profile" className="w-full h-full object-cover" />
                : <span className="text-2xl font-bold text-indigo-600">{selectedEmp?.first_name?.[0]}{selectedEmp?.last_name?.[0]}</span>
              }
            </div>
            {photoUrl && (
              <a href={photoUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-indigo-600 underline">
                View current photo
              </a>
            )}
          </div>
          {/* Read-only grid */}
          <div className="bg-gray-50 rounded-xl border border-gray-100 p-5">
            <div className="grid grid-cols-2 gap-x-8 gap-y-4">
              <div><p className="text-xs text-gray-500 font-medium">First Name</p><p className="text-sm font-medium text-gray-900 mt-0.5">{profile.first_name || "—"}</p></div>
              <div><p className="text-xs text-gray-500 font-medium">Middle Name</p><p className="text-sm font-medium text-gray-900 mt-0.5">{profile.middle_name || "—"}</p></div>
              <div><p className="text-xs text-gray-500 font-medium">Last Name</p><p className="text-sm font-medium text-gray-900 mt-0.5">{profile.last_name || "—"}</p></div>
              <div><p className="text-xs text-gray-500 font-medium">Date of Birth</p><p className="text-sm font-medium text-gray-900 mt-0.5">{fmtDate(profile.date_of_birth)}</p></div>
              <div><p className="text-xs text-gray-500 font-medium">Gender</p><p className="text-sm font-medium text-gray-900 mt-0.5">{profile.sex || "—"}</p></div>
              <div><p className="text-xs text-gray-500 font-medium">Blood Group</p><p className="text-sm font-medium text-gray-900 mt-0.5">{lovLabel(bloodGroups, profile.blood_type) || "—"}</p></div>
              <div><p className="text-xs text-gray-500 font-medium">Marital Status</p><p className="text-sm font-medium text-gray-900 mt-0.5">{lovLabel(maritalOptions, profile.marital_status) || "—"}</p></div>
              <div><p className="text-xs text-gray-500 font-medium">PAN</p><p className="text-sm font-medium text-gray-900 mt-0.5 font-mono">{profile.pan || "—"}</p></div>
              <div><p className="text-xs text-gray-500 font-medium">Phone</p><p className="text-sm font-medium text-gray-900 mt-0.5">{profile.ct_number || "—"}</p></div>
              <div><p className="text-xs text-gray-500 font-medium">Email</p><p className="text-sm font-medium text-gray-900 mt-0.5">{profile.ct_email || "—"}</p></div>
              <div><p className="text-xs text-gray-500 font-medium">Employee Type</p><p className="text-sm font-medium text-gray-900 mt-0.5">{lovLabel(empTypes, profile.emp_type_id) || "—"}</p></div>
              <div><p className="text-xs text-gray-500 font-medium">Employee No.</p><p className="text-sm font-medium text-gray-900 mt-0.5 font-mono">{profile.emp_number || "—"}</p></div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-4">
        {/* Photo upload */}
        <div
          className={`flex items-center gap-4 rounded-xl border-2 p-4 transition-colors ${
            photoDragOver ? "border-indigo-400 bg-indigo-50" : "border-dashed border-gray-200 bg-gray-50"
          }`}
          onDragOver={(e) => { e.preventDefault(); setPhotoDragOver(true); }}
          onDragLeave={() => setPhotoDragOver(false)}
          onDrop={(e) => {
            e.preventDefault(); setPhotoDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f && f.type.startsWith("image/")) handleDocUpload("photo", f);
          }}
        >
          <div className="w-20 h-20 rounded-full overflow-hidden bg-indigo-100 flex items-center justify-center flex-shrink-0 border-2 border-indigo-200">
            {photoUrl
              ? <img src={photoUrl} alt="Profile" className="w-full h-full object-cover" />
              : <span className="text-2xl font-bold text-indigo-600">{selectedEmp?.first_name?.[0]}{selectedEmp?.last_name?.[0]}</span>
            }
          </div>
          <div className="space-y-2 flex-1">
            {photoUrl && (
              <a href={photoUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-indigo-600 underline block truncate">
                View current photo
              </a>
            )}
            <p className="text-xs text-gray-400">{photoDragOver ? "Drop image here" : "Drag & drop an image, or"}</p>
            <label className={`inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition ${
              photoUploading ? "bg-gray-200 text-gray-400 cursor-not-allowed" : "bg-indigo-600 text-white hover:bg-indigo-700"
            }`}>
              {photoUploading ? "Uploading…" : photoUrl ? "Replace Photo" : "Upload Photo"}
              <input
                ref={photoInputRef}
                type="file" accept="image/*" className="hidden"
                disabled={photoUploading}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) handleDocUpload("photo", f); e.target.value = ""; }}
              />
            </label>
            {!isPrivileged && <p className="text-xs text-amber-600">Photo change requires admin approval.</p>}
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="First Name"><input className={inputCls} value={profile.first_name} onChange={(e) => setField("first_name")(e.target.value)} /></Field>
          <Field label="Middle Name"><input className={inputCls} value={profile.middle_name} onChange={(e) => setField("middle_name")(e.target.value)} /></Field>
          <Field label="Last Name"><input className={inputCls} value={profile.last_name} onChange={(e) => setField("last_name")(e.target.value)} /></Field>
          <Field label="Date of Birth"><input type="date" className={inputCls} value={profile.date_of_birth} onChange={(e) => setField("date_of_birth")(e.target.value)} /></Field>
          <Field label="Gender">
            <select className={inputCls} value={profile.sex} onChange={(e) => setField("sex")(e.target.value)}>
              <option value="">— Select —</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </select>
          </Field>
          <Field label="Blood Group">
            <SearchSelect options={bloodGroups} value={profile.blood_type} onChange={setField("blood_type")} placeholder="Select blood group..." />
          </Field>
          <Field label="Marital Status">
            <SearchSelect options={maritalOptions} value={profile.marital_status} onChange={setField("marital_status")} placeholder="Select status..." />
          </Field>
          <Field label="PAN"><input className={inputCls} value={profile.pan} onChange={(e) => setField("pan")(e.target.value.toUpperCase())} maxLength={10} placeholder="ABCDE1234F" /></Field>
          <Field label="Phone">
            <input
              className={profile.ct_number && !PHONE_RE.test(profile.ct_number.trim()) ? inputErrCls : inputCls}
              type="tel" value={profile.ct_number}
              onChange={(e) => setField("ct_number")(e.target.value)}
              placeholder="e.g. 9876543210"
              maxLength={13}
            />
            {profile.ct_number && !PHONE_RE.test(profile.ct_number.trim()) && (
              <p className="text-xs text-red-500 mt-1">Enter a valid 10-digit mobile number (6-9 start)</p>
            )}
          </Field>
          <Field label="Email"><input className={inputCls} type="email" value={profile.ct_email} onChange={(e) => setField("ct_email")(e.target.value)} placeholder="Email address" /></Field>
          <Field label="Employee Type">
            <SearchSelect options={empTypes} value={profile.emp_type_id} onChange={setField("emp_type_id")} placeholder="Select type..." />
          </Field>
          <Field label="Employee No."><input className={inputCls} value={profile.emp_number} onChange={(e) => setField("emp_number")(e.target.value)} placeholder="Employee number" /></Field>
        </div>
        <div className="pt-2">
          <button
            onClick={handleSaveProfile}
            disabled={saving || !profileDirty}
            className="px-6 py-2 text-sm font-semibold bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? "Saving…" : isPrivileged ? "Save Changes" : "Submit for Approval"}
          </button>
          {!profileDirty && <span className="ml-3 text-xs text-gray-400">No changes made.</span>}
        </div>
      </div>
    );
  }

  function ContactsTab() {
    return (
      <div className="space-y-3">
        {contacts.length === 0 && !showAddContact && (
          <p className="text-sm text-gray-400 text-center py-4">No contacts on record.</p>
        )}
        {contacts.map((ct) => (
          <div key={ct.ct_id}>
            {!viewMode && editContactId === ct.ct_id ? (
              <ContactForm form={editContact} setForm={setEditContact} onSave={handleSaveContact} onCancel={() => { setEditContactId(null); setEditContact({ ...EMPTY_CONTACT }); }} isEdit={true} saving={saving} isPrivileged={isPrivileged} contactTypes={contactTypes} />
            ) : (
              <div className="flex items-start justify-between bg-gray-50 rounded-xl p-3 border border-gray-100 hover:border-indigo-200 transition">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">{lovLabel(contactTypes, ct.ct_type_id)}</span>
                    {ct.primary_flag && <span className="text-xs text-green-600 font-medium">Primary</span>}
                  </div>
                  {ct.ct_person && <p className="text-sm font-medium text-gray-800">{ct.ct_person}</p>}
                  {ct.ct_number && <p className="text-xs text-gray-500">{ct.ct_number}</p>}
                  {ct.ct_email  && <p className="text-xs text-gray-500">{ct.ct_email}</p>}
                </div>
                {!viewMode && (
                  <div className="flex gap-1 shrink-0 ml-2">
                    <button onClick={() => { setEditContactId(ct.ct_id); setEditContact({ ct_type_id: ct.ct_type_id ? String(ct.ct_type_id) : "", ct_person: ct.ct_person ?? "", ct_number: ct.ct_number ?? "", ct_email: ct.ct_email ?? "", primary_flag: ct.primary_flag }); setShowAddContact(false); }} className="text-xs px-2 py-1 rounded-lg border border-gray-300 text-gray-600 hover:border-indigo-400 hover:text-indigo-600 transition">Edit</button>
                    <button onClick={() => setDeleteTarget({ section: "contact", id: ct.ct_id, label: ct.ct_person ?? ct.ct_number ?? "this contact" })} className="text-xs px-2 py-1 rounded-lg border border-red-200 text-red-400 hover:bg-red-50 transition">Remove</button>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
        {!viewMode && showAddContact && (
          <ContactForm form={newContact} setForm={setNewContact} onSave={handleSaveContact} onCancel={() => { setShowAddContact(false); setNewContact({ ...EMPTY_CONTACT }); }} isEdit={false} saving={saving} isPrivileged={isPrivileged} contactTypes={contactTypes} />
        )}
        {!viewMode && !showAddContact && (
          <button onClick={() => { setShowAddContact(true); setEditContactId(null); }} className="text-xs font-semibold text-indigo-600 border border-dashed border-indigo-300 rounded-lg px-4 py-2 hover:bg-indigo-50 transition w-full mt-1">
            + Add Contact
          </button>
        )}
      </div>
    );
  }

  function AddressesTab() {
    const addrSummary = (a: Address) =>
      [a.door_no, a.street, a.address_line_1, a.area_locality, a.district, a.state].filter(Boolean).join(", ") || "—";

    return (
      <div className="space-y-3">
        {addresses.length === 0 && !showAddAddr && (
          <p className="text-sm text-gray-400 text-center py-4">No addresses on record.</p>
        )}
        {addresses.map((addr) => (
          <div key={addr.address_id}>
            {!viewMode && editAddrId === addr.address_id ? (
              <AddressForm form={editAddr} setForm={setEditAddr} onSave={handleSaveAddr} onCancel={() => { setEditAddrId(null); setEditAddr({ ...EMPTY_ADDRESS }); }} isEdit={true} saving={saving} isPrivileged={isPrivileged} addressTypes={addressTypes} />
            ) : (
              <div className="flex items-start justify-between bg-gray-50 rounded-xl p-3 border border-gray-100 hover:border-indigo-200 transition">
                <div className="space-y-0.5">
                  <span className="text-xs font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">{lovLabel(addressTypes, addr.address_type_id)}</span>
                  <p className="text-sm text-gray-700 mt-1">{addrSummary(addr)}</p>
                  {addr.pincode && <p className="text-xs text-gray-400">PIN: {addr.pincode}</p>}
                </div>
                {!viewMode && (
                  <div className="flex gap-1 shrink-0 ml-2">
                    <button onClick={() => { setEditAddrId(addr.address_id); setEditAddr({ address_type_id: addr.address_type_id ? String(addr.address_type_id) : "", door_no: addr.door_no ?? "", street: addr.street ?? "", address_line_1: addr.address_line_1 ?? "", address_line_2: addr.address_line_2 ?? "", area_locality: addr.area_locality ?? "", district: addr.district ?? "", taluk_city: addr.taluk_city ?? "", post: addr.post ?? "", state: addr.state ?? "", pincode: addr.pincode ? String(addr.pincode) : "" }); setShowAddAddr(false); }} className="text-xs px-2 py-1 rounded-lg border border-gray-300 text-gray-600 hover:border-indigo-400 hover:text-indigo-600 transition">Edit</button>
                    <button onClick={() => setDeleteTarget({ section: "address", id: addr.address_id, label: `${lovLabel(addressTypes, addr.address_type_id)} address` })} className="text-xs px-2 py-1 rounded-lg border border-red-200 text-red-400 hover:bg-red-50 transition">Remove</button>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
        {!viewMode && showAddAddr && (
          <AddressForm form={newAddr} setForm={setNewAddr} onSave={handleSaveAddr} onCancel={() => { setShowAddAddr(false); setNewAddr({ ...EMPTY_ADDRESS }); }} isEdit={false} saving={saving} isPrivileged={isPrivileged} addressTypes={addressTypes} />
        )}
        {!viewMode && !showAddAddr && (
          <button onClick={() => { setShowAddAddr(true); setEditAddrId(null); }} className="text-xs font-semibold text-indigo-600 border border-dashed border-indigo-300 rounded-lg px-4 py-2 hover:bg-indigo-50 transition w-full mt-1">
            + Add Address
          </button>
        )}
      </div>
    );
  }

  function QualificationsTab() {
    return (
      <div className="space-y-3">
        {quals.length === 0 && !showAddQual && (
          <p className="text-sm text-gray-400 text-center py-4">No qualifications on record.</p>
        )}
        {quals.map((q) => (
          <div key={q.qualification_id}>
            {!viewMode && editQualId === q.qualification_id ? (
              <QualForm form={editQual} setForm={setEditQual} onSave={handleSaveQual} onCancel={() => { setEditQualId(null); setEditQual({ ...EMPTY_QUAL }); }} isEdit={true} saving={saving} isPrivileged={isPrivileged} />
            ) : (
              <div className="flex items-start justify-between bg-gray-50 rounded-xl p-3 border border-gray-100 hover:border-indigo-200 transition">
                <div>
                  <p className="text-sm font-semibold text-gray-800">{q.qualification}</p>
                  {q.institution && <p className="text-xs text-gray-500">{q.institution}</p>}
                  {q.university_board && <p className="text-xs text-gray-400">{q.university_board}</p>}
                  <div className="flex gap-3 mt-1">
                    {q.percentage && <span className="text-xs text-gray-500">{q.percentage}%</span>}
                    {q.grade && <span className="text-xs text-gray-500">Grade: {q.grade}</span>}
                    {q.month_year_passing && <span className="text-xs text-gray-400">{q.month_year_passing}</span>}
                  </div>
                </div>
                {!viewMode && (
                  <div className="flex gap-1 shrink-0 ml-2">
                    <button onClick={() => { setEditQualId(q.qualification_id); setEditQual({ qualification: q.qualification ?? "", university_board: q.university_board ?? "", institution: q.institution ?? "", percentage: q.percentage ?? "", grade: q.grade ?? "", month_year_passing: q.month_year_passing ?? "" }); setShowAddQual(false); }} className="text-xs px-2 py-1 rounded-lg border border-gray-300 text-gray-600 hover:border-indigo-400 hover:text-indigo-600 transition">Edit</button>
                    <button onClick={() => setDeleteTarget({ section: "qualification", id: q.qualification_id, label: q.qualification ?? "this qualification" })} className="text-xs px-2 py-1 rounded-lg border border-red-200 text-red-400 hover:bg-red-50 transition">Remove</button>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
        {!viewMode && showAddQual && (
          <QualForm form={newQual} setForm={setNewQual} onSave={handleSaveQual} onCancel={() => { setShowAddQual(false); setNewQual({ ...EMPTY_QUAL }); }} isEdit={false} saving={saving} isPrivileged={isPrivileged} />
        )}
        {!viewMode && !showAddQual && (
          <button onClick={() => { setShowAddQual(true); setEditQualId(null); }} className="text-xs font-semibold text-indigo-600 border border-dashed border-indigo-300 rounded-lg px-4 py-2 hover:bg-indigo-50 transition w-full mt-1">
            + Add Qualification
          </button>
        )}
        {/* Resume */}
        <div className="bg-gray-50 rounded-xl border border-gray-100 p-4 mt-2">
          <p className="text-xs font-semibold text-gray-600 mb-3">Resume / CV</p>
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-lg bg-indigo-50 flex items-center justify-center flex-shrink-0 border border-indigo-200">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-indigo-400">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
              </svg>
            </div>
            <div className="flex-1 space-y-2">
              {resumeUrl
                ? <a href={resumeUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-indigo-600 underline block truncate">View current resume</a>
                : viewMode && <p className="text-xs text-gray-400">No resume uploaded.</p>
              }
              {!viewMode && (
                <div
                  className={`mt-2 rounded-xl border-2 p-4 transition-colors ${
                    resumeDragOver ? "border-indigo-400 bg-indigo-50" : "border-dashed border-gray-200 bg-gray-50"
                  }`}
                  onDragOver={(e) => { e.preventDefault(); setResumeDragOver(true); }}
                  onDragLeave={() => setResumeDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault(); setResumeDragOver(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) handleDocUpload("resume", f);
                  }}
                >
                  <p className="text-xs text-gray-400 mb-2">{resumeDragOver ? "Drop file here" : "Drag & drop a PDF/Word file, or"}</p>
                  <label className={`inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition ${
                    resumeUploading ? "bg-gray-200 text-gray-400 cursor-not-allowed" : "bg-indigo-600 text-white hover:bg-indigo-700"
                  }`}>
                    {resumeUploading ? "Uploading…" : resumeUrl ? "Update Resume" : "Upload Resume"}
                    <input
                      ref={resumeInputRef}
                      type="file" accept="application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      className="hidden"
                      disabled={resumeUploading}
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) handleDocUpload("resume", f); e.target.value = ""; }}
                    />
                  </label>
                  {!isPrivileged && <p className="text-xs text-amber-600 mt-1">Resume change requires admin approval.</p>}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  function RequestsTab() {
    const filtered = requests.filter((r) => reqFilter === "all" || r.status === reqFilter);
    return (
      <div className="space-y-3">
        <div className="flex gap-2">
          {(["all","pending","approved","rejected"] as const).map((f) => (
            <button key={f} onClick={() => setReqFilter(f)} className={`px-3 py-1 text-xs rounded-full font-medium transition ${reqFilter === f ? "bg-indigo-600 text-white" : "bg-gray-100 text-gray-500 hover:bg-gray-200"}`}>
              {f.charAt(0).toUpperCase() + f.slice(1)} ({requests.filter(r => f === "all" ? true : r.status === f).length})
            </button>
          ))}
        </div>
        {filtered.length === 0 && <p className="text-sm text-gray-400 text-center py-6">No requests.</p>}
        {filtered.map((req) => (
          <div key={req.request_id} className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-gray-500 capitalize">{req.section}</span>
                <span className="text-gray-300 text-xs">·</span>
                <span className="text-xs text-gray-400 capitalize">{req.action}</span>
                <span className={`ml-1 px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLOR[req.status]}`}>{req.status}</span>
              </div>
              <span className="text-xs text-gray-400">{fmtDate(req.requested_at)}</span>
            </div>
            {/* Change data display */}
            <div className="bg-gray-50 rounded-lg p-3">
              <table className="w-full text-xs">
                <tbody>
                  {Object.entries(req.change_data).map(([k, v]) => (
                    <tr key={k} className="border-b border-gray-100 last:border-0">
                      <td className="py-1 pr-3 font-medium text-gray-500 w-40">{FIELD_LABELS[k] ?? k}</td>
                      <td className="py-1 text-gray-700">{String(v ?? "—")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {req.reviewer_remarks && (
              <p className="text-xs text-gray-500 italic">Remarks: {req.reviewer_remarks}</p>
            )}
            {isPrivileged && req.status === "pending" && (
              <div className="flex gap-2 pt-1">
                <button onClick={() => handleApprove(req.request_id)} disabled={saving} className="px-4 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50">
                  Approve
                </button>
                <button onClick={() => { setRejectModal({ requestId: req.request_id }); setRejectRemarks(""); }} disabled={saving} className="px-4 py-1.5 text-xs font-semibold bg-red-100 text-red-600 border border-red-200 rounded-lg hover:bg-red-200 disabled:opacity-50">
                  Reject
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    );
  }

  // ─── Tabs config ──────────────────────────────────────────────────────────
  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: "profile",        label: "Profile" },
    { id: "contacts",       label: "Contacts",       badge: contacts.length },
    { id: "addresses",      label: "Addresses",      badge: addresses.length },
    { id: "qualifications", label: "Qualifications", badge: quals.length },
    ...(isPrivileged ? [{ id: "requests" as Tab, label: "Requests", badge: requests.filter((r) => r.status === "pending").length }] : [
      { id: "requests" as Tab, label: "My Requests", badge: requests.filter((r) => r.status === "pending").length },
    ]),
  ];

  // ─── Layout ───────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader category="HR" title="Employee Profile" />

      {/* Banner */}
      {banner && (
        <div className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium transition-all ${banner.type === "success" ? "bg-green-50 text-green-700 border border-green-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
          {banner.msg}
        </div>
      )}

      <div className="flex gap-6 p-6">
        {/* ── Left Panel ─────────────────────────────────────────────────── */}
        <div className="w-1/3 space-y-4">
          <div className="bg-white rounded-2xl shadow-lg p-5 border border-gray-100">
            <h2 className="text-base font-bold text-indigo-700 mb-3">
              {isPrivileged ? "Select Employee" : "My Profile"}
            </h2>
            {isPrivileged ? (
              <>
                <input
                  type="text"
                  placeholder="Search employee..."
                  value={listSearch}
                  onChange={(e) => setListSearch(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm mb-3 focus:ring-2 focus:ring-indigo-400 focus:border-transparent text-gray-900 bg-white"
                />
                <div className="space-y-1 max-h-[calc(100vh-300px)] overflow-y-auto">
                  {listLoading && <p className="text-sm text-gray-400 text-center py-4">Loading…</p>}
                  {!listLoading && filteredEmps.length === 0 && <p className="text-sm text-gray-400 text-center py-4">No employees found.</p>}
                  {filteredEmps.map((emp) => (
                    <button
                      key={emp.employee_id}
                      onClick={() => setSelectedEmp(emp)}
                      className={`w-full text-left px-3 py-2.5 rounded-xl transition ${selectedEmp?.employee_id === emp.employee_id ? "bg-indigo-50 border border-indigo-200" : "hover:bg-gray-50 border border-transparent"}`}
                    >
                      <p className="text-sm font-semibold text-gray-800">{fullName(emp)}</p>
                      <p className="text-xs text-gray-400">{emp.emp_number ?? emp.ct_email ?? "—"}</p>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              selectedEmp ? (
                <div className="text-center py-2">
                  <div className="w-16 h-16 rounded-full overflow-hidden bg-indigo-100 flex items-center justify-center text-xl font-bold text-indigo-600 mx-auto mb-2 border-2 border-indigo-200">
                    {photoUrl
                      ? <img src={photoUrl} alt={fullName(selectedEmp)} className="w-full h-full object-cover" />
                      : <>{selectedEmp.first_name?.[0]}{selectedEmp.last_name?.[0]}</>}
                  </div>
                  <p className="font-semibold text-gray-800">{fullName(selectedEmp)}</p>
                  <p className="text-xs text-gray-400">{selectedEmp.emp_number ?? selectedEmp.ct_email ?? "—"}</p>
                </div>
              ) : (
                <p className="text-sm text-gray-400 text-center py-4">Loading your profile…</p>
              )
            )}
          </div>

          {/* Pending requests count for non-privileged */}
          {!isPrivileged && requests.filter((r) => r.status === "pending").length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-700">
              <span className="font-semibold">{requests.filter((r) => r.status === "pending").length} change request(s)</span> pending approval.
            </div>
          )}
        </div>

        {/* ── Right Panel ─────────────────────────────────────────────────── */}
        <div className="flex-1">
          {!selectedEmp ? (
            <div className="bg-white rounded-2xl shadow-lg p-12 border border-gray-100 text-center text-gray-400">
              {isPrivileged ? "Select an employee from the list to view and edit their profile." : "Loading your profile…"}
            </div>
          ) : (
            <div className="bg-white rounded-2xl shadow-lg border border-gray-100">
              {/* Employee header */}
              <div className="px-6 pt-5 pb-4 border-b border-gray-100">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full overflow-hidden bg-indigo-100 flex items-center justify-center text-base font-bold text-indigo-600 flex-shrink-0">
                    {photoUrl
                      ? <img src={photoUrl} alt={fullName(selectedEmp)} className="w-full h-full object-cover" />
                      : <>{selectedEmp.first_name?.[0]}{selectedEmp.last_name?.[0]}</>}
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-gray-900">{fullName(selectedEmp)}</h2>
                    <p className="text-xs text-gray-400">{selectedEmp.emp_number ? `Emp# ${selectedEmp.emp_number}` : selectedEmp.ct_email ?? "—"}</p>
                  </div>
                  <div className="ml-auto flex items-center gap-2">
                    {!isPrivileged && (
                      <span className="text-xs bg-amber-50 text-amber-700 border border-amber-200 px-2 py-1 rounded-lg">
                        Changes require approval
                      </span>
                    )}
                    {viewMode && (
                      <button onClick={() => setViewMode(false)} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-amber-500 text-white hover:bg-amber-600 transition">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                        Edit
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Tab bar */}
              <div className="flex border-b border-gray-100 px-4">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setActiveTab(t.id)}
                    className={`flex items-center gap-1.5 px-4 py-3 text-sm font-medium border-b-2 transition ${activeTab === t.id ? "border-indigo-500 text-indigo-600" : "border-transparent text-gray-500 hover:text-gray-700"}`}
                  >
                    {t.label}
                    {t.badge !== undefined && t.badge > 0 && (
                      <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${t.id === "requests" ? "bg-amber-100 text-amber-700" : "bg-indigo-100 text-indigo-600"}`}>{t.badge}</span>
                    )}
                  </button>
                ))}
              </div>

              {/* Tab content */}
              <div className="p-6">
                {detailsLoading ? (
                  <div className="text-center py-12 text-gray-400">Loading…</div>
                ) : (
                  <>
                    {activeTab === "profile"        && ProfileTab()}
                    {activeTab === "contacts"       && ContactsTab()}
                    {activeTab === "addresses"      && AddressesTab()}
                    {activeTab === "qualifications" && QualificationsTab()}
                    {activeTab === "requests"       && RequestsTab()}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Delete confirmation modal ───────────────────────────────────── */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30">
          <div className="bg-white rounded-2xl shadow-xl p-6 max-w-sm w-full mx-4">
            <h3 className="text-base font-bold text-gray-900 mb-2">Confirm Removal</h3>
            <p className="text-sm text-gray-600 mb-5">
              {isPrivileged
                ? <>Remove <strong>{deleteTarget.label}</strong>? This cannot be undone.</>
                : <>Submit a request to remove <strong>{deleteTarget.label}</strong>? An admin will review before it takes effect.</>
              }
            </p>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setDeleteTarget(null)} className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50">Cancel</button>
              <button onClick={handleDeleteConfirmed} disabled={saving} className="px-4 py-2 text-sm font-semibold bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50">
                {saving ? "Processing…" : isPrivileged ? "Remove" : "Submit Request"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Reject modal ───────────────────────────────────────────────── */}
      {rejectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30">
          <div className="bg-white rounded-2xl shadow-xl p-6 max-w-sm w-full mx-4">
            <h3 className="text-base font-bold text-gray-900 mb-2">Reject Request</h3>
            <p className="text-sm text-gray-500 mb-3">Optionally provide a reason for rejection:</p>
            <textarea
              value={rejectRemarks}
              onChange={(e) => setRejectRemarks(e.target.value)}
              rows={3}
              placeholder="Reason for rejection…"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-400 focus:border-transparent resize-none"
            />
            <div className="flex gap-3 justify-end mt-4">
              <button onClick={() => setRejectModal(null)} className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50">Cancel</button>
              <button onClick={handleReject} disabled={saving} className="px-4 py-2 text-sm font-semibold bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50">
                {saving ? "Rejecting…" : "Reject"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
