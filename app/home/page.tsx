import { auth, signOut } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : undefined,
  max: 3,
});

// ─── Navigation module definitions ────────────────────────────────────────────
const NAV_MODULES = [
  {
    title: "Mails",
    description: "View, reply, and manage all client communications",
    href: "/mails",
    icon: (
      <svg className="w-7 h-7 text-blue-600" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75" />
      </svg>
    ),
    iconBg: "bg-blue-50",
    cardBorder: "border-blue-200 hover:border-blue-600 hover:shadow-md cursor-pointer",
    active: true,
    badge: null,
  },
  {
    title: "Tasks",
    description: "Create and track tasks linked to client mails",
    href: "#",
    icon: (
      <svg className="w-7 h-7 text-gray-400" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25Z" />
      </svg>
    ),
    iconBg: "bg-gray-50",
    cardBorder: "border-gray-200 cursor-not-allowed",
    active: false,
    badge: "Coming Soon",
  },
  {
    title: "Clients",
    description: "Manage client profiles and contact information",
    href: "#",
    icon: (
      <svg className="w-7 h-7 text-gray-400" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z" />
      </svg>
    ),
    iconBg: "bg-gray-50",
    cardBorder: "border-gray-200 cursor-not-allowed",
    active: false,
    badge: "Coming Soon",
  },
  {
    title: "Financial Institutions",
    description: "Manage banks and their branches using IFSC codes",
    href: "/fin-institutions",
    icon: (
      <svg className="w-7 h-7 text-emerald-600" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 21v-8.25M15.75 21v-8.25M8.25 21v-8.25M3 9l9-6 9 6m-1.5 12V10.332A48.36 48.36 0 0 0 12 9.75c-2.551 0-5.056.2-7.5.582V21M3 21h18M12 6.75h.008v.008H12V6.75Z" />
      </svg>
    ),
    iconBg: "bg-emerald-50",
    cardBorder: "border-emerald-200 hover:border-emerald-600 hover:shadow-md cursor-pointer",
    active: true,
    badge: null,
  },
  {
    title: "Reports",
    description: "Analytics and performance reports for your practice",
    href: "#",
    icon: (
      <svg className="w-7 h-7 text-gray-400" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z" />
      </svg>
    ),
    iconBg: "bg-gray-50",
    cardBorder: "border-gray-200 cursor-not-allowed",
    active: false,
    badge: "Coming Soon",
  },
];

// ─── Sign-out server action ────────────────────────────────────────────────────
async function handleSignOut() {
  "use server";
  // Record logout time BEFORE the session is destroyed
  try {
    const session = await auth();
    if (session?.user?.email) {
      const r = await pool.query(
        `SELECT user_id FROM sysadmin.user_t WHERE LOWER(user_name) = LOWER($1)`,
        [session.user.email]
      );
      if (r.rows.length > 0) {
        await pool.query(
          `UPDATE sysadmin.user_login_log_t
             SET logout_time = NOW()
           WHERE log_id = (
             SELECT log_id FROM sysadmin.user_login_log_t
             WHERE user_id = $1 AND logout_time IS NULL
             ORDER BY login_time DESC
             LIMIT 1
           )`,
          [r.rows[0].user_id]
        );
      }
    }
  } catch { /* non-blocking — never prevent sign-out due to logging */ }
  await signOut({ redirectTo: "/" });
}

// ─── Greeting helper ──────────────────────────────────────────────────────────
function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good Morning";
  if (hour < 17) return "Good Afternoon";
  return "Good Evening";
}

// ─── Page (Server Component) ──────────────────────────────────────────────────
export default async function HomePage() {
  const session = await auth();
  if (!session) redirect("/");

  const fullName = session.user?.name ?? session.user?.email ?? "User";
  const firstName = fullName.split(" ")[0];
  const initials = fullName
    .split(" ")
    .map((w) => w[0])
    .join("")
    .substring(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen bg-indigo-50">

      {/* ── Header ── */}
      <header className="bg-indigo-900 text-white px-6 py-4 shadow-lg sticky top-0 z-10">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">

          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-white rounded-lg flex items-center justify-center flex-shrink-0">
              <svg className="w-5 h-5 text-indigo-900" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z" />
              </svg>
            </div>
            <span className="text-lg font-bold tracking-wide">KSV Hub</span>
          </div>

          {/* User + sign-out */}
          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <p className="text-sm font-semibold leading-tight">{fullName}</p>
              <p className="text-xs text-indigo-300 leading-tight">{session.user?.email}</p>
            </div>

            {/* Avatar */}
            <div className="w-9 h-9 bg-indigo-700 border-2 border-indigo-500 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0">
              {initials}
            </div>

            {/* Sign out form (server action) */}
            <form action={handleSignOut}>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg text-sm font-medium bg-indigo-700 hover:bg-indigo-600 transition-colors focus:outline-none focus:ring-2 focus:ring-white/40"
              >
                Sign Out
              </button>
            </form>
          </div>

        </div>
      </header>

      {/* ── Hero banner ── */}
      <div className="bg-indigo-900 text-white pb-20 pt-10 px-6">
        <div className="max-w-6xl mx-auto">
          <h1 className="text-2xl font-bold">
            {getGreeting()}, {firstName} 👋
          </h1>
          <p className="text-indigo-300 mt-1 text-sm">
            Welcome to KSV Hub — your centralized practice management dashboard.
          </p>
        </div>
      </div>

      {/* ── Navigation cards ── */}
      <div className="max-w-6xl mx-auto px-6 -mt-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {NAV_MODULES.map((mod) => {
            const cardClass = `relative bg-white rounded-2xl border-2 shadow-sm p-6 transition-all ${mod.cardBorder}`;

            const inner = (
              <>
                {/* Badge */}
                {mod.badge && (
                  <span className="absolute top-3 right-3 bg-gray-200 text-gray-600 text-xs font-medium px-2 py-0.5 rounded-full">
                    {mod.badge}
                  </span>
                )}

                {/* Icon */}
                <div className={`w-12 h-12 ${mod.iconBg} rounded-xl flex items-center justify-center mb-4`}>
                  {mod.icon}
                </div>

                {/* Text */}
                <h3 className="font-bold text-indigo-900 mb-1">{mod.title}</h3>
                <p className="text-gray-500 text-sm leading-relaxed">{mod.description}</p>

                {/* Active arrow */}
                {mod.active && (
                  <div className="mt-4 flex items-center gap-1 text-blue-600 text-sm font-semibold">
                    Open
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                    </svg>
                  </div>
                )}
              </>
            );

            return mod.active ? (
              <Link key={mod.title} href={mod.href} className={cardClass}>
                {inner}
              </Link>
            ) : (
              <div key={mod.title} className={`${cardClass} opacity-60`}>
                {inner}
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Footer ── */}
      <footer className="max-w-6xl mx-auto px-6 py-16 text-center">
        <p className="text-gray-400 text-xs">
          © {new Date().getFullYear()} KSV &amp; Associates. All rights reserved.
        </p>
      </footer>

    </div>
  );
}
