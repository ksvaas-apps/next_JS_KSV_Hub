"use client";

import { useState, useCallback, useRef } from "react";

export type ToastType = "success" | "error" | "warning" | "info";
export interface Toast { id: number; msg: string; type: ToastType; }

const TOAST_BG: Record<ToastType, string> = {
  success: "bg-emerald-600",
  error:   "bg-red-600",
  warning: "bg-amber-500",
  info:    "bg-indigo-600",
};

/**
 * Array-based toast hook — supports multiple simultaneous toasts.
 * Call signature: showToast(type, message)
 */
export function useToast(durationMs = 4000) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const counter = useRef(0);

  const showToast = useCallback(
    (type: ToastType, msg: string) => {
      const id = ++counter.current;
      setToasts(p => [...p, { id, msg, type }]);
      setTimeout(() => setToasts(p => p.filter(t => t.id !== id)), durationMs);
    },
    [durationMs],
  );

  return { toasts, showToast };
}

export function ToastContainer({ toasts }: { toasts: Toast[] }) {
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
      {toasts.map(t => (
        <div
          key={t.id}
          className={`${TOAST_BG[t.type]} text-white px-4 py-2 rounded-lg shadow-lg text-sm max-w-xs`}
        >
          {t.msg}
        </div>
      ))}
    </div>
  );
}
