
"use client";

  const [loading, setLoading] = useState(false);
    return (
      <span className="inline-block align-middle">
        <span className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white block" />
      </span>
    );
  }

import { useState } from "react";
import Image from "next/image";
import SmallSpinner from "@/app/components/SmallSpinner";

export default function ClientPage() {
  const [form, setForm] = useState({
    orgType: "",
    tradeName: "",
    legalName: "",
    group: "",
    incorporationDate: "",
    computaxCode: "",
    contactNo: "",
  });

  const handleChange = (e: any) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleReset = () => {
    setForm({
      orgType: "",
      tradeName: "",
      legalName: "",
      group: "",
      incorporationDate: "",
      computaxCode: "",
      contactNo: "",
    });
  };

  const handleSubmit = () => {
    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      console.log(form);
      alert("Submitted Successfully");
    }, 1200);
  };

  return (
    <div className="min-h-screen bg-[#c8d4cf]">
      
      {/* ===== Header ===== */}
      <div className="flex justify-between items-center px-10 py-6">
        {/* Left Logo */}
        <div className="flex items-center gap-4">
          <Image src="/ksv-logo.png" alt="KSV" width={120} height={80} />
          <div className="text-blue-900 font-semibold text-lg">
            Accounting and Auditing Solutions
          </div>
        </div>

        {/* Center User Info */}
        <div className="text-center">
          <div className="text-xl font-semibold text-blue-900">
            Dharshini
          </div>
          <div className="text-blue-900">
            Roll : Audit Manager
          </div>
        </div>

        {/* Right Logo */}
        <Image src="/ca-logo.png" alt="CA India" width={100} height={80} />
      </div>

      {/* ===== Title Bar ===== */}
      <div className="bg-[#2e468e] text-white text-center text-3xl font-semibold py-4 shadow-md">
        Client Master Management
      </div>

      {/* ===== Form Card ===== */}
      <div className="p-10">
        <div className="bg-[#d3ddd8] rounded-3xl p-10 shadow-inner border border-gray-300">

          {/* Row 1 */}
          <div className="grid grid-cols-3 gap-12 mb-10">

            <div>
              <label className="form-label">Organisation Type</label>
              <select
                name="orgType"
                value={form.orgType}
                onChange={handleChange}
                className="form-input"
              >
                <option value="">Select option</option>
                <option value="1">Proprietorship</option>
                <option value="2">Partnership</option>
              </select>
            </div>

            <div>
              <label className="form-label">Trade Name</label>
              <input
                name="tradeName"
                value={form.tradeName}
                onChange={handleChange}
                className="form-input"
              />
            </div>

            <div>
              <label className="form-label">Legal Name</label>
              <input
                name="legalName"
                value={form.legalName}
                onChange={handleChange}
                className="form-input"
              />
            </div>
          </div>

          {/* Row 2 */}
          <div className="grid grid-cols-4 gap-12 mb-10">

            <div>
              <label className="form-label">Group</label>
              <select
                name="group"
                value={form.group}
                onChange={handleChange}
                className="form-input"
              >
                <option value="">Select option</option>
                <option value="1">Group A</option>
                <option value="2">Group B</option>
              </select>
            </div>

            <div>
              <label className="form-label">Date of Incorporation</label>
              <input
                type="date"
                name="incorporationDate"
                value={form.incorporationDate}
                onChange={handleChange}
                className="form-input"
              />
            </div>

            <div>
              <label className="form-label">Computax Code</label>
              <input
                name="computaxCode"
                value={form.computaxCode}
                onChange={handleChange}
                className="form-input"
              />
            </div>

            <div>
              <label className="form-label">Contact No</label>
              <input
                name="contactNo"
                value={form.contactNo}
                onChange={handleChange}
                className="form-input"
              />
            </div>
          </div>

          {/* Buttons */}
          <div className="flex justify-end gap-4">
            <button
              onClick={handleReset}
              className="px-8 py-3 bg-[#2e468e] text-white rounded-full hover:opacity-90"
            >
              Reset
            </button>

            <button
              onClick={handleSubmit}
              className="px-8 py-3 bg-[#2e468e] text-white rounded-full hover:opacity-90 min-w-[120px] flex items-center justify-center gap-1"
              disabled={loading}
            >
              {loading ? <><SmallSpinner /><span>Submit</span></> : <span>Submit</span>}
            </button>
          </div>

        </div>
      </div>
    </div>
  );
}
