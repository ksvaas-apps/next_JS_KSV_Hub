import React from "react";

export default function LoadingCard({ text = "Loading...", className = "" }: { text?: string; className?: string }) {
  return (
    <div className={`bg-white rounded-2xl shadow-sm border border-slate-200 flex items-center justify-center py-16 ${className}`}>
      <div className="text-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600 mx-auto mb-3"></div>
        <p className="text-slate-500 text-xs">{text}</p>
      </div>
    </div>
  );
}
