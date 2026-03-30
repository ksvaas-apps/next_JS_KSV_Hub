"use client";

import { useState } from "react";
import Link from "next/link";

// ─── Sample nav items used across all demos ───────────────────────────────────
const SAMPLE_ITEMS = [
  { label: "Dashboard", href: "#", icon: "📊", children: [] },
  {
    label: "Finance",
    href: "#",
    icon: "💰",
    children: [
      { label: "Accounts", href: "#" },
      { label: "Institutions", href: "#" },
      { label: "Statement Import", href: "#" },
    ],
  },
  {
    label: "GST",
    href: "#",
    icon: "📋",
    children: [
      { label: "Invoices", href: "#" },
      { label: "Verification", href: "#" },
      { label: "Reconciliation", href: "#" },
    ],
  },
  { label: "Tasks", href: "#", icon: "✓", children: [] },
  {
    label: "Admin",
    href: "#",
    icon: "⚙️",
    children: [
      { label: "Users", href: "#" },
      { label: "Settings", href: "#" },
    ],
  },
];

// ═══════════════════════════════════════════════════════════════════════════════
// 1. SIDEBAR — Collapsible vertical sidebar (current style)
// ═══════════════════════════════════════════════════════════════════════════════
function SidebarNav() {
  const [expanded, setExpanded] = useState(true);
  const [openGroup, setOpenGroup] = useState<string | null>("Finance");
  const [active, setActive] = useState("Statement Import");

  return (
    <div className="flex h-[480px] border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-sm">
      <aside
        className={`flex flex-col bg-white border-r border-slate-200 transition-all duration-200 ${
          expanded ? "w-56" : "w-16"
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-slate-100">
          {expanded && (
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-indigo-600 flex items-center justify-center">
                <span className="text-white font-bold text-sm">K</span>
              </div>
              <span className="text-sm font-bold text-slate-800">KSV Hub</span>
            </div>
          )}
          <button
            onClick={() => setExpanded(!expanded)}
            className="p-1.5 hover:bg-slate-100 rounded-lg transition"
          >
            <svg className="w-4 h-4 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              {expanded ? (
                <>
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </>
              ) : (
                <>
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <line x1="3" y1="12" x2="21" y2="12" />
                  <line x1="3" y1="18" x2="21" y2="18" />
                </>
              )}
            </svg>
          </button>
        </div>

        {/* Items */}
        <nav className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {SAMPLE_ITEMS.map((item) => {
            const hasChildren = item.children.length > 0;
            const isOpen = openGroup === item.label;
            const isActive = active === item.label;

            return (
              <div key={item.label}>
                <button
                  onClick={() => {
                    if (hasChildren) setOpenGroup(isOpen ? null : item.label);
                    else setActive(item.label);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-all ${
                    isActive && !hasChildren
                      ? "bg-indigo-50 text-indigo-700 font-semibold"
                      : "text-slate-600 hover:bg-slate-50"
                  } ${!expanded ? "justify-center" : ""}`}
                >
                  <span className="text-base shrink-0">{item.icon}</span>
                  {expanded && (
                    <>
                      <span className="flex-1 text-left">{item.label}</span>
                      {hasChildren && (
                        <svg
                          className={`w-3.5 h-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={2}
                        >
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      )}
                    </>
                  )}
                </button>
                {hasChildren && isOpen && expanded && (
                  <div className="ml-4 mt-0.5 space-y-0.5 border-l-2 border-slate-100 pl-3">
                    {item.children.map((child) => (
                      <button
                        key={child.label}
                        onClick={() => setActive(child.label)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs transition ${
                          active === child.label
                            ? "bg-indigo-50 text-indigo-700 font-semibold"
                            : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {child.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </aside>

      {/* Demo content area */}
      <div className="flex-1 flex items-center justify-center text-slate-300 text-sm">
        Page Content → <span className="ml-1 font-semibold text-indigo-500">{active}</span>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// 2. TOP NAVBAR — Horizontal top navigation with dropdowns
// ═══════════════════════════════════════════════════════════════════════════════
function TopNav() {
  const [active, setActive] = useState("Dashboard");
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);

  return (
    <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-sm">
      <nav className="bg-indigo-900 text-white px-4 py-0 flex items-center gap-1">
        {/* Brand */}
        <div className="flex items-center gap-2 pr-4 mr-2 border-r border-indigo-700 py-3">
          <div className="w-7 h-7 bg-white rounded-lg flex items-center justify-center">
            <span className="text-indigo-900 font-bold text-xs">K</span>
          </div>
          <span className="text-sm font-bold">KSV Hub</span>
        </div>

        {SAMPLE_ITEMS.map((item) => {
          const hasChildren = item.children.length > 0;
          const isOpen = openDropdown === item.label;

          return (
            <div key={item.label} className="relative">
              <button
                onClick={() => {
                  if (hasChildren) setOpenDropdown(isOpen ? null : item.label);
                  else { setActive(item.label); setOpenDropdown(null); }
                }}
                onMouseEnter={() => hasChildren && setOpenDropdown(item.label)}
                onMouseLeave={() => hasChildren && setOpenDropdown(null)}
                className={`flex items-center gap-1.5 px-3 py-3 text-xs font-medium transition rounded-t-lg ${
                  active === item.label
                    ? "bg-white/15 text-white"
                    : "text-indigo-200 hover:text-white hover:bg-white/10"
                }`}
              >
                {item.label}
                {hasChildren && (
                  <svg className={`w-3 h-3 transition-transform ${isOpen ? "rotate-180" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                )}
              </button>
              {hasChildren && isOpen && (
                <div
                  className="absolute top-full left-0 mt-0 bg-white rounded-b-lg rounded-br-lg shadow-xl border border-slate-200 min-w-[160px] py-1 z-50"
                  onMouseEnter={() => setOpenDropdown(item.label)}
                  onMouseLeave={() => setOpenDropdown(null)}
                >
                  {item.children.map((child) => (
                    <button
                      key={child.label}
                      onClick={() => { setActive(child.label); setOpenDropdown(null); }}
                      className={`w-full text-left px-4 py-2 text-xs transition ${
                        active === child.label
                          ? "bg-indigo-50 text-indigo-700 font-semibold"
                          : "text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {child.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}

        {/* User area */}
        <div className="ml-auto flex items-center gap-2 py-3">
          <div className="w-7 h-7 bg-indigo-700 border border-indigo-500 rounded-full flex items-center justify-center text-[10px] font-bold">
            JD
          </div>
        </div>
      </nav>

      <div className="h-64 flex items-center justify-center text-slate-300 text-sm">
        Page Content → <span className="ml-1 font-semibold text-indigo-500">{active}</span>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// 3. ICON SIDEBAR + TOP BREADCRUMB — Thin icon rail + header
// ═══════════════════════════════════════════════════════════════════════════════
function IconRailNav() {
  const [active, setActive] = useState("Dashboard");
  const [hovered, setHovered] = useState<string | null>(null);

  return (
    <div className="flex h-[480px] border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-sm">
      {/* Icon rail */}
      <aside className="w-16 bg-slate-900 flex flex-col items-center py-4 gap-1">
        <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center mb-4">
          <span className="text-white font-bold text-sm">K</span>
        </div>
        {SAMPLE_ITEMS.map((item) => {
          const isActive = active === item.label || item.children.some((c) => active === c.label);
          return (
            <div key={item.label} className="relative">
              <button
                onClick={() => setActive(item.label)}
                onMouseEnter={() => setHovered(item.label)}
                onMouseLeave={() => setHovered(null)}
                className={`w-10 h-10 rounded-xl flex items-center justify-center text-base transition ${
                  isActive
                    ? "bg-indigo-600 shadow-lg shadow-indigo-500/30"
                    : "text-slate-400 hover:bg-slate-800"
                }`}
              >
                {item.icon}
              </button>
              {/* Flyout */}
              {hovered === item.label && item.children.length > 0 && (
                <div
                  className="absolute left-full top-0 ml-2 bg-white rounded-xl shadow-xl border border-slate-200 py-2 min-w-[160px] z-50"
                  onMouseEnter={() => setHovered(item.label)}
                  onMouseLeave={() => setHovered(null)}
                >
                  <p className="px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">{item.label}</p>
                  {item.children.map((child) => (
                    <button
                      key={child.label}
                      onClick={() => { setActive(child.label); setHovered(null); }}
                      className={`w-full text-left px-3 py-1.5 text-xs transition ${
                        active === child.label
                          ? "bg-indigo-50 text-indigo-700 font-semibold"
                          : "text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {child.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </aside>

      {/* Content */}
      <div className="flex-1 flex flex-col">
        <div className="border-b border-slate-100 px-4 py-3 flex items-center gap-2 text-xs text-slate-400">
          <span className="text-slate-600 font-medium">{active}</span>
        </div>
        <div className="flex-1 flex items-center justify-center text-slate-300 text-sm">
          Page Content → <span className="ml-1 font-semibold text-indigo-500">{active}</span>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// 4. TAB BAR — Horizontal tabs below header
// ═══════════════════════════════════════════════════════════════════════════════
function TabBarNav() {
  const [activeGroup, setActiveGroup] = useState("Finance");
  const [activeChild, setActiveChild] = useState("Accounts");
  const groups = SAMPLE_ITEMS.filter((i) => i.children.length > 0);

  return (
    <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-sm">
      {/* Header */}
      <div className="bg-indigo-900 text-white px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 bg-white rounded-lg flex items-center justify-center">
            <span className="text-indigo-900 font-bold text-xs">K</span>
          </div>
          <span className="text-sm font-bold">KSV Hub</span>
        </div>
        <div className="w-7 h-7 bg-indigo-700 border border-indigo-500 rounded-full flex items-center justify-center text-[10px] font-bold">
          JD
        </div>
      </div>

      {/* Group tabs */}
      <div className="border-b border-slate-200 bg-slate-50 px-4 flex gap-0.5">
        {groups.map((g) => (
          <button
            key={g.label}
            onClick={() => { setActiveGroup(g.label); setActiveChild(g.children[0]?.label ?? ""); }}
            className={`px-4 py-2.5 text-xs font-medium transition border-b-2 -mb-px ${
              activeGroup === g.label
                ? "border-indigo-600 text-indigo-700 bg-white rounded-t-lg"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            <span className="mr-1.5">{g.icon}</span>
            {g.label}
          </button>
        ))}
      </div>

      {/* Sub tabs */}
      <div className="border-b border-slate-100 bg-white px-4 flex gap-4">
        {groups
          .find((g) => g.label === activeGroup)
          ?.children.map((child) => (
            <button
              key={child.label}
              onClick={() => setActiveChild(child.label)}
              className={`px-1 py-2 text-xs transition border-b-2 -mb-px ${
                activeChild === child.label
                  ? "border-indigo-500 text-indigo-700 font-semibold"
                  : "border-transparent text-slate-400 hover:text-slate-600"
              }`}
            >
              {child.label}
            </button>
          ))}
      </div>

      <div className="h-48 flex items-center justify-center text-slate-300 text-sm">
        Page Content → <span className="ml-1 font-semibold text-indigo-500">{activeChild}</span>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// 5. SIDEBAR + TOP HEADER COMBO — Two-level: sidebar groups, top for children
// ═══════════════════════════════════════════════════════════════════════════════
function SidebarTopCombo() {
  const [activeGroup, setActiveGroup] = useState("Finance");
  const [activeChild, setActiveChild] = useState("Accounts");
  const groups = SAMPLE_ITEMS.filter((i) => i.children.length > 0);

  return (
    <div className="flex h-[480px] border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-sm">
      {/* Left sidebar — groups only */}
      <aside className="w-48 bg-slate-50 border-r border-slate-200 flex flex-col">
        <div className="p-4 flex items-center gap-2 border-b border-slate-200">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-500 to-indigo-600 flex items-center justify-center">
            <span className="text-white font-bold text-xs">K</span>
          </div>
          <span className="text-sm font-bold text-slate-800">KSV Hub</span>
        </div>
        <nav className="flex-1 p-2 space-y-0.5 overflow-y-auto">
          {SAMPLE_ITEMS.map((item) => (
            <button
              key={item.label}
              onClick={() => {
                setActiveGroup(item.label);
                setActiveChild(item.children[0]?.label ?? item.label);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm transition ${
                activeGroup === item.label
                  ? "bg-indigo-100 text-indigo-800 font-semibold"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <span className="text-base">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </nav>
      </aside>

      {/* Right side */}
      <div className="flex-1 flex flex-col">
        {/* Sub-nav header */}
        {groups.find((g) => g.label === activeGroup)?.children.length ? (
          <div className="border-b border-slate-100 px-4 py-0 flex gap-4 bg-white">
            {groups
              .find((g) => g.label === activeGroup)
              ?.children.map((child) => (
                <button
                  key={child.label}
                  onClick={() => setActiveChild(child.label)}
                  className={`px-1 py-3 text-xs transition border-b-2 -mb-px ${
                    activeChild === child.label
                      ? "border-indigo-500 text-indigo-700 font-semibold"
                      : "border-transparent text-slate-400 hover:text-slate-600"
                  }`}
                >
                  {child.label}
                </button>
              ))}
          </div>
        ) : (
          <div className="border-b border-slate-100 px-4 py-3 text-xs font-semibold text-slate-600">
            {activeGroup}
          </div>
        )}

        <div className="flex-1 flex items-center justify-center text-slate-300 text-sm">
          Page Content → <span className="ml-1 font-semibold text-indigo-500">{activeChild}</span>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// 6. BOTTOM TAB BAR — Mobile-style bottom navigation
// ═══════════════════════════════════════════════════════════════════════════════
function BottomTabNav() {
  const [active, setActive] = useState("Dashboard");

  return (
    <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-sm flex flex-col h-[400px]">
      {/* Header */}
      <div className="bg-indigo-900 text-white px-4 py-3 flex items-center gap-2">
        <div className="w-7 h-7 bg-white rounded-lg flex items-center justify-center">
          <span className="text-indigo-900 font-bold text-xs">K</span>
        </div>
        <span className="text-sm font-bold">KSV Hub</span>
      </div>

      {/* Content */}
      <div className="flex-1 flex items-center justify-center text-slate-300 text-sm">
        Page Content → <span className="ml-1 font-semibold text-indigo-500">{active}</span>
      </div>

      {/* Bottom bar */}
      <div className="border-t border-slate-200 bg-white px-2 py-1.5 flex justify-around">
        {SAMPLE_ITEMS.map((item) => {
          const isActive = active === item.label;
          return (
            <button
              key={item.label}
              onClick={() => setActive(item.label)}
              className={`flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl transition ${
                isActive ? "text-indigo-600" : "text-slate-400 hover:text-slate-600"
              }`}
            >
              <span className={`text-lg ${isActive ? "scale-110" : ""} transition`}>{item.icon}</span>
              <span className={`text-[10px] ${isActive ? "font-bold" : "font-medium"}`}>{item.label}</span>
              {isActive && <div className="w-1 h-1 rounded-full bg-indigo-600 mt-0.5" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// PAGE
// ═══════════════════════════════════════════════════════════════════════════════
export default function NavOptionsPage() {
  return (
    <div className="min-h-screen bg-slate-50 p-8">
      <div className="max-w-5xl mx-auto space-y-12">

        {/* Page title */}
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Navigation Options</h1>
          <p className="text-sm text-slate-500 mt-1">
            Interactive demos of 6 different navigation patterns. Click around to see how each one works.
          </p>
        </div>

        {/* 1. Sidebar */}
        <section>
          <div className="mb-3">
            <h2 className="text-lg font-bold text-slate-800">1. Collapsible Sidebar</h2>
            <p className="text-xs text-slate-500">Vertical sidebar with expand/collapse toggle, nested groups, and active highlighting. <span className="font-semibold text-indigo-600">(Current style)</span></p>
          </div>
          <SidebarNav />
        </section>

        {/* 2. Top Navbar */}
        <section>
          <div className="mb-3">
            <h2 className="text-lg font-bold text-slate-800">2. Top Navbar with Dropdowns</h2>
            <p className="text-xs text-slate-500">Horizontal navigation bar at the top. Groups open dropdown menus on hover/click.</p>
          </div>
          <TopNav />
        </section>

        {/* 3. Icon Rail */}
        <section>
          <div className="mb-3">
            <h2 className="text-lg font-bold text-slate-800">3. Icon Rail + Flyout</h2>
            <p className="text-xs text-slate-500">Thin icon-only sidebar with flyout submenus on hover. Maximizes content space.</p>
          </div>
          <IconRailNav />
        </section>

        {/* 4. Tab Bar */}
        <section>
          <div className="mb-3">
            <h2 className="text-lg font-bold text-slate-800">4. Horizontal Tab Bars</h2>
            <p className="text-xs text-slate-500">Two-level tab navigation below the header. Group tabs on top, child tabs below.</p>
          </div>
          <TabBarNav />
        </section>

        {/* 5. Sidebar + Top Combo */}
        <section>
          <div className="mb-3">
            <h2 className="text-lg font-bold text-slate-800">5. Sidebar + Top Header Combo</h2>
            <p className="text-xs text-slate-500">Left sidebar for module groups, horizontal sub-nav at the top for children within each group.</p>
          </div>
          <SidebarTopCombo />
        </section>

        {/* 6. Bottom Tab Bar */}
        <section>
          <div className="mb-3">
            <h2 className="text-lg font-bold text-slate-800">6. Bottom Tab Bar</h2>
            <p className="text-xs text-slate-500">Mobile-style bottom navigation. Good for touch interfaces or simplified layouts.</p>
          </div>
          <BottomTabNav />
        </section>

      </div>
    </div>
  );
}
