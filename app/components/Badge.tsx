"use client";

import React from "react";

export type BadgeColor = "emerald" | "red" | "indigo" | "slate" | "amber";

const COLOR_CLS: Record<BadgeColor, string> = {
  emerald: "bg-emerald-50 text-emerald-700",
  red:     "bg-red-50 text-red-600",
  indigo:  "bg-indigo-50 text-indigo-700",
  slate:   "bg-slate-100 text-slate-500",
  amber:   "bg-amber-50 text-amber-700",
};

/** Generic colour badge. Accepts either `text` prop or children. */
export function Badge({
  color = "slate",
  text,
  children,
}: {
  color?: BadgeColor;
  text?: string;
  children?: React.ReactNode;
}) {
  return (
    <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${COLOR_CLS[color]}`}>
      {text ?? children}
    </span>
  );
}

/** Task-status badge — derives colour from label keywords. */
export function StatusBadge({ label }: { label: string }) {
  const l = (label ?? "").toLowerCase();
  let cls = "bg-slate-100 text-slate-600";
  if      (l.includes("open") || l.includes("new"))                              cls = "bg-blue-100 text-blue-700";
  else if (l.includes("progress"))                                               cls = "bg-yellow-100 text-yellow-700";
  else if (l.includes("review submitted"))                                       cls = "bg-orange-100 text-orange-700";
  else if (l.includes("review completed") || l.includes("completed") || l.includes("done")) cls = "bg-green-100 text-green-700";
  else if (l.includes("return") || l.includes("correction"))                    cls = "bg-red-100 text-red-700";
  else if (l.includes("closed"))                                                 cls = "bg-gray-100 text-gray-500";
  return (
    <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${cls}`}>
      {label || "—"}
    </span>
  );
}
