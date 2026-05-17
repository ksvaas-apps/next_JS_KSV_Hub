"use client";

import SearchSelect from "@/app/components/SearchSelect";

interface GstClientSelectProps {
  /** Current selected value (client_id as string, or "" for none) */
  value: string;
  /** Options for the dropdown (already filtered/mapped by the page) */
  options: { label: string; value: string | number }[];
  onChange: (v: string) => void;
  includeInactive: boolean;
  onIncludeInactiveChange: (v: boolean) => void;
  loading?: boolean;
  disabled?: boolean;
  placeholder?: string;
  /** Label text shown above the select. Defaults to "Client" */
  label?: string;
  /** Tailwind class for the wrapper div. Defaults to "w-44" */
  className?: string;
}

/**
 * Renders a labelled Client dropdown with an "Incl. inactive" toggle checkbox.
 * Pair with `useGstClients` from `@/app/gst/lib/gstClients` to manage data.
 */
export default function GstClientSelect({
  value,
  options,
  onChange,
  includeInactive,
  onIncludeInactiveChange,
  loading,
  disabled,
  placeholder = "Select client",
  label = "Client",
  className = "w-44",
}: GstClientSelectProps) {
  return (
    <div className={className}>
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
          {label}
        </span>
        <label className="flex items-center gap-1 text-[10px] text-slate-400 cursor-pointer">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(e) => onIncludeInactiveChange(e.target.checked)}
            className="w-3 h-3 accent-indigo-500"
          />
          Incl. inactive
        </label>
      </div>
      <SearchSelect
        value={value}
        options={options}
        onChange={onChange}
        placeholder={placeholder}
        loading={loading}
        disabled={disabled}
      />
    </div>
  );
}
