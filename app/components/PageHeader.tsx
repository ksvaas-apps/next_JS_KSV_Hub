"use client";

import { ReactNode, useState, useEffect } from "react";
import { useSecureSession as useSession } from "@/app/hooks/useSecureSession";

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
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  const stickyClass = sticky
    ? "sticky top-0 z-40 bg-white/80 backdrop-blur-xl"
    : "bg-white";

  return (
    <header
      className={`${stickyClass} border-b border-slate-200 shadow-sm shrink-0`}
    >
      <div className="flex items-center gap-4 px-6 py-2 flex-wrap">
        {/* Left: KSV Logo + Category/Title */}
        <div className="flex items-center gap-3 shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {showLogos && <img src="/KSV_AAS.png" alt="KSV" className="h-8 object-contain" />}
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

        {/* Right: children + User info + CA logo (pushed to far right) */}
        <div className="flex items-center gap-3 ml-auto shrink-0">
          {children && (
            <>
              {children}
              <div className="h-5 w-px bg-slate-200 mx-1 shrink-0" />
            </>
          )}
          {showUserInfo && (
            <div className="text-right">
              <p className="text-xs text-slate-400">Logged in as</p>
              <p className="text-xs font-semibold text-slate-700" suppressHydrationWarning>
                {mounted ? (session?.user?.name || "User") : ""}
              </p>
            </div>
          )}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {showLogos && <img src="/CALogo.png" alt="CA India" className="h-8 object-contain" />}
        </div>
      </div>
    </header>
  );
}
