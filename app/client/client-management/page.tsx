"use client";

import { useState, useEffect, useCallback } from "react";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";
import { decrypt, encrypt } from "@/app/lib/crypto";
import { useLOV } from "@/app/hooks/useLOV";
import PageHeader from "../../components/PageHeader";
import SearchSelect from "@/app/components/SearchSelect";
import FInput from "@/app/components/FInput";
import EmptyState from "@/app/components/EmptyState";
import { Badge } from "@/app/components/Badge";
import { nowTimestamp } from "@/app/lib/utils";

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const fmtDate = (d: string | null | undefined): string => {
  if (!d) return "–";
  const [y, m, day] = d.split("-");
  if (!y || !m || !day) return d;
  return `${day}-${MONTHS[parseInt(m, 10) - 1] ?? m}-${y}`;
};

async function attachPost(fd: FormData, hash?: string | null): Promise<void> {
  const metaKeys = ['ref_id', 'ref_table', 'attachment_type', 'bucket'];
  const meta: Record<string, string> = {};
  for (const key of metaKeys) { const v = fd.get(key); if (v !== null) meta[key] = v as string; }
  if (hash) meta['doc_hash'] = hash;
  const file = fd.get('file') as File;
  const newFd = new FormData();
  newFd.append('file', file);
  newFd.append('meta', await encrypt(JSON.stringify(meta)));
  const res = await fetch("/api/files/attach", { method: "POST", body: newFd });
  const json = JSON.parse(await decrypt(await res.text())) as { success: boolean; error?: string };
  if (!res.ok || !json.success) throw new Error(json.error || "Upload failed");
}

// â”€â”€â”€ Types â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€


// --- Registration number format rules ---
const REG_NO_RULES: { keywords: string[]; placeholder: string; hint: string; pattern: RegExp }[] = [
  { keywords: ['pan'],                  placeholder: 'ABCDE1234F',            hint: '5 letters + 4 digits + 1 letter (e.g. ABCDE1234F)',              pattern: /^[A-Z]{5}[0-9]{4}[A-Z]$/ },
  { keywords: ['tan'],                  placeholder: 'ABCD12345E',            hint: '4 letters + 5 digits + 1 letter (e.g. ABCD12345E)',              pattern: /^[A-Z]{4}[0-9]{5}[A-Z]$/ },
  { keywords: ['gst', 'gstin'],         placeholder: '33AAAAA0000A1Z5',       hint: '15 chars, 15th digit is alphanumeric (e.g. 33AAAAA0000A1Z5)',   pattern: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z][A-Z][0-9A-Z]$/ },
  { keywords: ['cin'],                  placeholder: 'U12345AB2000PLC123456', hint: '21 chars CIN format (e.g. U12345AB2000PLC123456)',               pattern: /^[UL][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$/ },
  { keywords: ['llpin'],                placeholder: 'AAA-0000',              hint: '2-3 letters, dash, 4-6 digits (e.g. AAA-0000)',                  pattern: /^[A-Z]{2,3}-[0-9]{4,6}$/ },
  { keywords: ['aadhaar', 'aadhar'],    placeholder: '123456789012',          hint: '12 digits (e.g. 123456789012)',                                  pattern: /^[0-9]{12}$/ },
  { keywords: ['udyam'],                placeholder: 'UDYAM-XX-00-0000000',   hint: 'UDYAM format (e.g. UDYAM-MH-01-0000001)',                        pattern: /^UDYAM-[A-Z]{2}-[0-9]{2}-[0-9]{7}$/ },
  { keywords: ['import export', 'iec'], placeholder: '0123456789',            hint: '10 digits (e.g. 0123456789)',                                    pattern: /^[0-9]{10}$/ },
];
function getRegNoRule(typeLabel: string): { placeholder: string; hint: string; pattern: RegExp } | null {
  const l = typeLabel.toLowerCase();
  for (const rule of REG_NO_RULES) {
    if (rule.keywords.some(k => l.includes(k))) return { placeholder: rule.placeholder, hint: rule.hint, pattern: rule.pattern };
  }
  return null;
}
async function checkDuplicateFileHash(
  file: File,
  refTable: string,
  useSimple = false,
): Promise<{ ok: boolean; err?: string; hash: string | null }> {
  try {
    const fd = new FormData();
    fd.append("file", file);
    const apiUrl = useSimple
      ? "/api/client/check-attachment-hash"
      : "/api/client/check-attachment-hash-with-ref";
    if (!useSimple) fd.append("ref_table", refTable);
    const res = await fetch(apiUrl, { method: "POST", body: fd });
    const raw = await res.text();
    const data = JSON.parse(await decrypt(raw)) as {
      status?: boolean;
      message?: string;
      attachments?: { attachment_id: number }[];
      sha256_hash?: string;
    };
    if (data?.status === false) {
      const ids = Array.isArray(data.attachments)
        ? data.attachments.map(a => a.attachment_id).join(", ")
        : "N/A";
      return { ok: false, err: `${data.message} Attachment ID(s): ${ids}`, hash: null };
    }
    return { ok: true, hash: data?.sha256_hash ?? null };
  } catch {
    return { ok: true, hash: null };
  }
}

type Client = {
  client_id: number;
  legal_name: string;
  trade_name: string;
  computax_code: string;
  contact_no: string;
  date_of_birth: string | null;
  group_id: number | null;
  org_type_id: number | null;
  is_register: boolean;
};

type Contact = {
  ct_id: number;
  ref_id: number;
  ref_table: string;
  ct_type_id: number | null;
  ct_person: string;
  ct_number: string;
  ct_email: string;
  active_flag: boolean;
  primary_flag: boolean;
};

type Service = {
  service_id: number;
  client_id: number;
  service_lov_id: number | null;
  start_date: string;
  end_date: string;
  active_flag: boolean;
};

type AddrAttachment = {
  attachment_id: number;
  ref_id: number | string;
  attach_url: string;
  attach_bkt: string;
  attach_path: string;
};

type Address = {
  address_id: number;
  ref_table: string;
  ref_id: number;
  address_type_id: number | null;
  door_no: string;
  street: string;
  area_locality: string;
  taluk_city: string;
  district: string;
  state: string;
  pincode: number | null;
  address_line_1: string;
  address_line_2: string;
  active_flag: boolean;
  // rental fields
  name: string | null;
  aadhar_no: string | null;
  rent_start_date: string | null;
  advance_amount: number | null;
  rent_amount: number | null;
  address_of_the_property: string | null;
  attachments?: AddrAttachment[];
};

type NoticeAttachment = {
  attachment_id: number;
  attach_bkt: string;
  attach_path: string;
};

type Notice = {
  notice_id: number;
  client_id: number;
  notice_from_id: number | null;
  status_id: number | null;
  description: string;
  notice_ref_no: string | null;
  notice_date: string | null;
  next_hearing_date: string | null;
  notice_attacment_t: NoticeAttachment[];
};

type KpAttachment = {
  attachment_id: number;
  attachment_type_id: number | null;
  attach_url: string;
  attach_bkt: string;
  attach_path: string;
  fk_key_per_doc_typ?: { value: string };
};

/**
 * Checks whether an IT-portal masked name (e.g. "PXXXXXXXXY SXXXXXXXXN") is
 * consistent with the plain entered name.  The portal masks every word as
 * firstChar + X...X + lastChar, so we verify each word pair by first and last
 * character only.
 */
function nameMatchesMask(entered: string, masked: string): boolean {
  if (!entered || !masked) return false;
  const eWords = entered.trim().toUpperCase().split(/\s+/);
  const mWords = masked.trim().toUpperCase().split(/\s+/);
  if (eWords.length !== mWords.length) return false;
  return eWords.every((ew, i) => {
    const mw = mWords[i];
    if (!mw) return false;
    if (mw.replace(/X/g, "").length === mw.length) return ew === mw; // no masking
    return ew[0] === mw[0] && ew[ew.length - 1] === mw[mw.length - 1];
  });
}

// Returns the logical type ("Photo" | "PAN" | "Aadhar" | "AddressProof" | "Document")
// Primary: parse the filename from attach_path (files are saved as {type}_{YYYYMMDD}_{HHmmss}.{ext} by the upload API)
// Fallback: fk_key_per_doc_typ relationship value if relationship is configured in Hasura
function kpAttType(att: KpAttachment): string {
  if (att.attach_path) {
    const filename = att.attach_path.split('/').pop() ?? '';
    const base = filename.split('.')[0];
    // Strip the timestamp suffix _YYYYMMDD_HHmmss to recover the original attachment_type
    const typePrefix = base.replace(/_\d{8}_\d{6}$/, '');
    if (typePrefix) return typePrefix;
  }
  return att.fk_key_per_doc_typ?.value ?? "Document";
}

type KpMasterLookupResult = {
  kp_master_id: number;
  name: string;
  father_name: string;
  dob: string | null;
  gender: string;
  aadhar: string | null;
  pan: string | null;
  pan_name: string | null;
  ct_no: string | null;
  ct_email: string | null;
};

type KeyPerson = {
  key_per_id: number;
  client_id: number;
  kp_master_id: number;
  name: string;
  father_name: string;
  dob: string | null;
  aadhar: string;
  gender: string;
  pan: string;
  pan_name: string;
  ct_email: string;
  ct_no: string;
  desiganation: number | null;
  sharing_ratio: number | null;
  capital_contribution: number | null;
  bank_authorization: boolean;
  fk_key_per_add?: {
    address_id: number;
    door_no: string;
    street: string;
    area_locality: string;
    taluk_city: string;
    district: string;
    state: string;
    pincode: string;
    address_line_1: string;
    address_line_2: string;
  } | null;
  attachments?: KpAttachment[];
};

type Registration = {
  reg_typ_id: number;
  client_id: number;
  reg_type_lov_id: number | null;
  reg_no: string;
  reg_date: string | null;
  start_date: string | null;
  end_date: string | null;
  active_flag: boolean;
  hsn_required_flag: boolean;
  attachments?: AddrAttachment[];
};

type Tab = "basic" | "keypersons" | "contacts" | "services" | "addresses" | "registrations" | "notices";

// â”€â”€â”€ Blank states â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const BLANK_CLIENT = {
  legal_name: "", trade_name: "", computax_code: "",
  contact_no: "", date_of_birth: "", group_id: "", org_type_id: "",
};
const BLANK_CONTACT = {
  ct_type_id: "", ct_person: "", ct_email: "", ct_number: "",
  active_flag: true, primary_flag: false,
};
const BLANK_SERVICE = {
  service_lov_id: "", start_date: "", end_date: "", active_flag: true,
};
const BLANK_ADDRESS = {
  address_type_id: "",
  door_no: "", street: "", area_locality: "", taluk_city: "",
  district: "", state: "", pincode: "",
  address_line_1: "", address_line_2: "", active_flag: true,
  // rental
  is_rental: false,
  landlord_name: "", landlord_aadhar: "", landlord_address: "",
  rent_start_date: "", advance_amount: "", rent_amount: "",
};
const BLANK_REGISTRATION = {
  reg_type_lov_id: "", reg_no: "", reg_date: "",
  start_date: "", end_date: "", active_flag: true,
  hsn_required_flag: false,
};
const BLANK_KP = {
  kp_master_id: "",
  name: "", father_name: "", dob: "", aadhar: "", gender: "",
  pan: "", pan_name: "", ct_no: "", ct_email: "",
  desiganation: "", sharing_ratio: "", capital_contribution: "",
  bank_authorization: false,
  // address
  kp_add_id: "",
  door_no: "", street: "", area_locality: "", taluk_city: "",
  district: "", state: "", pincode: "",
  address_line_1: "", address_line_2: "",
};

// â”€â”€â”€ Page â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export default function ClientManagementPage() {
  const { data: session } = useSession();

  // LOV
  const {
    data: lovData, loading: lovLoading, error: lovError,
  } = useLOV(["Group", "Org Type", "Client Contact Type", "Services", "Notice From", "Status", "Key Person Designation", "Client Address Type", "Registration Type"]);

  const lovGroups   = lovData["Group"]               ?? [];
  const lovOrgTypes = lovData["Org Type"]            ?? [];
  const lovCtTypes  = lovData["Client Contact Type"] ?? [];
  const lovServices = lovData["Services"]            ?? [];
  const lovNoticeFrom = lovData["Notice From"]       ?? [];
  const lovStatus     = lovData["Status"]                   ?? [];
  const lovKpDesig      = lovData["Key Person Designation"] ?? [];
  const lovAddressType   = lovData["Client Address Type"]     ?? [];
  const lovRegType        = lovData["Registration Type"]       ?? [];

  const label = (list: { label: string; value: string }[], id: number | string | null) =>
    list.find(x => x.value?.toString() === id?.toString())?.label ?? "–";

  // Client list + search
  const [clients, setClients]         = useState<Client[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // Selected client / form
  const [clientId, setClientId]           = useState(0);
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [viewMode, setViewMode]           = useState(false); // true = view only, false = edit
  const [clientForm, setClientForm]       = useState(BLANK_CLIENT);
  const [clientErrors, setClientErrors]   = useState<Record<string, string>>({});
  const [clientSaving, setClientSaving]   = useState(false);
  const [clientSaveErr, setClientSaveErr] = useState<string | null>(null);
  const [clientSaved, setClientSaved]     = useState(false);

  // Active tab
  const [activeTab, setActiveTab] = useState<Tab>("basic");

  // Contacts
  const [contacts, setContacts]       = useState<Contact[]>([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactDialog, setContactDialog] = useState(false);
  const [editingContactId, setEditingContactId] = useState<number | null>(null);
  const [contactForm, setContactForm] = useState(BLANK_CONTACT);
  const [contactSaving, setContactSaving] = useState(false);
  const [contactSaveErr, setContactSaveErr] = useState<string | null>(null);

  // Services
  const [services, setServices]       = useState<Service[]>([]);
  const [servicesLoading, setServicesLoading] = useState(false);
  const [serviceDialog, setServiceDialog] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState<number | null>(null);
  const [serviceForm, setServiceForm] = useState(BLANK_SERVICE);
  const [serviceSaving, setServiceSaving] = useState(false);
  const [serviceSaveErr, setServiceSaveErr] = useState<string | null>(null);

  // Addresses
  const [addresses, setAddresses]     = useState<Address[]>([]);
  const [addressesLoading, setAddressesLoading] = useState(false);
  const [addressDialog, setAddressDialog] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState<number | null>(null);
  const [addressForm, setAddressForm] = useState(BLANK_ADDRESS);
  const [addressSaving, setAddressSaving] = useState(false);
  const [addressSaveErr, setAddressSaveErr] = useState<string | null>(null);
  // Address dialog file uploads
  const [addrEbBillFile, setAddrEbBillFile]                   = useState<File | null>(null);
  const [addrPropertyTaxFile, setAddrPropertyTaxFile]         = useState<File | null>(null);
  const [addrRentalAgreementFile, setAddrRentalAgreementFile] = useState<File | null>(null);
  const [addrLandlordAadharFile, setAddrLandlordAadharFile]   = useState<File | null>(null);
  const [addrWasRental, setAddrWasRental]                     = useState(false);
  const [addrEbBillCheck,          setAddrEbBillCheck]          = useState<FileCheckState>(null);
  const [addrPropertyTaxCheck,     setAddrPropertyTaxCheck]     = useState<FileCheckState>(null);
  const [addrRentalAgreementCheck, setAddrRentalAgreementCheck] = useState<FileCheckState>(null);
  const [addrLandlordAadharCheck,  setAddrLandlordAadharCheck]  = useState<FileCheckState>(null);
  // Existing attachments shown in edit mode
  const [addrExistingEbBill,          setAddrExistingEbBill]          = useState<AddrAttachment | null>(null);
  const [addrExistingPropertyTax,     setAddrExistingPropertyTax]     = useState<AddrAttachment | null>(null);
  const [addrExistingRentalAgreement, setAddrExistingRentalAgreement] = useState<AddrAttachment | null>(null);
  const [addrExistingLandlordAadhar,  setAddrExistingLandlordAadhar]  = useState<AddrAttachment | null>(null);

  // Notices
  const [notices, setNotices]         = useState<Notice[]>([]);
  const [noticesLoading, setNoticesLoading] = useState(false);
  const [noticeDialog, setNoticeDialog] = useState(false);
  const [editingNoticeId, setEditingNoticeId] = useState<number | null>(null);
  const [noticeForm, setNoticeForm]   = useState({ notice_from_id: "", status_id: "", description: "", notice_ref_no: "", notice_date: "", next_hearing_date: "" });
  const [noticeSaving, setNoticeSaving] = useState(false);
  const [noticeSaveErr, setNoticeSaveErr] = useState<string | null>(null);
  const [noticeFile, setNoticeFile]       = useState<File | null>(null);

  // Registrations
  const [registrations, setRegistrations]       = useState<Registration[]>([]);
  const [regsLoading, setRegsLoading]           = useState(false);
  const [regDialog, setRegDialog]               = useState(false);
  const [editingRegId, setEditingRegId]         = useState<number | null>(null);
  const [regForm, setRegForm]                   = useState(BLANK_REGISTRATION);
  const [regSaving, setRegSaving]               = useState(false);
  const [regSaveErr, setRegSaveErr]             = useState<string | null>(null);
  const [regProofFile, setRegProofFile]         = useState<File | null>(null);

  // Per-file hash check state: null = no file, 'checking' = in progress, result object = done
  type FileCheckState = { ok: boolean; hash: string | null; err?: string } | 'checking' | null;
  const [regFileCheck,     setRegFileCheck]     = useState<FileCheckState>(null);
  const [noticeFileCheck,  setNoticeFileCheck]  = useState<FileCheckState>(null);
  const [kpPhotoCheck,     setKpPhotoCheck]     = useState<FileCheckState>(null);
  const [kpPanCheck,       setKpPanCheck]       = useState<FileCheckState>(null);
  const [kpAadhaarCheck,   setKpAadhaarCheck]   = useState<FileCheckState>(null);
  const [kpAddrCheck,      setKpAddrCheck]      = useState<FileCheckState>(null);

  // Sub-entity save toast flags
  const [contactSaved, setContactSaved]   = useState(false);
  const [serviceSaved, setServiceSaved]   = useState(false);
  const [addressSaved, setAddressSaved]   = useState(false);
  const [noticeSaved, setNoticeSaved]     = useState(false);
  const [regSaved, setRegSaved]           = useState(false);

  // Key Persons
  const [keyPersons, setKeyPersons]               = useState<KeyPerson[]>([]);
  const [keyPersonsLoading, setKeyPersonsLoading] = useState(false);
  const [keyPersonsErr, setKeyPersonsErr]         = useState<string | null>(null);
  const [kpDialog, setKpDialog]                   = useState(false);
  const [editingKpId, setEditingKpId]             = useState<number | null>(null);
  const [kpForm, setKpForm]                       = useState(BLANK_KP);
  const [kpSaving, setKpSaving]                   = useState(false);
  const [kpSaveErr, setKpSaveErr]                 = useState<string | null>(null);
  const [kpSaved, setKpSaved]                     = useState(false);

  // KP sharing ratio validation dialogs
  const [kpShareDialog, setKpShareDialog]               = useState(false);
  const [kpShareAdjusted, setKpShareAdjusted]           = useState<Record<number, string>>({});
  const [kpShareWarningDialog, setKpShareWarningDialog] = useState(false);
  const [kpShareWarningLoading, setKpShareWarningLoading] = useState(false);
  const [kpAgeWarningDialog, setKpAgeWarningDialog]       = useState(false);
  const [kpAgeWarningLoading, setKpAgeWarningLoading]     = useState(false);
  const [kpDobAgeWarn, setKpDobAgeWarn]                   = useState<number | null>(null); // age when < 18, else null
  const [kpMissingFieldsDialog, setKpMissingFieldsDialog] = useState(false);
  const [kpMissingFields, setKpMissingFields]             = useState<string[]>([]);
  const [kpForceFullForm, setKpForceFullForm]             = useState(false);

  // GST Filing service prompt
  const [gstServicePromptDialog, setGstServicePromptDialog] = useState(false);
  const [gstServicePromptLoading, setGstServicePromptLoading] = useState(false);

  // KP dialog tabs + file uploads
  const [kpDialogTab, setKpDialogTab]             = useState<"personal" | "pan" | "finance" | "address" | "contacts">("personal");
  const [kpPhotoFile, setKpPhotoFile]             = useState<File | null>(null);
  const [kpPhotoPreview, setKpPhotoPreview]       = useState<string>("");
  const [kpPanDocFile, setKpPanDocFile]           = useState<File | null>(null);
  const [kpAadhaarDocFile, setKpAadhaarDocFile]   = useState<File | null>(null);
  const [kpAddrProofFile, setKpAddrProofFile]     = useState<File | null>(null);
  const [kpUploadMsg, setKpUploadMsg]             = useState<string>("");
  // PAN OTP verification
  const [kpOtpMobile, setKpOtpMobile]             = useState("");
  const [kpOtpSending, setKpOtpSending]           = useState(false);
  const [kpOtpReqId, setKpOtpReqId]               = useState("");
  const [kpOtpCode, setKpOtpCode]                 = useState("");
  const [kpOtpValidating, setKpOtpValidating]     = useState(false);
  const [kpPanVerified, setKpPanVerified]         = useState(false);
  const [kpPanApiName, setKpPanApiName]           = useState("");
  const [kpPanVerifyErr, setKpPanVerifyErr]       = useState("");
  // Pincode lookup (KP)
  const [kpPincodeResults, setKpPincodeResults]   = useState<{ state: string; district: string; taluk: string; village_locality: string; post: string }[]>([]);
  const [kpPincodeLoading, setKpPincodeLoading]   = useState(false);
  // Pincode lookup (Address dialog)
  const [addrPincodeResults, setAddrPincodeResults] = useState<{ state: string; district: string; taluk: string; village_locality: string; post: string }[]>([]);
  const [addrPincodeLoading, setAddrPincodeLoading] = useState(false);
  // Existing attachments on the KP being edited (populated when opening edit dialog)
  const [kpExistingAttachments, setKpExistingAttachments] = useState<KpAttachment[]>([]);
  // KP â†’ Contact promotion
  const [kpAddAsContact, setKpAddAsContact]           = useState(false);
  const [kpContactTypeId, setKpContactTypeId]         = useState("");
  const [kpContactIsPrimary, setKpContactIsPrimary]   = useState(false);
  const [kpContactIsActive, setKpContactIsActive]     = useState(true);
  const [kpExistingContactId, setKpExistingContactId] = useState<number | null>(null);
  // KP "Address as per Aadhaar" toggle
  const [kpSameAdrs, setKpSameAdrs] = useState(false);
  // KP master lookup (for new KP — search by PAN/Aadhar)
  const [kpMasterId, setKpMasterId]                     = useState<number | null>(null);
  const [kpMasterLookup, setKpMasterLookup]             = useState<KpMasterLookupResult | null>(null);
  const [kpMasterLookupLoading, setKpMasterLookupLoading] = useState(false);
  // kpLookupDone: false = showing PAN/Aadhaar search step; true = showing detail form
  const [kpLookupDone, setKpLookupDone]                 = useState(false);
  // kpLookupSearched: true once a search was actually executed (distinguishes "not found" from "not yet searched")
  const [kpLookupSearched, setKpLookupSearched]         = useState(false);
  const [kpLookupErr, setKpLookupErr]                   = useState<string | null>(null);
  // kpAlreadyLinked: the found master is already a key person for this client — block duplicate
  const [kpAlreadyLinked, setKpAlreadyLinked]           = useState(false);
  // In-form duplicate check (when PAN/Aadhaar is entered inside the form rather than the search step)
  const [kpFormDupLoading, setKpFormDupLoading]         = useState(false);
  const [kpFormDupWarning, setKpFormDupWarning]         = useState<string | null>(null);
  // Track whether PAN / Aadhaar were supplied via the search step (read-only) vs typed in the form (editable)
  const [kpPanFromSearch, setKpPanFromSearch]           = useState(false);
  const [kpAadharFromSearch, setKpAadharFromSearch]     = useState(false);
  // Notice attachment viewer
  const [noticeAttViewer, setNoticeAttViewer] = useState<{ id: number; atts: NoticeAttachment[] } | null>(null);

  // Derived – placed after all state declarations to avoid TDZ errors
  const isIndividual = !!selectedClient &&
    (lovOrgTypes.find(x => x.value?.toString() === selectedClient.org_type_id?.toString())
      ?.label?.toLowerCase().includes("individual") ?? false);
  const lovProprietorId = lovKpDesig.find(x => x.label?.toLowerCase().includes("proprietor"))?.value ?? "";

  // â”€â”€ Load client list â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const loadClients = useCallback(async () => {
    setClientsLoading(true);
    try {
      const data = await gql(`
        query {
          party_client_t(order_by: { legal_name: asc }) {
            client_id legal_name trade_name computax_code
            contact_no date_of_birth group_id org_type_id is_register
          }
        }
      `);
      setClients(data.party_client_t ?? []);
    } catch { setClients([]); }
    finally { setClientsLoading(false); }
  }, []);

  useEffect(() => { if (!lovLoading) loadClients(); }, [lovLoading, loadClients]);

  // â”€â”€ Sub-entity loaders â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const loadContacts = useCallback(async (id: number) => {
    setContactsLoading(true);
    try {
      const data = await gql(`
        query($cid: Int!) {
          common_contact_t(where: { ref_id: { _eq: $cid }, ref_table: { _eq: "client_t" } }, order_by: { ct_id: asc }) {
            ct_id ref_id ref_table ct_type_id ct_person ct_number ct_email active_flag primary_flag
          }
        }
      `, { cid: id });
      setContacts(data.common_contact_t ?? []);
    } catch { setContacts([]); }
    finally { setContactsLoading(false); }
  }, []);

  const loadServices = useCallback(async (id: number) => {
    setServicesLoading(true);
    try {
      const data = await gql(`
        query($cid: Int!) {
          party_sub_services_t(where: { client_id: { _eq: $cid } }, order_by: { creation_date: asc }) {
            service_id client_id service_lov_id start_date end_date active_flag creation_date
          }
        }
      `, { cid: id });
      setServices(data.party_sub_services_t ?? []);
    } catch (err: any) { console.error("[loadServices]", err?.message ?? err); setServices([]); }
    finally { setServicesLoading(false); }
  }, []);

  const loadAddresses = useCallback(async (id: number) => {
    setAddressesLoading(true);
    try {
      const data = await gql(`
        query($cid: Int!) {
          common_location_t(
            where: { ref_table: { _eq: "client_t" }, ref_id: { _eq: $cid } },
            order_by: { address_id: asc }
          ) {
            address_id ref_table ref_id address_type_id
            door_no street area_locality taluk_city district state pincode
            address_line_1 address_line_2 active_flag
            name aadhar_no rent_start_date advance_amount rent_amount address_of_the_property
          }
        }
      `, { cid: id });
      const addrs: Address[] = data.common_location_t ?? [];
      if (addrs.length > 0) {
        const ids = addrs.map(a => a.address_id);
        const attData = await gql(
          `query($ids: [Int!]!) { common_attachment_t(where: { ref_id: { _in: $ids }, ref_table: { _eq: "location_t" } }) { attachment_id ref_id attach_bkt attach_path attach_url } }`,
          { ids }
        );
        const atts: AddrAttachment[] = attData?.common_attachment_t ?? [];
        const attMap: Record<number, AddrAttachment[]> = {};
        atts.forEach(att => {
          const rid = Number(att.ref_id);
          if (!attMap[rid]) attMap[rid] = [];
          attMap[rid].push(att);
        });
        setAddresses(addrs.map(a => ({ ...a, attachments: attMap[a.address_id] ?? [] })));
      } else {
        setAddresses([]);
      }
    } catch { setAddresses([]); }
    finally { setAddressesLoading(false); }
  }, []);

  const loadNotices = useCallback(async (id: number) => {
    setNoticesLoading(true);
    try {
      let rows: Notice[] = [];
      try {
        // Try with FK attachment relationship
        const data = await gql(`
          query($cid: bigint!) {
            common_notice_t(where: { client_id: { _eq: $cid }, active_flag: { _eq: true } }, order_by: { notice_id: desc }) {
              notice_id client_id notice_from_id status_id description notice_ref_no notice_date next_hearing_date
              notice_attacment_t { attachment_id attach_bkt attach_path }
            }
          }
        `, { cid: id });
        rows = (data.common_notice_t ?? []).map((n: Notice) => ({
          ...n,
          notice_attacment_t: n.notice_attacment_t ?? [],
        }));
      } catch {
        // Fallback: load without attachments, then batch-fetch from common_attachment_t
        const data = await gql(`
          query($cid: bigint!) {
            common_notice_t(where: { client_id: { _eq: $cid }, active_flag: { _eq: true } }, order_by: { notice_id: desc }) {
              notice_id client_id notice_from_id status_id description notice_ref_no notice_date next_hearing_date
            }
          }
        `, { cid: id });
        rows = (data.common_notice_t ?? []).map((n: any) => ({ ...n, notice_attacment_t: [] as NoticeAttachment[] }));
        // batch-fetch attachments
        const nids = rows.map(r => r.notice_id);
        if (nids.length) {
          try {
            const attData = await gql(`
              query($ids: [Int!]!) {
                common_attachment_t(where: { ref_table: { _eq: "notice_t" }, ref_id: { _in: $ids } }) {
                  attachment_id ref_id attach_bkt attach_path
                }
              }
            `, { ids: nids });
            const attArr = attData.common_attachment_t ?? [];
            const byRef: Record<number, NoticeAttachment[]> = {};
            attArr.forEach((a: any) => { const rid = Number(a.ref_id); (byRef[rid] ??= []).push(a); });
            rows.forEach(r => { r.notice_attacment_t = byRef[r.notice_id] ?? []; });
          } catch { /* ignore attachment errors */ }
        }
      }
      setNotices(rows);
    } catch (err: any) { console.error("[loadNotices]", err?.message ?? err); setNotices([]); }
    finally { setNoticesLoading(false); }
  }, []);

  const loadRegistrations = useCallback(async (id: number) => {
    setRegsLoading(true);
    try {
      const data = await gql(`
        query($cid: Int!) {
          party_reg_typ_t(where: { client_id: { _eq: $cid } }, order_by: { reg_typ_id: desc }) {
            reg_typ_id client_id reg_type_lov_id reg_no reg_date active_flag start_date end_date hsn_required_flag
          }
        }
      `, { cid: id });
      const regs: Registration[] = data.party_reg_typ_t ?? [];
      // batch-fetch attachments
      const regIds = regs.map(r => r.reg_typ_id);
      if (regIds.length) {
        try {
          const attData = await gql(`
            query($ids: [Int!]!) {
              common_attachment_t(where: { ref_table: { _eq: "reg_typ_t" }, ref_id: { _in: $ids } }) {
                attachment_id ref_id attach_url attach_bkt attach_path
              }
            }
          `, { ids: regIds });
          const attArr: AddrAttachment[] = attData.common_attachment_t ?? [];
          const byRef: Record<number, AddrAttachment[]> = {};
          attArr.forEach(a => { const rid = Number(a.ref_id); (byRef[rid] ??= []).push(a); });
          regs.forEach(r => { r.attachments = byRef[r.reg_typ_id] ?? []; });
        } catch { /* ignore attachment errors */ }
      }
      setRegistrations(regs);
    } catch { setRegistrations([]); }
    finally { setRegsLoading(false); }
  }, []);

  const loadKeyPersons = useCallback(async (id: number) => {
    setKeyPersonsLoading(true);
    setKeyPersonsErr(null);
    try {
      // 1. Fetch link rows (no nested relationship — avoids Hasura config dependency)
      const data = await gql(`
        query($cid: Int!) {
          party_key_person_t(where: { client_id: { _eq: $cid } }, order_by: { key_per_id: asc }) {
            key_per_id client_id kp_master_id
            desiganation sharing_ratio capital_contribution bank_authorization
          }
        }
      `, { cid: id });

      const rows: any[] = data.party_key_person_t ?? [];
      const masterIds: number[] = rows.map((r: any) => r.kp_master_id).filter(Boolean);

      // 2. Fetch master personal data + addresses + attachments in parallel
      let masterMap: Record<number, any> = {};
      let addrMap: Record<number, any> = {};
      let attMap: Record<number, KpAttachment[]> = {};
      if (masterIds.length > 0) {
        const [masterData, addrData, attData] = await Promise.all([
          gql(`
            query($ids: [Int!]!) {
              party_kp_master_t(where: { kp_master_id: { _in: $ids } }) {
                kp_master_id name father_name dob aadhar gender
                pan pan_name ct_email ct_no
              }
            }
          `, { ids: masterIds }),
          gql(`
            query($ids: [Int!]!) {
              common_location_t(where: { ref_table: { _eq: "kp_master_t" }, ref_id: { _in: $ids } }) {
                address_id ref_id door_no street area_locality taluk_city
                district state pincode address_line_1 address_line_2
              }
            }
          `, { ids: masterIds }),
          gql(`
            query($ids: [Int!]!) {
              common_attachment_t(where: { ref_table: { _eq: "kp_master_t" }, ref_id: { _in: $ids } }) {
                attachment_id ref_id attachment_type_id attach_url attach_bkt attach_path
              }
            }
          `, { ids: masterIds }),
        ]);
        (masterData.party_kp_master_t ?? []).forEach((m: any) => { masterMap[Number(m.kp_master_id)] = m; });
        (addrData.common_location_t ?? []).forEach((a: any) => { addrMap[Number(a.ref_id)] = a; });
        (attData.common_attachment_t ?? []).forEach((a: KpAttachment & { ref_id: number }) => {
          const mid = Number(a.ref_id);
          if (!attMap[mid]) attMap[mid] = [];
          attMap[mid].push(a);
        });
      }

      // 3. Build flat KeyPerson objects
      const kps: KeyPerson[] = rows.map((kp: any) => {
        const m = masterMap[kp.kp_master_id] ?? {};
        const addr = addrMap[kp.kp_master_id] ?? null;
        const rawAtts: KpAttachment[] = attMap[kp.kp_master_id] ?? [];
        const dedupedAtts = Object.values(
          rawAtts.reduce((acc: Record<string, KpAttachment>, a) => {
            const k = a.attachment_type_id != null ? String(a.attachment_type_id) : `id-${a.attachment_id}`;
            acc[k] = a;
            return acc;
          }, {})
        ) as KpAttachment[];
        return {
          key_per_id:           kp.key_per_id,
          client_id:            kp.client_id,
          kp_master_id:         kp.kp_master_id,
          name:                 m.name         ?? "",
          father_name:          m.father_name  ?? "",
          dob:                  m.dob          ?? null,
          aadhar:               m.aadhar       ?? "",
          gender:               m.gender       ?? "",
          pan:                  m.pan          ?? "",
          pan_name:             m.pan_name     ?? "",
          ct_email:             m.ct_email     ?? "",
          ct_no:                m.ct_no        ?? "",
          desiganation:         kp.desiganation         ?? null,
          sharing_ratio:        kp.sharing_ratio        ?? null,
          capital_contribution: kp.capital_contribution ?? null,
          bank_authorization:   kp.bank_authorization   ?? false,
          fk_key_per_add: addr ? {
            address_id:    addr.address_id,
            door_no:       addr.door_no       ?? "",
            street:        addr.street        ?? "",
            area_locality: addr.area_locality ?? "",
            taluk_city:    addr.taluk_city    ?? "",
            district:      addr.district      ?? "",
            state:         addr.state         ?? "",
            pincode:       addr.pincode?.toString() ?? "",
            address_line_1: addr.address_line_1 ?? "",
            address_line_2: addr.address_line_2 ?? "",
          } : null,
          attachments: dedupedAtts,
        };
      });
      setKeyPersons(kps);
    } catch (err: any) {
      setKeyPersonsErr(err?.message ?? "Failed to load key persons");
      setKeyPersons([]);
    }
    finally { setKeyPersonsLoading(false); }
  }, []);

  const loadAllSubEntities = useCallback((id: number) => {
    loadContacts(id);
    loadServices(id);
    loadAddresses(id);
    loadNotices(id);
    loadKeyPersons(id);
    loadRegistrations(id);
  }, [loadContacts, loadServices, loadAddresses, loadNotices, loadKeyPersons, loadRegistrations]);

  // â”€â”€ Client row click â†’ load in VIEW mode â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleClientRowClick = (c: Client) => {
    if (c.client_id === clientId && viewMode) return;
    setClientId(c.client_id);
    setSelectedClient(c);
    setViewMode(true);
    setClientForm({
      legal_name:    c.legal_name    ?? "",
      trade_name:    c.trade_name    ?? "",
      computax_code: c.computax_code ?? "",
      contact_no:    c.contact_no    ?? "",
      date_of_birth: c.date_of_birth ?? "",
      group_id:      c.group_id?.toString()    ?? "",
      org_type_id:   c.org_type_id?.toString() ?? "",
    });
    setClientErrors({}); setClientSaveErr(null); setClientSaved(false);
    setActiveTab("basic");
    loadAllSubEntities(c.client_id);
  };

  // â”€â”€ New client â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleNewClient = () => {
    setClientId(0); setSelectedClient(null); setViewMode(false);
    setClientForm(BLANK_CLIENT); setClientErrors({}); setClientSaveErr(null); setClientSaved(false);
    setContacts([]); setServices([]); setAddresses([]); setNotices([]); setKeyPersons([]); setRegistrations([]);
    setActiveTab("basic");
  };

  // â”€â”€ Save client â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleClientSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!clientForm.legal_name.trim()) errs.legal_name = "Required";
    if (!clientForm.trade_name.trim()) errs.trade_name = "Required";
    if (!clientForm.org_type_id)       errs.org_type_id = "Required";
    if (!clientForm.group_id)          errs.group_id = "Required";
    if (!clientForm.date_of_birth)     errs.date_of_birth = "Required";
    if (!clientForm.contact_no.trim()) errs.contact_no = "Required";
    else if (!/^[6-9]\d{9}$/.test(clientForm.contact_no.trim())) errs.contact_no = "Must be 10 digits starting with 6–9";
    if (Object.keys(errs).length) { setClientErrors(errs); return; }
    setClientErrors({}); setClientSaving(true); setClientSaveErr(null);
    try {
      const userId = session?.user?.userId ?? null;
      const now = nowTimestamp();
      const obj = {
        legal_name:    clientForm.legal_name.trim(),
        trade_name:    clientForm.trade_name.trim() || null,
        computax_code: clientForm.computax_code.trim() || null,
        contact_no:    clientForm.contact_no.trim() || null,
        date_of_birth: clientForm.date_of_birth || null,
        group_id:      clientForm.group_id ? parseInt(clientForm.group_id) : null,
        org_type_id:   parseInt(clientForm.org_type_id),
        last_updated_by:   userId,
        last_updated_date: now,
      };
      if (clientId === 0) {
        const data = await gql(`
          mutation($objects: [party_client_t_insert_input!]!) {
            insert_party_client_t(objects: $objects) {
              returning {
                client_id legal_name trade_name computax_code
                contact_no date_of_birth group_id org_type_id is_register
              }
            }
          }
        `, { objects: [{ ...obj, created_by: userId, creation_date: now }] });
        const saved: Client = data.insert_party_client_t.returning[0];
        setClientId(saved.client_id);
        setSelectedClient(saved);
        loadClients();
      } else {
        const data = await gql(`
          mutation($cid: Int!, $set: party_client_t_set_input!) {
            update_party_client_t(where: { client_id: { _eq: $cid } }, _set: $set) {
              returning {
                client_id legal_name trade_name computax_code
                contact_no date_of_birth group_id org_type_id is_register
              }
            }
          }
        `, { cid: clientId, set: obj });
        setSelectedClient(data.update_party_client_t.returning[0]);
        loadClients();
      }
      setClientSaved(true);
      setTimeout(() => setClientSaved(false), 3000);
      setViewMode(true);
    } catch (err: any) { setClientSaveErr(err.message ?? "Save failed"); }
    finally { setClientSaving(false); }
  };

  // â”€â”€ Contact save â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const openContactNew = () => {
    setEditingContactId(null); setContactForm(BLANK_CONTACT);
    setContactSaveErr(null); setContactDialog(true);
  };
  const resetKpOtpState = () => {
    setKpOtpMobile(""); setKpOtpSending(false); setKpOtpReqId("");
    setKpOtpCode(""); setKpOtpValidating(false);
    setKpPanVerified(false); setKpPanApiName(""); setKpPanVerifyErr("");
    setKpPincodeResults([]); setKpPincodeLoading(false);
  };

  // ── KP master lookup: search by PAN or Aadhar across all clients ───────────────────────
  const lookupKpMaster = useCallback(async (pan: string, aadhar: string) => {
    const cleanPan = pan.trim().toUpperCase();
    const cleanAadhar = aadhar.trim();
    if (!cleanPan && !cleanAadhar) return;
    // Format validation before hitting the API
    if (cleanPan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleanPan)) {
      setKpLookupErr("Invalid PAN format. Expected: ABCDE1234F (5 letters + 4 digits + 1 letter).");
      return;
    }
    if (cleanAadhar && !/^[0-9]{12}$/.test(cleanAadhar)) {
      setKpLookupErr("Invalid Aadhaar format. Must be exactly 12 digits.");
      return;
    }
    setKpMasterLookupLoading(true);
    setKpMasterLookup(null);
    setKpLookupSearched(true);
    setKpLookupErr(null);
    setKpAlreadyLinked(false);
    try {
      // Build _or dynamically so we never send { aadhar: { _eq: null } } as a condition
      const orConditions: object[] = [];
      if (cleanPan)    orConditions.push({ pan:    { _ilike: cleanPan    } });
      if (cleanAadhar) orConditions.push({ aadhar: { _eq:    cleanAadhar } });

      const data = await gql(`
        query($where: party_kp_master_t_bool_exp!) {
          party_kp_master_t(where: $where, limit: 1) {
            kp_master_id name father_name dob gender
            aadhar pan pan_name ct_no ct_email
          }
        }
      `, { where: { _or: orConditions } });
      const found: KpMasterLookupResult | null = (data.party_kp_master_t ?? [])[0] ?? null;
      if (found) {
        // Check if this master is already linked to the current client
        const linkCheck = await gql(`
          query($mid: Int!, $cid: Int!) {
            party_key_person_t(where: { kp_master_id: { _eq: $mid }, client_id: { _eq: $cid } }, limit: 1) {
              key_per_id
            }
          }
        `, { mid: found.kp_master_id, cid: clientId });
        const alreadyLinked = (linkCheck.party_key_person_t ?? []).length > 0;
        setKpAlreadyLinked(alreadyLinked);
      }
      setKpMasterLookup(found);
    } catch (err: any) {
      setKpLookupErr(err?.message ?? "Lookup failed — please try again.");
    }
    finally { setKpMasterLookupLoading(false); }
  }, [clientId]);

  // ── In-form duplicate check (called when PAN/Aadhaar is entered in the full form) ──────────
  const checkKpDupInForm = useCallback(async (pan: string, aadhar: string) => {
    const cleanPan    = pan.trim().toUpperCase();
    const cleanAadhar = aadhar.trim();
    if (!cleanPan && !cleanAadhar) { setKpFormDupWarning(null); return; }
    if (cleanPan    && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleanPan))    { setKpFormDupWarning("Invalid PAN format — expected ABCDE1234F."); return; }
    if (cleanAadhar && !/^[0-9]{12}$/.test(cleanAadhar))              { setKpFormDupWarning("Invalid Aadhaar — must be exactly 12 digits."); return; }
    setKpFormDupLoading(true);
    setKpFormDupWarning(null);
    try {
      const orConditions: object[] = [];
      if (cleanPan)    orConditions.push({ pan:    { _ilike: cleanPan    } });
      if (cleanAadhar) orConditions.push({ aadhar: { _eq:    cleanAadhar } });
      const data = await gql(`
        query($where: party_kp_master_t_bool_exp!) {
          party_kp_master_t(where: $where, limit: 1) {
            kp_master_id name pan aadhar
          }
        }
      `, { where: { _or: orConditions } });
      const found = (data.party_kp_master_t ?? [])[0] ?? null;
      if (found) {
        // Check if already linked to this client
        const linkCheck = await gql(`
          query($mid: Int!, $cid: Int!) {
            party_key_person_t(where: { kp_master_id: { _eq: $mid }, client_id: { _eq: $cid } }, limit: 1) { key_per_id }
          }
        `, { mid: found.kp_master_id, cid: clientId });
        const linked = (linkCheck.party_key_person_t ?? []).length > 0;
        setKpFormDupWarning(
          linked
            ? `⚠ This ${cleanPan ? "PAN" : "Aadhaar"} belongs to "${found.name}", who is already a key person for this client.`
            : `⚠ This ${cleanPan ? "PAN" : "Aadhaar"} is already registered under "${found.name}" in the system.`
        );
      }
    } catch { /* ignore — non-blocking */ }
    finally { setKpFormDupLoading(false); }
  }, [clientId]);

  // ── Pre-fill form from existing master record ─────────────────────────────────
  const prefillFromMaster = (m: KpMasterLookupResult) => {
    setKpMasterId(m.kp_master_id);
    setKpMasterLookup(null);
    setKpLookupDone(true);
    setKpForm(f => ({
      ...f,
      kp_master_id:  m.kp_master_id.toString(),
      name:          m.name         ?? f.name,
      father_name:   m.father_name  ?? f.father_name,
      dob:           m.dob          ?? f.dob,
      gender:        m.gender       ?? f.gender,
      aadhar:        m.aadhar       ?? f.aadhar,
      pan:           m.pan          ?? f.pan,
      pan_name:      m.pan_name     ?? f.pan_name,
      ct_no:         m.ct_no        ?? f.ct_no,
      ct_email:      m.ct_email     ?? f.ct_email,
    }));
    if (m.pan)    setKpPanFromSearch(true);
    if (m.aadhar) setKpAadharFromSearch(true);
    if (m.pan_name) { setKpPanApiName(m.pan_name); setKpPanVerified(true); }
  };
  const openKeyPersonNew = () => {
    setEditingKpId(null);
    setKpForm({
      ...BLANK_KP,
      desiganation:         isIndividual ? lovProprietorId : "",
      sharing_ratio:        isIndividual ? "100" : "",
      capital_contribution: isIndividual ? "1" : "",
      bank_authorization:   isIndividual,
    });
    setKpSaveErr(null); setKpDialogTab("personal");
    setKpPhotoFile(null); setKpPhotoPreview("");
    setKpPanDocFile(null); setKpAadhaarDocFile(null); setKpAddrProofFile(null);
    setKpPhotoCheck(null); setKpPanCheck(null); setKpAadhaarCheck(null); setKpAddrCheck(null);
    setKpUploadMsg(""); setKpExistingAttachments([]); resetKpOtpState();
    setKpAddAsContact(false); setKpContactTypeId(""); setKpContactIsPrimary(false); setKpContactIsActive(true);
    setKpExistingContactId(null);
    setKpSameAdrs(false);
    setKpMasterId(null); setKpMasterLookup(null); setKpLookupDone(false); setKpLookupSearched(false); setKpLookupErr(null); setKpAlreadyLinked(false); setKpDobAgeWarn(null);
    setKpFormDupWarning(null); setKpFormDupLoading(false);
    setKpPanFromSearch(false); setKpAadharFromSearch(false);
    setKpForceFullForm(false);
    setKpDialog(true);
  };
  const openKpEdit = (kp: KeyPerson) => {
    setEditingKpId(kp.key_per_id);
    setKpMasterId(kp.kp_master_id);
    setKpMasterLookup(null);
    setKpLookupDone(true);
    setKpForm({
      kp_master_id:         kp.kp_master_id?.toString() ?? "",
      name:                 kp.name ?? "",
      father_name:          kp.father_name ?? "",
      dob:                  kp.dob ?? "",
      aadhar:               kp.aadhar ?? "",
      gender:               kp.gender ?? "",
      pan:                  kp.pan ?? "",
      pan_name:             kp.pan_name ?? "",
      ct_no:                kp.ct_no ?? "",
      ct_email:             kp.ct_email ?? "",
      desiganation:         kp.desiganation?.toString() ?? "",
      sharing_ratio:        kp.sharing_ratio?.toString() ?? "",
      capital_contribution: kp.capital_contribution?.toString() ?? "",
      bank_authorization:   kp.bank_authorization ?? false,
      kp_add_id:            kp.fk_key_per_add?.address_id?.toString() ?? "",
      door_no:              kp.fk_key_per_add?.door_no ?? "",
      street:               kp.fk_key_per_add?.street ?? "",
      area_locality:        kp.fk_key_per_add?.area_locality ?? "",
      taluk_city:           kp.fk_key_per_add?.taluk_city ?? "",
      district:             kp.fk_key_per_add?.district ?? "",
      state:                kp.fk_key_per_add?.state ?? "",
      pincode:              kp.fk_key_per_add?.pincode ?? "",
      address_line_1:       kp.fk_key_per_add?.address_line_1 ?? "",
      address_line_2:       kp.fk_key_per_add?.address_line_2 ?? "",
    });
    setKpSaveErr(null); setKpDialogTab("personal");
    setKpPhotoFile(null); setKpPhotoPreview("");
    setKpPanDocFile(null); setKpAadhaarDocFile(null); setKpAddrProofFile(null);
    setKpPhotoCheck(null); setKpPanCheck(null); setKpAadhaarCheck(null); setKpAddrCheck(null);
    setKpFormDupWarning(null); setKpFormDupLoading(false);
    setKpPanFromSearch(!!kp.pan); setKpAadharFromSearch(!!kp.aadhar);
    setKpUploadMsg(""); resetKpOtpState();
    setKpForceFullForm(false);
    // If editing and KP already has a name, treat as pre-verified
    if (kp.pan_name) { setKpPanApiName(kp.pan_name); setKpPanVerified(true); }
    // Pre-populate existing attachments
    const existingAtts = kp.attachments ?? [];
    setKpExistingAttachments(existingAtts);
    const photoAtt = existingAtts.find(a => kpAttType(a) === "Photo");
    if (photoAtt) {
      setKpPhotoPreview(`/api/files/download?view=1&key=${encodeURIComponent(photoAtt.attach_path)}&bucket=${encodeURIComponent(photoAtt.attach_bkt)}`);
    }
    setKpAddAsContact(false); setKpContactTypeId(""); setKpContactIsPrimary(false); setKpContactIsActive(true);
    setKpSameAdrs(false);
    // Detect if this KP already has a linked contact (match by name, case-insensitive)
    const kpNameNorm = (kp.name ?? "").trim().toLowerCase();
    const linked = kpNameNorm
      ? contacts.find(c => (c.ct_person ?? "").trim().toLowerCase() === kpNameNorm)
      : undefined;
    if (linked) {
      setKpExistingContactId(linked.ct_id);
      setKpAddAsContact(true);
      setKpContactTypeId(linked.ct_type_id?.toString() ?? "");
      setKpContactIsPrimary(linked.primary_flag);
      setKpContactIsActive(linked.active_flag);
    } else {
      setKpExistingContactId(null);
    }
    setKpDobAgeWarn(null);
    setKpDialog(true);
  };
  // ── Actual KP DB save (called after share validation passes) ─────────────
  const doKpSave = async () => {
    if (!clientId) return;
    const userId = session?.user?.userId ?? null;
    const now = nowTimestamp();

    // Format validations — safety net for all save paths (Save Anyway, age warning, share warning)
    const _fmtAadhar = String(kpForm.aadhar ?? "").trim();
    if (_fmtAadhar && !/^\d{12}$/.test(_fmtAadhar)) { setKpSaveErr("Aadhaar No must be exactly 12 digits."); setKpDialogTab("personal"); return; }
    const _fmtPan = String(kpForm.pan ?? "").trim();
    if (_fmtPan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(_fmtPan)) { setKpSaveErr("PAN Number must be in format ABCDE1234F (e.g. ABCDE1234F)."); setKpDialogTab("pan"); return; }
    const _fmtEmail = String(kpForm.ct_email ?? "").trim();
    if (_fmtEmail && !/^\S+@\S+\.\S+$/.test(_fmtEmail)) { setKpSaveErr("Invalid email format."); setKpDialogTab("contacts"); return; }
    const _fmtCtNo = String(kpForm.ct_no ?? "").trim();
    if (_fmtCtNo && !/^[6-9]\d{9}$/.test(_fmtCtNo)) { setKpSaveErr("Mobile number must be 10 digits starting with 6\u20139."); setKpDialogTab("contacts"); return; }

    // File requirements — only for brand-new person (not when linking existing master)
    if (editingKpId === null && !kpMasterId) {
      const fileErrs: string[] = [];
      if (!kpPhotoFile && !kpPhotoPreview) fileErrs.push("Photo is required");
      if (!kpAadhaarDocFile) fileErrs.push("Aadhaar Card file is required");
      if (!kpPanDocFile) fileErrs.push("PAN Card file is required");
      if (!kpSameAdrs && !kpAddrProofFile) fileErrs.push("Address Proof file is required (or enable \"Address as per Aadhaar\")");
      if (fileErrs.length > 0) { setKpSaveErr(fileErrs.join("; ")); return; }
    }

    // Block save if any uploaded file is a duplicate or check is still in progress
    const _kpFileCheckList: [File | null, FileCheckState, string][] = [
      [kpPhotoFile,      kpPhotoCheck,   "Photo"],
      [kpPanDocFile,     kpPanCheck,     "PAN document"],
      [kpAadhaarDocFile, kpAadhaarCheck, "Aadhaar document"],
      [kpAddrProofFile,  kpAddrCheck,    "Address Proof"],
    ];
    for (const [_f, _chk, _lbl] of _kpFileCheckList) {
      if (!_f) continue;
      if (_chk === 'checking') { setKpSaveErr(`${_lbl}: Duplicate check in progress — please wait.`); return; }
      if (typeof _chk === 'object' && _chk !== null && !_chk.ok) {
        setKpSaveErr(_chk.err ?? `${_lbl}: Duplicate file detected. Please select a different file.`);
        return;
      }
    }

    setKpSaving(true); setKpSaveErr(null); setKpUploadMsg("");
    try {
      // ── Shared personal data (kp_master_t) ─────────────────────────────────
      const masterObj = {
        name:        String(kpForm.name        ?? "").trim() || null,
        father_name: String(kpForm.father_name ?? "").trim() || null,
        dob:         kpForm.dob    || null,
        aadhar:      String(kpForm.aadhar      ?? "").trim() || null,
        gender:      kpForm.gender || null,
        pan:         String(kpForm.pan         ?? "").trim() || null,
        pan_name:    String(kpForm.pan_name    ?? "").trim() || null,
        ct_no:       String(kpForm.ct_no       ?? "").trim() || null,
        ct_email:    String(kpForm.ct_email    ?? "").trim() || null,
      };
      // ── Client-specific data (key_person_t link row) ────────────────────────
      const linkObj = {
        desiganation:         kpForm.desiganation         ? parseInt(kpForm.desiganation)          : null,
        sharing_ratio:        kpForm.sharing_ratio        ? parseFloat(kpForm.sharing_ratio)        : null,
        capital_contribution: kpForm.capital_contribution ? parseFloat(kpForm.capital_contribution) : null,
        bank_authorization:   kpForm.bank_authorization,
      };

      let resolvedMasterId: number;
      let savedKpId: number;

      if (editingKpId === null) {
        // ── NEW KP ─────────────────────────────────────────────────────────────
        if (kpMasterId) {
          // Linking existing master to this client
          resolvedMasterId = kpMasterId;
          await gql(`
            mutation($mid: Int!, $set: party_kp_master_t_set_input!) {
              update_party_kp_master_t(where: { kp_master_id: { _eq: $mid } }, _set: $set) { affected_rows }
            }
          `, { mid: resolvedMasterId, set: { ...masterObj, last_updated_by: userId, last_updated_date: now } });
        } else {
          // Brand-new person: create master row first
          const mdata = await gql(`
            mutation($objects: [party_kp_master_t_insert_input!]!) {
              insert_party_kp_master_t(objects: $objects) { returning { kp_master_id } }
            }
          `, { objects: [{ ...masterObj, created_by: userId, creation_date: now, last_updated_by: userId, last_updated_date: now }] });
          resolvedMasterId = mdata.insert_party_kp_master_t.returning[0].kp_master_id;
        }
        // Insert link row
        const kpdata = await gql(`
          mutation($objects: [party_key_person_t_insert_input!]!) {
            insert_party_key_person_t(objects: $objects) { returning { key_per_id } }
          }
        `, { objects: [{ client_id: clientId, kp_master_id: resolvedMasterId, ...linkObj, created_by: userId, creation_date: now, last_updated_by: userId, last_updated_date: now }] });
        savedKpId = kpdata.insert_party_key_person_t.returning[0].key_per_id;
      } else {
        // ── EDIT KP ────────────────────────────────────────────────────────────
        resolvedMasterId = kpMasterId!;
        savedKpId = editingKpId;
        // Update shared personal data (affects ALL clients linked to this master)
        await gql(`
          mutation($mid: Int!, $set: party_kp_master_t_set_input!) {
            update_party_kp_master_t(where: { kp_master_id: { _eq: $mid } }, _set: $set) { affected_rows }
          }
        `, { mid: resolvedMasterId, set: { ...masterObj, last_updated_by: userId, last_updated_date: now } });
        // Update client-specific link row
        await gql(`
          mutation($kid: Int!, $set: party_key_person_t_set_input!) {
            update_party_key_person_t(where: { key_per_id: { _eq: $kid } }, _set: $set) { affected_rows }
          }
        `, { kid: editingKpId, set: { ...linkObj, last_updated_by: userId, last_updated_date: now } });
      }

      // ── Address → common_location_t (ref_table='kp_master_t') ───────────────
      const hasAddress = kpForm.door_no || kpForm.street || kpForm.area_locality ||
        kpForm.taluk_city || kpForm.district || kpForm.state || kpForm.pincode;
      if (hasAddress) {
        const kpAddrTypeId = lovAddressType.find(x => x.label.toLowerCase() === "key person address")?.value ?? null;
        const addObj = {
          address_type_id: kpAddrTypeId ? parseInt(kpAddrTypeId) : null,
          door_no:         kpForm.door_no.trim()        || null,
          street:          kpForm.street.trim()         || null,
          area_locality:   kpForm.area_locality.trim()  || null,
          taluk_city:      kpForm.taluk_city.trim()     || null,
          district:        kpForm.district.trim()       || null,
          state:           kpForm.state.trim()          || null,
          pincode:         kpForm.pincode.trim()        || null,
          address_line_1:  kpForm.address_line_1.trim() || null,
          address_line_2:  kpForm.address_line_2.trim() || null,
        };
        if (kpForm.kp_add_id) {
          await gql(`
            mutation($aid: Int!, $set: common_location_t_set_input!) {
              update_common_location_t(where: { address_id: { _eq: $aid } }, _set: $set) { affected_rows }
            }
          `, { aid: parseInt(kpForm.kp_add_id), set: { ...addObj, last_updated_by: userId, last_updated_date: now } }).catch(() => {});
        } else {
          await gql(`
            mutation($objects: [common_location_t_insert_input!]!) {
              insert_common_location_t(objects: $objects) { affected_rows }
            }
          `, { objects: [{ ...addObj, ref_table: "kp_master_t", ref_id: resolvedMasterId, created_by: userId, creation_date: now, last_updated_by: userId, last_updated_date: now }] }).catch(() => {});
        }
      }

      // ── File uploads (ref_id = kp_master_id, ref_table = 'kp_master_t') ─────
      const uploadKpFile = async (file: File, attachType: string, hash?: string | null) => {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("ref_id", resolvedMasterId.toString());
        fd.append("ref_table", "kp_master_t");
        fd.append("attachment_type", attachType);
        fd.append("bucket", "master-docs");
        await attachPost(fd, hash);
      };
      const _getHash = (s: FileCheckState) => (typeof s === 'object' && s !== null) ? s.hash : null;
      if (kpPhotoFile)     { setKpUploadMsg("Uploading photo…");            await uploadKpFile(kpPhotoFile,     "Photo",       _getHash(kpPhotoCheck));   }
      if (kpPanDocFile)    { setKpUploadMsg("Uploading PAN document…");     await uploadKpFile(kpPanDocFile,    "PAN",         _getHash(kpPanCheck));     }
      if (kpAadhaarDocFile){ setKpUploadMsg("Uploading Aadhaar document…"); await uploadKpFile(kpAadhaarDocFile,"Aadhar",      _getHash(kpAadhaarCheck)); }
      if (kpAddrProofFile) { setKpUploadMsg("Uploading address proof…");    await uploadKpFile(kpAddrProofFile, "AddressProof",_getHash(kpAddrCheck));    }

      if (kpAddAsContact) {
        // Clear existing primary flags before applying new primary status
        if (kpContactIsPrimary) {
          await gql(`
            mutation($ref_id: Int!) {
              update_common_contact_t(
                where: { ref_id: { _eq: $ref_id }, ref_table: { _eq: "client_t" }, primary_flag: { _eq: true } }
                _set: { primary_flag: false }
              ) { affected_rows }
            }
          `, { ref_id: clientId });
        }
        if (kpExistingContactId) {
          await gql(`
            mutation($id: Int!, $set: common_contact_t_set_input!) {
              update_common_contact_t(where: { ct_id: { _eq: $id } }, _set: $set) { affected_rows }
            }
          `, {
            id: kpExistingContactId,
            set: {
              ct_type_id:        kpContactTypeId ? parseInt(kpContactTypeId) : null,
              ct_person:         String(kpForm.name    ?? "").trim() || null,
              ct_email:          String(kpForm.ct_email ?? "").trim() || null,
              ct_number:         String(kpForm.ct_no   ?? "").trim() || null,
              active_flag:       kpContactIsActive,
              primary_flag:      kpContactIsPrimary,
              last_updated_by:   userId,
              last_updated_date: now,
            },
          });
        } else {
          await gql(`
            mutation($objects: [common_contact_t_insert_input!]!) {
              insert_common_contact_t(objects: $objects) { affected_rows }
            }
          `, {
            objects: [{
              ref_id:            clientId,
              ref_table:         "client_t",
              ct_type_id:        kpContactTypeId ? parseInt(kpContactTypeId) : null,
              ct_person:         String(kpForm.name    ?? "").trim() || null,
              ct_email:          String(kpForm.ct_email ?? "").trim() || null,
              ct_number:         String(kpForm.ct_no   ?? "").trim() || null,
              active_flag:       kpContactIsActive,
              primary_flag:      kpContactIsPrimary,
              created_by:        userId,
              creation_date:     now,
              last_updated_by:   userId,
              last_updated_date: now,
            }],
          });
        }
        await loadContacts(clientId);
      }

      await loadKeyPersons(clientId);

      // ── Auto-add PAN registration for Individual clients ──────────────────
      if (isIndividual) {
        const autoRegNow = nowTimestamp();
        const autoRegDate = new Date().toISOString().split('T')[0];
        const cleanPanReg = String(masterObj.pan ?? "").trim().toUpperCase();
        const panLov = lovRegType.find(x => x.label?.toLowerCase().includes("pan"));
        if (cleanPanReg && panLov) {
          const existing = await gql(`
            query($cid: Int!, $lovId: Int!, $regNo: String!) {
              party_reg_typ_t(where: { client_id: { _eq: $cid }, reg_type_lov_id: { _eq: $lovId }, reg_no: { _ilike: $regNo } }, limit: 1) { reg_typ_id }
            }
          `, { cid: clientId, lovId: parseInt(panLov.value), regNo: cleanPanReg });
          if (!(existing.party_reg_typ_t ?? []).length) {
            const panRegResult = await gql(`
              mutation($objects: [party_reg_typ_t_insert_input!]!) {
                insert_party_reg_typ_t(objects: $objects) { returning { reg_typ_id } }
              }
            `, { objects: [{ client_id: clientId, reg_type_lov_id: parseInt(panLov.value), reg_no: cleanPanReg, reg_date: autoRegDate, active_flag: true, created_by: userId, creation_date: autoRegNow, last_updated_by: userId, last_updated_date: autoRegNow }] }).catch(() => null);
            // Link the KP PAN attachment to the new PAN registration.
            // The file was already uploaded to kp_master_t above (uploadKpFile),
            // so we always copy the existing attachment record — no second upload.
            const newPanRegId: number | null = panRegResult?.insert_party_reg_typ_t?.returning?.[0]?.reg_typ_id ?? null;
            if (newPanRegId) {
              // Try local state first (faster), then fall back to a DB query
              let panAtt: { attach_bkt: string; attach_path: string; attach_url?: string; attachment_type_id?: number | null } | null =
                (kpExistingAttachments.find(a => kpAttType(a) === "PAN") as typeof panAtt) ?? null;
              if (!panAtt) {
                const attData = await gql(`
                  query($mid: Int!) {
                    common_attachment_t(
                      where: { ref_table: { _eq: "kp_master_t" }, ref_id: { _eq: $mid } }
                      order_by: { attachment_id: desc }
                    ) { attachment_id attach_bkt attach_path attach_url attachment_type_id }
                  }
                `, { mid: resolvedMasterId }).catch(() => null);
                const atts: any[] = attData?.common_attachment_t ?? [];
                panAtt = atts.find((a: any) => {
                  const fn = (a.attach_path ?? '').split('/').pop() ?? '';
                  return fn.split('.')[0].replace(/_\d{8}_\d{6}$/, '') === "PAN";
                }) ?? null;
              }
              if (panAtt) {
                await gql(`
                  mutation($obj: common_attachment_t_insert_input!) {
                    insert_common_attachment_t(objects: [$obj]) { returning { attachment_id } }
                  }
                `, { obj: { ref_table: "reg_typ_t", ref_id: newPanRegId, attach_bkt: panAtt.attach_bkt, attach_path: panAtt.attach_path, attach_url: panAtt.attach_url ?? null, attachment_type_id: panAtt.attachment_type_id ?? null, added_by: userId, added_at: autoRegNow } }).catch(() => {});
              }
            }
          }
        }
        await loadRegistrations(clientId);
      }

      setKpDialog(false);
      setKpMissingFields([]); setKpForceFullForm(false);
      setKpSaved(true);
      setTimeout(() => setKpSaved(false), 3000);
    } catch (err: any) { setKpSaveErr(err.message ?? "Save failed"); }
    finally { setKpSaving(false); setKpUploadMsg(""); }
  };

  // ── KP save: validate duplicates + share ratio, then call doKpSave ────────
  const handleKpSave = async () => {
    if (!clientId) return;

    // ── Mandatory field validation ─────────────────────────────────────────────
    const _missing: string[] = [];
    // Personal
    if (!String(kpForm.name          ?? "").trim()) _missing.push("Full Name");
    if (!String(kpForm.father_name   ?? "").trim()) _missing.push("Father's Name");
    if (!kpForm.dob)                                _missing.push("Date of Birth");
    if (!kpForm.gender)                              _missing.push("Gender");
    if (!isIndividual && !kpForm.desiganation)        _missing.push("Designation");
    if (!String(kpForm.aadhar        ?? "").trim()) _missing.push("Aadhaar No");
    // PAN
    if (!String(kpForm.pan           ?? "").trim()) _missing.push("PAN Number");
    // Finance — mandatory for all except Individual
    if (!isIndividual) {
      if (!String(kpForm.sharing_ratio        ?? "").trim()) _missing.push("Sharing Ratio");
      if (!String(kpForm.capital_contribution ?? "").trim()) _missing.push("Capital Contribution");
    }
    // Address — all except address_line_1 and address_line_2 (hard-required even on edit)
    // Address — all except address_line_1 and address_line_2
    if (!String(kpForm.pincode       ?? "").trim()) _missing.push("Pincode");
    if (!String(kpForm.state         ?? "").trim()) _missing.push("State");
    if (!String(kpForm.district      ?? "").trim()) _missing.push("District");
    if (!String(kpForm.taluk_city    ?? "").trim()) _missing.push("Taluk / City");
    if (!String(kpForm.area_locality ?? "").trim()) _missing.push("Area / Locality");
    if (!String(kpForm.door_no       ?? "").trim()) _missing.push("Door No / Flat No");
    if (!String(kpForm.street        ?? "").trim()) _missing.push("Street");

    const _personal = ["Full Name", "Father's Name", "Date of Birth", "Gender", "Designation", "Aadhaar No"];
    const _pan      = ["PAN Number"];
    const _finance  = ["Sharing Ratio", "Capital Contribution"];

    const _navigateToFirstMissingTab = (list: string[]) => {
      if      (list.some(f => _personal.includes(f))) setKpDialogTab("personal");
      else if (list.some(f => _pan.includes(f)))      setKpDialogTab("pan");
      else if (list.some(f => _finance.includes(f)))  setKpDialogTab("finance");
      else                                             setKpDialogTab("address");
    };

    if (_missing.length > 0) {
      if (editingKpId !== null || kpMasterId !== null) {
        // Existing / linked KP — offer choice: fill in fields or save anyway
        setKpSaveErr(null);
        setKpMissingFields(_missing);
        setKpMissingFieldsDialog(true);
        _navigateToFirstMissingTab(_missing);
        return;
      }
      // New KP — hard block
      setKpSaveErr("Required: " + _missing.join(", "));
      _navigateToFirstMissingTab(_missing);
      return;
    }

    // Aadhaar format validation (12 digits)
    const cleanAadharVal = String(kpForm.aadhar ?? "").trim();
    if (cleanAadharVal && !/^\d{12}$/.test(cleanAadharVal)) {
      setKpSaveErr("Aadhaar No must be exactly 12 digits.");
      setKpDialogTab("personal");
      return;
    }
    // Email format validation
    const cleanEmailVal = String(kpForm.ct_email ?? "").trim();
    if (cleanEmailVal && !/^\S+@\S+\.\S+$/.test(cleanEmailVal)) {
      setKpSaveErr("Invalid email format.");
      setKpDialogTab("contacts");
      return;
    }
    // PAN format validation
    const cleanPanVal = String(kpForm.pan ?? "").trim();
    if (cleanPanVal && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleanPanVal)) {
      setKpSaveErr("PAN Number must be in format ABCDE1234F.");
      setKpDialogTab("pan");
      return;
    }
    // Mobile number validation
    const cleanCtNoVal = String(kpForm.ct_no ?? "").trim();
    if (cleanCtNoVal && !/^[6-9]\d{9}$/.test(cleanCtNoVal)) {
      setKpSaveErr("Mobile number must be 10 digits starting with 6\u20139.");
      setKpDialogTab("contacts");
      return;
    }
    // Duplicate guard — block if PAN or Aadhaar already belongs to an existing KP of this client
    if (editingKpId === null) {
      const cleanPan    = kpForm.pan.trim().toUpperCase();
      const cleanAadhar = kpForm.aadhar.trim();
      const isDuplicate = keyPersons.some(existing => {
        if (cleanPan    && existing.pan    && existing.pan.toUpperCase()    === cleanPan)    return true;
        if (cleanAadhar && existing.aadhar && existing.aadhar               === cleanAadhar) return true;
        return false;
      });
      if (isDuplicate) { setKpSaveErr("A key person with the same PAN or Aadhaar is already added for this client."); return; }
    }

    // Age check — must be at least 18 years old (warn + log if under)
    if (kpForm.dob) {
      const dob     = new Date(kpForm.dob);
      const today   = new Date();
      let age       = today.getFullYear() - dob.getFullYear();
      const mDiff   = today.getMonth() - dob.getMonth();
      if (mDiff < 0 || (mDiff === 0 && today.getDate() < dob.getDate())) age--;
      if (age < 18) {
        setKpAgeWarningDialog(true);
        return;
      }
    }

    // Sharing ratio check — firms/partnerships only (not individuals)
    if (!isIndividual) {
      const thisRatio = parseFloat(kpForm.sharing_ratio) || 0;
      if (thisRatio > 0) {
        const otherKps  = keyPersons.filter(k => k.key_per_id !== editingKpId);
        const otherTotal = otherKps.reduce((sum, k) => sum + (k.sharing_ratio ?? 0), 0);
        const grandTotal = parseFloat((otherTotal + thisRatio).toFixed(4));
        if (grandTotal > 100) {
          // Open redistribution dialog so user can reduce from existing partners
          setKpShareAdjusted(Object.fromEntries(otherKps.map(k => [k.key_per_id, (k.sharing_ratio ?? 0).toString()])));
          setKpShareDialog(true);
          return;
        }
        if (grandTotal < 100) {
          // Warn user; they can still proceed (will be logged)
          setKpShareWarningDialog(true);
          return;
        }
      }
    }

    await doKpSave();
  };

  // ── Age warning: log to warninglog then continue to share checks ─────────
  const handleAgeWarningProceed = async () => {
    setKpAgeWarningLoading(true);
    const userId = session?.user?.userId ?? -1;
    const dob    = new Date(kpForm.dob);
    const today  = new Date();
    let age      = today.getFullYear() - dob.getFullYear();
    const mDiff  = today.getMonth() - dob.getMonth();
    if (mDiff < 0 || (mDiff === 0 && today.getDate() < dob.getDate())) age--;
    await gql(`
      mutation LogWarning($objects: [sysadmin_warninglog_insert_input!]!) {
        insert_sysadmin_warninglog(objects: $objects) { affected_rows }
      }
    `, { objects: [{
      ref_table:    "key_person_t",
      collide_id:   String(clientId),
      description:  `Key person "${kpForm.name || 'Unknown'}" (DOB: ${kpForm.dob}) is ${age} years old — under 18. User acknowledged and proceeded.`,
      collide_with: selectedClient?.legal_name ?? String(clientId),
      created_by:   userId,
    }] }).catch(() => {});
    setKpAgeWarningLoading(false);
    setKpAgeWarningDialog(false);
    // Continue to share checks (re-run the full handleKpSave flow minus age check)
    // by directly proceeding to share validation
    if (!isIndividual) {
      const thisRatio  = parseFloat(kpForm.sharing_ratio) || 0;
      if (thisRatio > 0) {
        const otherKps   = keyPersons.filter(k => k.key_per_id !== editingKpId);
        const otherTotal = otherKps.reduce((sum, k) => sum + (k.sharing_ratio ?? 0), 0);
        const grandTotal = parseFloat((otherTotal + thisRatio).toFixed(4));
        if (grandTotal > 100) {
          setKpShareAdjusted(Object.fromEntries(otherKps.map(k => [k.key_per_id, (k.sharing_ratio ?? 0).toString()])));
          setKpShareDialog(true);
          return;
        }
        if (grandTotal < 100) {
          setKpShareWarningDialog(true);
          return;
        }
      }
    }
    await doKpSave();
  };

  // ── Redistribution confirm: update adjusted partners then save ────────────
  const handleShareRedistribute = async () => {
    const thisRatio      = parseFloat(kpForm.sharing_ratio) || 0;
    const adjustedTotal  = Object.values(kpShareAdjusted).reduce((s, v) => s + (parseFloat(v) || 0), 0);
    if (Math.abs(adjustedTotal + thisRatio - 100) > 0.01) return; // button disabled, safety guard
    const userId = session?.user?.userId ?? null;
    const now    = nowTimestamp();
    setKpSaving(true);
    try {
      for (const [kpId, ratio] of Object.entries(kpShareAdjusted)) {
        await gql(`
          mutation($kid: Int!, $set: party_key_person_t_set_input!) {
            update_party_key_person_t(where: { key_per_id: { _eq: $kid } }, _set: $set) { affected_rows }
          }
        `, { kid: parseInt(kpId), set: { sharing_ratio: parseFloat(ratio) || null, last_updated_by: userId, last_updated_date: now } });
      }
      // Optimistically update local list so subsequent checks use adjusted values
      setKeyPersons(prev => prev.map(k => {
        const adj = kpShareAdjusted[k.key_per_id];
        return adj !== undefined ? { ...k, sharing_ratio: parseFloat(adj) || null } : k;
      }));
    } catch (err: any) { setKpSaveErr(err.message ?? "Failed to update sharing ratios"); setKpSaving(false); return; }
    setKpSaving(false);
    setKpShareDialog(false);
    await doKpSave();
  };

  // ── Under-100% warning: log to warninglog then proceed ────────────────────
  const handleShareWarningProceed = async () => {
    setKpShareWarningLoading(true);
    const thisRatio  = parseFloat(kpForm.sharing_ratio) || 0;
    const otherTotal = keyPersons.filter(k => k.key_per_id !== editingKpId).reduce((sum, k) => sum + (k.sharing_ratio ?? 0), 0);
    const grandTotal = parseFloat((otherTotal + thisRatio).toFixed(4));
    const userId     = session?.user?.userId ?? -1;
    await gql(`
      mutation LogWarning($objects: [sysadmin_warninglog_insert_input!]!) {
        insert_sysadmin_warninglog(objects: $objects) { affected_rows }
      }
    `, { objects: [{
      ref_table:    "key_person_t",
      collide_id:   String(clientId),
      description:  `Sharing ratio total is ${grandTotal.toFixed(2)}% (less than 100%) for client ${clientId}. User acknowledged and proceeded.`,
      collide_with: selectedClient?.legal_name ?? String(clientId),
      created_by:   userId,
    }] }).catch(() => {});
    setKpShareWarningLoading(false);
    setKpShareWarningDialog(false);
    await doKpSave();
  };

  // â”€â”€ PAN OTP Send â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleSendOtp = async () => {
    if (!kpForm.pan.trim() || !kpOtpMobile.trim()) return;
    setKpOtpSending(true); setKpPanVerifyErr(""); setKpOtpReqId(""); setKpOtpCode("");
    try {
      const res = await fetch("/api/pan/generate-otp", {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: await encrypt(JSON.stringify({
          panNumber: kpForm.pan.trim(),
          mobNo: kpOtpMobile.trim(),
          areaCd: "91",
          serviceName: "paymentOtpService",
          formName: "PO-03-PYMNT",
        })),
      });
      const data = JSON.parse(await decrypt(await res.text()));
      if (data.reqId) {
        setKpOtpReqId(data.reqId);
      } else {
        const firstMsg = data.messages?.[0];
        const portalMsg =
          (typeof firstMsg === "string" ? firstMsg : firstMsg?.message || firstMsg?.text || "") ||
          data.message || data.errorMessage ||
          (typeof data.error === "string" ? data.error : "") ||
          JSON.stringify(data);
        setKpPanVerifyErr(`OTP send failed: ${portalMsg}`);
      }
    } catch { setKpPanVerifyErr("Could not reach IT portal. Try again."); }
    finally { setKpOtpSending(false); }
  };

  // â”€â”€ PAN OTP Validate (auto-triggers when 6 digits entered) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleKpOtpChange = async (v: string) => {
    const digits = v.replace(/\D/g, "").slice(0, 6);
    setKpOtpCode(digits);
    if (digits.length === 6 && kpOtpReqId) {
      setKpOtpValidating(true); setKpPanVerifyErr(""); setKpPanApiName(""); setKpPanVerified(false);
      try {
        const res = await fetch("/api/pan/validate-otp", {
          method: "POST",
          headers: { "Content-Type": "text/plain" },
          body: await encrypt(JSON.stringify({
            panNumber: kpForm.pan.trim(),
            otp: digits,
            mobNo: kpOtpMobile.trim().padStart(6, "0"),
            serviceName: "paymentOtpService",
            formName: "PO-03-PYMNT",
            reqId: kpOtpReqId,
          })),
        });
        const data = JSON.parse(await decrypt(await res.text()));
        // Walk all possible name fields the portal might return (firstNm is the confirmed field)
        const name =
          data.firstNm || data.panName || data.pan_name || data.name || data.fullName ||
          data.panHolderName || data.holderName ||
          data.data?.firstNm || data.data?.panName || data.data?.name || data.data?.fullName || "";
        if (name) {
          setKpPanApiName(name);
          setKpPanVerified(true);
          setKpForm(f => ({ ...f, pan_name: name }));
        } else {
          // Show the full raw portal message for diagnosis
          const firstMsg = data.messages?.[0];
          const errMsg =
            (typeof firstMsg === "string" ? firstMsg : firstMsg?.message || firstMsg?.text || "") ||
            data.message || data.errorMessage ||
            (typeof data.error === "string" ? data.error : "") ||
            JSON.stringify(data);
          setKpPanVerifyErr(`Validation failed: ${errMsg}`);
        }
      } catch { setKpPanVerifyErr("Validation request failed. Try again."); }
      finally { setKpOtpValidating(false); }
    }
  };

  // â”€â”€ Pincode lookup â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const lookupPincode = useCallback(async (pin: string) => {
    if (pin.length !== 6) { setKpPincodeResults([]); return; }
    setKpPincodeLoading(true);
    try {
      const data = await gql(`
        query($pin: Int!) {
          common_postal_pin_det_t(where: { pincode: { _eq: $pin } }) {
            pincode state district taluk village_locality post
          }
        }
      `, { pin: parseInt(pin) });
      const results: { state: string; district: string; taluk: string; village_locality: string; post: string }[] =
        data.common_postal_pin_det_t ?? [];
      setKpPincodeResults(results);
      if (results.length > 0) {
        const r = results[0];
        setKpForm(f => ({ ...f, state: r.state ?? f.state, district: r.district ?? f.district }));
      }
    } catch {}
    finally { setKpPincodeLoading(false); }
  }, []);

  const lookupAddrPincode = useCallback(async (pin: string) => {
    if (pin.length !== 6) { setAddrPincodeResults([]); return; }
    setAddrPincodeLoading(true);
    try {
      const data = await gql(`
        query($pin: Int!) {
          common_postal_pin_det_t(where: { pincode: { _eq: $pin } }) {
            pincode state district taluk village_locality post
          }
        }
      `, { pin: parseInt(pin) });
      const results: { state: string; district: string; taluk: string; village_locality: string; post: string }[] =
        data.common_postal_pin_det_t ?? [];
      setAddrPincodeResults(results);
      if (results.length > 0) {
        const r = results[0];
        setAddressForm(f => ({ ...f, state: r.state ?? f.state, district: r.district ?? f.district }));
      }
    } catch {}
    finally { setAddrPincodeLoading(false); }
  }, []);

  const openContactEdit = (c: Contact) => {
    setEditingContactId(c.ct_id);
    setContactForm({
      ct_type_id: c.ct_type_id?.toString() ?? "",
      ct_person: c.ct_person ?? "",
      ct_email: c.ct_email ?? "",
      ct_number: c.ct_number ?? "",
      active_flag: c.active_flag,
      primary_flag: c.primary_flag,
    });
    setContactSaveErr(null); setContactDialog(true);
  };
  const handleContactSave = async () => {
    if (!clientId) return;
    // Validation
    const ctErrs: string[] = [];
    if (!contactForm.ct_type_id) ctErrs.push("Contact Type is required");
    if (!contactForm.ct_person.trim()) ctErrs.push("Contact Person is required");
    if (!contactForm.ct_number.trim()) ctErrs.push("Phone Number is required");
    if (!contactForm.ct_email.trim()) ctErrs.push("Email is required");
    if (contactForm.ct_number.trim() && !/^[6-9]\d{9}$/.test(contactForm.ct_number.trim()))
      ctErrs.push("Phone Number must be 10 digits starting with 6–9");
    if (contactForm.ct_email.trim() && !/^\S+@\S+\.\S+$/.test(contactForm.ct_email.trim()))
      ctErrs.push("Invalid email format");
    if (ctErrs.length > 0) { setContactSaveErr(ctErrs.join("; ")); return; }
    setContactSaving(true); setContactSaveErr(null);
    try {
      const userId = session?.user?.userId ?? null;
      const now = nowTimestamp();
      const base = {
        ref_id:      clientId,
        ref_table:   "client_t",
        ct_type_id:  contactForm.ct_type_id ? parseInt(contactForm.ct_type_id) : null,
        ct_person:   contactForm.ct_person.trim() || null,
        ct_email:    contactForm.ct_email.trim() || null,
        ct_number:   contactForm.ct_number.trim() || null,
        active_flag: contactForm.active_flag,
        primary_flag: contactForm.primary_flag,
        last_updated_by:   userId,
        last_updated_date: now,
      };
      // If this contact is being set as primary, clear primary_flag on all others first
      if (contactForm.primary_flag) {
        await gql(`
          mutation($rid: Int!, $rtbl: String!, $excl: Int!, $uid: Int, $now: timestamptz!) {
            update_common_contact_t(
              where: {
                ref_id:       { _eq: $rid },
                ref_table:    { _eq: $rtbl },
                primary_flag: { _eq: true },
                ct_id:        { _neq: $excl }
              },
              _set: { primary_flag: false, last_updated_by: $uid, last_updated_date: $now }
            ) { affected_rows }
          }
        `, { rid: clientId, rtbl: "client_t", excl: editingContactId ?? -1, uid: userId, now });
      }

      if (editingContactId === null) {
        await gql(`
          mutation($objects: [common_contact_t_insert_input!]!) {
            insert_common_contact_t(objects: $objects) { affected_rows }
          }
        `, { objects: [{ ...base, created_by: userId, creation_date: now }] });
      } else {
        await gql(`
          mutation($cid: Int!, $set: common_contact_t_set_input!) {
            update_common_contact_t(where: { ct_id: { _eq: $cid } }, _set: $set) { affected_rows }
          }
        `, { cid: editingContactId, set: base });
      }
      await loadContacts(clientId);
      setContactDialog(false);
      setContactSaved(true);
      setTimeout(() => setContactSaved(false), 3000);
    } catch (err: any) { setContactSaveErr(err.message ?? "Save failed"); }
    finally { setContactSaving(false); }
  };

  // â”€â”€ Service save â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const openServiceNew = () => {
    setEditingServiceId(null); setServiceForm(BLANK_SERVICE);
    setServiceSaveErr(null); setServiceDialog(true);
  };
  const openServiceEdit = (s: Service) => {
    setEditingServiceId(s.service_id ?? null);
    setServiceForm({
      service_lov_id: s.service_lov_id?.toString() ?? "",
      start_date: s.start_date ?? "",
      end_date: s.end_date ?? "",
      active_flag: s.active_flag,
    });
    setServiceSaveErr(null); setServiceDialog(true);
  };
  const handleServiceSave = async () => {
    if (!clientId) return;
    setServiceSaving(true); setServiceSaveErr(null);
    try {
      const userId = session?.user?.userId ?? null;
      const now = nowTimestamp();
      const newLovId = serviceForm.service_lov_id ? parseInt(serviceForm.service_lov_id) : null;
      const newStart = serviceForm.start_date ? new Date(serviceForm.start_date).getTime() : null;
      const newEnd   = serviceForm.end_date   ? new Date(serviceForm.end_date).getTime()   : null;

      // â”€â”€ Duplicate check: same service type with overlapping active period â”€â”€
      const duplicate = services.find(s => {
        if (s.service_id === editingServiceId) return false; // skip self when editing
        if (s.service_lov_id !== newLovId) return false;
        const existStart = s.start_date ? new Date(s.start_date).getTime() : null;
        const existEnd   = s.end_date   ? new Date(s.end_date).getTime()   : null;
        // Two periods overlap unless one ends before the other starts
        const aEnd   = newEnd   ?? Infinity;
        const bEnd   = existEnd ?? Infinity;
        const aStart = newStart ?? -Infinity;
        const bStart = existStart ?? -Infinity;
        return aStart <= bEnd && bStart <= aEnd;
      });
      if (duplicate) {
        setServiceSaveErr(
          `This service already exists for an overlapping period ` +
          `(${duplicate.start_date ? fmt(duplicate.start_date) : "open"} – ` +
          `${duplicate.end_date   ? fmt(duplicate.end_date)   : "open"}).`
        );
        setServiceSaving(false);
        return;
      }

      const obj = {
        client_id:         clientId,
        service_lov_id:    newLovId,
        start_date:        serviceForm.start_date || null,
        end_date:          serviceForm.end_date || null,
        active_flag:       serviceForm.active_flag,
        last_updated_by:   userId,
        last_updated_date: now,
      };
      if (editingServiceId === null) {
        await gql(`
          mutation($objects: [party_sub_services_t_insert_input!]!) {
            insert_party_sub_services_t(objects: $objects) { affected_rows }
          }
        `, { objects: [{ ...obj, created_by: userId, creation_date: now }] });
      } else {
        await gql(`
          mutation($sid: Int!, $set: party_sub_services_t_set_input!) {
            update_party_sub_services_t(where: { service_id: { _eq: $sid } }, _set: $set) { affected_rows }
          }
        `, { sid: editingServiceId, set: obj });
      }
      await loadServices(clientId);
      setServiceDialog(false);
      setServiceSaved(true);
      setTimeout(() => setServiceSaved(false), 3000);
    } catch (err: any) { setServiceSaveErr(err.message ?? "Save failed"); }
    finally { setServiceSaving(false); }
  };

  // â”€â”€ Address save â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const openAddressNew = () => {
    setEditingAddressId(null); setAddressForm(BLANK_ADDRESS);
    setAddrPincodeResults([]); setAddrPincodeLoading(false);
    setAddrEbBillFile(null); setAddrPropertyTaxFile(null);
    setAddrRentalAgreementFile(null); setAddrLandlordAadharFile(null);
    setAddrEbBillCheck(null); setAddrPropertyTaxCheck(null);
    setAddrRentalAgreementCheck(null); setAddrLandlordAadharCheck(null);
    setAddrExistingEbBill(null); setAddrExistingPropertyTax(null);
    setAddrExistingRentalAgreement(null); setAddrExistingLandlordAadhar(null);
    setAddrWasRental(false);
    setAddressSaveErr(null); setAddressDialog(true);
  };
  const openAddressEdit = (a: Address) => {
    setEditingAddressId(a.address_id);
    const wasRental = !!(a.rent_amount !== null || a.name);
    setAddrWasRental(wasRental);
    setAddressForm({
      address_type_id: a.address_type_id?.toString() ?? "",
      door_no:         a.door_no         ?? "",
      street:          a.street          ?? "",
      area_locality:   a.area_locality   ?? "",
      taluk_city:      a.taluk_city      ?? "",
      district:        a.district        ?? "",
      state:           a.state           ?? "",
      pincode:         a.pincode?.toString() ?? "",
      address_line_1:  a.address_line_1  ?? "",
      address_line_2:  a.address_line_2  ?? "",
      active_flag:     a.active_flag,
      is_rental:       wasRental,
      landlord_name:   a.name            ?? "",
      landlord_aadhar: a.aadhar_no       ?? "",
      landlord_address: a.address_of_the_property ?? "",
      rent_start_date: a.rent_start_date ?? "",
      advance_amount:  a.advance_amount?.toString() ?? "",
      rent_amount:     a.rent_amount?.toString()    ?? "",
    });
    setAddrPincodeResults([]); setAddrPincodeLoading(false);
    setAddrEbBillFile(null); setAddrPropertyTaxFile(null);
    setAddrRentalAgreementFile(null); setAddrLandlordAadharFile(null);
    setAddrEbBillCheck(null); setAddrPropertyTaxCheck(null);
    setAddrRentalAgreementCheck(null); setAddrLandlordAadharCheck(null);
    // Populate existing attachments by detecting type from path (handles both "EB Bill.pdf" and "EBBill_20240101.pdf" formats)
    const _atts = a.attachments ?? [];
    const _findAtt = (prefix: string) => _atts.find(x => {
      const name = (x.attach_path?.split('/').pop() ?? '').toLowerCase().replace(/\s+/g, '');
      return name.startsWith(prefix);
    }) ?? null;
    setAddrExistingEbBill(_findAtt('ebbill'));
    setAddrExistingPropertyTax(_findAtt('propertytax'));
    setAddrExistingLandlordAadhar(_findAtt('landlordaadhar'));
    setAddrExistingRentalAgreement(_findAtt('rentalagreement'));
    setAddressSaveErr(null); setAddressDialog(true);
  };
  const handleAddressSave = async () => {
    if (!clientId) return;
    // Required field validation
    const addrErrs: string[] = [];
    if (!addressForm.address_type_id) addrErrs.push("Address Type is required");
    if (!addressForm.pincode.trim()) addrErrs.push("Pincode is required");
    if (!addressForm.state.trim()) addrErrs.push("State is required");
    if (!addressForm.district.trim()) addrErrs.push("District is required");
    if (!addressForm.taluk_city.trim()) addrErrs.push("Taluk / City is required");
    if (!addressForm.area_locality.trim()) addrErrs.push("Area / Locality is required");
    if (!addressForm.street.trim()) addrErrs.push("Street is required");
    if (!addressForm.door_no.trim()) addrErrs.push("Door Number is required");
    if (addrErrs.length > 0) { setAddressSaveErr(addrErrs.join("; ")); return; }
    // Block if any file check is still in progress
    const hasChecking = [addrEbBillCheck, addrPropertyTaxCheck, addrRentalAgreementCheck, addrLandlordAadharCheck]
      .some(c => c === 'checking');
    if (hasChecking) { setAddressSaveErr("File duplicate check is in progress — please wait."); return; }
    // Rental section mandatory fields
    if (addressForm.is_rental) {
      if (!addressForm.landlord_name.trim())    addrErrs.push("Landlord Name is required");
      if (!addressForm.landlord_aadhar.trim())  addrErrs.push("Landlord Aadhaar No is required");
      if (!addressForm.landlord_address.trim()) addrErrs.push("Landlord Address is required");
      if (!addressForm.rent_start_date)         addrErrs.push("Rent Start Date is required");
      if (!addressForm.rent_amount.trim())      addrErrs.push("Rent Amount is required");
      if (addrErrs.length > 0) { setAddressSaveErr(addrErrs.join("; ")); return; }
    }
    // If rental agreement is being uploaded, landlord aadhaar number and document are mandatory
    if (addrRentalAgreementFile) {
      if (!addressForm.landlord_aadhar.trim()) {
        setAddressSaveErr("Landlord Aadhaar No is required when uploading a rental agreement."); return;
      }
      if (!/^[0-9]{12}$/.test(addressForm.landlord_aadhar.trim())) {
        setAddressSaveErr("Landlord Aadhaar must be exactly 12 digits."); return;
      }
      if (!addrLandlordAadharFile) {
        setAddressSaveErr("Landlord Aadhaar Document is required when uploading a rental agreement."); return;
      }
    }
    // Landlord Aadhaar number format validation (general)
    if (addressForm.is_rental && addressForm.landlord_aadhar.trim() && !/^[0-9]{12}$/.test(addressForm.landlord_aadhar.trim())) {
      setAddressSaveErr("Landlord Aadhaar must be exactly 12 digits."); return;
    }
    // Rental agreement is optional — no mandatory check
    setAddressSaving(true); setAddressSaveErr(null);
    try {
      const userId = session?.user?.userId ?? null;
      const now = nowTimestamp();
      const pinInt  = addressForm.pincode  ? parseInt(addressForm.pincode)  : null;
      const typeInt = addressForm.address_type_id ? parseInt(addressForm.address_type_id) : null;
      const obj = {
        ref_table:       "client_t",
        ref_id:          clientId,
        address_type_id: typeInt,
        door_no:         addressForm.door_no.trim()       || null,
        street:          addressForm.street.trim()        || null,
        area_locality:   addressForm.area_locality.trim() || null,
        taluk_city:      addressForm.taluk_city.trim()    || null,
        district:        addressForm.district.trim()      || null,
        state:           addressForm.state.trim()         || null,
        pincode:         pinInt,
        address_line_1:  addressForm.address_line_1.trim() || null,
        address_line_2:  addressForm.address_line_2.trim() || null,
        active_flag:     addressForm.active_flag,
        // rental – nulled when not rental
        name:            addressForm.is_rental ? (addressForm.landlord_name.trim() || null) : null,
        aadhar_no:       addressForm.is_rental ? (addressForm.landlord_aadhar.trim() || null) : null,
        address_of_the_property: addressForm.is_rental ? (addressForm.landlord_address.trim() || null) : null,
        rent_start_date: addressForm.is_rental ? (addressForm.rent_start_date || null) : null,
        advance_amount:  addressForm.is_rental ? (addressForm.advance_amount ? parseFloat(addressForm.advance_amount) : null) : null,
        rent_amount:     addressForm.is_rental ? (addressForm.rent_amount ? parseFloat(addressForm.rent_amount) : null) : null,
        last_updated_by:   userId,
        last_updated_date: now,
      };

      let savedAddressId: number | null = editingAddressId;
      if (editingAddressId === null) {
        const result = await gql(`
          mutation($objects: [common_location_t_insert_input!]!) {
            insert_common_location_t(objects: $objects) { returning { address_id } }
          }
        `, { objects: [{ ...obj, created_by: userId, creation_date: now }] });
        savedAddressId = result.insert_common_location_t.returning[0]?.address_id ?? null;
      } else {
        await gql(`
          mutation($aid: Int!, $set: common_location_t_set_input!) {
            update_common_location_t(where: { address_id: { _eq: $aid } }, _set: $set) { affected_rows }
          }
        `, { aid: editingAddressId, set: obj });
      }

      // File uploads
      if (savedAddressId) {
        // Block save if any pre-check detected a duplicate
        const _getHash = (s: FileCheckState) => (typeof s === 'object' && s !== null) ? s.hash : null;
        const _addrChecks: [File | null, FileCheckState, string][] = [
          [addrEbBillFile,          addrEbBillCheck,          "EB Bill"],
          [addrPropertyTaxFile,     addrPropertyTaxCheck,     "Property Tax"],
          [addrLandlordAadharFile,  addrLandlordAadharCheck,  "Landlord Aadhar"],
          [addrRentalAgreementFile, addrRentalAgreementCheck, "Rental Agreement"],
        ];
        for (const [f, chk, label] of _addrChecks) {
          if (f && typeof chk === 'object' && chk !== null && !chk.ok) {
            throw new Error(`${label}: ${chk.err ?? "Duplicate file detected"}`);
          }
        }
        const uploadAddrFile = async (file: File, attachType: string, hash: string | null) => {
          const fd = new FormData();
          fd.append("file", file);
          fd.append("ref_id", savedAddressId!.toString());
          fd.append("ref_table", "location_t");
          fd.append("attachment_type", attachType);
          fd.append("bucket", "master-docs");
          await attachPost(fd, hash);
        };
        if (addrEbBillFile)          await uploadAddrFile(addrEbBillFile,          "EB Bill",          _getHash(addrEbBillCheck));
        if (addrPropertyTaxFile)     await uploadAddrFile(addrPropertyTaxFile,     "Property Tax",     _getHash(addrPropertyTaxCheck));
        if (addrLandlordAadharFile)  await uploadAddrFile(addrLandlordAadharFile,  "Landlord Aadhar",  _getHash(addrLandlordAadharCheck));
        if (addrRentalAgreementFile) await uploadAddrFile(addrRentalAgreementFile, "Rental Agreement", _getHash(addrRentalAgreementCheck));
      }

      await loadAddresses(clientId);
      setAddressDialog(false);
      setAddressSaved(true);
      setTimeout(() => setAddressSaved(false), 3000);
    } catch (err: any) { setAddressSaveErr(err.message ?? "Save failed"); }
    finally { setAddressSaving(false); }
  };

  // â”€â”€ Notice save â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const openNoticeNew = () => {
    setEditingNoticeId(null); setNoticeForm({ notice_from_id: "", status_id: "", description: "", notice_ref_no: "", notice_date: "", next_hearing_date: "" });
    setNoticeFile(null); setNoticeFileCheck(null); setNoticeSaveErr(null); setNoticeDialog(true);
  };
  const openNoticeEdit = (n: Notice) => {
    setEditingNoticeId(n.notice_id);
    setNoticeForm({
      notice_from_id:    n.notice_from_id?.toString() ?? "",
      status_id:         n.status_id?.toString() ?? "",
      description:       n.description ?? "",
      notice_ref_no:     n.notice_ref_no ?? "",
      notice_date:       n.notice_date ?? "",
      next_hearing_date: n.next_hearing_date ?? "",
    });
    setNoticeFile(null); setNoticeFileCheck(null); setNoticeSaveErr(null); setNoticeDialog(true);
  };
  // Trigger hash+dup check immediately on file selection
  const runFileCheck = async (
    file: File | null,
    refTable: string,
    setter: (s: FileCheckState) => void,
    useSimple = false,
  ): Promise<FileCheckState> => {
    if (!file) { setter(null); return null; }
    setter('checking');
    const result = await checkDuplicateFileHash(file, refTable, useSimple);
    setter(result);
    return result;
  };

  const handleNoticeSave = async () => {
    if (!clientId) return;
    // Required field validation
    if (!noticeForm.notice_from_id) { setNoticeSaveErr("Please select Notice From."); return; }
    if (!noticeForm.status_id) { setNoticeSaveErr("Please select Status."); return; }
    if (!noticeForm.description.trim()) { setNoticeSaveErr("Description is required."); return; }
    // Document mandatory when status is "Close"
    const isCloseStatus = lovStatus.find(x => x.value === noticeForm.status_id)?.label?.toLowerCase() === "close";
    const existingNoticeAtts = editingNoticeId
      ? (notices.find(n => n.notice_id === editingNoticeId)?.notice_attacment_t ?? [])
      : [];
    if (isCloseStatus && !noticeFile && existingNoticeAtts.length === 0) {
      setNoticeSaveErr("For Close status, a Notice Document is mandatory.");
      return;
    }
    // Use pre-computed hash from file-select check
    const _noticeCheck = noticeFileCheck;
    if (noticeFile) {
      if (_noticeCheck === 'checking') { setNoticeSaveErr("Duplicate check still in progress — please wait."); return; }
      if (typeof _noticeCheck === 'object' && _noticeCheck !== null && !_noticeCheck.ok) {
        setNoticeSaveErr(_noticeCheck.err ?? "Duplicate file detected. Please select a different file.");
        return;
      }
    }
    const noticeFileHash: string | null = (typeof _noticeCheck === 'object' && _noticeCheck !== null) ? _noticeCheck.hash : null;
        setNoticeSaving(true); setNoticeSaveErr(null);
    try {
      const userId = session?.user?.userId ?? null;
      const now = nowTimestamp();
      const obj = {
        client_id:         clientId,
        notice_from_id:    noticeForm.notice_from_id ? parseInt(noticeForm.notice_from_id) : null,
        status_id:         noticeForm.status_id ? parseInt(noticeForm.status_id) : null,
        description:       noticeForm.description.trim() || null,
        notice_ref_no:     noticeForm.notice_ref_no.trim() || null,
        notice_date:       noticeForm.notice_date || null,
        next_hearing_date: noticeForm.next_hearing_date || null,
      };
      const updateOnlyFields = {
        last_updated_by:  userId,
        last_updated_at:  now,
      };
      let savedNoticeId: number | null = editingNoticeId;
      if (editingNoticeId === null) {
        const result = await gql(`
          mutation($objects: [common_notice_t_insert_input!]!) {
            insert_common_notice_t(objects: $objects) { returning { notice_id } }
          }
        `, { objects: [{ ...obj, created_by: userId, creation_at: now }] });
        savedNoticeId = result.insert_common_notice_t.returning[0]?.notice_id ?? null;
      } else {
        await gql(`
          mutation($nid: bigint!, $set: common_notice_t_set_input!) {
            update_common_notice_t(where: { notice_id: { _eq: $nid } }, _set: $set) { affected_rows }
          }
        `, { nid: editingNoticeId, set: { ...obj, ...updateOnlyFields } });
      }

      // Upload notice document
      if (savedNoticeId && noticeFile) {
        const fd = new FormData();
        fd.append("file", noticeFile);
        fd.append("ref_id", savedNoticeId.toString());
        fd.append("ref_table", "notice_t");
        fd.append("attachment_type", "Notice");
        fd.append("bucket", "master-docs");
        await attachPost(fd, noticeFileHash);
      }

      await loadNotices(clientId);
      setNoticeDialog(false);
      setNoticeSaved(true);
      setTimeout(() => setNoticeSaved(false), 3000);
    } catch (err: any) { setNoticeSaveErr(err.message ?? "Save failed"); }
    finally { setNoticeSaving(false); }
  };

  // â”€â”€ Registration save â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const openRegNew = () => {
    setEditingRegId(null); setRegForm({ ...BLANK_REGISTRATION });
    setRegProofFile(null); setRegFileCheck(null); setRegSaveErr(null); setRegDialog(true);
  };
  const openRegEdit = (r: Registration) => {
    setEditingRegId(r.reg_typ_id);
    setRegForm({
      reg_type_lov_id:    r.reg_type_lov_id?.toString() ?? "",
      reg_no:             r.reg_no ?? "",
      reg_date:           r.reg_date ?? "",
      start_date:         r.start_date ?? "",
      end_date:           r.end_date ?? "",
      active_flag:        r.active_flag ?? true,
      hsn_required_flag:  r.hsn_required_flag ?? false,
    });
    setRegProofFile(null); setRegFileCheck(null); setRegSaveErr(null); setRegDialog(true);
  };
  const handleRegSave = async () => {
    if (!clientId) return;
    setRegSaving(true); setRegSaveErr(null);
    try {
      // Validation
      if (!regForm.reg_type_lov_id) throw new Error("Registration Type is required");
      if (!regForm.reg_no.trim())   throw new Error("Registration Number is required");
      if (!regForm.reg_date)        throw new Error("Registration Date is required");
      const _regTypeLabel = label(lovRegType, regForm.reg_type_lov_id);
      const _regNoRule = _regTypeLabel !== "–" ? getRegNoRule(_regTypeLabel) : null;
      if (_regNoRule && !_regNoRule.pattern.test(regForm.reg_no.trim().toUpperCase())) {
        throw new Error(`Invalid ${_regTypeLabel} number format. Expected: ${_regNoRule.hint}`);
      }
      // Duplicate reg_no check: same reg type + same reg number across ALL clients (table-level)
      const _regNoCleaned = regForm.reg_no.trim().toUpperCase();
      const _dupCheckData = await gql(`
        query($regTypeId: Int!, $regNo: String!, $excludeId: Int) {
          party_reg_typ_t(
            where: {
              reg_type_lov_id: { _eq: $regTypeId },
              reg_no: { _ilike: $regNo },
              reg_typ_id: { _neq: $excludeId }
            },
            limit: 1
          ) { reg_typ_id client_id }
        }
      `, {
        regTypeId: parseInt(regForm.reg_type_lov_id),
        regNo:     _regNoCleaned,
        excludeId: editingRegId ?? 0,
      });
      const _dupReg = (_dupCheckData.party_reg_typ_t ?? [])[0] ?? null;
      if (_dupReg) {
        const isSameClient = _dupReg.client_id === clientId;
        throw new Error(
          isSameClient
            ? `This ${_regTypeLabel} number is already registered for this client.`
            : `This ${_regTypeLabel} number is already assigned to another client (ID: ${_dupReg.client_id}). Each registration number must be unique across all clients.`
        );
      }
      if (editingRegId === null && !regProofFile) throw new Error("Proof document is required for new registrations");

      // Use pre-computed hash from file-select check
      const _regCheck = regFileCheck;
      if (regProofFile) {
        if (_regCheck === 'checking') throw new Error("Duplicate check still in progress — please wait.");
        if (typeof _regCheck === 'object' && _regCheck !== null && !_regCheck.ok) {
          throw new Error(_regCheck.err ?? "Duplicate file detected. Please select a different file.");
        }
      }
      const regProofHash: string | null = (typeof _regCheck === 'object' && _regCheck !== null) ? _regCheck.hash : null;
      const userId = session?.user?.userId ?? null;
      const now = nowTimestamp();
      const obj = {
        client_id:          clientId,
        reg_type_lov_id:    regForm.reg_type_lov_id ? parseInt(regForm.reg_type_lov_id) : null,
        reg_no:             regForm.reg_no.trim().toUpperCase(),
        reg_date:           regForm.reg_date || null,
        start_date:         regForm.start_date || null,
        end_date:           regForm.end_date || null,
        active_flag:        regForm.active_flag,
        hsn_required_flag:  regForm.hsn_required_flag,
        last_updated_by:    userId,
        last_updated_date:  now,
      };

      let savedRegId: number | null = editingRegId;
      if (editingRegId === null) {
        const result = await gql(`
          mutation($objects: [party_reg_typ_t_insert_input!]!) {
            insert_party_reg_typ_t(objects: $objects) { returning { reg_typ_id } }
          }
        `, { objects: [{ ...obj, created_by: userId, creation_date: now }] });
        savedRegId = result.insert_party_reg_typ_t.returning[0]?.reg_typ_id ?? null;
      } else {
        await gql(`
          mutation($rid: Int!, $set: party_reg_typ_t_set_input!) {
            update_party_reg_typ_t(where: { reg_typ_id: { _eq: $rid } }, _set: $set) { affected_rows }
          }
        `, { rid: editingRegId, set: obj });
      }

      // Upload proof file
      if (savedRegId && regProofFile) {
        const fd = new FormData();
        fd.append("file", regProofFile);
        fd.append("ref_id", savedRegId.toString());
        fd.append("ref_table", "reg_typ_t");
        fd.append("attachment_type", "RC");
        fd.append("bucket", "master-docs");
        await attachPost(fd, regProofHash);
      }

      await loadRegistrations(clientId);

      // Activate client on first registration
      if (selectedClient && !selectedClient.is_register) {
        try {
          await gql(`
            mutation($cid: Int!) {
              update_party_client_t(where: { client_id: { _eq: $cid } }, _set: { is_register: true }) {
                affected_rows
              }
            }
          `, { cid: clientId });
          // Update local state so the badge appears immediately
          setSelectedClient(prev => prev ? { ...prev, is_register: true } : prev);
          setClients(prev => prev.map(c => c.client_id === clientId ? { ...c, is_register: true } : c));
        } catch { /* ignore – registration saved, activation failed */ }
      }

      setRegDialog(false);

      // Prompt to add GST Filing service when a new GST registration is saved
      const isGstReg = _regTypeLabel.toLowerCase().includes("gst");
      const gstFilingLov = lovServices.find(s => s.label.toLowerCase().includes("gst filing"));
      const alreadyHasGstFiling = services.some(s => s.service_lov_id === Number(gstFilingLov?.value));
      if (editingRegId === null && isGstReg && gstFilingLov && !alreadyHasGstFiling) {
        setGstServicePromptDialog(true);
      } else {
        setRegSaved(true);
        setTimeout(() => setRegSaved(false), 3000);
      }
    } catch (err: any) { setRegSaveErr(err.message ?? "Save failed"); }
    finally { setRegSaving(false); }
  };

  // GST Filing service prompt handler
  const handleGstServicePromptYes = async () => {
    if (!clientId) return;
    setGstServicePromptLoading(true);
    try {
      const userId = session?.user?.userId ?? null;
      const now = nowTimestamp();
      const gstFilingLov = lovServices.find(s => s.label.toLowerCase().includes("gst filing"));
      if (gstFilingLov) {
        await gql(
          `mutation($objects: [party_sub_services_t_insert_input!]!) {
            insert_party_sub_services_t(objects: $objects) { affected_rows }
          }`,
          { objects: [{
            client_id:         clientId,
            service_lov_id:    gstFilingLov.value,
            start_date:        null,
            end_date:          null,
            active_flag:       true,
            created_by:        userId,
            creation_date:     now,
            last_updated_by:   userId,
            last_updated_date: now,
          }] }
        );
        await loadServices(clientId);
      }
    } catch { /* ignore - registration was already saved */ }
    finally { setGstServicePromptLoading(false); }
    setGstServicePromptDialog(false);
    setRegSaved(true);
    setTimeout(() => setRegSaved(false), 3000);
  };

  // â”€â”€ Filtered client list â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const filteredClients = clients.filter(c => {
    const q = searchQuery.toLowerCase();
    return (
      c.legal_name?.toLowerCase().includes(q)  ||
      c.trade_name?.toLowerCase().includes(q)  ||
      c.computax_code?.toLowerCase().includes(q) ||
      c.contact_no?.includes(q)
    );
  });

  const isEditing = clientId > 0 && !viewMode;
  const isViewing = clientId > 0 && viewMode;

  // â”€â”€ Loading / error screens â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  if (lovLoading) return (
    <div className="fixed inset-0 flex items-center justify-center bg-white/80 backdrop-blur-sm">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 border-b-2 border-indigo-600 rounded-full animate-spin" />
        <p className="text-sm font-semibold text-slate-600">Loading…</p>
      </div>
    </div>
  );

  if (lovError) return (
    <div className="fixed inset-0 flex items-center justify-center bg-slate-100 p-6">
      <div className="bg-white border border-red-200 rounded-2xl shadow-lg p-8 max-w-sm text-center">
        <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <svg className="w-6 h-6 text-red-500" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
          </svg>
        </div>
        <h2 className="text-base font-bold text-slate-800 mb-2">Error Loading Data</h2>
        <p className="text-sm text-slate-500">{lovError}</p>
      </div>
    </div>
  );

  // â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  return (
    <div className="h-full bg-slate-100 flex flex-col">

      {/* â”€â”€ Header â”€â”€ */}
      <PageHeader category="Client" title="Client Management" />

      {/* â”€â”€ Main â”€â”€ */}
      <main className="flex-1 overflow-hidden p-4">
        <div className="h-full flex gap-4 items-stretch">

          {/* Ã¢â€¢ÂÃ¢â€¢Â LEFT: Client List Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â */}
          <div className="w-[380px] shrink-0 flex flex-col gap-3 h-full">

            {/* Search bar + New button */}
            <div className="flex gap-2">
              <div className="relative flex-1">
                <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <circle cx="11" cy="11" r="8" /><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35" />
                </svg>
                <input
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search clients…"
                  className="w-full pl-8 pr-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 border border-slate-200 rounded-lg bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-400"
                />
              </div>
              <button onClick={handleNewClient}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-indigo-700 text-white hover:bg-indigo-800 transition whitespace-nowrap shadow-sm">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" /></svg>
                New Client
              </button>
            </div>

            {/* Client list card */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col flex-1">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between shrink-0">
                <span className="text-xs font-bold text-slate-600 uppercase tracking-wide">Clients</span>
                <span className="text-xs text-slate-400">{filteredClients.length} record{filteredClients.length !== 1 ? "s" : ""}</span>
              </div>
              <div className="overflow-y-auto flex-1">
                {clientsLoading ? (
                  <div className="flex items-center justify-center py-10">
                    <div className="text-center">
                      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600 mx-auto mb-3" />
                      <p className="text-slate-500 text-xs">Loading clients...</p>
                    </div>
                  </div>
                ) : filteredClients.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-10 text-slate-400">
                    <svg className="w-8 h-8 mb-2 opacity-40" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
                    </svg>
                    <p className="text-xs">No clients found</p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {filteredClients.map(c => {
                      const isSelected = c.client_id === clientId;
                      return (
                        <button key={c.client_id} onClick={() => handleClientRowClick(c)}
                          className={`w-full text-left px-4 py-3 transition group ${isSelected
                            ? "bg-indigo-50 border-l-4 border-l-indigo-600"
                            : "hover:bg-slate-50 border-l-4 border-l-transparent"}`}>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className={`text-xs font-semibold truncate ${isSelected ? "text-indigo-800" : "text-slate-800"}`}>
                                {c.legal_name}
                              </p>
                              {c.trade_name && (
                                <p className="text-xs text-slate-400 truncate">{c.trade_name}</p>
                              )}
                              <div className="flex items-center gap-2 mt-1 flex-wrap">
                                {c.computax_code && (
                                  <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">{c.computax_code}</span>
                                )}
                                {c.contact_no && (
                                  <span className="text-[10px] text-slate-400">{c.contact_no}</span>
                                )}
                              </div>
                            </div>
                            <div className="shrink-0 text-right space-y-1">
                              {c.org_type_id && (
                                <span className="block text-[10px] bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded-full font-medium whitespace-nowrap">
                                  {label(lovOrgTypes, c.org_type_id)}
                                </span>
                              )}
                              {c.is_register && (
                                <span className="block text-[10px] bg-emerald-50 text-emerald-600 px-1.5 py-0.5 rounded-full font-medium">
                                  Registered
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Ã¢â€¢ÂÃ¢â€¢Â RIGHT: Detail Form Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â */}
          <div className="flex-1 min-w-0 overflow-y-auto space-y-4">

            {/* Form card */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">

              {/* Card header */}
              <div className={`px-5 py-3 border-b border-slate-100 flex items-center justify-between
                ${isEditing ? "bg-amber-50" : isViewing ? "bg-slate-50" : "bg-indigo-50"}`}>
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${isEditing ? "bg-amber-400" : isViewing ? "bg-slate-400" : "bg-indigo-500"}`} />
                  <h2 className={`text-xs font-bold uppercase tracking-wide ${isEditing ? "text-amber-700" : isViewing ? "text-slate-600" : "text-indigo-700"}`}>
                    {isEditing ? `Editing: ${selectedClient?.legal_name}` : isViewing ? `Viewing: ${selectedClient?.legal_name}` : "New Client"}
                  </h2>
                  {(isEditing || isViewing) && selectedClient?.is_register && (
                    <span className="text-[10px] bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full font-semibold">Registered</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {isViewing && (
                    <button onClick={() => setViewMode(false)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500 text-white hover:bg-amber-600 transition">
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                      </svg>
                      Edit
                    </button>
                  )}
                  {(isEditing || isViewing) && (
                    <button onClick={handleNewClient}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 transition">
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                      </svg>
                      Add New Client
                    </button>
                  )}
                </div>
              </div>

              {/* â”€â”€ Tabs â”€â”€ */}
              <div className="flex border-b border-slate-100 overflow-x-auto">
                {(["basic", "keypersons", "registrations", "services", "addresses", "contacts", "notices"] as Tab[]).map(tab => {
                  const tabLabels: Record<Tab, string> = {
                    basic: "Basic Info",
                    keypersons: "Key Persons",
                    contacts: "Contacts",
                    services: "Services",
                    addresses: "Addresses",
                    registrations: "Registrations",
                    notices: "Notices",
                  };
                  const countMap: Record<Tab, number | null> = {
                    basic: null,
                    keypersons: keyPersons.length || 0,
                    contacts:  contacts.length  || 0,
                    services:  services.length  || 0,
                    addresses: addresses.length || 0,
                    registrations: registrations.length || 0,
                    notices:   notices.length   || 0,
                  };
                  const cnt = countMap[tab];
                  const disabled = tab !== "basic" && clientId === 0;
                  return (
                    <button key={tab} disabled={disabled} onClick={() => setActiveTab(tab)}
                      className={`flex items-center gap-1.5 px-5 py-3 text-xs font-semibold border-b-2 transition whitespace-nowrap
                        ${activeTab === tab
                          ? "border-indigo-600 text-indigo-700"
                          : disabled
                            ? "border-transparent text-slate-300 cursor-not-allowed"
                            : "border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300"}`}>
                      {tabLabels[tab]}
                      {cnt !== null && cnt > 0 && (isEditing || isViewing) && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold
                          ${activeTab === tab ? "bg-indigo-100 text-indigo-700" : "bg-slate-100 text-slate-500"}`}>
                          {cnt}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="p-5">

                {/* â”€â”€ Tab: Basic Info â”€â”€ */}
                {activeTab === "basic" && (
                  viewMode ? (
                    /* â”€â”€ View mode: card layout matching Key Person style â”€â”€ */
                    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
                      <div className="grid grid-cols-3 gap-x-6 gap-y-4">
                        <div className="col-span-3">
                          <p className="text-xs text-gray-500 font-medium">Legal Name</p>
                          <p className="text-base font-bold text-gray-900 mt-0.5">{clientForm.legal_name || "–"}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 font-medium">Trade Name</p>
                          <p className="text-sm font-medium text-gray-900 mt-0.5">{clientForm.trade_name || "–"}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 font-medium">Computax Code</p>
                          <p className="text-sm font-medium text-gray-900 mt-0.5 font-mono">{clientForm.computax_code || "–"}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 font-medium">Organisation Type</p>
                          <p className="text-sm font-medium text-gray-900 mt-0.5">{label(lovOrgTypes, clientForm.org_type_id)}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 font-medium">Group</p>
                          <p className="text-sm font-medium text-gray-900 mt-0.5">{label(lovGroups, clientForm.group_id)}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 font-medium">Contact No</p>
                          <p className="text-sm font-medium text-gray-900 mt-0.5">{clientForm.contact_no || "–"}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 font-medium">Date of Birth / Incorporation</p>
                          <p className="text-sm font-medium text-gray-900 mt-0.5">{fmt(clientForm.date_of_birth)}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 font-medium">Register Status</p>
                          <p className={`text-sm font-semibold mt-0.5 ${selectedClient?.is_register ? "text-emerald-600" : "text-slate-400"}`}>
                            {selectedClient?.is_register ? "Registered" : "Not Registered"}
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* â”€â”€ Edit / New mode: form â”€â”€ */
                    <form onSubmit={handleClientSave}>
                      <div className="grid grid-cols-2 gap-4 mb-4">

                        <FField label="Legal Name" required error={clientErrors.legal_name} span={2}>
                          <FInput
                            value={clientForm.legal_name}
                            onChange={v => setClientForm(f => ({ ...f, legal_name: v }))}
                            placeholder="Full legal name"
                            hasError={!!clientErrors.legal_name}
                          />
                        </FField>

                        <FField label="Trade Name" required error={clientErrors.trade_name}>
                          <FInput
                            value={clientForm.trade_name}
                            onChange={v => setClientForm(f => ({ ...f, trade_name: v }))}
                            placeholder="Trade name"
                            hasError={!!clientErrors.trade_name}
                          />
                        </FField>

                        <FField label="Computax Code">
                          <FInput
                            value={clientForm.computax_code}
                            onChange={v => setClientForm(f => ({ ...f, computax_code: v }))}
                            placeholder="Computax / software code"
                          />
                        </FField>

                        <FField label="Org Type" required error={clientErrors.org_type_id}>
                          <SearchSelect
                            value={clientForm.org_type_id}
                            options={lovOrgTypes}
                            onChange={v => setClientForm(f => ({ ...f, org_type_id: v }))}
                            hasError={!!clientErrors.org_type_id}
                            placeholder="Select organisation type"
                          />
                        </FField>

                        <FField label="Group" required error={clientErrors.group_id}>
                          <SearchSelect
                            value={clientForm.group_id}
                            options={lovGroups}
                            onChange={v => setClientForm(f => ({ ...f, group_id: v }))}
                            placeholder="Select group"
                            hasError={!!clientErrors.group_id}
                          />
                        </FField>

                        <FField label="Contact No" required error={clientErrors.contact_no}>
                          <FInput
                            value={clientForm.contact_no}
                            onChange={v => setClientForm(f => ({ ...f, contact_no: v.replace(/\D/g, "").slice(0, 10) }))}
                            placeholder="10-digit mobile"
                            hasError={!!clientErrors.contact_no}
                          />
                          {(() => { const v = clientForm.contact_no.trim(); const invalid = v !== "" && !/^[6-9]\d{9}$/.test(v); return v !== "" && (<p className={`text-[10px] mt-0.5 ${invalid ? "text-red-500" : "text-green-600"}`}>{invalid ? "⚠ 10 digits starting with 6–9" : "✓ Valid mobile"}</p>); })()}
                        </FField>

                        <FField label="Date of Birth / Incorporation" required error={clientErrors.date_of_birth}>
                          <FInput
                            type="date"
                            value={clientForm.date_of_birth}
                            onChange={v => setClientForm(f => ({ ...f, date_of_birth: v }))}
                            hasError={!!clientErrors.date_of_birth}
                          />
                        </FField>

                        {isEditing && (
                          <FField label="Register Flag" span={2}>
                            <div className="flex items-center gap-3 pt-1">
                              <span className={`text-xs font-semibold ${selectedClient?.is_register ? "text-emerald-600" : "text-slate-400"}`}>
                                {selectedClient?.is_register ? "Registered" : "Not Registered"}
                              </span>
                              <span className="text-xs text-slate-400">(Managed by system)</span>
                            </div>
                          </FField>
                        )}
                      </div>

                      {clientSaveErr && (
                        <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2 mb-3">{clientSaveErr}</p>
                      )}
                      {clientSaved && (
                        <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-3 py-2 mb-3">
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                          Client {isEditing ? "updated" : "saved"} successfully!
                        </div>
                      )}

                      <div className="flex gap-2">
                        <button type="submit" disabled={clientSaving}
                          className={`px-5 py-1.5 rounded-lg text-xs font-bold text-white transition disabled:opacity-50
                            ${isEditing ? "bg-amber-500 hover:bg-amber-600" : "bg-indigo-700 hover:bg-indigo-800"}`}>
                          {clientSaving ? "Saving…" : isEditing ? "Update Client" : "Save Client"}
                        </button>
                        <button type="button" onClick={handleNewClient}
                          className="px-5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition">
                          {isEditing ? "New Client" : "Clear"}
                        </button>
                      </div>
                    </form>
                  )
                )}

                {/* â”€â”€ Tab: Key Persons â”€â”€ */}
                {activeTab === "keypersons" && (
                  <div>
                    <div className="flex items-center justify-between mb-5">
                      <div>
                        <h3 className="text-sm font-bold text-slate-800">Key Persons</h3>
                        <p className="text-xs text-slate-400 mt-0.5">Directors, partners, proprietors, authorised signatories</p>
                      </div>
                      {!viewMode && (() => {
                        const atLimit = isIndividual && keyPersons.length >= 1;
                        return (
                          <button onClick={atLimit ? undefined : openKeyPersonNew} disabled={atLimit}
                            title={atLimit ? "Individual clients can only have one key person" : undefined}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${atLimit ? "bg-indigo-200 text-indigo-400 cursor-not-allowed" : "bg-indigo-700 text-white hover:bg-indigo-800"}`}>
                            <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                            </svg>
                            Add Key Person
                          </button>
                        );
                      })()}
                    </div>

                    {kpSaved && (
                      <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 mb-4">
                        <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                        Key person saved successfully!
                      </div>
                    )}

                    {keyPersonsLoading ? <Spinner /> : keyPersonsErr ? (
                      <p className="text-xs text-red-600 bg-red-50 rounded-lg p-4">{keyPersonsErr}</p>
                    ) : keyPersons.length === 0 ? (
                      <EmptyState message={'No key persons added yet. Click "Add Key Person" to begin.'} />
                    ) : (
                      <div className="space-y-4">
                        {keyPersons.map(kp => (
                          <div key={kp.key_per_id} className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
                            {/* Card header */}
                            <div className="flex items-start justify-between gap-3 mb-4">
                              <div className="flex items-center gap-3">
                                {(() => {
                                  const photoAtt = kp.attachments?.find(a => kpAttType(a) === "Photo");
                                  return photoAtt ? (
                                    <img
                                      src={`/api/files/download?view=1&key=${encodeURIComponent(photoAtt.attach_path)}&bucket=${encodeURIComponent(photoAtt.attach_bkt)}`}
                                      alt={kp.name}
                                      className="w-10 h-10 rounded-full object-cover bg-slate-100 ring-2 ring-indigo-100 shrink-0"
                                    />
                                  ) : (
                                    <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center shrink-0">
                                      <svg className="w-5 h-5 text-indigo-500" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
                                      </svg>
                                    </div>
                                  );
                                })()}
                                <div>
                                  <p className="text-sm font-bold text-gray-900">{kp.name || "–"}</p>
                                  {kp.desiganation && (
                                    <p className="text-xs text-indigo-600 font-semibold mt-0.5">{label(lovKpDesig, kp.desiganation)}</p>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {kp.bank_authorization && (
                                  <span className="text-[10px] bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full font-semibold">Bank Auth</span>
                                )}
                                {!viewMode && (
                                  <button onClick={() => openKpEdit(kp)}
                                    className="flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-indigo-700 bg-slate-100 hover:bg-indigo-50 px-2.5 py-1 rounded-lg transition">
                                    <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                                    </svg>
                                    Edit
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Details grid */}
                            <div className="grid grid-cols-3 gap-x-6 gap-y-3 pt-3 border-t border-gray-100">
                              <div>
                                <p className="text-xs text-gray-500 font-medium">Father&apos;s Name</p>
                                <p className="text-sm font-medium text-gray-900 mt-0.5">{kp.father_name || "–"}</p>
                              </div>
                              <div>
                                <p className="text-xs text-gray-500 font-medium">Date of Birth</p>
                                <p className="text-sm font-medium text-gray-900 mt-0.5">{fmt(kp.dob)}</p>
                              </div>
                              <div>
                                <p className="text-xs text-gray-500 font-medium">Gender</p>
                                <p className="text-sm font-medium text-gray-900 mt-0.5">{kp.gender || "–"}</p>
                              </div>
                              <div>
                                <p className="text-xs text-gray-500 font-medium">Aadhaar No</p>
                                <p className="text-sm font-medium text-gray-900 mt-0.5 font-mono">{kp.aadhar || "–"}</p>
                              </div>
                              <div>
                                <p className="text-xs text-gray-500 font-medium">PAN Number</p>
                                <p className="text-sm font-medium text-gray-900 mt-0.5 font-mono tracking-wider">{kp.pan || "–"}</p>
                              </div>
                              <div>
                                <p className="text-xs text-gray-500 font-medium">PAN Name</p>
                                <p className="text-sm font-medium text-gray-900 mt-0.5">{kp.pan_name || "–"}</p>
                              </div>
                              <div>
                                <p className="text-xs text-gray-500 font-medium">Mobile / CT No</p>
                                <p className="text-sm font-medium text-gray-900 mt-0.5">{kp.ct_no || "–"}</p>
                              </div>
                              <div>
                                <p className="text-xs text-gray-500 font-medium">Email</p>
                                <p className="text-sm font-medium text-gray-900 mt-0.5 font-mono truncate">{kp.ct_email || "–"}</p>
                              </div>
                              <div>
                                <p className="text-xs text-gray-500 font-medium">Designation</p>
                                <p className="text-sm font-medium text-gray-900 mt-0.5">
                                  {kp.desiganation ? label(lovKpDesig, kp.desiganation) : "–"}
                                </p>
                              </div>
                              {(kp.sharing_ratio !== null && kp.sharing_ratio !== undefined) && (
                                <div>
                                  <p className="text-xs text-gray-500 font-medium">Sharing Ratio (%)</p>
                                  <p className="text-sm font-medium text-gray-900 mt-0.5">{kp.sharing_ratio}</p>
                                </div>
                              )}
                              {(kp.capital_contribution !== null && kp.capital_contribution !== undefined) && (
                                <div>
                                  <p className="text-xs text-gray-500 font-medium">Capital Contribution</p>
                                  <p className="text-sm font-medium text-gray-900 mt-0.5">{kp.capital_contribution}</p>
                                </div>
                              )}
                              <div>
                                <p className="text-xs text-gray-500 font-medium">Bank Authorization</p>
                                <p className="text-sm font-medium mt-0.5">
                                  <span className={kp.bank_authorization ? "text-emerald-600" : "text-slate-400"}>
                                    {kp.bank_authorization ? "Yes" : "No"}
                                  </span>
                                </p>
                              </div>
                            </div>

                            {/* Document download links */}
                            {kp.attachments && kp.attachments.filter(a => kpAttType(a) !== "Photo").length > 0 && (
                              <div className="mt-3 pt-3 border-t border-gray-100 flex flex-wrap gap-2">
                                {kp.attachments.filter(a => kpAttType(a) !== "Photo").map(att => {
                                  const type = kpAttType(att);
                                  const dlUrl = `/api/files/download?view=1&key=${encodeURIComponent(att.attach_path)}&bucket=${encodeURIComponent(att.attach_bkt)}`;
                                  const docLabel = type === "PAN" ? "PAN Copy" : type === "Aadhar" ? "Aadhaar Copy" : type === "AddressProof" ? "Address Proof" : "Document";
                                  return (
                                    <a key={att.attachment_id}
                                      href={dlUrl} target="_blank" rel="noopener noreferrer"
                                      className="flex items-center gap-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 rounded-lg transition border border-indigo-100">
                                      <svg className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                      </svg>
                                      {docLabel}
                                    </a>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* â”€â”€ Tab: Contacts â”€â”€ */}
                {activeTab === "contacts" && (
                  <div>
                    <div className="flex justify-between items-center mb-4">
                      <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wide">Contact Details</h3>
                      {!viewMode && (
                        <button onClick={openContactNew}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-700 text-white hover:bg-indigo-800 transition">
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                          </svg>
                          Add Contact
                        </button>
                      )}
                    </div>
                    {contactSaved && (
                      <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 mb-3">
                        <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                        Contact saved successfully!
                      </div>
                    )}
                    {contactsLoading ? <Spinner /> : contacts.length === 0 ? (
                      <EmptyState message="No contacts yet – click Add Contact to begin." />
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="bg-slate-700 text-white">
                              <th className="px-3 py-2 text-left font-semibold">Type</th>
                              <th className="px-3 py-2 text-left font-semibold">Contact Person</th>
                              <th className="px-3 py-2 text-left font-semibold">eMail</th>
                              <th className="px-3 py-2 text-left font-semibold">Mobile</th>
                              <th className="px-3 py-2 text-center font-semibold">Active</th>
                              <th className="px-3 py-2 text-center font-semibold">Primary</th>
                              <th className="px-3 py-2" />
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {contacts.map(c => (
                              <tr key={c.ct_id} className="hover:bg-slate-50 transition">
                                <td className="px-3 py-2 text-slate-600">{label(lovCtTypes, c.ct_type_id)}</td>
                                <td className="px-3 py-2 font-semibold text-slate-800">{c.ct_person || "–"}</td>
                                <td className="px-3 py-2 text-slate-500 font-mono">{c.ct_email || "–"}</td>
                                <td className="px-3 py-2 text-slate-500">{c.ct_number || "–"}</td>
                                <td className="px-3 py-2 text-center">{c.active_flag ? <Badge color="emerald" text="Yes" /> : <Badge color="red" text="No" />}</td>
                                <td className="px-3 py-2 text-center">{c.primary_flag ? <Badge color="indigo" text="Primary" /> : null}</td>
                                <td className="px-3 py-2">
                                  {!viewMode && (
                                    <button onClick={() => openContactEdit(c)}
                                      className="text-indigo-600 hover:text-indigo-800 transition">
                                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                                      </svg>
                                    </button>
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

                {/* â”€â”€ Tab: Services â”€â”€ */}
                {activeTab === "services" && (
                  <div>
                    <div className="flex justify-between items-center mb-4">
                      <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wide">Services Engaged</h3>
                      {!viewMode && (
                        <button onClick={openServiceNew}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-700 text-white hover:bg-indigo-800 transition">
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                          </svg>
                          Add Service
                        </button>
                      )}
                    </div>
                    {serviceSaved && (
                      <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 mb-3">
                        <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                        Service saved successfully!
                      </div>
                    )}
                    {servicesLoading ? <Spinner /> : services.length === 0 ? (
                      <EmptyState message="No services assigned yet." />
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="bg-slate-700 text-white">
                              <th className="px-3 py-2 text-left font-semibold">Service Type</th>
                              <th className="px-3 py-2 text-left font-semibold">Start Date</th>
                              <th className="px-3 py-2 text-left font-semibold">End Date</th>
                              <th className="px-3 py-2 text-center font-semibold">Active</th>
                              <th className="px-3 py-2" />
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {services.map(s => (
                              <tr key={s.service_id} className="hover:bg-slate-50 transition">
                                <td className="px-3 py-2 font-semibold text-slate-800">{label(lovServices, s.service_lov_id)}</td>
                                <td className="px-3 py-2 text-slate-500">{fmt(s.start_date)}</td>
                                <td className="px-3 py-2 text-slate-500">{fmt(s.end_date)}</td>
                                <td className="px-3 py-2 text-center">{s.active_flag ? <Badge color="emerald" text="Yes" /> : <Badge color="red" text="No" />}</td>
                                <td className="px-3 py-2">
                                  {!viewMode && (
                                    <button onClick={() => openServiceEdit(s)} className="text-indigo-600 hover:text-indigo-800 transition">
                                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                                      </svg>
                                    </button>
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

                {/* â”€â”€ Tab: Addresses â”€â”€ */}
                {activeTab === "addresses" && (
                  <div>
                    <div className="flex justify-between items-center mb-4">
                      <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wide">Addresses</h3>
                      {!viewMode && (
                        <button onClick={openAddressNew}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-700 text-white hover:bg-indigo-800 transition">
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                          </svg>
                          Add Address
                        </button>
                      )}
                    </div>
                    {addressSaved && (
                      <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 mb-3">
                        <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                        Address saved successfully!
                      </div>
                    )}
                    {addressesLoading ? <Spinner /> : addresses.length === 0 ? (
                      <EmptyState message="No addresses added yet." />
                    ) : (
                      <div className="grid grid-cols-2 gap-3">
                        {addresses.map(a => (
                          <div key={a.address_id}
                            className={`relative rounded-xl border p-4 text-xs space-y-1
                              ${!a.active_flag ? "opacity-50" : "border-slate-200 bg-white"}`}>
                            {a.address_type_id && (
                              <p className="font-bold text-slate-500 uppercase tracking-widest text-[10px]">{label(lovAddressType, a.address_type_id)}</p>
                            )}
                            {(a.door_no || a.street) && (
                              <p className="font-semibold text-slate-800">{[a.door_no, a.street].filter(Boolean).join(", ")}</p>
                            )}
                            {a.area_locality && <p className="text-slate-600">{a.area_locality}</p>}
                            {(a.taluk_city || a.district) && (
                              <p className="text-slate-500">{[a.taluk_city, a.district].filter(Boolean).join(", ")}</p>
                            )}
                            {(a.state || a.pincode) && (
                              <p className="text-slate-500">{[a.state, a.pincode].filter(Boolean).join(" – ")}</p>
                            )}
                            {a.address_line_1 && <p className="text-slate-400 text-[10px]">{a.address_line_1}</p>}
                            {a.address_line_2 && <p className="text-slate-400 text-[10px]">{a.address_line_2}</p>}
                            {a.attachments && a.attachments.length > 0 && (
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {a.attachments.map(att => {
                                  const fileName = att.attach_path.split('/').pop() ?? "File";
                                  const docLabel = fileName.replace(/\.[^/.]+$/, '');
                                  return (
                                    <a key={att.attachment_id}
                                      href={`/api/files/download?view=1&key=${encodeURIComponent(att.attach_path)}&bucket=${encodeURIComponent(att.attach_bkt)}`}
                                      target="_blank" rel="noopener noreferrer"
                                      className="flex items-center gap-1 text-[10px] text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-full px-2 py-0.5 hover:bg-indigo-100 transition">
                                      <svg className="w-2.5 h-2.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                      </svg>
                                      {docLabel}
                                    </a>
                                  );
                                })}
                              </div>
                            )}
                            {!viewMode && (
                              <button onClick={() => openAddressEdit(a)}
                                className="mt-2 text-indigo-600 hover:text-indigo-800 transition flex items-center gap-1">
                                <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                                </svg>
                                Edit
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* â”€â”€ Tab: Registrations â”€â”€ */}
                {activeTab === "registrations" && (
                  <div>
                    <div className="flex justify-between items-center mb-4">
                      <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wide">Registrations</h3>
                      {!viewMode && (
                        <button onClick={openRegNew}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-700 text-white hover:bg-indigo-800 transition">
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                          </svg>
                          Add Registration
                        </button>
                      )}
                    </div>
                    {regSaved && (
                      <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 mb-3">
                        <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                        Registration saved successfully!
                      </div>
                    )}
                    {regsLoading ? <Spinner /> : registrations.length === 0 ? (
                      <EmptyState message="No registrations on record for this client." />
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="bg-slate-700 text-white">
                              <th className="px-3 py-2 text-left font-semibold">Type</th>
                              <th className="px-3 py-2 text-left font-semibold">Reg Number</th>
                              <th className="px-3 py-2 text-left font-semibold">Reg Date</th>
                              <th className="px-3 py-2 text-left font-semibold">Start</th>
                              <th className="px-3 py-2 text-left font-semibold">End</th>
                              <th className="px-3 py-2 text-center font-semibold">Active</th>
                              <th className="px-3 py-2 text-center font-semibold">HSN Req</th>
                              <th className="px-3 py-2 text-left font-semibold">Proof</th>
                              <th className="px-3 py-2" />
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {registrations.map(r => (
                              <tr key={r.reg_typ_id} className="hover:bg-slate-50 transition">
                                <td className="px-3 py-2 font-semibold text-slate-800">
                                  {label(lovRegType, r.reg_type_lov_id)}
                                </td>
                                <td className="px-3 py-2 text-slate-600">{r.reg_no || "–"}</td>
                                <td className="px-3 py-2 text-slate-500">{r.reg_date || "–"}</td>
                                <td className="px-3 py-2 text-slate-500">{r.start_date || "–"}</td>
                                <td className="px-3 py-2 text-slate-500">{r.end_date || "–"}</td>
                                <td className="px-3 py-2 text-center">{r.active_flag ? <Badge color="emerald" text="Yes" /> : <Badge color="red" text="No" />}</td>
                                <td className="px-3 py-2 text-center">{r.hsn_required_flag ? <Badge color="indigo" text="Yes" /> : <Badge color="slate" text="No" />}</td>
                                <td className="px-3 py-2">
                                  {(r.attachments ?? []).length > 0 ? (
                                    <div className="flex flex-wrap gap-1">
                                      {r.attachments!.map(att => (
                                        <a key={att.attachment_id}
                                          href={`/api/files/download?view=1&key=${encodeURIComponent(att.attach_path)}&bucket=${encodeURIComponent(att.attach_bkt)}`}
                                          target="_blank" rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-semibold hover:bg-blue-100 transition">
                                          <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v12m0 0l-3-3m3 3l3-3M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
                                          </svg>
                                          Doc
                                        </a>
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="text-slate-300">-</span>
                                  )}
                                </td>
                                <td className="px-3 py-2">
                                  {!viewMode && (
                                    <button onClick={() => openRegEdit(r)}
                                      className="text-indigo-600 hover:text-indigo-800 transition">
                                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                                      </svg>
                                    </button>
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

                {/* â”€â”€ Tab: Notices â”€â”€ */}
                {activeTab === "notices" && (
                  <div>
                    <div className="flex justify-between items-center mb-4">
                      <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wide">Notices</h3>
                      {!viewMode && (
                        <button onClick={openNoticeNew}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-700 text-white hover:bg-indigo-800 transition">
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                          </svg>
                          Add Notice
                        </button>
                      )}
                    </div>
                    {noticeSaved && (
                      <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 mb-3">
                        <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                        Notice saved successfully!
                      </div>
                    )}
                    {noticesLoading ? <Spinner /> : notices.length === 0 ? (
                      <EmptyState message="No notices on record for this client." />
                    ) : (
                      <div className="space-y-3">
                        {notices.map(n => (
                          <div key={n.notice_id}
                            className="rounded-xl border border-slate-200 bg-white p-4 text-xs flex items-start justify-between gap-3">
                            <div className="space-y-1.5 min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                {n.notice_from_id && (
                                  <span className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full font-semibold text-[10px]">
                                    {label(lovNoticeFrom, n.notice_from_id)}
                                  </span>
                                )}
                                {n.status_id && (
                                  <span className="bg-amber-50 text-amber-700 px-2 py-0.5 rounded-full font-semibold text-[10px]">
                                    {label(lovStatus, n.status_id)}
                                  </span>
                                )}
                                {n.notice_ref_no && (
                                  <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full font-semibold text-[10px]">
                                    Ref: {n.notice_ref_no}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-4 text-[10px] text-slate-500">
                                {n.notice_date && (
                                  <span className="flex items-center gap-1">
                                    <svg className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                    </svg>
                                    Notice Date: <span className="font-semibold text-slate-700">{fmtDate(n.notice_date)}</span>
                                  </span>
                                )}
                                {n.next_hearing_date && (
                                  <span className="flex items-center gap-1">
                                    <svg className="w-3 h-3 shrink-0 text-orange-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                                    </svg>
                                    Next Hearing: <span className="font-semibold text-orange-600">{fmtDate(n.next_hearing_date)}</span>
                                  </span>
                                )}
                              </div>
                              <p className="text-slate-700 leading-relaxed">{n.description || "–"}</p>
                              {(n.notice_attacment_t ?? []).length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setNoticeAttViewer({ id: n.notice_id, atts: n.notice_attacment_t })}
                                  className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-semibold hover:bg-blue-100 transition">
                                  <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828L18 9.828M7 17H5a2 2 0 01-2-2V5a2 2 0 012-2h10a2 2 0 012 2v2" />
                                  </svg>
                                  View Attachments ({n.notice_attacment_t.length})
                                </button>
                              )}
                            </div>
                            {!viewMode && (
                              <button onClick={() => openNoticeEdit(n)}
                                className="shrink-0 text-indigo-600 hover:text-indigo-800 transition">
                                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                                </svg>
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Ã¢â€¢ÂÃ¢â€¢Â Contact Dialog Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â */}
      {contactDialog && (
        <Dialog onClose={() => setContactDialog(false)}>
          <DialogHeader title={editingContactId ? "Edit Contact" : "Add Contact"} />
          <div className="grid grid-cols-2 gap-3 mt-1">
            <FField label="Contact Type" span={2}>
              <SearchSelect value={contactForm.ct_type_id} options={lovCtTypes}
                onChange={v => setContactForm(f => ({ ...f, ct_type_id: v }))}
                placeholder="Select type" />
            </FField>
            <FField label="Contact Person" span={2}>
              <FInput value={contactForm.ct_person}
                onChange={v => setContactForm(f => ({ ...f, ct_person: v }))}
                placeholder="Person name" />
            </FField>
            <FField label="eMail">
              <FInput type="email" value={contactForm.ct_email}
                onChange={v => setContactForm(f => ({ ...f, ct_email: v }))}
                placeholder="email@example.com" />
              {(() => { const v = contactForm.ct_email.trim(); const invalid = v !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); return v !== "" && (<p className={`text-[10px] mt-0.5 ${invalid ? "text-red-500" : "text-green-600"}`}>{invalid ? "⚠ Invalid email format (e.g. name@example.com)" : "✓ Valid email"}</p>); })()}
            </FField>
            <FField label="Mobile No">
              <FInput value={contactForm.ct_number}
                onChange={v => setContactForm(f => ({ ...f, ct_number: v.replace(/\D/g, "").slice(0, 10) }))}
                placeholder="10-digit mobile" />
              {(() => { const v = contactForm.ct_number.trim(); const invalid = v !== "" && !/^[6-9]\d{9}$/.test(v); return v !== "" && (<p className={`text-[10px] mt-0.5 ${invalid ? "text-red-500" : "text-green-600"}`}>{invalid ? "⚠ 10 digits starting with 6–9" : "✓ Valid mobile"}</p>); })()}
            </FField>
            <FField label="Active Flag">
              <FToggle value={contactForm.active_flag}
                onChange={v => setContactForm(f => ({ ...f, active_flag: v }))} />
            </FField>
            <FField label="Primary Contact">
              <FToggle value={contactForm.primary_flag}
                onChange={v => setContactForm(f => ({ ...f, primary_flag: v }))} />
            </FField>
          </div>
          {contactSaveErr && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2 mt-3">{contactSaveErr}</p>}
          <DialogFooter
            onClose={() => setContactDialog(false)}
            onConfirm={handleContactSave}
            saving={contactSaving}
            label={editingContactId ? "Update Contact" : "Save Contact"} />
        </Dialog>
      )}

      {/* Ã¢â€¢ÂÃ¢â€¢Â Service Dialog Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â */}
      {serviceDialog && (
        <Dialog onClose={() => setServiceDialog(false)}>
          <DialogHeader title={editingServiceId ? "Edit Service" : "Add Service"} />
          <div className="grid grid-cols-2 gap-3 mt-1">
            <FField label="Service Type" required span={2}>
              <SearchSelect value={serviceForm.service_lov_id} options={lovServices}
                onChange={v => setServiceForm(f => ({ ...f, service_lov_id: v }))}
                placeholder="Select service" />
            </FField>
            <FField label="Start Date">
              <FInput type="date" value={serviceForm.start_date}
                onChange={v => setServiceForm(f => ({ ...f, start_date: v }))} />
            </FField>
            <FField label="End Date">
              <FInput type="date" value={serviceForm.end_date}
                onChange={v => setServiceForm(f => ({ ...f, end_date: v }))} />
            </FField>
            <FField label="Active Flag" span={2}>
              <FToggle value={serviceForm.active_flag}
                onChange={v => setServiceForm(f => ({ ...f, active_flag: v }))} />
            </FField>
          </div>
          {serviceSaveErr && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2 mt-3">{serviceSaveErr}</p>}
          <DialogFooter
            onClose={() => setServiceDialog(false)}
            onConfirm={handleServiceSave}
            saving={serviceSaving}
            label={editingServiceId ? "Update Service" : "Save Service"} />
        </Dialog>
      )}

      {/* Ã¢â€¢ÂÃ¢â€¢Â Address Dialog Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â */}
      {addressDialog && (
        <Dialog onClose={() => setAddressDialog(false)} className="max-w-2xl max-h-[92vh] flex flex-col">
          <DialogHeader title={editingAddressId ? "Edit Address" : "Add Address"} />
          <div className="overflow-y-auto flex-1 pr-1">
            <div className="grid grid-cols-2 gap-3 mt-1">
              {/* Address Type from LOV */}
              <FField label="Address Type" span={2}>
                <SearchSelect value={addressForm.address_type_id} options={lovAddressType}
                  onChange={v => setAddressForm(f => ({ ...f, address_type_id: v }))}
                  placeholder="Select address type" />
              </FField>

              {/* Pincode + State row */}
              <FField label="Pincode">
                <div className="flex gap-2">
                  <FInput value={addressForm.pincode}
                    onChange={v => {
                      const p = v.replace(/\D/g, "").slice(0, 6);
                      setAddressForm(f => ({ ...f, pincode: p }));
                      lookupAddrPincode(p);
                    }}
                    placeholder="6-digit pincode" />
                  {addrPincodeLoading && (
                    <span className="h-4 w-4 border-b-2 border-indigo-600 rounded-full animate-spin self-center shrink-0" />
                  )}
                </div>
              </FField>
              <FField label="State">
                {addrPincodeResults.length > 0 ? (
                  <SearchSelect
                    value={addressForm.state}
                    options={[...new Set(addrPincodeResults.map(r => r.state))].map(s => ({ label: s, value: s }))}
                    onChange={v => setAddressForm(f => ({ ...f, state: v }))}
                    placeholder="Select state" />
                ) : (
                  <FInput value={addressForm.state}
                    onChange={v => setAddressForm(f => ({ ...f, state: v }))}
                    placeholder="State" />
                )}
              </FField>

              {/* District / Taluk / Area */}
              <FField label="District">
                {addrPincodeResults.length > 0 ? (
                  <SearchSelect
                    value={addressForm.district}
                    options={[...new Set(addrPincodeResults.map(r => r.district))].map(d => ({ label: d, value: d }))}
                    onChange={v => setAddressForm(f => ({ ...f, district: v }))}
                    placeholder="Select district" />
                ) : (
                  <FInput value={addressForm.district}
                    onChange={v => setAddressForm(f => ({ ...f, district: v }))}
                    placeholder="District" />
                )}
              </FField>
              <FField label="Taluk / City">
                {addrPincodeResults.length > 0 ? (
                  <SearchSelect
                    value={addressForm.taluk_city}
                    options={[...new Set(addrPincodeResults.map(r => r.taluk))].filter(Boolean).map(t => ({ label: t, value: t }))}
                    onChange={v => setAddressForm(f => ({ ...f, taluk_city: v }))}
                    placeholder="Select taluk" />
                ) : (
                  <FInput value={addressForm.taluk_city}
                    onChange={v => setAddressForm(f => ({ ...f, taluk_city: v }))}
                    placeholder="Taluk or city" />
                )}
              </FField>
              <FField label="Area / Locality">
                {addrPincodeResults.length > 0 ? (
                  <SearchSelect
                    value={addressForm.area_locality}
                    options={[...new Set(addrPincodeResults.map(r => r.village_locality))].filter(Boolean).map(a => ({ label: a, value: a }))}
                    onChange={v => setAddressForm(f => ({ ...f, area_locality: v }))}
                    placeholder="Select area" />
                ) : (
                  <FInput value={addressForm.area_locality}
                    onChange={v => setAddressForm(f => ({ ...f, area_locality: v }))}
                    placeholder="Area or locality" />
                )}
              </FField>
              <FField label="Door No / Flat No">
                <FInput value={addressForm.door_no}
                  onChange={v => setAddressForm(f => ({ ...f, door_no: v }))}
                  placeholder="Door / Flat no." />
              </FField>
              <FField label="Street">
                <FInput value={addressForm.street}
                  onChange={v => setAddressForm(f => ({ ...f, street: v }))}
                  placeholder="Street name" />
              </FField>
              <FField label="Address Line 1" span={2}>
                <FInput value={addressForm.address_line_1}
                  onChange={v => setAddressForm(f => ({ ...f, address_line_1: v }))}
                  placeholder="Address line 1" />
              </FField>
              <FField label="Address Line 2" span={2}>
                <FInput value={addressForm.address_line_2}
                  onChange={v => setAddressForm(f => ({ ...f, address_line_2: v }))}
                  placeholder="Address line 2 (optional)" />
              </FField>
              <FField label="Active">
                <FToggle value={addressForm.active_flag}
                  onChange={v => { if (!addressForm.is_rental) setAddressForm(f => ({ ...f, active_flag: v })); }} />
              </FField>
              {addressForm.is_rental && !addressForm.active_flag && (
                <div className="col-span-2">
                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                    Inactive — upload a Rental Agreement below to activate this address.
                  </p>
                </div>
              )}
            </div>
            {/* â”€â”€ Address Proof documents â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <KpFileInput
                label="EB Bill"
                hint="Latest electricity bill"
                file={addrEbBillFile}
                checkState={addrEbBillCheck}
                existingAtt={addrExistingEbBill}
                onChange={async f => {
                  setAddrEbBillFile(f);
                  const r = await runFileCheck(f, "location_t", setAddrEbBillCheck, true);
                  if (r && typeof r === 'object' && !r.ok) setAddressSaveErr(`EB Bill: ${r.err ?? "Duplicate file detected"}`);
                  else setAddressSaveErr(null);
                }} />
              <KpFileInput
                label="Property Tax"
                hint="Property tax receipt"
                file={addrPropertyTaxFile}
                checkState={addrPropertyTaxCheck}
                existingAtt={addrExistingPropertyTax}
                onChange={async f => {
                  setAddrPropertyTaxFile(f);
                  const r = await runFileCheck(f, "location_t", setAddrPropertyTaxCheck, true);
                  if (r && typeof r === 'object' && !r.ok) setAddressSaveErr(`Property Tax: ${r.err ?? "Duplicate file detected"}`);
                  else setAddressSaveErr(null);
                }} />
            </div>

            {/* â”€â”€ Rental Property â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
            <div className="mt-4 border border-slate-200 rounded-xl p-4">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wide">Rental Property</span>
                <div className="flex items-center gap-2">
                  <FToggle value={addressForm.is_rental}
                    onChange={v => setAddressForm(f => ({ ...f, is_rental: v, active_flag: v ? false : true }))} />
                  <span className="text-xs text-slate-500">{addressForm.is_rental ? "Yes" : "No"}</span>
                </div>
              </div>

              {addressForm.is_rental && (
                <div className="mt-3 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <FField label="Landlord Name" span={2}>
                      <FInput value={addressForm.landlord_name}
                        onChange={v => setAddressForm(f => ({ ...f, landlord_name: v }))}
                        placeholder="Full name of landlord" />
                    </FField>
                    <FField label="Landlord Aadhaar No" span={2}>
                      <FInput value={addressForm.landlord_aadhar}
                        onChange={v => setAddressForm(f => ({ ...f, landlord_aadhar: v.replace(/\D/g, "").slice(0, 12) }))}
                        placeholder="12-digit Aadhaar number" />
                      {addressForm.landlord_aadhar.trim().length > 0 && addressForm.landlord_aadhar.trim().length < 12 && (
                        <p className="text-[10px] text-amber-600 mt-0.5">⚠ Aadhaar must be 12 digits ({12 - addressForm.landlord_aadhar.trim().length} more needed)</p>
                      )}
                    </FField>
                    <FField label="Landlord Address" span={2}>
                      <FInput value={addressForm.landlord_address}
                        onChange={v => setAddressForm(f => ({ ...f, landlord_address: v }))}
                        placeholder="Landlord's full address" />
                    </FField>
                    <FField label="Rent Start Date">
                      <FInput value={addressForm.rent_start_date} type="date"
                        onChange={v => setAddressForm(f => ({ ...f, rent_start_date: v }))} />
                    </FField>
                    <FField label="Rent Amount (₹)">
                      <FInput value={addressForm.rent_amount}
                        onChange={v => setAddressForm(f => ({ ...f, rent_amount: v.replace(/[^\d.]/g, "") }))}
                        placeholder="Monthly rent" />
                    </FField>
                    <FField label="Advance Amount (₹)" span={2}>
                      <FInput value={addressForm.advance_amount}
                        onChange={v => setAddressForm(f => ({ ...f, advance_amount: v.replace(/[^\d.]/g, "") }))}
                        placeholder="Security deposit / advance" />
                    </FField>
                  </div>

                  {/* Landlord Aadhaar document */}
                  <KpFileInput
                    label="Landlord Aadhaar Document"
                    hint="Scanned copy of landlord's Aadhaar"
                    file={addrLandlordAadharFile}
                    checkState={addrLandlordAadharCheck}
                    existingAtt={addrExistingLandlordAadhar}
                    onChange={async f => {
                      setAddrLandlordAadharFile(f);
                      const r = await runFileCheck(f, "location_t", setAddrLandlordAadharCheck, true);
                      if (r && typeof r === 'object' && !r.ok) setAddressSaveErr(`Landlord Aadhaar: ${r.err ?? "Duplicate file detected"}`);
                      else setAddressSaveErr(null);
                    }} />

                  {/* Rental Agreement (optional) */}
                  <div>
                    <KpFileInput
                      label="Rental Agreement"
                      hint="Signed rental agreement / lease deed (optional)"
                      file={addrRentalAgreementFile}
                      checkState={addrRentalAgreementCheck}
                      existingAtt={addrExistingRentalAgreement}
                      onChange={async f => {
                        setAddrRentalAgreementFile(f);
                        const r = await runFileCheck(f, "location_t", setAddrRentalAgreementCheck, true);
                        if (r && typeof r === 'object' && !r.ok) setAddressSaveErr(`Rental Agreement: ${r.err ?? "Duplicate file detected"}`);
                        else setAddressSaveErr(null);
                        if (f) setAddressForm(prev => ({ ...prev, active_flag: true }));
                        else   setAddressForm(prev => ({ ...prev, active_flag: false }));
                      }} />
                    {addrRentalAgreementFile && (
                      <p className="text-[10px] text-emerald-600 mt-1 flex items-center gap-1">
                        <svg className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                        Address activated — rental agreement uploaded.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {addressSaveErr && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2 mt-3">{addressSaveErr}</p>}
          {[addrEbBillCheck, addrPropertyTaxCheck, addrLandlordAadharCheck, addrRentalAgreementCheck].some(c => typeof c === 'object' && c !== null && !c.ok) && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2 mt-2">⚠ Duplicate file detected — remove the duplicate file before saving.</p>
          )}
          <DialogFooter
            onClose={() => setAddressDialog(false)}
            onConfirm={handleAddressSave}
            saving={addressSaving}
            disabled={[addrEbBillCheck, addrPropertyTaxCheck, addrLandlordAadharCheck, addrRentalAgreementCheck].some(c => typeof c === 'object' && c !== null && !c.ok)}
            label={editingAddressId ? "Update Address" : "Save Address"} />
        </Dialog>
      )}

      {/* Ã¢â€¢ÂÃ¢â€¢Â Notice Dialog Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â */}
      {/* Ã¢â€¢ÂÃ¢â€¢Â Registration Dialog Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â */}
      {regDialog && (
        <Dialog onClose={() => setRegDialog(false)}>
          <DialogHeader title={editingRegId ? "Edit Registration" : "Add Registration"} />
          <div className="grid grid-cols-2 gap-3 mt-1">
            <FField label="Registration Type *">
              <SearchSelect value={regForm.reg_type_lov_id} options={lovRegType}
                onChange={v => setRegForm(f => ({ ...f, reg_type_lov_id: v }))}
                placeholder="Select type" />
            </FField>
            <FField label="Registration Number *">
              {(() => {
                const _lbl = label(lovRegType, regForm.reg_type_lov_id);
                const _rule = _lbl !== "–" ? getRegNoRule(_lbl) : null;
                const _val = regForm.reg_no;
                const _invalid = _rule && _val.trim() !== "" && !_rule.pattern.test(_val.trim());
                return (
                  <>
                    <FInput
                      value={_val}
                      onChange={v => setRegForm(f => ({ ...f, reg_no: v.toUpperCase() }))}
                      placeholder={_rule ? _rule.placeholder : "Enter registration number"}
                    />
                    {_rule && (
                      <p className={`text-[10px] mt-0.5 ${_invalid ? "text-red-500" : "text-slate-400"}`}>
                        {_invalid ? `⚠ ${_rule.hint}` : _rule.hint}
                      </p>
                    )}
                  </>
                );
              })()}
            </FField>
            <FField label="Registration Date *">
              <FInput type="date" value={regForm.reg_date}
                onChange={v => setRegForm(f => ({ ...f, reg_date: v }))} />
            </FField>
            <FField label="Start Date">
              <FInput type="date" value={regForm.start_date}
                onChange={v => setRegForm(f => ({ ...f, start_date: v }))} />
            </FField>
            <FField label="End Date">
              <FInput type="date" value={regForm.end_date}
                onChange={v => setRegForm(f => ({ ...f, end_date: v }))} />
            </FField>
            <FField label="Active">
              <FToggle value={regForm.active_flag}
                onChange={v => setRegForm(f => ({ ...f, active_flag: v }))} />
            </FField>
            <FField label="HSN Required">
              <FToggle value={regForm.hsn_required_flag}
                onChange={v => setRegForm(f => ({ ...f, hsn_required_flag: v }))} />
            </FField>
            <FField label={editingRegId ? "Replace Proof" : "Proof Document *"} span={2}>
                <input type="file" accept=".pdf,.jpg,.jpeg,.png"
                  onChange={e => { const f = e.target.files?.[0] ?? null; setRegProofFile(f); runFileCheck(f, "reg_typ_t", setRegFileCheck, true); }}
                  className="w-full text-xs text-slate-800 file:mr-3 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:text-xs file:font-semibold
                    file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer" />
                {regFileCheck === 'checking' && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                    <span className="h-3 w-3 border-b-2 border-indigo-500 rounded-full animate-spin inline-block" />
                    Checking for duplicates…
                  </p>
                )}
                {typeof regFileCheck === 'object' && regFileCheck !== null && !regFileCheck.ok && (
                  <p className="mt-1 text-xs text-red-600">{regFileCheck.err ?? "Duplicate file detected."}</p>
                )}
                {typeof regFileCheck === 'object' && regFileCheck !== null && regFileCheck.ok && (
                  <p className="mt-1 text-xs text-emerald-600">File is unique — good to go.</p>
                )}
            </FField>
            {editingRegId && (() => {
              const existing = registrations.find(r => r.reg_typ_id === editingRegId);
              const atts = existing?.attachments ?? [];
              if (atts.length === 0) return null;
              return (
                <FField label="Existing Proof" span={2}>
                  <div className="flex flex-wrap gap-1.5">
                    {atts.map(att => (
                      <a key={att.attachment_id}
                        href={`/api/files/download?view=1&key=${encodeURIComponent(att.attach_path)}&bucket=${encodeURIComponent(att.attach_bkt)}`}
                        target="_blank" rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 transition">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v12m0 0l-3-3m3 3l3-3M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
                        </svg>
                        View Document
                      </a>
                    ))}
                  </div>
                </FField>
              );
            })()}
          </div>
          {regSaveErr && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2 mt-3">{regSaveErr}</p>}
          <DialogFooter
            onClose={() => setRegDialog(false)}
            onConfirm={handleRegSave}
            saving={regSaving}
            label={editingRegId ? "Update Registration" : "Save Registration"}
            disabled={regFileCheck === 'checking' || (typeof regFileCheck === 'object' && regFileCheck !== null && !regFileCheck.ok)} />
        </Dialog>
      )}

      {noticeDialog && (        <Dialog onClose={() => setNoticeDialog(false)}>
          <DialogHeader title={editingNoticeId ? "Edit Notice" : "Add Notice"} />
          <div className="grid grid-cols-2 gap-3 mt-1">
            <FField label="Notice From" required>
              <SearchSelect value={noticeForm.notice_from_id} options={lovNoticeFrom}
                onChange={v => setNoticeForm(f => ({ ...f, notice_from_id: v }))}
                placeholder="Select notice from" />
            </FField>
            <FField label="Status" required>
              <SearchSelect value={noticeForm.status_id} options={lovStatus}
                onChange={v => setNoticeForm(f => ({ ...f, status_id: v }))}
                placeholder="Select status" />
            </FField>
            <FField label="Notice ID / Ref No" span={2}>
              <FInput value={noticeForm.notice_ref_no}
                onChange={v => setNoticeForm(f => ({ ...f, notice_ref_no: v }))}
                placeholder="Reference number or notice ID" />
            </FField>
            <FField label="Notice Date">
              <FInput type="date" value={noticeForm.notice_date}
                onChange={v => setNoticeForm(f => ({ ...f, notice_date: v }))} />
            </FField>
            <FField label="Next Hearing Date">
              <FInput type="date" value={noticeForm.next_hearing_date}
                onChange={v => setNoticeForm(f => ({ ...f, next_hearing_date: v }))} />
            </FField>
            <FField label="Description" required span={2}>
              <textarea
                value={noticeForm.description}
                onChange={e => setNoticeForm(f => ({ ...f, description: e.target.value }))}
                rows={3}
                placeholder="Notice description…"
                className="w-full px-3 py-2 text-xs text-slate-800 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 resize-none"
              />
            </FField>
            <FField label={editingNoticeId ? "Replace Document" : "Attach Document"} span={2}>
              <input type="file" accept=".pdf,.jpg,.jpeg,.png"
                onChange={e => { const f = e.target.files?.[0] ?? null; setNoticeFile(f); runFileCheck(f, "notice_t", setNoticeFileCheck, true); }}
                className="w-full text-xs text-slate-800 file:mr-3 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:text-xs file:font-semibold
                  file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer" />
              {noticeFileCheck === 'checking' && (
                <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                  <span className="h-3 w-3 border-b-2 border-indigo-500 rounded-full animate-spin inline-block" />
                  Checking for duplicates…
                </p>
              )}
              {typeof noticeFileCheck === 'object' && noticeFileCheck !== null && !noticeFileCheck.ok && (
                <p className="mt-1 text-xs text-red-600">{noticeFileCheck.err ?? "Duplicate file detected."}</p>
              )}
              {typeof noticeFileCheck === 'object' && noticeFileCheck !== null && noticeFileCheck.ok && (
                <p className="mt-1 text-xs text-emerald-600">File is unique — good to go.</p>
              )}
            </FField>
            {editingNoticeId && (() => {
              const existing = notices.find(n => n.notice_id === editingNoticeId);
              const atts = existing?.notice_attacment_t ?? [];
              if (atts.length === 0) return null;
              return (
                <FField label="Existing Documents" span={2}>
                  <div className="flex flex-wrap gap-1.5">
                    {atts.map(att => (
                      <a key={att.attachment_id}
                        href={`/api/files/download?view=1&key=${encodeURIComponent(att.attach_path)}&bucket=${encodeURIComponent(att.attach_bkt)}`}
                        target="_blank" rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 transition">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v12m0 0l-3-3m3 3l3-3M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
                        </svg>
                        {att.attach_path.split("/").pop() || "View Document"}
                      </a>
                    ))}
                  </div>
                </FField>
              );
            })()}
          </div>
          {noticeSaveErr && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2 mt-3">{noticeSaveErr}</p>}
          <DialogFooter
            onClose={() => setNoticeDialog(false)}
            onConfirm={handleNoticeSave}
            saving={noticeSaving}
            label={editingNoticeId ? "Update Notice" : "Save Notice"}
            disabled={noticeFileCheck === 'checking' || (typeof noticeFileCheck === 'object' && noticeFileCheck !== null && !noticeFileCheck.ok)} />
        </Dialog>
      )}

      {/* Ã¢â€¢ÂÃ¢â€¢Â Key Person Dialog Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â */}

      {/* Notice Attachment Viewer */}
      {noticeAttViewer && (
        <Dialog onClose={() => setNoticeAttViewer(null)}>
          <DialogHeader title="Notice Attachments" />
          <div className="p-4 space-y-2">
            {noticeAttViewer.atts.length === 0 ? (
              <p className="text-xs text-slate-500">No attachments found.</p>
            ) : (
              noticeAttViewer.atts.map(att => (
                <a
                  key={att.attachment_id}
                  href={`/api/files/download?view=1&key=${encodeURIComponent(att.attach_path)}&bucket=${encodeURIComponent(att.attach_bkt)}`}
                  target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-50 text-blue-700 text-xs font-medium hover:bg-blue-100 transition">
                  <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828L18 9.828M7 17H5a2 2 0 01-2-2V5a2 2 0 012-2h10a2 2 0 012 2v2" />
                  </svg>
                  {att.attach_path.split("/").pop() || "Document"}
                </a>
              ))
            )}
          </div>
          <div className="px-4 pb-4 flex justify-end">
            <button
              type="button"
              onClick={() => setNoticeAttViewer(null)}
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition">
              Close
            </button>
          </div>
        </Dialog>
      )}
      {kpDialog && (() => {
        // ── tabs used only for new-person full form and edit ─────────────────
        const tabs = [
          { key: "personal", label: "Personal Info" },
          { key: "pan",      label: "PAN" },
          ...(!isIndividual ? [{ key: "finance", label: "Finance" }] : []),
          { key: "address",  label: "Address" },
          { key: "contacts", label: "Contacts" },
        ] as { key: typeof kpDialogTab; label: string }[];

        // ── Lookup step (new KP, before deciding new/existing) ────────────────
        const isLookupStep = !editingKpId && !kpLookupDone;
        // ── Linked-existing step (new KP, existing master found/chosen) ───────
        const isLinkedStep = !editingKpId && kpLookupDone && !!kpMasterId && !kpForceFullForm;
        // ── Full-form step (new brand-new person, or editing existing) ────────
        const isFullForm   = editingKpId !== null || (kpLookupDone && !kpMasterId) || kpForceFullForm;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
            <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-3xl relative flex flex-col max-h-[92vh]">

              {/* Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 shrink-0">
                <div className="flex items-center gap-3">
                  <h2 className="text-sm font-bold text-slate-800">
                    {editingKpId ? "Edit Key Person" : "Add Key Person"}
                  </h2>
                  {isIndividual && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-600 font-semibold">Individual</span>
                  )}
                  {isLinkedStep && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-semibold">Existing Profile</span>
                  )}
                  {isFullForm && !editingKpId && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-600 font-semibold">New Person</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {/* Back button – show on step 2 for new KP */}
                  {!editingKpId && kpLookupDone && (
                    <button
                      onClick={() => { setKpLookupDone(false); setKpMasterId(null); setKpMasterLookup(null); }}
                      className="text-xs text-slate-500 hover:text-slate-700 flex items-center gap-1 px-3 py-1 rounded-lg hover:bg-slate-100 transition">
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                      </svg>
                      Back
                    </button>
                  )}
                  <button onClick={() => { setKpDialog(false); setKpMissingFields([]); setKpForceFullForm(false); }} className="text-slate-400 hover:text-slate-600 transition">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              </div>

              {/* Tabs – only for full form */}
              {isFullForm && (
                <div className="flex border-b border-slate-100 shrink-0 px-6">
                  {tabs.map(t => (
                    <button key={t.key} onClick={() => setKpDialogTab(t.key)}
                      className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition -mb-px
                        ${kpDialogTab === t.key
                          ? "border-indigo-600 text-indigo-700"
                          : "border-transparent text-slate-400 hover:text-slate-600"}`}>
                      {t.label}
                      {t.key === "pan" && kpPanVerified && (
                        <span className="ml-1.5 inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-emerald-500">
                          <svg className="w-2 h-2 text-white" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}

              {/* Body */}
              <div className="overflow-y-auto flex-1 px-6 py-5">

                {/* ══════════════════════════════════════════════════════════
                    STEP 1 — Lookup by PAN / Aadhaar (new KP only)
                    ══════════════════════════════════════════════════════════ */}
                {isLookupStep && (
                  <div className="space-y-5">
                    <p className="text-xs text-slate-500">
                      Enter the PAN or Aadhaar number to check if this person already exists in the system.
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      <FField label="PAN Number">
                        <FInput
                          value={kpForm.pan}
                          onChange={v => { setKpForm(f => ({ ...f, pan: v.toUpperCase() })); setKpMasterLookup(null); setKpLookupSearched(false); setKpLookupErr(null); setKpAlreadyLinked(false); }}
                          onBlur={e => { if (e?.relatedTarget instanceof HTMLButtonElement) return; if (kpForm.pan.trim() || kpForm.aadhar.trim()) lookupKpMaster(kpForm.pan, kpForm.aadhar); }}
                          placeholder="ABCDE1234F" />
                      </FField>
                      <FField label="Aadhaar No">
                        <FInput
                          value={kpForm.aadhar}
                          onChange={v => { setKpForm(f => ({ ...f, aadhar: v })); setKpMasterLookup(null); setKpLookupSearched(false); setKpLookupErr(null); setKpAlreadyLinked(false); }}
                          onBlur={e => { if (e?.relatedTarget instanceof HTMLButtonElement) return; if (kpForm.pan.trim() || kpForm.aadhar.trim()) lookupKpMaster(kpForm.pan, kpForm.aadhar); }}
                          placeholder="12-digit Aadhaar" />
                      </FField>
                    </div>

                    {/* Search button */}
                    <button
                      onClick={() => lookupKpMaster(kpForm.pan, kpForm.aadhar)}
                      disabled={kpMasterLookupLoading || (!kpForm.pan.trim() && !kpForm.aadhar.trim())}
                      className="flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50 transition">
                      {kpMasterLookupLoading
                        ? <><span className="h-3.5 w-3.5 border-b-2 border-white rounded-full animate-spin" />Searching…</>
                        : <><svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11A6 6 0 115 11a6 6 0 0112 0z" />
                          </svg>Search</>}
                    </button>

                    {/* Result: existing person found */}
                    {!kpMasterLookupLoading && kpMasterLookup && (
                      <div className={`rounded-xl border p-4 space-y-3 ${
                        kpAlreadyLinked
                          ? "border-red-200 bg-red-50"
                          : "border-amber-200 bg-amber-50"
                      }`}>
                        <div className="flex items-start gap-3">
                          <svg className={`w-4 h-4 mt-0.5 shrink-0 ${ kpAlreadyLinked ? "text-red-600" : "text-amber-600" }`} fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M12 2a10 10 0 100 20A10 10 0 0012 2z" />
                          </svg>
                          <div className="flex-1 min-w-0">
                            <p className={`text-xs font-semibold ${ kpAlreadyLinked ? "text-red-800" : "text-amber-800" }`}>
                              {kpAlreadyLinked
                                ? "This person is already added as a key person for this client"
                                : "Person already exists in the system"}
                            </p>
                            <div className={`mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs ${ kpAlreadyLinked ? "text-red-700" : "text-amber-700" }`}>
                              <span><span className="font-medium">Name:</span> {kpMasterLookup.name}</span>
                              {kpMasterLookup.pan && <span><span className="font-medium">PAN:</span> {kpMasterLookup.pan}</span>}
                              {kpMasterLookup.aadhar && <span><span className="font-medium">Aadhaar:</span> {kpMasterLookup.aadhar}</span>}
                              {kpMasterLookup.dob && <span><span className="font-medium">DOB:</span> {fmt(kpMasterLookup.dob)}</span>}
                            </div>
                            {kpAlreadyLinked && (
                              <p className="mt-2 text-xs text-red-600 font-medium">
                                Cannot add a duplicate. Use Edit to update existing details.
                              </p>
                            )}
                          </div>
                        </div>
                        {!kpAlreadyLinked && (
                          <div className="flex gap-2">
                            <button
                              onClick={() => prefillFromMaster(kpMasterLookup)}
                              className="flex-1 px-3 py-2 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 transition">
                              Link this person to client
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Lookup error */}
                    {!kpMasterLookupLoading && kpLookupErr && (
                      <p className="text-xs text-red-600 flex items-center gap-1.5">
                        <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                        </svg>
                        {kpLookupErr}
                      </p>
                    )}

                    {/* Result: not found — only show after an actual search was performed */}
                    {!kpMasterLookupLoading && !kpLookupErr && kpLookupSearched && kpMasterLookup === null && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 flex items-center justify-between gap-3">
                        <p className="text-xs text-slate-500">No existing record found — proceed to fill in details.</p>
                        <button
                          onClick={() => {
                            if (kpForm.pan.trim())    setKpPanFromSearch(true);
                            if (kpForm.aadhar.trim()) setKpAadharFromSearch(true);
                            setKpLookupDone(true);
                          }}
                          className="shrink-0 px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition">
                          Fill Details →
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* ══════════════════════════════════════════════════════════
                    STEP 2A — Linked existing master: client-specific fields only
                    ══════════════════════════════════════════════════════════ */}
                {isLinkedStep && (
                  <div className="space-y-5">
                    {/* Edit warning */}
                    <div className="flex items-start gap-3 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3">
                      <svg className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                      <div>
                        <p className="text-xs font-semibold text-emerald-800">Linked to existing profile #{kpMasterId}</p>
                        <p className="text-xs text-emerald-700 mt-0.5">Personal details will be shared from the existing record.</p>
                      </div>
                    </div>

                    {/* Read-only person summary */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                      <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wide mb-2">Personal Details (read-only)</p>
                      <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs">
                        <span><span className="text-slate-400">Name:</span> <span className="font-medium text-slate-800">{kpForm.name || "–"}</span></span>
                        <span><span className="text-slate-400">PAN:</span> <span className="font-medium text-slate-800">{kpForm.pan || "–"}</span></span>
                        <span><span className="text-slate-400">Aadhaar:</span> <span className="font-medium text-slate-800">{kpForm.aadhar || "–"}</span></span>
                        <span><span className="text-slate-400">DOB:</span> <span className="font-medium text-slate-800">{kpForm.dob ? fmt(kpForm.dob) : "–"}</span></span>
                        <span><span className="text-slate-400">Mobile:</span> <span className="font-medium text-slate-800">{kpForm.ct_no || "–"}</span></span>
                        <span><span className="text-slate-400">Email:</span> <span className="font-medium text-slate-800">{kpForm.ct_email || "–"}</span></span>
                      </div>
                    </div>

                    {/* Client-specific fields */}
                    <div className="space-y-3">
                      <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wide">Client-Specific Details</p>
                      <div className="grid grid-cols-2 gap-3">
                        <FField label="Designation" span={2}>
                          <SearchSelect value={kpForm.desiganation} options={lovKpDesig}
                            onChange={v => setKpForm(f => ({ ...f, desiganation: v }))}
                            placeholder="Select designation"
                            readOnly={isIndividual} />
                        </FField>
                        {!isIndividual && (
                          <>
                            <FField label="Sharing Ratio (%)">
                              <FInput value={kpForm.sharing_ratio} type="number"
                                onChange={v => setKpForm(f => ({ ...f, sharing_ratio: v }))}
                                placeholder="e.g. 25" />
                            </FField>
                            <FField label="Capital Contribution">
                              <FInput value={kpForm.capital_contribution} type="number"
                                onChange={v => setKpForm(f => ({ ...f, capital_contribution: v }))}
                                placeholder="Amount" />
                            </FField>
                          </>
                        )}
                        <FField label="Bank Authorization" span={2}>
                          <div className="flex items-center gap-3 mt-1">
                            <FToggle value={kpForm.bank_authorization}
                              onChange={v => setKpForm(f => ({ ...f, bank_authorization: v }))} />
                            <span className="text-xs text-slate-700">
                              {kpForm.bank_authorization ? "Authorised for bank dealings" : "Not authorised"}
                            </span>
                          </div>
                        </FField>
                      </div>
                    </div>

                    {/* Contact section */}
                    <div className="space-y-3">
                      <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wide">Add to Contacts</p>
                      <div className={`flex items-start gap-3 p-4 rounded-xl border-2 transition ${kpAddAsContact ? "border-indigo-300 bg-indigo-50" : "border-slate-200 bg-white"}`}>
                        <input type="checkbox" id="kpAddAsContactLinked" checked={kpAddAsContact}
                          onChange={e => setKpAddAsContact(e.target.checked)}
                          className="mt-0.5 w-4 h-4 accent-indigo-600 shrink-0 cursor-pointer" />
                        <label htmlFor="kpAddAsContactLinked" className="cursor-pointer flex-1">
                          <p className="text-sm font-semibold text-slate-800">Add as client contact</p>
                          <p className="text-xs text-slate-500 mt-0.5">Mobile and email will be saved to the client's Contacts list.</p>
                        </label>
                      </div>
                      {kpAddAsContact && (
                        <div className="grid grid-cols-2 gap-3">
                          <FField label="Contact Type" span={2}>
                            <SearchSelect value={kpContactTypeId} options={lovCtTypes}
                              placeholder="Select type" onChange={v => setKpContactTypeId(v)} />
                          </FField>
                          <FField label="Is Primary Contact">
                            <div className="flex items-center gap-2 mt-1">
                              <FToggle value={kpContactIsPrimary} onChange={v => setKpContactIsPrimary(v)} />
                              <span className="text-xs text-slate-600">{kpContactIsPrimary ? "Primary" : "Not primary"}</span>
                            </div>
                          </FField>
                          <FField label="Is Active">
                            <div className="flex items-center gap-2 mt-1">
                              <FToggle value={kpContactIsActive} onChange={v => setKpContactIsActive(v)} />
                              <span className="text-xs text-slate-600">{kpContactIsActive ? "Active" : "Inactive"}</span>
                            </div>
                          </FField>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* ══════════════════════════════════════════════════════════
                    STEP 2B / EDIT — Full tabbed form
                    ══════════════════════════════════════════════════════════ */}
                {isFullForm && (
                  <>
                    {/* Edit warning for shared master */}
                    {editingKpId && (
                      <div className="mb-4 flex items-start gap-3 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3">
                        <svg className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                        </svg>
                        <p className="text-xs text-amber-800">
                          <span className="font-semibold">Shared profile.</span> Changes to personal details will apply to all clients linked to this person.
                        </p>
                      </div>
                    )}

                    {/* Missing fields banner — shows after "Fill In Now" is clicked */}
                    {kpMissingFields.length > 0 && (() => {
                      const _tabFields: Record<string, string[]> = {
                        personal: ["Full Name", "Father's Name", "Date of Birth", "Gender", "Designation", "Aadhaar No"],
                        pan:      ["PAN Number"],
                        finance:  ["Sharing Ratio", "Capital Contribution"],
                        address:  ["Pincode", "State", "District", "Taluk / City", "Area / Locality", "Door No / Flat No", "Street"],
                        contacts: [],
                      };
                      const tabMissing = kpMissingFields.filter(f => (_tabFields[kpDialogTab] ?? []).includes(f));
                      if (tabMissing.length === 0) return null;
                      return (
                        <div className="mb-4 flex items-start gap-3 rounded-xl bg-red-50 border border-red-200 px-4 py-3">
                          <svg className="w-4 h-4 text-red-500 mt-0.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                          </svg>
                          <div>
                            <p className="text-xs font-semibold text-red-700 mb-1">Please fill in the following required fields:</p>
                            <p className="text-xs text-red-600">{tabMissing.join(", ")}</p>
                          </div>
                        </div>
                      );
                    })()}

                    {/* ── PERSONAL INFO ── */}
                    {kpDialogTab === "personal" && (
                      <div className="flex gap-5">
                        {/* Left: fields */}
                        <div className="flex-1 grid grid-cols-2 gap-3">
                          <FField label="Full Name" required span={2}>
                            <FInput value={kpForm.name}
                              onChange={v => setKpForm(f => ({ ...f, name: v }))}
                              placeholder="Legal name" />
                          </FField>
                          <FField label="Father's Name" required span={2}>
                            <FInput value={kpForm.father_name}
                              onChange={v => setKpForm(f => ({ ...f, father_name: v }))}
                              placeholder="Father's name" />
                          </FField>
                          <FField label="Date of Birth" required>
                            <FInput value={kpForm.dob} type="date"
                              onChange={v => { setKpForm(f => ({ ...f, dob: v })); setKpDobAgeWarn(null); }}
                              onBlur={() => {
                                if (!kpForm.dob) return;
                                const dob   = new Date(kpForm.dob);
                                const today = new Date();
                                let age     = today.getFullYear() - dob.getFullYear();
                                const mDiff = today.getMonth() - dob.getMonth();
                                if (mDiff < 0 || (mDiff === 0 && today.getDate() < dob.getDate())) age--;
                                setKpDobAgeWarn(age < 18 ? age : null);
                              }} />
                            {kpDobAgeWarn !== null && (
                              <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-600 font-medium">
                                <svg className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                                </svg>
                                Age {kpDobAgeWarn} — under 18. You can still save with a warning.
                              </p>
                            )}
                          </FField>
                          <FField label="Gender" required>
                            <SearchSelect value={kpForm.gender}
                              options={[{ label: "Male", value: "Male" }, { label: "Female", value: "Female" }, { label: "Other", value: "Other" }]}
                              onChange={v => setKpForm(f => ({ ...f, gender: v }))}
                              placeholder="Select gender" />
                          </FField>
                          <FField label="Designation" required={!isIndividual} span={2}>
                            <SearchSelect value={kpForm.desiganation} options={lovKpDesig}
                              onChange={v => setKpForm(f => ({ ...f, desiganation: v }))}
                              placeholder="Select designation"
                              readOnly={isIndividual} />
                          </FField>

                          {/* Aadhaar row */}
                          <div className="col-span-2">
                            <div className="mb-2">
                              <p className="text-xs font-medium text-slate-500 mb-1">Aadhaar No{!kpAadharFromSearch && <span className="text-red-500 ml-0.5">*</span>}</p>
                              {kpAadharFromSearch ? (
                                <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-100 border border-slate-200">
                                  <svg className="w-3.5 h-3.5 text-slate-400 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 9h3.75M15 12h3.75M15 15h3.75M4.5 19.5h15a2.25 2.25 0 002.25-2.25V6.75A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25v10.5A2.25 2.25 0 004.5 19.5z" />
                                  </svg>
                                  <span className="text-sm font-mono font-semibold text-slate-700 tracking-wider">{kpForm.aadhar}</span>
                                  <span className="ml-auto text-[10px] text-slate-400">entered in search</span>
                                </div>
                              ) : (
                                <div className="space-y-1">
                                  <div className="relative">
                                    <FInput
                                      value={kpForm.aadhar}
                                      onChange={v => { setKpForm(f => ({ ...f, aadhar: v.replace(/\D/g, "").slice(0, 12) })); setKpFormDupWarning(null); }}
                                      onBlur={() => { if (kpForm.aadhar.trim()) checkKpDupInForm("", kpForm.aadhar); }}
                                      placeholder="12-digit Aadhaar" />
                                    {kpFormDupLoading && (
                                      <span className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
                                    )}
                                  </div>
                                  {kpFormDupWarning && (
                                    <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-start gap-1.5">
                                      <svg className="w-3 h-3 shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                                      </svg>
                                      {kpFormDupWarning}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                            <div className="mt-2">
                              <KpFileInput label="Upload Aadhaar" hint="Scanned copy of Aadhaar"
                                file={kpAadhaarDocFile} checkState={kpAadhaarCheck}
                                onChange={f => { setKpAadhaarDocFile(f); runFileCheck(f, "kp_master_t", setKpAadhaarCheck, true); }} />
                            </div>
                            {(() => {
                              const att = kpExistingAttachments.find(a => kpAttType(a) === "Aadhar");
                              if (!att) return null;
                              const dlUrl = `/api/files/download?view=1&key=${encodeURIComponent(att.attach_path)}&bucket=${encodeURIComponent(att.attach_bkt)}`;
                              return (
                                <div className="mt-1 flex items-center gap-1.5 text-xs text-emerald-700">
                                  <svg className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                  </svg>
                                  Aadhaar copy uploaded.
                                  <a href={dlUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-indigo-600 hover:underline">View ↗</a>
                                </div>
                              );
                            })()}
                          </div>
                        </div>

                        {/* Right: Photo */}
                        <div className="w-40 shrink-0 flex flex-col items-center gap-3">
                          <p className="text-xs font-semibold text-slate-600 w-full">Photo</p>
                          <div className="w-32 h-32 rounded-2xl overflow-hidden border-2 border-slate-200 bg-slate-100 flex items-center justify-center">
                            {kpPhotoPreview ? (
                              <img src={kpPhotoPreview} alt="Preview" className="w-full h-full object-cover" />
                            ) : (
                              <svg className="w-12 h-12 text-slate-300" fill="none" stroke="currentColor" strokeWidth="1.2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
                              </svg>
                            )}
                          </div>
                          <label className="cursor-pointer w-full text-center px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition border border-indigo-200">
                            {kpPhotoFile ? "Change" : "Upload"}
                            <input type="file" accept="image/*" className="hidden"
                              onChange={e => {
                                const fl = e.target.files?.[0] ?? null;
                                setKpPhotoFile(fl);
                                setKpPhotoPreview(fl ? URL.createObjectURL(fl) : "");
                                runFileCheck(fl, "kp_master_t", setKpPhotoCheck, true);
                              }} />
                          </label>
                          {kpPhotoFile && (
                            <button onClick={() => { setKpPhotoFile(null); setKpPhotoPreview(""); setKpPhotoCheck(null); }}
                              className="text-xs text-red-500 hover:text-red-700">Remove</button>
                          )}
                          {typeof kpPhotoCheck === 'object' && kpPhotoCheck !== null && !kpPhotoCheck.ok && (
                            <p className="text-[10px] text-red-500 text-center">⚠ {kpPhotoCheck.err ?? "Duplicate file detected"}</p>
                          )}
                          <p className="text-[10px] text-slate-400 text-center">JPG/PNG · max 5 MB</p>
                        </div>
                      </div>
                    )}

                    {/* ── PAN ── */}
                    {kpDialogTab === "pan" && (
                      <div className="space-y-4">
                        {/* PAN number + upload */}
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <p className="text-xs font-medium text-slate-500 mb-1">PAN Number</p>
                            {kpPanFromSearch ? (
                              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-100 border border-slate-200">
                                <svg className="w-3.5 h-3.5 text-slate-400 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 9h3.75M15 12h3.75M15 15h3.75M4.5 19.5h15a2.25 2.25 0 002.25-2.25V6.75A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25v10.5A2.25 2.25 0 004.5 19.5z" />
                                </svg>
                                <span className="text-sm font-mono font-semibold text-slate-700 tracking-wider">{kpForm.pan}</span>
                                <span className="ml-auto text-[10px] text-slate-400">entered in search</span>
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <div className="relative">
                                  <FInput
                                    value={kpForm.pan}
                                    onChange={v => { setKpForm(f => ({ ...f, pan: v.toUpperCase() })); setKpPanVerified(false); setKpPanApiName(""); setKpFormDupWarning(null); }}
                                    onBlur={() => { if (kpForm.pan.trim()) checkKpDupInForm(kpForm.pan, ""); }}
                                    placeholder="ABCDE1234F" />
                                  {kpFormDupLoading && (
                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
                                  )}
                                </div>
                                {kpFormDupWarning && (
                                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-start gap-1.5">
                                    <svg className="w-3 h-3 shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                                    </svg>
                                    {kpFormDupWarning}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                          <div className="flex flex-col justify-end gap-1">
                            <KpFileInput label="Upload PAN copy" hint="Scanned PAN card"
                              file={kpPanDocFile} checkState={kpPanCheck}
                              onChange={f => { setKpPanDocFile(f); runFileCheck(f, "kp_master_t", setKpPanCheck, true); }} />
                            {(() => {
                              const att = kpExistingAttachments.find(a => kpAttType(a) === "PAN");
                              if (!att) return null;
                              const dlUrl = `/api/files/download?view=1&key=${encodeURIComponent(att.attach_path)}&bucket=${encodeURIComponent(att.attach_bkt)}`;
                              return (
                                <div className="flex items-center gap-1.5 text-xs text-emerald-700">
                                  <svg className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                  </svg>
                                  PAN copy uploaded.
                                  <a href={dlUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-indigo-600 hover:underline">View ↗</a>
                                </div>
                              );
                            })()}
                          </div>
                        </div>

                        {/* OTP verify */}
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                          <p className="text-xs font-bold text-slate-600 uppercase tracking-wide">Verify via IT Portal OTP</p>
                          <div className="grid grid-cols-2 gap-3 items-end">
                            <FField label="Mobile No for OTP">
                              <FInput value={kpOtpMobile}
                                onChange={v => setKpOtpMobile(v.replace(/\D/g, "").slice(0, 10))}
                                placeholder="10-digit mobile" />
                            </FField>
                            <button
                              onClick={handleSendOtp}
                              disabled={kpOtpSending || !kpForm.pan.trim() || !kpOtpMobile.trim() || kpPanVerified}
                              className="flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 transition mb-0.5">
                              {kpOtpSending
                                ? <><span className="h-3.5 w-3.5 border-b-2 border-white rounded-full animate-spin" />Sending…</>
                                : "Send OTP"}
                            </button>
                          </div>
                          {kpOtpReqId && !kpPanVerified && (
                            <FField label="Enter OTP (6 digits)">
                              <div className="flex gap-2 items-center">
                                <FInput value={kpOtpCode} onChange={handleKpOtpChange} placeholder="6-digit OTP" />
                                {kpOtpValidating && <span className="h-4 w-4 border-b-2 border-indigo-600 rounded-full animate-spin shrink-0" />}
                              </div>
                            </FField>
                          )}
                          {kpPanVerifyErr && (
                            <p className="text-xs text-red-600 flex items-center gap-1">
                              <svg className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                              </svg>
                              {kpPanVerifyErr}
                            </p>
                          )}
                        </div>

                        {/* PAN Name display */}
                        <div className={`rounded-xl border p-4 transition ${kpPanVerified ? "border-emerald-200 bg-emerald-50" : "border-slate-200 bg-white"}`}>
                          <p className="text-xs font-semibold text-slate-600 mb-2">Name as per PAN</p>
                          {kpPanVerified ? (() => {
                            const matched = nameMatchesMask(kpForm.name, kpPanApiName);
                            return (
                              <div className="space-y-2">
                                <div className="flex items-start justify-between gap-3">
                                  <div>
                                    <p className="text-[10px] text-slate-500 mb-0.5">Name as per PAN (masked)</p>
                                    <p className="text-sm font-bold text-emerald-800 tracking-wide">{kpPanApiName}</p>
                                    <p className="text-[10px] text-emerald-600 mt-0.5 flex items-center gap-1">
                                      <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                      </svg>
                                      Verified via IT Portal
                                    </p>
                                  </div>
                                  {matched
                                    ? <span className="text-[10px] px-2 py-1 rounded-full bg-emerald-100 text-emerald-700 font-bold shrink-0">MATCHED</span>
                                    : <span className="text-[10px] px-2 py-1 rounded-full bg-amber-100 text-amber-700 font-bold shrink-0">MISMATCH</span>}
                                </div>
                                <div className="border-t border-slate-100 pt-2">
                                  <p className="text-[10px] text-slate-500 mb-0.5">Name in Basic Info</p>
                                  <p className={`text-xs font-semibold ${matched ? "text-emerald-700" : "text-amber-700"}`}>
                                    {kpForm.name || <span className="italic text-slate-400">–</span>}
                                  </p>
                                </div>
                              </div>
                            );
                          })() : (
                            <p className="text-xs text-slate-400 italic">Name will appear here after OTP verification</p>
                          )}
                        </div>

                        <FField label="PAN Name (manual / override)">
                          <FInput value={kpForm.pan_name}
                            onChange={v => setKpForm(f => ({ ...f, pan_name: v }))}
                            placeholder="Synced from IT Portal or enter manually"
                            readOnly={kpPanVerified} />
                        </FField>
                      </div>
                    )}

                    {/* ── FINANCE (hidden for Individual) ── */}
                    {kpDialogTab === "finance" && !isIndividual && (
                      <div className="grid grid-cols-2 gap-3">
                        <FField label="Sharing Ratio (%)" required>
                          <FInput value={kpForm.sharing_ratio} type="number"
                            onChange={v => setKpForm(f => ({ ...f, sharing_ratio: v }))}
                            placeholder="e.g. 25" />
                        </FField>
                        <FField label="Capital Contribution" required>
                          <FInput value={kpForm.capital_contribution} type="number"
                            onChange={v => setKpForm(f => ({ ...f, capital_contribution: v }))}
                            placeholder="Amount" />
                        </FField>
                        <FField label="Bank Authorization" span={2}>
                          <div className="flex items-center gap-3 mt-1">
                            <FToggle value={kpForm.bank_authorization}
                              onChange={v => setKpForm(f => ({ ...f, bank_authorization: v }))} />
                            <span className="text-xs text-slate-700">
                              {kpForm.bank_authorization ? "Authorised for bank dealings" : "Not authorised"}
                            </span>
                          </div>
                        </FField>
                      </div>
                    )}

                    {/* ── ADDRESS ── */}
                    {kpDialogTab === "address" && (
                      <div className="space-y-4">
                        <div className="flex items-center gap-2">
                          <input id="kpSameAdrs" type="checkbox" checked={kpSameAdrs}
                            onChange={e => setKpSameAdrs(e.target.checked)}
                            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
                          <label htmlFor="kpSameAdrs" className="text-xs font-medium text-slate-700 cursor-pointer select-none">
                            Address as per Aadhaar
                          </label>
                        </div>
                        <div className="grid grid-cols-2 gap-3 items-end">
                          <FField label="Pincode" required>
                            <div className="flex gap-2">
                              <FInput value={kpForm.pincode}
                                onChange={v => {
                                  const p = v.replace(/\D/g, "").slice(0, 6);
                                  setKpForm(f => ({ ...f, pincode: p }));
                                  lookupPincode(p);
                                }}
                                placeholder="6-digit pincode" />
                              {kpPincodeLoading && <span className="h-4 w-4 border-b-2 border-indigo-600 rounded-full animate-spin self-center shrink-0" />}
                            </div>
                          </FField>
                          <FField label="State" required>
                            {kpPincodeResults.length > 0 ? (
                              <SearchSelect value={kpForm.state}
                                options={[...new Set(kpPincodeResults.map(r => r.state))].map(s => ({ label: s, value: s }))}
                                onChange={v => setKpForm(f => ({ ...f, state: v }))}
                                placeholder="Select state" />
                            ) : (
                              <FInput value={kpForm.state} onChange={v => setKpForm(f => ({ ...f, state: v }))} placeholder="State" />
                            )}
                          </FField>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <FField label="District" required>
                            {kpPincodeResults.length > 0 ? (
                              <SearchSelect value={kpForm.district}
                                options={[...new Set(kpPincodeResults.map(r => r.district))].map(d => ({ label: d, value: d }))}
                                onChange={v => setKpForm(f => ({ ...f, district: v }))}
                                placeholder="Select district" />
                            ) : (
                              <FInput value={kpForm.district} onChange={v => setKpForm(f => ({ ...f, district: v }))} placeholder="District" />
                            )}
                          </FField>
                          <FField label="Taluk / City" required>
                            {kpPincodeResults.length > 0 ? (
                              <SearchSelect value={kpForm.taluk_city}
                                options={[...new Set(kpPincodeResults.map(r => r.taluk))].filter(Boolean).map(t => ({ label: t, value: t }))}
                                onChange={v => setKpForm(f => ({ ...f, taluk_city: v }))}
                                placeholder="Select taluk" />
                            ) : (
                              <FInput value={kpForm.taluk_city} onChange={v => setKpForm(f => ({ ...f, taluk_city: v }))} placeholder="Taluk or city" />
                            )}
                          </FField>
                          <FField label="Area / Locality" required>
                            {kpPincodeResults.length > 0 ? (
                              <SearchSelect value={kpForm.area_locality}
                                options={[...new Set(kpPincodeResults.map(r => r.village_locality))].filter(Boolean).map(a => ({ label: a, value: a }))}
                                onChange={v => setKpForm(f => ({ ...f, area_locality: v }))}
                                placeholder="Select area" />
                            ) : (
                              <FInput value={kpForm.area_locality} onChange={v => setKpForm(f => ({ ...f, area_locality: v }))} placeholder="Area or locality" />
                            )}
                          </FField>
                          <FField label="Door No / Flat No" required>
                            <FInput value={kpForm.door_no} onChange={v => setKpForm(f => ({ ...f, door_no: v }))} placeholder="Door / Flat no." />
                          </FField>
                          <FField label="Street" required>
                            <FInput value={kpForm.street} onChange={v => setKpForm(f => ({ ...f, street: v }))} placeholder="Street name" />
                          </FField>
                          <FField label="Address Line 1">
                            <FInput value={kpForm.address_line_1} onChange={v => setKpForm(f => ({ ...f, address_line_1: v }))} placeholder="Address line 1" />
                          </FField>
                          <FField label="Address Line 2">
                            <FInput value={kpForm.address_line_2} onChange={v => setKpForm(f => ({ ...f, address_line_2: v }))} placeholder="Address line 2 (optional)" />
                          </FField>
                        </div>
                        <div>
                          <KpFileInput label="Address Proof" hint="Utility bill, bank statement, rental agreement, etc."
                            file={kpAddrProofFile} checkState={kpAddrCheck}
                            onChange={f => { setKpAddrProofFile(f); runFileCheck(f, "kp_master_t", setKpAddrCheck); }} />
                          {(() => {
                            const att = kpExistingAttachments.find(a => kpAttType(a) === "AddressProof");
                            if (!att) return null;
                            const dlUrl = `/api/files/download?view=1&key=${encodeURIComponent(att.attach_path)}&bucket=${encodeURIComponent(att.attach_bkt)}`;
                            return (
                              <div className="mt-1 flex items-center gap-1.5 text-xs text-emerald-700">
                                <svg className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                </svg>
                                Address proof uploaded.
                                <a href={dlUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-indigo-600 hover:underline">View ↗</a>
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                    )}

                    {/* ── CONTACTS ── */}
                    {kpDialogTab === "contacts" && (
                      <div className="space-y-5">
                        <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center shrink-0">
                            <svg className="w-4 h-4 text-indigo-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                            </svg>
                          </div>
                          <div>
                            <p className="text-[10px] text-slate-400 font-medium">Name (from Basic Info)</p>
                            <p className="text-sm font-semibold text-slate-800">{kpForm.name || "–"}</p>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <FField label="Mobile / CT No">
                            <FInput value={kpForm.ct_no} onChange={v => setKpForm(f => ({ ...f, ct_no: v.replace(/\D/g, "").slice(0, 10) }))} placeholder="10-digit mobile" />
                            {(() => { const v = kpForm.ct_no.trim(); const invalid = v !== "" && !/^[6-9]\d{9}$/.test(v); return v !== "" && (<p className={`text-[10px] mt-0.5 ${invalid ? "text-red-500" : "text-green-600"}`}>{invalid ? "⚠ 10 digits starting with 6–9" : "✓ Valid mobile"}</p>); })()}
                          </FField>
                          <FField label="Email">
                            <FInput value={kpForm.ct_email} type="email" onChange={v => setKpForm(f => ({ ...f, ct_email: v }))} placeholder="Email address" />
                            {(() => { const v = kpForm.ct_email.trim(); const invalid = v !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); return v !== "" && (<p className={`text-[10px] mt-0.5 ${invalid ? "text-red-500" : "text-green-600"}`}>{invalid ? "⚠ Invalid email format (e.g. name@example.com)" : "✓ Valid email"}</p>); })()}
                          </FField>
                        </div>
                        <div className={`flex items-start gap-3 p-4 rounded-xl border-2 transition ${kpAddAsContact ? "border-indigo-300 bg-indigo-50" : "border-slate-200 bg-white"}`}>
                          <input type="checkbox" id="kpAddAsContact" checked={kpAddAsContact}
                            onChange={e => setKpAddAsContact(e.target.checked)}
                            className="mt-0.5 w-4 h-4 accent-indigo-600 shrink-0 cursor-pointer" />
                          <label htmlFor="kpAddAsContact" className="cursor-pointer flex-1">
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-semibold text-slate-800">
                                {kpExistingContactId ? "Sync to client contact" : "Add as client contact"}
                              </p>
                              {kpExistingContactId && (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold">ALREADY LINKED</span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {kpExistingContactId
                                ? "A contact linked to this key person already exists. Saving will update it with the current details."
                                : "The name, mobile and email above will be saved to the client\u2019s Contacts list when you save."}
                            </p>
                          </label>
                        </div>
                        {kpAddAsContact && (
                          <div className="grid grid-cols-2 gap-4 pt-1">
                            <FField label="Contact Type" span={2}>
                              <SearchSelect value={kpContactTypeId} options={lovCtTypes}
                                placeholder="Select type" onChange={v => setKpContactTypeId(v)} />
                            </FField>
                            <FField label="Is Primary Contact">
                              <div className="flex items-center gap-2 mt-1">
                                <FToggle value={kpContactIsPrimary} onChange={v => setKpContactIsPrimary(v)} />
                                <span className="text-xs text-slate-600">{kpContactIsPrimary ? "Primary" : "Not primary"}</span>
                              </div>
                            </FField>
                            <FField label="Is Active">
                              <div className="flex items-center gap-2 mt-1">
                                <FToggle value={kpContactIsActive} onChange={v => setKpContactIsActive(v)} />
                                <span className="text-xs text-slate-600">{kpContactIsActive ? "Active" : "Inactive"}</span>
                              </div>
                            </FField>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}

              </div>

              {/* Footer */}
              <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0">
                <div className="flex-1 min-w-0">
                  {kpUploadMsg && (
                    <p className="text-xs text-indigo-600 flex items-center gap-1.5 truncate">
                      <span className="h-3 w-3 border-b-2 border-indigo-600 rounded-full animate-spin shrink-0" />
                      {kpUploadMsg}
                    </p>
                  )}
                  {kpSaveErr && <p className="text-xs text-red-600 truncate">{kpSaveErr}</p>}
                  {isFullForm && !kpPanVerified && kpForm.pan && (
                    <p className="text-[10px] text-amber-600 flex items-center gap-1">
                      <svg className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                      </svg>
                      PAN not yet verified – go to PAN tab to verify
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button onClick={() => { setKpDialog(false); setKpMissingFields([]); setKpForceFullForm(false); }}
                    className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-200 text-slate-600 hover:bg-slate-50 transition">
                    Cancel
                  </button>
                  {/* Save button – hidden on lookup step */}
                  {!isLookupStep && (
                    <button
                      onClick={handleKpSave}
                      disabled={kpSaving ||
                        (isFullForm && !kpPanVerified && !!kpForm.pan && !editingKpId) ||
                        [kpPhotoCheck, kpPanCheck, kpAadhaarCheck, kpAddrCheck].some(s => s === 'checking' || (typeof s === 'object' && s !== null && !s.ok))}
                      title={isFullForm && !kpPanVerified && !!kpForm.pan && !editingKpId ? "Verify PAN before saving" : undefined}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-indigo-700 text-white hover:bg-indigo-800 disabled:opacity-50 disabled:cursor-not-allowed transition">
                      {kpSaving
                        ? <><span className="h-3.5 w-3.5 border-b-2 border-white rounded-full animate-spin" />Saving…</>
                        : (editingKpId ? "Update Key Person" : "Save Key Person")}
                    </button>
                  )}
                </div>
              </div>

            </div>
          </div>
        );
      })()}

      {/* ══ Missing Fields Dialog (edit mode) ══════════════════════════════ */}
      {kpMissingFieldsDialog && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-amber-200 w-full max-w-sm">
            <div className="px-6 py-4 border-b border-amber-100 flex items-center gap-3">
              <svg className="w-5 h-5 text-amber-500 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              </svg>
              <h3 className="text-sm font-bold text-amber-800">Mandatory Fields Incomplete</h3>
            </div>
            <div className="px-6 py-5 space-y-3">
              <p className="text-xs text-slate-700">
                The following mandatory fields are missing for{" "}
                <strong>{kpForm.name || "this key person"}</strong>:
              </p>
              <ul className="space-y-1">
                {kpMissingFields.map(f => (
                  <li key={f} className="flex items-center gap-2 text-xs text-red-700 font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-red-400 shrink-0" />
                    {f}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-slate-500 pt-1">
                You can fill them in now, or save the existing data and complete them later.
              </p>
            </div>
            <div className="px-6 pb-5 flex gap-2 justify-end">
              <button
                onClick={() => {
                  setKpMissingFieldsDialog(false);
                  setKpForceFullForm(true);
                }}
                className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-200 text-slate-600 hover:bg-slate-50 transition">
                Fill In Now
              </button>
              <button
                onClick={async () => { setKpMissingFieldsDialog(false); setKpMissingFields([]); setKpSaveErr(null); await doKpSave(); }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-amber-600 text-white hover:bg-amber-700 transition">
                Save Anyway
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══ GST Filing Service Prompt ════════════════════════════════════════ */}
      {gstServicePromptDialog && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-indigo-200 w-full max-w-sm">
            <div className="px-6 py-4 border-b border-indigo-100 flex items-center gap-3">
              <svg className="w-5 h-5 text-indigo-500 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <h3 className="text-sm font-bold text-indigo-800">GST Registration Saved</h3>
            </div>
            <div className="px-6 py-5 space-y-2">
              <p className="text-xs text-slate-700">
                Would you also like to add <strong>GST Filing</strong> as a service for this client?
              </p>
              <p className="text-xs text-slate-500">You can always add it later from the Services tab.</p>
            </div>
            <div className="px-6 pb-5 flex gap-2 justify-end">
              <button
                onClick={() => { setGstServicePromptDialog(false); setRegSaved(true); setTimeout(() => setRegSaved(false), 3000); }}
                className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-200 text-slate-600 hover:bg-slate-50 transition">
                Skip
              </button>
              <button
                onClick={handleGstServicePromptYes}
                disabled={gstServicePromptLoading}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 transition">
                {gstServicePromptLoading
                  ? <><span className="h-3.5 w-3.5 border-b-2 border-white rounded-full animate-spin" />Adding…</>
                  : "Yes, Add GST Filing"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══ Age Warning Dialog (under 18) ══════════════════════════════════ */}
      {kpAgeWarningDialog && (() => {
        const dob   = new Date(kpForm.dob);
        const today = new Date();
        let age     = today.getFullYear() - dob.getFullYear();
        const mDiff = today.getMonth() - dob.getMonth();
        if (mDiff < 0 || (mDiff === 0 && today.getDate() < dob.getDate())) age--;
        return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
            <div className="bg-white rounded-2xl shadow-xl border border-amber-200 w-full max-w-sm">
              <div className="px-6 py-4 border-b border-amber-100 flex items-center gap-3">
                <svg className="w-5 h-5 text-amber-500 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                </svg>
                <h3 className="text-sm font-bold text-amber-800">Key Person Under 18 Years</h3>
              </div>
              <div className="px-6 py-5 space-y-2">
                <p className="text-xs text-slate-700">
                  <strong>{kpForm.name || "This person"}</strong> is{" "}
                  <strong className="text-amber-700">{age} year{age !== 1 ? "s" : ""} old</strong>{" "}
                  (DOB: {kpForm.dob}), which is below the minimum age of 18.
                </p>
                <p className="text-xs text-slate-500">
                  This will be recorded as a warning log. Do you want to proceed anyway?
                </p>
              </div>
              <div className="px-6 pb-5 flex gap-2 justify-end">
                <button
                  onClick={() => setKpAgeWarningDialog(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-200 text-slate-600 hover:bg-slate-50 transition">
                  Cancel
                </button>
                <button
                  onClick={handleAgeWarningProceed}
                  disabled={kpAgeWarningLoading}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 transition">
                  {kpAgeWarningLoading
                    ? <><span className="h-3.5 w-3.5 border-b-2 border-white rounded-full animate-spin" />Proceeding…</>
                    : "Proceed Anyway"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ══ Share Redistribution Dialog (total > 100%) ══════════════════════ */}
      {kpShareDialog && (() => {
        const thisRatio         = parseFloat(kpForm.sharing_ratio) || 0;
        const adjustedOthers    = keyPersons.filter(k => k.key_per_id !== editingKpId);
        const adjustedTotal     = adjustedOthers.reduce((s, k) => s + (parseFloat(kpShareAdjusted[k.key_per_id] ?? (k.sharing_ratio ?? 0).toString()) || 0), 0);
        const grandTotal        = parseFloat((adjustedTotal + thisRatio).toFixed(4));
        const excess            = parseFloat((grandTotal - 100).toFixed(2));
        const canCommit         = Math.abs(grandTotal - 100) <= 0.01;
        return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
            <div className="bg-white rounded-2xl shadow-xl border border-red-200 w-full max-w-md">
              <div className="px-6 py-4 border-b border-red-100">
                <h3 className="text-sm font-bold text-red-800">Sharing Ratio Exceeds 100%</h3>
                <p className="text-xs text-red-600 mt-1">
                  Total would be <strong>{grandTotal.toFixed(2)}%</strong> — excess of{" "}
                  <strong>{excess > 0 ? `+${excess}` : excess}%</strong>.{" "}
                  Reduce from existing partners below to proceed.
                </p>
              </div>
              <div className="p-6 space-y-3 max-h-72 overflow-y-auto">
                {/* New / current KP — read-only */}
                <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-indigo-50 border border-indigo-200">
                  <span className="text-xs font-semibold text-indigo-800 flex-1 truncate">
                    {kpForm.name || "Current entry"} <span className="font-normal text-indigo-500">(this save)</span>
                  </span>
                  <span className="text-xs font-bold text-indigo-700 shrink-0">{thisRatio}%</span>
                </div>
                {/* Other partners — editable */}
                {adjustedOthers.map(k => (
                  <div key={k.key_per_id} className="flex items-center gap-3">
                    <span className="text-xs text-slate-700 flex-1 truncate font-medium">{k.name || `Partner #${k.key_per_id}`}</span>
                    <div className="w-24 shrink-0">
                      <FInput
                        value={kpShareAdjusted[k.key_per_id] ?? (k.sharing_ratio ?? 0).toString()}
                        type="number"
                        onChange={v => setKpShareAdjusted(prev => ({ ...prev, [k.key_per_id]: v }))}
                      />
                    </div>
                    <span className="text-xs text-slate-400 w-3 shrink-0">%</span>
                  </div>
                ))}
              </div>
              {/* Running total */}
              <div className={`mx-6 flex items-center justify-between py-2 border-t ${canCommit ? "border-green-200" : "border-red-200"}`}>
                <span className="text-xs font-semibold text-slate-600">Total</span>
                <span className={`text-sm font-bold ${canCommit ? "text-green-700" : "text-red-600"}`}>
                  {grandTotal.toFixed(2)}%
                  {!canCommit && <span className="text-[10px] ml-1.5 font-normal">({excess > 0 ? `+${excess}` : excess}% to resolve)</span>}
                </span>
              </div>
              <div className="px-6 pb-5 pt-3 flex gap-2 justify-end">
                <button
                  onClick={() => setKpShareDialog(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-200 text-slate-600 hover:bg-slate-50 transition">
                  Cancel
                </button>
                <button
                  onClick={handleShareRedistribute}
                  disabled={!canCommit || kpSaving}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-indigo-700 text-white hover:bg-indigo-800 disabled:opacity-50 disabled:cursor-not-allowed transition">
                  {kpSaving
                    ? <><span className="h-3.5 w-3.5 border-b-2 border-white rounded-full animate-spin" />Saving…</>
                    : "Confirm & Save"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ══ Share Under-100% Warning Dialog ════════════════════════════════ */}
      {kpShareWarningDialog && (() => {
        const thisRatio  = parseFloat(kpForm.sharing_ratio) || 0;
        const otherTotal = keyPersons.filter(k => k.key_per_id !== editingKpId).reduce((s, k) => s + (k.sharing_ratio ?? 0), 0);
        const grandTotal = parseFloat((otherTotal + thisRatio).toFixed(4));
        return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
            <div className="bg-white rounded-2xl shadow-xl border border-amber-200 w-full max-w-sm">
              <div className="px-6 py-4 border-b border-amber-100 flex items-center gap-3">
                <svg className="w-5 h-5 text-amber-500 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                </svg>
                <h3 className="text-sm font-bold text-amber-800">Sharing Ratio Under 100%</h3>
              </div>
              <div className="px-6 py-5 space-y-2">
                <p className="text-xs text-slate-700">
                  Total sharing ratio will be{" "}
                  <strong className="text-amber-700">{grandTotal.toFixed(2)}%</strong>,
                  which is less than 100%.
                </p>
                <p className="text-xs text-slate-500">
                  This will be recorded as a warning log. Do you want to proceed anyway?
                </p>
              </div>
              <div className="px-6 pb-5 flex gap-2 justify-end">
                <button
                  onClick={() => setKpShareWarningDialog(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-200 text-slate-600 hover:bg-slate-50 transition">
                  Cancel
                </button>
                <button
                  onClick={handleShareWarningProceed}
                  disabled={kpShareWarningLoading}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 transition">
                  {kpShareWarningLoading
                    ? <><span className="h-3.5 w-3.5 border-b-2 border-white rounded-full animate-spin" />Proceeding…</>
                    : "Proceed Anyway"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

    </div>
  );
}

// â”€â”€â”€ Utility â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function fmt(d: string | null | undefined): string {
  if (!d) return "–";
  try {
    const dt = new Date(d);
    return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  } catch { return d; }
}

// â”€â”€â”€ Micro-components â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function Spinner() {
  return (
    <div className="flex items-center justify-center py-8">
      <div className="h-8 w-8 border-b-2 border-indigo-600 rounded-full animate-spin" />
    </div>
  );
}

function Dialog({ children, onClose, className }: { children: React.ReactNode; onClose: () => void; className?: string }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className={`bg-white rounded-2xl shadow-xl border border-slate-200 w-full p-6 relative ${className ?? "max-w-lg"}`}>
        <button onClick={onClose} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 transition">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
        {children}
      </div>
    </div>
  );
}

function DialogHeader({ title }: { title: string }) {
  return <h3 className="text-sm font-bold text-slate-800 mb-3">{title}</h3>;
}

function DialogFooter({
  onClose, onConfirm, saving, label, disabled,
}: { onClose: () => void; onConfirm: () => void; saving: boolean; label: string; disabled?: boolean }) {
  return (
    <div className="flex justify-end gap-2 mt-5">
      <button onClick={onClose}
        className="px-4 py-1.5 rounded-lg text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition">
        Close
      </button>
      <button onClick={onConfirm} disabled={saving || !!disabled}
        className="px-5 py-1.5 rounded-lg text-xs font-bold text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 transition">
        {saving ? "Saving…" : label}
      </button>
    </div>
  );
}

// Form field helpers
function FField({
  label, required, error, children, span,
}: { label: string; required?: boolean; error?: string; children: React.ReactNode; span?: number }) {
  return (
    <div className={span === 2 ? "col-span-2" : ""}>
      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
      {error && <p className="text-[10px] text-red-500 mt-0.5">{error}</p>}
    </div>
  );
}

function FToggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" onClick={() => onChange(!value)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition
        ${value ? "bg-indigo-600" : "bg-slate-200"}`}>
      <span className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform
        ${value ? "translate-x-4" : "translate-x-0.5"}`} />
    </button>
  );
}

type FileCheckState = { ok: boolean; hash: string | null; err?: string } | 'checking' | null;
function KpFileInput({
  label, hint, file, checkState, onChange, existingAtt,
}: { label: string; hint: string; file: File | null; checkState?: FileCheckState; onChange: (f: File | null) => void; existingAtt?: AddrAttachment | null }) {
  const isChecking = checkState === 'checking';
  const isDup = typeof checkState === 'object' && checkState !== null && !checkState.ok;
  const showExisting = !!existingAtt && !file;
  const existingFileName = existingAtt?.attach_path?.split('/').pop() ?? 'Document';
  const viewUrl = existingAtt
    ? `/api/files/download?view=1&key=${encodeURIComponent(existingAtt.attach_path)}&bucket=${encodeURIComponent(existingAtt.attach_bkt)}`
    : null;
  const borderCls = isDup ? 'border-red-300 bg-red-50' : file ? 'border-indigo-200 bg-indigo-50' : showExisting ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-slate-50';
  const iconBg    = isDup ? 'bg-red-100'     : file ? 'bg-indigo-100'  : showExisting ? 'bg-emerald-100' : 'bg-slate-200';
  const iconColor = isDup ? 'text-red-500'   : file ? 'text-indigo-600': showExisting ? 'text-emerald-600' : 'text-slate-400';
  return (
    <div>
      <p className="text-xs font-bold text-slate-600 uppercase tracking-wide mb-1.5">{label}</p>
      <div className={`flex items-center gap-3 rounded-xl border px-4 py-3 transition ${borderCls}`}>
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${iconBg}`}>
          {isChecking ? (
            <span className="w-4 h-4 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin block" />
          ) : showExisting ? (
            <svg className={`w-4 h-4 ${iconColor}`} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          ) : (
            <svg className={`w-4 h-4 ${iconColor}`} fill="none" stroke="currentColor" strokeWidth="1.75" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
            </svg>
          )}
        </div>
        <div className="flex-1 min-w-0">
          {showExisting ? (
            <>
              <p className="text-xs font-semibold truncate text-emerald-700">{existingFileName}</p>
              <p className="text-[10px] text-emerald-600 mt-0.5">Uploaded — click Replace to change</p>
            </>
          ) : file ? (
            <>
              <p className={`text-xs font-semibold truncate ${isDup ? 'text-red-600' : 'text-indigo-700'}`}>{file.name}</p>
              {isChecking && <p className="text-[10px] text-indigo-500 mt-0.5">Checking for duplicates…</p>}
              {isDup && <p className="text-[10px] text-red-500 mt-0.5">⚠ {(checkState as any).err ?? 'Duplicate file detected'}</p>}
              {!isChecking && !isDup && <p className="text-[10px] text-slate-400 mt-0.5">PDF, JPG, PNG – max 10 MB</p>}
            </>
          ) : (
            <>
              <p className="text-xs text-slate-400">{hint}</p>
              <p className="text-[10px] text-slate-400 mt-0.5">PDF, JPG, PNG – max 10 MB</p>
            </>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {showExisting && viewUrl && (
            <a href={viewUrl} target="_blank" rel="noopener noreferrer"
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 transition">View</a>
          )}
          <label className="cursor-pointer text-xs font-semibold text-indigo-600 hover:text-indigo-800 transition">
            {file ? 'Change' : showExisting ? 'Replace' : 'Upload'}
            <input type="file" accept=".pdf,image/*" className="hidden"
              onChange={e => onChange(e.target.files?.[0] ?? null)} />
          </label>
          {file && (
            <button onClick={() => onChange(null)} className="text-xs text-red-400 hover:text-red-600 transition">
              {existingAtt ? 'Undo' : 'Remove'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
