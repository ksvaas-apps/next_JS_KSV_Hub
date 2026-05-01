import { NextRequest, NextResponse } from "next/server";

// perm_level hierarchy - higher index = higher access
const PERM_LEVELS = ["view", "edit", "admin"] as const;

export type PermLevel = (typeof PERM_LEVELS)[number];

/** Returns true if `actual` satisfies `required` (edit satisfies view, etc.) */
export function hasPermLevel(actual: string, required: PermLevel): boolean {
  return PERM_LEVELS.indexOf(actual as PermLevel) >= PERM_LEVELS.indexOf(required);
}

// Routes always accessible without authentication
const PUBLIC_PATHS = new Set(["/", "/signup", "/unauthorized"]);

// NextAuth v5 database-session cookie names.
// With database sessions (PostgresAdapter) the cookie is a random opaque token —
// NOT a JWT. The __Host- prefix is NOT used for database sessions (that was the
// source of the original Nginx 502 issue and was fixed by switching to database
// sessions). Only two variants exist:
//   authjs.session-token           → development (HTTP, no Secure flag required)
//   __Secure-authjs.session-token  → production (HTTPS, Secure flag set by proxy)
const SESSION_COOKIE_NAMES = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
];

function isLoggedIn(req: NextRequest): boolean {
  // Primary check using known cookie names
  if (SESSION_COOKIE_NAMES.some((name) => !!req.cookies.get(name)?.value)) {
    return true;
  }
  // Fallback: in case NextAuth ever changes the name, scan all cookies
  return req.cookies.getAll().some(
    (c) => c.name.includes("session-token") && !!c.value
  );
}

export default function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const loggedIn = isLoggedIn(req);

  // -- Always allow the NextAuth callback/session API routes ------------------
  if (pathname.startsWith("/api/auth")) {
    return NextResponse.next();
  }

  // -- Allow public API routes (no auth required) ----------------------------
  if (pathname.startsWith("/api/public/")) {
    return NextResponse.next();
  }

  // -- Protect all other API routes - return 401 if not logged in ------------
  if (pathname.startsWith("/api/") && !loggedIn) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // -- Authenticated users: pass all API routes through without RBAC check ---
  // Per-route permission enforcement for API calls is handled inside
  // /api/graphql/route.ts using the X-Form-Route header.
  if (pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  // -- Always allow public pages ---------------------------------------------
  if (PUBLIC_PATHS.has(pathname)) {
    // Authenticated users hitting login — redirect to dashboard
    if (loggedIn && pathname === "/") {
      return NextResponse.redirect(new URL("/dashboard", req.url));
    }
    return NextResponse.next();
  }

  // -- Unauthenticated users hitting any protected page - redirect to login --
  if (!loggedIn) {
    const loginUrl = new URL("/", req.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Page-level RBAC (permission check per form_route) is enforced server-side
  // via the full auth() call in each page component and via /api/graphql.
  // Middleware cannot access the DB from the Edge Runtime, so it only handles
  // the authenticated vs. unauthenticated split here.
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp|css|js)).*)"],
};
