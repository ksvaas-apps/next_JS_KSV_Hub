import { auth } from "@/auth";
import { NextResponse } from "next/server";

// perm_level hierarchy - higher index = higher access
const PERM_LEVELS = ["view", "edit", "admin"] as const;

export type PermLevel = (typeof PERM_LEVELS)[number];

/** Returns true if `actual` satisfies `required` (edit satisfies view, etc.) */
export function hasPermLevel(actual: string, required: PermLevel): boolean {
  return PERM_LEVELS.indexOf(actual as PermLevel) >= PERM_LEVELS.indexOf(required);
}

// Routes always accessible without authentication
const PUBLIC_PATHS = new Set(["/", "/signup", "/unauthorized"]);

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const session = req.auth;
  const isLoggedIn = !!session;

  // -- Always allow the NextAuth callback/session API routes ------------------
  if (pathname.startsWith("/api/auth")) {
    return NextResponse.next();
  }

  // -- Allow public API routes (no auth required) ----------------------------
  if (pathname.startsWith("/api/public/")) {
    return NextResponse.next();
  }

  // -- Protect all other API routes - return 401 if not logged in ------------
  if (pathname.startsWith("/api/") && !isLoggedIn) {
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
    // Authenticated users hitting login - redirect to dashboard
    if (isLoggedIn && pathname === "/") {
      return NextResponse.redirect(new URL("/dashboard", req.url));
    }
    return NextResponse.next();
  }

  // -- Unauthenticated users hitting any protected page - redirect to login --
  if (!isLoggedIn) {
    const loginUrl = new URL("/", req.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // -- RBAC: check session permissions against the requested page route -------
  const permissions = session.user?.permissions ?? [];
  const hasAccess = permissions.some(
    (p) => pathname === p.form_route || pathname.startsWith(p.form_route + "/")
  );

  if (!hasAccess) {
    return NextResponse.redirect(new URL("/unauthorized", req.url));
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp|css|js)).*)"],
};
