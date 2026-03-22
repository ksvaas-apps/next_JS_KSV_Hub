"use client";

import { useState, useEffect } from "react";
import { useLOV } from "@/app/hooks/useLOV";
import { useAttachmentUpload } from "@/app/hooks/useAttachmentUpload";

export default function SignupPage() {
  const [form, setForm] = useState<any>({});
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);

  const [dragResume, setDragResume] = useState(false);

  const [ksvLogo, setKsvLogo] = useState<string | null>(null);
  const [caLogo, setCaLogo] = useState<string | null>(null);

  const [errors, setErrors] = useState<any>({});

  // Upload workflow states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [stepMessage, setStepMessage] = useState("");
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [confirmationData, setConfirmationData] = useState<any>(null);
  const [missingFields, setMissingFields] = useState<string[]>([]);

  // Get useAttachmentUpload hook
  const { upload: attachmentUpload } = useAttachmentUpload();

  const [genderOptions] = useState<any[]>([
    { label: "Male", value: "M" },
    { label: "Female", value: "F" }
  ]);

  // Fetch LOV data using custom hook
  const { data: lovData, loading: lovLoading, error: lovError } = useLOV(
    ["Blood Group", "Marital Status"]
  );

  const bloodGroups = lovData["Blood Group"] || [];
  const maritalStatuses = lovData["Marital Status"] || [];

  /* ================= FETCH LOGOS ================= */

  useEffect(() => {
    fetchLogos();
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

  /* ================= VALIDATION FUNCTIONS ================= */

  const validatePAN = (pan: string): string => {
    if (!pan) return "PAN is required";
    // PAN format: 5 letters, 4 numbers, 1 letter (e.g., AAAAA0000A)
    const panRegex = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
    if (!panRegex.test(pan)) {
      return "Invalid PAN format (e.g., AAAAA0000A)";
    }
    return "";
  };

  const validateContactNo = (contact: string): string => {
    if (!contact) return "Contact No is required";
    // Indian mobile numbers: 10 digits
    const contactRegex = /^[0-9]{10}$/;
    if (!contactRegex.test(contact)) {
      return "Invalid contact number (10 digits required)";
    }
    return "";
  };

  const validateEmail = (email: string): string => {
    if (!email) return "Email is required";
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return "Invalid email format";
    }
    return "";
  };

  const handleValidation = (field: string, value: string) => {
    let error = "";
    if (field === "pan") {
      error = validatePAN(value);
    } else if (field === "contact_no") {
      error = validateContactNo(value);
    } else if (field === "email") {
      error = validateEmail(value);
    }

    setErrors({ ...errors, [field]: error });
    return error === "";
  };

  /* ================= STEP 1: VALIDATE ALL MANDATORY FIELDS ================= */

  const validateAllFields = (): boolean => {
    const missing: string[] = [];
    const fieldErrors: any = {};

    // Required text fields
    if (!form.first_name?.trim()) missing.push("First Name");
    if (!form.last_name?.trim()) missing.push("Last Name");
    if (!form.dob) missing.push("Date of Birth");
    if (!form.gender) missing.push("Gender");
    if (!form.marital_status) missing.push("Marital Status");
    if (!form.blood_group) missing.push("Blood Group");

    // Validate PAN
    const panError = validatePAN(form.pan || "");
    if (panError) {
      missing.push("PAN");
      fieldErrors.pan = panError;
    }

    // Validate Contact No
    const contactError = validateContactNo(form.contact_no || "");
    if (contactError) {
      missing.push("Contact No");
      fieldErrors.contact_no = contactError;
    }

    // Validate Email
    const emailError = validateEmail(form.email || "");
    if (emailError) {
      missing.push("Email");
      fieldErrors.email = emailError;
    }

    // Check files
    if (!photoFile) missing.push("Photo");
    if (!resumeFile) missing.push("Resume");

    if (missing.length > 0) {
      setMissingFields(missing);
      setErrors(fieldErrors);
      setSubmissionError(`Missing required fields: ${missing.join(", ")}`);
      return false;
    }

    setMissingFields([]);
    setErrors({});
    return true;
  };

  /* ================= SUBMIT WITH 6-STEP PROCESS ================= */

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Step 1: Validate all mandatory fields
    if (!validateAllFields()) {
      return;
    }

    setIsSubmitting(true);
    setSubmissionError(null);
    setConfirmationData(null);
    setUploadProgress(0);

    try {
      // Step 2: Build object for GraphQL mutation
      setCurrentStep(1);
      setStepMessage("Building employee application object...");
      await new Promise(resolve => setTimeout(resolve, 500));

      const insertObject = {
        first_name: form.first_name,
        middle_name: form.middle_name || null,
        last_name: form.last_name,
        date_of_birth: form.dob,
        marital_status: form.marital_status,
        sex: form.gender,
        blood_type: form.blood_group,
        pan: form.pan,
        ct_number: form.contact_no,
        ct_email: form.email,
      };

      // Step 3: Run GraphQL mutation to insert record
      setCurrentStep(2);
      setStepMessage("Saving application data to database...");
      
      const gqlResponse = await fetch("/api/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `
            mutation insert_employee_application($objects: [hr_emp_appl_t_insert_input!]!) {
              insert_hr_emp_appl_t(objects: $objects) {
                returning {
                  int_id
                }
              }
            }
          `,
          variables: {
            objects: [insertObject],
          },
        }),
      });

      if (!gqlResponse.ok) {
        throw new Error(`GraphQL request failed: ${gqlResponse.statusText}`);
      }

      const gqlData = await gqlResponse.json();

      if (gqlData.errors) {
        throw new Error(gqlData.errors[0]?.message || "GraphQL mutation failed");
      }

      const intId = gqlData.data?.insert_hr_emp_appl_t?.returning?.[0]?.int_id;
      if (!intId) {
        throw new Error("No int_id returned from database");
      }

      // Step 4: Upload photo
      setCurrentStep(3);
      setStepMessage("Uploading photo...");
      setUploadProgress(33);

      const photoExtIndex = photoFile!.name.lastIndexOf('.');
      const photoExt = photoExtIndex > -1 ? photoFile!.name.substring(photoExtIndex + 1) : '';
      const photoResult = await attachmentUpload({
        file: photoFile!,
        ref_id: String(intId),
        ref_table: "emp_int_t",
        attachment_type: "Photo",
        user_id: form.user_id || "1",
        bucket: "master-docs",
        file_name: 'Photo',
        filePath: `emp_int_t/${intId}`,
      });

      if (!photoResult.success) {
        throw new Error(photoResult.error || "Photo upload failed");
      }

      // Step 5: Upload resume
      setCurrentStep(4);
      setStepMessage("Uploading resume...");
      setUploadProgress(66);

      const resumeExtIndex = resumeFile!.name.lastIndexOf('.');
      const resumeExt = resumeExtIndex > -1 ? resumeFile!.name.substring(resumeExtIndex + 1) : '';
      const resumeResult = await attachmentUpload({
        file: resumeFile!,
        ref_id: String(intId),
        ref_table: "emp_int_t",
        attachment_type: "Resume",
        user_id: form.user_id || "1",
        bucket: "master-docs",
        file_name: 'Resume',
        filePath: `emp_int_t/${intId}`,
      });

      if (!resumeResult.success) {
        throw new Error(resumeResult.error || "Resume upload failed");
      }

      // Step 6: Show confirmation
      setCurrentStep(5);
      setStepMessage("Registration complete!");
      setUploadProgress(100);

      setConfirmationData({
        intId,
        firstName: form.first_name,
        lastName: form.last_name,
        email: form.email,
        photoUrl: photoResult.url,
        resumeUrl: resumeResult.url,
      });

      // Reset form fields but keep confirmation visible
      setForm({});
      setPhotoFile(null);
      setResumeFile(null);
      setPhotoPreview(null);
      setUploadProgress(0);
      setErrors({});
      setSubmissionError(null);
      setMissingFields([]);
      setCurrentStep(0);
      setStepMessage("");

    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "An unknown error occurred";
      setSubmissionError(errorMessage);
      console.error("Signup error:", err);
    } finally {
      setIsSubmitting(false);
      setCurrentStep(0);
    }
  };

  /* ================= RESET ================= */

  const handleReset = () => {
    setForm({});
    setPhotoFile(null);
    setResumeFile(null);
    setPhotoPreview(null);
    setUploadProgress(0);
    setErrors({});
    setSubmissionError(null);
    setConfirmationData(null);
    setMissingFields([]);
    setCurrentStep(0);
    setStepMessage("");
  };

  // ── step labels for progress bar ──
  const steps = ["Validate", "Prepare", "Save Record", "Upload Photo", "Upload Resume", "Done"];

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">

      {/* Loading overlay */}
      {lovLoading && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/80 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm font-semibold text-slate-600">Loading form data…</p>
          </div>
        </div>
      )}

      {lovError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-100 p-6">
          <div className="bg-white border border-red-200 rounded-2xl shadow-lg p-8 max-w-sm text-center">
            <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-6 h-6 text-red-500" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              </svg>
            </div>
            <h2 className="text-base font-bold text-slate-800 mb-2">Error Loading Form</h2>
            <p className="text-sm text-slate-500 mb-1">{lovError}</p>
            <p className="text-xs text-slate-400">Please refresh the page or contact support.</p>
          </div>
        </div>
      )}

      {!lovLoading && !lovError && (
        <>
          {/* ── Top bar ── */}
          <header className="bg-white border-b border-slate-200 shadow-sm px-6 py-2 flex items-center justify-between">
            <div className="flex items-center gap-3">
              {ksvLogo
                ? <img src={ksvLogo} alt="KSV" className="h-8 object-contain" />
                : <div className="h-8 w-24 bg-slate-200 animate-pulse rounded" />}
              <div className="h-5 w-px bg-slate-300" />
              <div>
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest">KSV</p>
                <p className="text-sm font-bold text-slate-800 leading-tight">Associate Signup</p>
              </div>
            </div>
            {caLogo
              ? <img src={caLogo} alt="CA" className="h-8 object-contain" />
              : <div className="h-8 w-20 bg-slate-200 animate-pulse rounded" />}
          </header>

          {/* ── Main ── */}
          <main className="flex-1 flex items-start justify-center py-6 px-4">
            <div className="w-full max-w-5xl">

              {/* ── Success banner ── */}
              {confirmationData && (
                <div className="mb-5 bg-emerald-50 border border-emerald-300 rounded-2xl p-5 flex items-start gap-4">
                  <div className="w-10 h-10 shrink-0 bg-emerald-500 rounded-full flex items-center justify-center">
                    <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-sm font-bold text-emerald-800">Registration Successful!</p>
                    <p className="text-xs text-emerald-700 mt-0.5">
                      {confirmationData.firstName} {confirmationData.lastName} &bull; {confirmationData.email}
                    </p>
                    <p className="text-xs font-mono bg-emerald-100 text-emerald-800 inline-block px-2 py-0.5 rounded mt-1">
                      Application ID: {confirmationData.intId}
                    </p>
                    <p className="text-xs text-emerald-600 mt-1">You will be redirected to the login page shortly.</p>
                  </div>
                </div>
              )}

              {/* ── Form card ── */}
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">

                {/* Card header */}
                <div className="bg-indigo-700 px-6 py-3 flex items-center gap-2">
                  <svg className="w-4 h-4 text-indigo-300" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                  <h2 className="text-sm font-bold text-white">Personal Information</h2>
                  <span className="ml-auto text-xs text-indigo-300">Fields marked <span className="text-red-300">*</span> are required</span>
                </div>

                <form onSubmit={handleSubmit} className="p-6 space-y-5">

                  {/* Rows 1, 2 & 3 with Photo spanning all */}
                  <div className="flex gap-5 items-stretch">
                    {/* Left: all field rows stacked */}
                    <div className="flex-1 space-y-4">
                      {/* Row 1: Names */}
                      <div className="grid grid-cols-3 gap-4">
                        <SField label="First Name" required>
                          <SInput value={form.first_name || ""} onChange={(v) => setForm({ ...form, first_name: v })} placeholder="First name" />
                        </SField>
                        <SField label="Middle Name">
                          <SInput value={form.middle_name || ""} onChange={(v) => setForm({ ...form, middle_name: v })} placeholder="Middle name" />
                        </SField>
                        <SField label="Last Name" required>
                          <SInput value={form.last_name || ""} onChange={(v) => setForm({ ...form, last_name: v })} placeholder="Last name" />
                        </SField>
                      </div>

                      {/* Row 2: DOB + Gender + Marital + Blood */}
                      <div className="grid grid-cols-4 gap-4">
                        <SField label="Date of Birth" required>
                          <SInput type="date" value={form.dob || ""} onChange={(v) => setForm({ ...form, dob: v })} />
                        </SField>
                        <SField label="Gender" required>
                          <SSelect value={form.gender || ""} options={genderOptions} onChange={(v) => setForm({ ...form, gender: v })} />
                        </SField>
                        <SField label="Marital Status" required>
                          <SSelect value={form.marital_status || ""} options={maritalStatuses} onChange={(v) => setForm({ ...form, marital_status: v })} />
                        </SField>
                        <SField label="Blood Group" required>
                          <SSelect value={form.blood_group || ""} options={bloodGroups} onChange={(v) => setForm({ ...form, blood_group: v })} />
                        </SField>
                      </div>

                      {/* Row 3: PAN + Contact + Email */}
                      <div className="grid grid-cols-3 gap-4">
                        <SField label="PAN" required error={errors.pan}>
                          <SInput
                            value={form.pan || ""}
                            onChange={(v) => setForm({ ...form, pan: v.toUpperCase() })}
                            onBlur={() => handleValidation("pan", form.pan || "")}
                            placeholder="AAAAA0000A"
                            hasError={!!errors.pan}
                          />
                        </SField>
                        <SField label="Contact No" required error={errors.contact_no}>
                          <SInput
                            value={form.contact_no || ""}
                            onChange={(v) => setForm({ ...form, contact_no: v })}
                            onBlur={() => handleValidation("contact_no", form.contact_no || "")}
                            placeholder="10-digit mobile"
                            hasError={!!errors.contact_no}
                          />
                        </SField>
                        <SField label="Email" required error={errors.email}>
                          <SInput
                            type="email"
                            value={form.email || ""}
                            onChange={(v) => setForm({ ...form, email: v })}
                            onBlur={() => handleValidation("email", form.email || "")}
                            placeholder="you@example.com"
                            hasError={!!errors.email}
                          />
                        </SField>
                      </div>
                    </div>

                    {/* Photo: spans all 3 rows */}
                    <div className="w-36 shrink-0">
                      <SField label="Photo" required>
                        <PhotoUpload file={photoFile} setFile={setPhotoFile} setPreview={setPhotoPreview} preview={photoPreview} fullHeight />
                      </SField>
                    </div>
                  </div>

                  {/* Divider */}
                  <div className="border-t border-slate-100 pt-4">
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-3">Documents</p>
                    <div className="flex gap-4 items-stretch">
                      {/* Resume drop zone */}
                      <div
                        onDragOver={(e) => { e.preventDefault(); setDragResume(true); }}
                        onDragLeave={() => setDragResume(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragResume(false);
                          const file = e.dataTransfer.files?.[0];
                          if (file) setResumeFile(file);
                        }}
                        className={`flex-1 border-2 border-dashed rounded-xl flex flex-col items-center justify-center py-4 px-3 transition cursor-pointer
                          ${dragResume ? "border-indigo-500 bg-indigo-50" : resumeFile ? "border-emerald-400 bg-emerald-50" : "border-slate-300 bg-slate-50"}`}
                      >
                        <label htmlFor="resume-input" className="cursor-pointer flex flex-col items-center gap-1.5 text-center">
                          {resumeFile ? (
                            <>
                              <svg className="w-6 h-6 text-emerald-500" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                              </svg>
                              <span className="text-xs font-semibold text-emerald-700">{resumeFile.name}</span>
                              <span className="text-xs text-emerald-500">Resume ready</span>
                            </>
                          ) : (
                            <>
                              <svg className="w-6 h-6 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m.75 12l3 3m0 0l3-3m-3 3v-6m-1.5-9H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                              </svg>
                              <span className="text-xs font-semibold text-slate-600">
                                Resume <span className="text-red-500">*</span>
                              </span>
                              <span className="text-xs text-slate-400">Drag & drop or click — PDF / DOC</span>
                            </>
                          )}
                        </label>
                        <input id="resume-input" type="file" accept=".pdf,.doc,.docx" className="hidden"
                          onChange={(e) => { const f = e.target.files?.[0]; if (f) setResumeFile(f); }} />
                      </div>

                      {/* Action buttons */}
                      <div className="flex flex-col justify-center gap-2 shrink-0">
                        <button
                          type="submit"
                          disabled={!photoFile || !resumeFile || isSubmitting}
                          className={`px-6 py-2 rounded-xl text-sm font-bold text-white transition
                            ${photoFile && resumeFile && !isSubmitting
                              ? "bg-indigo-700 hover:bg-indigo-800 active:scale-95"
                              : "bg-slate-300 cursor-not-allowed"}`}
                        >
                          {isSubmitting ? "Processing…" : "Submit"}
                        </button>
                        <button
                          type="button"
                          onClick={handleReset}
                          disabled={isSubmitting}
                          className="px-6 py-2 rounded-xl text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition active:scale-95 disabled:opacity-50"
                        >
                          Reset
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Progress bar */}
                  {isSubmitting && (
                    <div className="space-y-2 pt-2">
                      <div className="flex items-center justify-between mb-1">
                        {steps.map((s, i) => (
                          <div key={i} className="flex flex-col items-center gap-1 flex-1">
                            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold transition
                              ${i < currentStep ? "bg-emerald-500 text-white" : i === currentStep ? "bg-indigo-600 text-white ring-2 ring-indigo-300" : "bg-slate-200 text-slate-400"}`}>
                              {i < currentStep
                                ? <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                                : i + 1}
                            </div>
                            <span className="text-xs text-slate-400 hidden sm:block">{s}</span>
                          </div>
                        ))}
                      </div>
                      <div className="w-full bg-slate-200 rounded-full h-1.5">
                        <div className="bg-indigo-600 h-1.5 rounded-full transition-all" style={{ width: `${uploadProgress}%` }} />
                      </div>
                      <p className="text-xs text-slate-500 text-center">{stepMessage}</p>
                    </div>
                  )}

                  {/* Error panel */}
                  {submissionError && (
                    <div className="bg-red-50 border border-red-200 rounded-xl p-4">
                      <p className="text-sm font-semibold text-red-700 mb-1">Could not submit</p>
                      <p className="text-xs text-red-600 mb-2">{submissionError}</p>
                      {missingFields.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {missingFields.map((f) => (
                            <span key={f} className="bg-red-100 text-red-700 text-xs font-medium px-2 py-0.5 rounded-full">{f}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                </form>
              </div>
            </div>
          </main>

          {/* ── Footer ── */}
          <footer className="text-center py-3 text-xs text-slate-400 border-t border-slate-200 bg-white">
            © {new Date().getFullYear()} KSV Associates. All Rights Reserved.
          </footer>
        </>
      )}
    </div>
  );
}

/* ─── SField ──────────────────────────────────────────────────────────────── */
function SField({ label, required, error, children }: { label: string; required?: boolean; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-500 mb-0.5">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
      {error && <p className="text-xs text-red-500 mt-0.5">{error}</p>}
    </div>
  );
}

/* ─── SInput ──────────────────────────────────────────────────────────────── */
function SInput({ value, onChange, type = "text", placeholder, onBlur, hasError }: {
  value: string; onChange: (v: string) => void; type?: string; placeholder?: string; onBlur?: () => void; hasError?: boolean;
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      placeholder={placeholder}
      className={`w-full text-xs border rounded-lg px-2.5 py-1.5 text-slate-800 bg-white focus:outline-none focus:ring-2 transition
        ${hasError ? "border-red-400 focus:ring-red-300" : "border-slate-300 focus:ring-indigo-400"}`}
    />
  );
}

/* ─── SSelect ─────────────────────────────────────────────────────────────── */
function SSelect({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: any[] }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400 transition"
    >
      <option value="">— Select —</option>
      {options.map((opt: any) => {
        const isObject = typeof opt === "object" && opt.label && opt.value;
        const optValue = isObject ? opt.value : opt;
        const optLabel = isObject ? opt.label : opt;
        return <option key={optValue} value={optValue}>{optLabel}</option>;
      })}
    </select>
  );
}

/* ─── PhotoUpload ─────────────────────────────────────────────────────────── */
function PhotoUpload({ file, setFile, setPreview, preview, fullHeight }: { file: File | null; setFile: (f: File) => void; setPreview: (s: string) => void; preview: string | null; fullHeight?: boolean; }) {
  const [dragging, setDragging] = useState(false);

  const handleFile = (f: File) => {
    setFile(f);
    if (f.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = () => setPreview(reader.result as string);
      reader.readAsDataURL(f);
    }
  };

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]); }}
      className={`border-2 border-dashed rounded-xl overflow-hidden transition cursor-pointer h-full
        ${dragging ? "border-indigo-500" : preview ? "border-emerald-400" : "border-slate-300"}`}
    >
      <label htmlFor="photo-upload" className="cursor-pointer flex flex-col h-full">
        {preview ? (
          <img src={preview} alt="Photo preview" className={`w-full object-cover ${fullHeight ? "flex-1" : "h-28"}`} />
        ) : (
          <div className={`flex flex-col items-center justify-center bg-slate-50 gap-1.5 px-2 text-center ${fullHeight ? "flex-1" : "h-28"}`}>
            <svg className="w-6 h-6 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0zM18.75 10.5h.008v.008h-.008V10.5z" />
            </svg>
            <span className="text-xs text-slate-500 leading-tight">Click or drop photo</span>
          </div>
        )}
        {file && <p className="text-center text-xs text-emerald-600 bg-emerald-50 py-1 truncate px-1">{file.name}</p>}
      </label>
      <input id="photo-upload" type="file" accept="image/*" className="hidden"
        onChange={(e) => { if (e.target.files?.[0]) handleFile(e.target.files[0]); }} />
    </div>
  );
}