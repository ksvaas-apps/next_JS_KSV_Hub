"use client";

import { useState } from "react";

export default function SignupPage() {
  const [form, setForm] = useState<any>({});
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const canSubmit = photoFile && resumeFile;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || isSubmitting) return;

    setIsSubmitting(true);

    alert(JSON.stringify({ ...form }, null, 2));

    setTimeout(() => {
      setIsSubmitting(false);
    }, 1000);
  };

  const handleReset = () => {
    setForm({});
    setPhotoFile(null);
    setResumeFile(null);
    setPhotoPreview(null);
  };

  return (
    <div className="min-h-screen bg-emerald-100 flex flex-col">
      <main className="flex-1 p-8">
        <div className="max-w-7xl mx-auto bg-emerald-50 rounded-3xl p-10 shadow-md">
          <h2 className="text-2xl font-semibold text-indigo-900 mb-10 text-center">
            Associate Signup
          </h2>

          <form onSubmit={handleSubmit}>
            <div className="flex gap-8">

              {/* LEFT 80% */}
              <div className="w-[80%] space-y-8">

                {/* Row 1 */}
                <div className="grid grid-cols-3 gap-6">
                  <FloatingInput label="First Name *" name="first_name" form={form} setForm={setForm}/>
                  <FloatingInput label="Middle Name" name="middle_name" form={form} setForm={setForm}/>
                  <FloatingInput label="Last Name *" name="last_name" form={form} setForm={setForm}/>
                </div>

                {/* Row 2 */}
                <div className="grid grid-cols-4 gap-6">
                  <FloatingInput type="date" label="Date of Birth *" name="dob" form={form} setForm={setForm}/>
                  <FloatingSelect label="Gender *" name="gender" options={["Male","Female","Other"]} form={form} setForm={setForm}/>
                  <FloatingSelect label="Marital Status *" name="marital_status" options={["Single","Married"]} form={form} setForm={setForm}/>
                  <FloatingSelect label="Blood Group *" name="blood_group" options={["A+","A-","B+","B-","O+","O-","AB+","AB-"]} form={form} setForm={setForm}/>
                </div>

                {/* Row 3 */}
                <div className="grid grid-cols-3 gap-6">
                  <FloatingInput label="PAN *" name="pan" form={form} setForm={setForm}/>
                  <FloatingInput label="Contact No *" name="contact_no" form={form} setForm={setForm}/>
                  <FloatingInput type="email" label="Email *" name="email" form={form} setForm={setForm}/>
                </div>

                {/* Bottom Section */}
                <div className="flex justify-between items-center pt-6">

                  {/* Resume Upload */}
                  <div className="w-[45%]">
                    <UploadBox
                      title="Upload Resume"
                      file={resumeFile}
                      setFile={setResumeFile}
                      setPreview={() => {}}
                    />
                  </div>

                  {/* Buttons */}
                  <div className="flex gap-4">
                    <button
                      type="button"
                      onClick={handleReset}
                      className="px-8 py-3 rounded-full border-2 border-indigo-900 text-indigo-900 active:scale-95 transition"
                    >
                      Reset
                    </button>

                    <button
                      type="submit"
                      disabled={!canSubmit || isSubmitting}
                      className="px-10 py-3 rounded-full bg-indigo-900 text-white active:scale-95 transition disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isSubmitting ? "Submitting..." : "Get In"}
                    </button>
                  </div>

                </div>
              </div>

              {/* RIGHT 20% - PHOTO */}
              <div className="w-[20%]">
                <UploadBox
                  title="Upload Photo"
                  file={photoFile}
                  setFile={setPhotoFile}
                  setPreview={setPhotoPreview}
                  preview={photoPreview}
                />
              </div>

            </div>
          </form>
        </div>
      </main>
    </div>
  );
}

/* ================= TEXTBOX STYLE LIKE SCREENSHOT ================= */

function FloatingInput({ label, name, form, setForm, type="text" }: any) {
  return (
    <div className="relative">
      <input
        type={type}
        value={form[name] || ""}
        onChange={(e) => setForm({ ...form, [name]: e.target.value })}
        className="w-full px-4 pt-6 pb-3 rounded-2xl bg-[#D6D6D6]
                   border-2 border-transparent
                   focus:border-indigo-500
                   focus:outline-none transition"
      />
      <label className="absolute left-4 top-2 text-sm text-indigo-600 bg-[#D6D6D6] px-1 pointer-events-none">
        {label}
      </label>
    </div>
  );
}

function FloatingSelect({ label, name, options, form, setForm }: any) {
  return (
    <div className="relative">
      <select
        value={form[name] || ""}
        onChange={(e) => setForm({ ...form, [name]: e.target.value })}
        className="w-full px-4 pt-6 pb-3 rounded-2xl bg-[#D6D6D6]
                   border-2 border-transparent
                   focus:border-indigo-500
                   focus:outline-none transition"
      >
        <option value="">{label}</option>
        {options.map((o: string) => (
          <option key={o}>{o}</option>
        ))}
      </select>
      <label className="absolute left-4 top-2 text-sm text-indigo-600 bg-[#D6D6D6] px-1 pointer-events-none">
        {label}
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
        ${dragging ? "border-indigo-600 bg-indigo-50" : "border-gray-400 bg-white"}`}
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
          <p className="font-semibold">{title}</p>
        )}

        <p className="text-sm text-gray-500 mt-2">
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