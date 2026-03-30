"use client";

import { useState, useEffect, ReactNode } from "react";
import { useSession } from "next-auth/react";

interface PageHeaderProps {
  category: string;
  title: string;
  showLogos?: boolean;
  showUserInfo?: boolean;
  sticky?: boolean;
  children?: ReactNode;
}

export default function PageHeader({
  category,
  title,
  showLogos = true,
  showUserInfo = true,
  sticky = false,
  children,
}: PageHeaderProps) {
  const { data: session } = useSession();
  const [ksvLogo, setKsvLogo] = useState<string | null>(null);
  const [caLogo, setCaLogo] = useState<string | null>(null);

  useEffect(() => {
    if (!showLogos) return;
    (async () => {
      try {
        const res = await fetch("/api/files/list?bucket=common");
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
      } catch {}
    })();
  }, [showLogos]);

  const stickyClass = sticky
    ? "sticky top-0 z-40 bg-white/80 backdrop-blur-xl"
    : "bg-white";

  return (
    <header
      className={`${stickyClass} border-b border-slate-200 shadow-sm shrink-0`}
    >
      <div className="flex items-center gap-4 px-6 py-2 flex-wrap">
        {/* Left: Logo + Category/Title */}
        <div className="flex items-center gap-3 shrink-0">
          {showLogos &&
            (ksvLogo ? (
              <img src={ksvLogo} alt="KSV" className="h-8 object-contain" />
            ) : (
              <div className="h-8 w-24 bg-slate-200 animate-pulse rounded" />
            ))}
          <div className="h-5 w-px bg-slate-300" />
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest">
              {category}
            </p>
            <p className="text-sm font-bold text-slate-800 leading-tight">
              {title}
            </p>
          </div>
        </div>

        {/* Middle: Optional children (filters, etc.) */}
        {children && (
          <>
            <div className="h-5 w-px bg-slate-200 mx-1 shrink-0" />
            {children}
          </>
        )}

        {/* Right: User info + CA logo (pushed to far right) */}
        <div className="flex items-center gap-3 ml-auto shrink-0">
          {showUserInfo && (
            <div className="text-right">
              <p className="text-xs text-slate-400">Logged in as</p>
              <p className="text-xs font-semibold text-slate-700">
                {session?.user?.name || "User"}
              </p>
            </div>
          )}
          {showLogos &&
            (caLogo ? (
              <img src={caLogo} alt="CA" className="h-8 object-contain" />
            ) : (
              <div className="h-8 w-20 bg-slate-200 animate-pulse rounded" />
            ))}
        </div>
      </div>
    </header>
  );
}
