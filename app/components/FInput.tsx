"use client";

import React from "react";

interface FInputProps {
  label?: string;
  value: string;
  onChange?: (v: string) => void;
  onBlur?: (e?: React.FocusEvent<HTMLInputElement>) => void;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  placeholder?: string;
  type?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  hasError?: boolean;
  rows?: number;
}

export default function FInput({
  label,
  value,
  onChange,
  onBlur,
  onKeyDown,
  placeholder = "",
  type = "text",
  disabled = false,
  readOnly = false,
  required = false,
  hasError = false,
  rows,
}: FInputProps) {
  const baseCls = [
    "w-full px-2.5 py-1.5 text-xs text-slate-800 border rounded-lg transition",
    "focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400",
    "disabled:bg-slate-50 disabled:text-slate-400",
    readOnly
      ? "bg-slate-50 text-slate-500 cursor-default focus:ring-0 border-slate-200"
      : hasError
        ? "border-red-400 bg-red-50"
        : "border-slate-200 bg-white",
  ].join(" ");

  const field = rows ? (
    <textarea
      rows={rows}
      value={value ?? ""}
      readOnly={readOnly}
      disabled={disabled}
      placeholder={placeholder}
      onChange={onChange ? (e) => onChange(e.target.value) : undefined}
      className={`${baseCls} resize-none`}
    />
  ) : (
    <input
      type={type}
      value={value ?? ""}
      readOnly={readOnly}
      disabled={disabled}
      placeholder={placeholder}
      onChange={onChange ? (e) => onChange(e.target.value) : undefined}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      className={baseCls}
    />
  );

  if (!label) return field;

  return (
    <div className="flex flex-col gap-1">
      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
        {label}
        {required && <span className="text-red-500 ml-1">*</span>}
      </label>
      {field}
    </div>
  );
}
