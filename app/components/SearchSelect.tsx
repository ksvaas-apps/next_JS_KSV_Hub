"use client";

import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";

interface SearchSelectProps {
  value: string;
  options: { label: string; value: string | number }[];
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
  hasError?: boolean;
  /** Renders a labelled wrapper div above the select */
  label?: string;
  /** Extra class applied to the outermost container */
  className?: string;
  /** Renders a static read-only text div instead of a dropdown */
  readOnly?: boolean;
}

export default function SearchSelect({
  value,
  options,
  onChange,
  placeholder,
  disabled,
  loading,
  hasError,
  label,
  className = "",
  readOnly,
}: SearchSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [portalStyle, setPortalStyle] = useState<React.CSSProperties>({});
  const [mounted, setMounted] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Guard against SSR (createPortal needs document)
  useEffect(() => setMounted(true), []);

  // Auto-select when exactly one option is available and nothing is selected
  useEffect(() => {
    if (options.length === 1 && !value && !disabled && !loading) {
      onChange(String(options[0].value));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options, disabled, loading]);

  // Close on outside click — must check both trigger and portal list
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      const target = e.target as Node;
      if (!ref.current?.contains(target) && !listRef.current?.contains(target)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // Close dropdown when an ancestor (outside the list) scrolls
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      // Don't close if the scroll happened inside the portal dropdown list itself
      if (listRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    window.addEventListener("scroll", close, true);
    return () => window.removeEventListener("scroll", close, true);
  }, [open]);

  // Compute fixed position for portal dropdown when it opens.
  // Opens below the trigger by default; flips above if there isn't enough
  // room below (dropdown height capped at 192px = max-h-48).
  useEffect(() => {
    if (open && ref.current) {
      const rect = ref.current.getBoundingClientRect();
      const DROPDOWN_MAX_H = 192; // matches max-h-48
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      const openAbove = spaceBelow < DROPDOWN_MAX_H + 8 && spaceAbove > spaceBelow;

      setPortalStyle(
        openAbove
          ? {
              position: "fixed",
              bottom: window.innerHeight - rect.top + 2,
              left: rect.left,
              width: rect.width,
              zIndex: 9999,
            }
          : {
              position: "fixed",
              top: rect.bottom + 2,
              left: rect.left,
              width: rect.width,
              zIndex: 9999,
            }
      );
    }
  }, [open]);

  // Reset active index when filtered list changes
  const filtered = search
    ? options.filter((o) => o.label.toLowerCase().includes(search.toLowerCase()))
    : options;

  useEffect(() => {
    setActiveIndex(-1);
  }, [search]);

  // Scroll active item into view
  useEffect(() => {
    if (activeIndex < 0 || !listRef.current) return;
    const item = listRef.current.children[activeIndex] as HTMLElement | undefined;
    item?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const selectedLabel = options.find((o) => String(o.value) === value)?.label ?? "";

  // ── Read-only mode ────────────────────────────────────────────────
  if (readOnly) {
    return (
      <div className={`w-full px-3 py-1.5 text-xs text-slate-800 border border-slate-100 rounded-lg bg-slate-50 ${className}`}>
        {selectedLabel || value || "—"}
      </div>
    );
  }

  const isDisabled = disabled || loading;

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const idx = activeIndex >= 0 ? activeIndex : (filtered.length === 1 ? 0 : -1);
      if (idx >= 0) {
        onChange(String(filtered[idx].value));
        setOpen(false);
        setSearch("");
      }
    } else if (e.key === "Escape") {
      setOpen(false);
      setSearch("");
    }
    // ArrowLeft / ArrowRight / Home / End: default browser cursor movement in input — no preventDefault
  }

  // ── Dropdown ──────────────────────────────────────────────────────
  const dropdown = (
    <div ref={ref} className={`relative ${className}`}>
      {/* Trigger */}
      <div
        onClick={() => { if (!isDisabled) { setOpen((p) => !p); setSearch(""); setActiveIndex(-1); } }}
        className={`w-full px-2.5 py-1.5 text-xs border rounded-lg bg-white flex items-center justify-between transition
          ${isDisabled
            ? "bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed"
            : hasError
              ? "border-red-400 bg-red-50 text-slate-800 hover:border-red-500 cursor-pointer"
              : "border-slate-200 text-slate-800 hover:border-indigo-300 cursor-pointer"
          }`}
      >
        {open ? (
          <input
            autoFocus
            value={search}
            onChange={(e) => { setSearch(e.target.value); e.stopPropagation(); }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleKeyDown}
            placeholder="Search…"
            className="flex-1 outline-none bg-transparent text-xs text-slate-800 min-w-0"
          />
        ) : (
          <span className={`truncate ${value ? "text-slate-800" : "text-slate-400"}`}>
            {loading ? "Loading…" : (value ? selectedLabel : (placeholder ?? "Select…"))}
          </span>
        )}
        <span className="flex items-center gap-0.5 ml-1 shrink-0">
          {value && !isDisabled && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onChange(""); setOpen(false); setSearch(""); }}
              className="text-slate-300 hover:text-red-400 transition leading-none"
              tabIndex={-1}
              aria-label="Clear"
            >✕</button>
          )}
          <svg className="w-3 h-3 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </span>
      </div>

      {/* Options list — rendered via portal to escape overflow:hidden ancestors */}
      {open && !isDisabled && mounted && createPortal(
        <div ref={listRef} style={portalStyle} onScroll={(e) => e.stopPropagation()} className="bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="px-3 py-2 text-xs text-slate-400">No results</div>
          ) : (
            filtered.map((o, idx) => (
              <div
                key={`${String(o.value)}_${idx}`}
                onMouseDown={(e) => { e.preventDefault(); onChange(String(o.value)); setOpen(false); setSearch(""); }}
                className={`px-3 py-2 text-xs cursor-pointer transition
                  ${idx === activeIndex
                    ? "bg-indigo-100 text-indigo-700 font-semibold"
                    : String(o.value) === value
                      ? "bg-indigo-50 text-indigo-700 font-semibold"
                      : "text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                  }`}
              >
                {o.label}
              </div>
            ))
          )}
        </div>,
        document.body
      )}
    </div>
  );

  // ── With label wrapper ────────────────────────────────────────────
  if (label) {
    return (
      <div className="flex flex-col gap-1">
        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{label}</label>
        {dropdown}
      </div>
    );
  }

  return dropdown;
}
