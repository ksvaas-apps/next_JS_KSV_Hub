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
  const [resetPressed, setResetPressed] = useState(false);
  const [submitPressed, setSubmitPressed] = useState(false);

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

  return (
    <div className="min-h-screen flex flex-col bg-emerald-100">

      {/* ================= ERROR STATE ================= */}
      {lovLoading && (
        <div className="flex items-center justify-center min-h-screen bg-emerald-100">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-900 mx-auto mb-4"></div>
            <p className="text-indigo-900 font-semibold">Loading form data...</p>
          </div>
        </div>
      )}

      {lovError && (
        <div className="flex items-center justify-center min-h-screen bg-emerald-100 p-4">
          <div className="bg-red-50 border-2 border-red-500 rounded-3xl p-10 max-w-md text-center">
            <h2 className="text-2xl font-bold text-red-600 mb-4">Error Loading Form</h2>
            <p className="text-red-700 mb-4">
              {lovError}
            </p>
            <p className="text-red-600 text-sm">
              Please refresh the page or contact support if the problem persists.
            </p>
          </div>
        </div>
      )}

      {!lovLoading && !lovError && (
      <>

      {/* ================= HEADER ================= */}
      <header className="bg-emerald-100 shadow-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 flex justify-between items-center">
          {ksvLogo ? (
            <img src={ksvLogo} className="h-14 object-contain" />
          ) : (
            <div className="h-14 w-32 bg-emerald-200 animate-pulse rounded" />
          )}

          {caLogo ? (
            <img src={caLogo} className="h-12 object-contain" />
          ) : (
            <div className="h-12 w-24 bg-emerald-200 animate-pulse rounded" />
          )}
        </div>
      </header>

      {/* ================= MAIN ================= */}
      <main className="flex-1 p-8 bg-emerald-100">
        <div className="max-w-7xl mx-auto bg-emerald-50 rounded-3xl p-10 shadow-md">

          <h2 className="text-2xl font-semibold text-indigo-900 mb-10 text-center">
            Associate Signup
          </h2>

          {/* ================= CONFIRMATION MESSAGE ================= */}
          {confirmationData && (
            <div className="mb-8 bg-green-50 border-2 border-green-500 rounded-2xl p-6 animate-pulse">
              <h3 className="text-green-900 font-bold text-lg mb-3">✅ Registration Successful!</h3>
              <div className="space-y-2 text-green-700">
                <p>
                  <strong>Name:</strong> {confirmationData.firstName} {confirmationData.lastName}
                </p>
                <p>
                  <strong>Email:</strong> {confirmationData.email}
                </p>
                <p className="bg-green-100 p-3 rounded mt-3 font-mono">
                  <strong>Application ID:</strong> {confirmationData.intId}
                </p>
              </div>
              <p className="text-sm text-green-600 mt-4">Form will redirect to Login Page automatically...</p>
            </div>
          )}

          <form onSubmit={handleSubmit}>

            <div className="flex gap-10">

              {/* ================= LEFT ================= */}
              <div className="flex-[4] space-y-8">

                {/* ROW 1 */}
                <div className="grid grid-cols-3 gap-6">
                  <FloatingInput label="First Name *"
                    value={form.first_name || ""}
                    onChange={(v: string) => setForm({ ...form, first_name: v })}
                  />
                  <FloatingInput label="Middle Name"
                    value={form.middle_name || ""}
                    onChange={(v: string) => setForm({ ...form, middle_name: v })}
                  />
                  <FloatingInput label="Last Name *"
                    value={form.last_name || ""}
                    onChange={(v: string) => setForm({ ...form, last_name: v })}
                  />
                </div>

                {/* ROW 2 */}
                <div className="grid grid-cols-4 gap-6">
                  <FloatingInput label="Date of Birth *" type="date"
                    value={form.dob || ""}
                    onChange={(v: string) => setForm({ ...form, dob: v })}
                  />
                  <FloatingSelect label="Gender *"
                    value={form.gender || ""}
                    options={genderOptions}
                    onChange={(v: string) => setForm({ ...form, gender: v })}
                  />
                  <FloatingSelect label="Marital Status *"
                    value={form.marital_status || ""}
                    options={maritalStatuses}
                    onChange={(v: string) => setForm({ ...form, marital_status: v })}
                  />
                  <FloatingSelect label="Blood Group *"
                    value={form.blood_group || ""}
                    options={bloodGroups}
                    onChange={(v: string) => setForm({ ...form, blood_group: v })}
                  />
                </div>

                {/* ROW 3 */}
                <div className="grid grid-cols-3 gap-6">
                  <FloatingInput label="PAN *"
                    value={form.pan || ""}
                    onChange={(v: string) => setForm({ ...form, pan: v.toUpperCase() })}
                    onBlur={() => handleValidation("pan", form.pan || "")}
                    error={errors.pan}
                  />
                  <FloatingInput label="Contact No *"
                    value={form.contact_no || ""}
                    onChange={(v: string) => setForm({ ...form, contact_no: v })}
                    onBlur={() => handleValidation("contact_no", form.contact_no || "")}
                    error={errors.contact_no}
                  />
                  <FloatingInput label="Email *" type="email"
                    value={form.email || ""}
                    onChange={(v: string) => setForm({ ...form, email: v })}
                    onBlur={() => handleValidation("email", form.email || "")}
                    error={errors.email}
                  />
                </div>

              </div>

              {/* ================= PHOTO ================= */}
              <div className="flex-1">
                <UploadBox
                  title="Upload Photo"
                  file={photoFile}
                  setFile={setPhotoFile}
                  setPreview={setPhotoPreview}
                  preview={photoPreview}
                />
              </div>

            </div>

            {/* ================= RESUME + BUTTONS ================= */}
            <div className="mt-12 flex justify-between items-center gap-6">

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragResume(true);
                }}
                onDragLeave={() => setDragResume(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragResume(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) setResumeFile(file);
                }}
                className={`flex-1 border-2 border-dashed rounded-2xl p-6 transition ${
                  dragResume
                    ? "border-indigo-600 bg-indigo-50"
                    : "border-emerald-300 bg-emerald-50"
                }`}
              >
                <label htmlFor="resume" className="cursor-pointer flex justify-center text-indigo-900 font-bold">
                  {resumeFile ? "" :
                    <>Drag & Drop Resume or Click to Upload <span className="text-red-600 ml-1">*</span></>
                  }
                </label>

                {resumeFile && (
                  <p className="text-green-600 mt-2 font-semibold text-center">
                    ✔ {resumeFile.name}
                  </p>
                )}

                <input
                  id="resume"
                  type="file"
                  accept=".pdf,.doc,.docx"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) setResumeFile(file);
                  }}
                />
              </div>

              <div className="flex gap-4">
                <button
                  type="button"
                  onClick={handleReset}
                  onMouseDown={() => setResetPressed(true)}
                  onMouseUp={() => setResetPressed(false)}
                  onMouseLeave={() => setResetPressed(false)}
                  disabled={isSubmitting}
                  className={`px-8 py-3 rounded-full border-2 border-indigo-900 text-indigo-900 hover:bg-indigo-50 transition ${
                    resetPressed ? "scale-95" : "scale-100"
                  } ${isSubmitting ? "opacity-50 cursor-not-allowed" : ""}`}
                  style={{ transform: resetPressed ? "scale(0.95)" : "scale(1)" }}
                >
                  Reset
                </button>

                <button
                  type="submit"
                  disabled={!photoFile || !resumeFile || isSubmitting}
                  onMouseDown={() => setSubmitPressed(true)}
                  onMouseUp={() => setSubmitPressed(false)}
                  onMouseLeave={() => setSubmitPressed(false)}
                  className={`px-10 py-3 rounded-full text-white transition ${
                    photoFile && resumeFile && !isSubmitting
                      ? "bg-indigo-900 hover:bg-indigo-800"
                      : "bg-gray-400 cursor-not-allowed"
                  }`}
                  style={{ transform: submitPressed ? "scale(0.95)" : "scale(1)" }}
                >
                  {isSubmitting ? "⏳ Processing..." : "Get In"}
                </button>
              </div>

            </div>

            {/* ================= PROGRESS AND MESSAGES ================= */}

            {isSubmitting && (
              <div className="mt-8 space-y-4">
                <div className="w-full bg-gray-200 rounded-full h-3">
                  <div
                    className="bg-indigo-900 h-3 rounded-full transition-all"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
                <div className="bg-blue-50 border-l-4 border-blue-500 p-4 rounded">
                  <p className="text-blue-900 font-semibold">
                    Step {currentStep}/5: {stepMessage}
                  </p>
                </div>
              </div>
            )}

            {/* ================= ERROR MESSAGES ================= */}

            {submissionError && (
              <div className="mt-6 bg-red-50 border-2 border-red-500 rounded-2xl p-6">
                <h3 className="text-red-900 font-bold text-lg mb-3">❌ Error</h3>
                <p className="text-red-700 mb-3">{submissionError}</p>
                {missingFields.length > 0 && (
                  <div>
                    <p className="text-red-700 font-semibold mb-2">Missing fields:</p>
                    <ul className="list-disc list-inside text-red-700">
                      {missingFields.map((field) => (
                        <li key={field}>{field}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

          </form>
        </div>
      </main>

      {/* ================= FOOTER ================= */}
      <footer className="bg-emerald-100 text-center py-4 text-sm">
        © {new Date().getFullYear()} KSV Associates. All Rights Reserved.
      </footer>

      </>
      )}
    </div>
  );
}

/* ================= FLOATING INPUT ================= */

function FloatingInput({ label, value, onChange, type = "text", onBlur, error }: any) {
  const hasAsterisk = label?.includes("*");
  const labelText = label?.replace("*", "").trim() || "";
  
  return (
    <div className="relative">
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        placeholder=" "
        className={`peer w-full border rounded-lg px-3 pt-5 pb-2 bg-white text-indigo-900 focus:ring-2 focus:outline-none transition ${
          error
            ? "border-red-500 focus:ring-red-400"
            : "border-gray-300 focus:ring-indigo-400"
        }`}
      />
      <label className="absolute left-3 top-2 text-indigo-900 font-bold text-sm transition-all
        peer-placeholder-shown:top-4
        peer-placeholder-shown:text-base
        peer-placeholder-shown:text-indigo-900
        peer-focus:top-2
        peer-focus:text-sm
        peer-focus:text-indigo-900">
        {labelText}
        {hasAsterisk && <span className="text-red-600 font-bold ml-0.5">*</span>}
      </label>
      {error && (
        <p className="text-red-500 text-xs mt-1">{error}</p>
      )}
    </div>
  );
}

/* ================= FLOATING SELECT ================= */

function FloatingSelect({ label, value, onChange, options }: any) {
  const hasAsterisk = label?.includes("*");
  const labelText = label?.replace("*", "").trim() || "";
  
  return (
    <div className="relative">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="peer w-full border border-gray-300 rounded-lg px-3 pt-5 pb-2 bg-white text-indigo-900 focus:ring-2 focus:ring-indigo-400 focus:outline-none"
      >
        <option value=""></option>
        {options.map((opt: any) => {
          // Handle both string format and object format
          const isObject = typeof opt === "object" && opt.label && opt.value;
          const optValue = isObject ? opt.value : opt;
          const optLabel = isObject ? opt.label : opt;
          
          return (
            <option key={optValue} value={optValue}>
              {optLabel}
            </option>
          );
        })}
      </select>
      <label className="absolute left-3 top-2 text-indigo-900 font-bold text-sm">
        {labelText}
        {hasAsterisk && <span className="text-red-600 font-bold ml-0.5">*</span>}
      </label>
    </div>
  );
}

/* ================= DRAG & DROP UPLOAD ================= */

function UploadBox({ title, file, setFile, setPreview, preview }: any) {
  const [dragging, setDragging] = useState(false);

  const handleFile = (f: File) => {
    setFile(f);
    if (f.type.startsWith("image/") && setPreview) {
      const reader = new FileReader();
      reader.onload = () => setPreview(reader.result as string);
      reader.readAsDataURL(f);
    }
  };

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
      }}
      className={`border-2 border-dashed rounded-2xl p-4 text-center cursor-pointer transition 
        ${dragging ? "border-indigo-600 bg-indigo-50" : "border-emerald-300 bg-emerald-50"}`}
    >
      <input
        type="file"
        className="hidden"  
        id={title}
        accept={title.includes("Photo") ? "image/*" : ".pdf,.doc,.docx"}
        onChange={(e) => {
          if (e.target.files?.[0]) handleFile(e.target.files[0]);
        }}
      />

      <label htmlFor={title} className="cursor-pointer block">

        {preview ? (
          <img
            src={preview}
            className="w-full h-40 object-cover rounded-xl border mb-3"
          />
        ) : (
          <p className="font-semibold text-indigo-900">{title} <span className="text-red-600">*</span></p>
        )}

        <p className="text-sm text-indigo-900 font-medium mt-2">
          Drag & Drop or Click
        </p>

        {file && (
          <p className="text-green-600 mt-2 font-semibold">
            ✔ {file.name}
          </p>
        )}
      </label>
    </div>
  );
}