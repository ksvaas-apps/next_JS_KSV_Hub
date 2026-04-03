import { auth } from "@/auth";
import { NextResponse } from "next/server";

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const isLoggedIn = !!req.auth;

  // ── Always allow the NextAuth callback/session API routes ──────────────────
  if (pathname.startsWith("/api/auth")) {
    return NextResponse.next();
  }

  // ── Allow public API routes (no auth required) ────────────────────────────
  if (pathname.startsWith("/api/public/")) {
    return NextResponse.next();
  }

  // ── Protect all other API routes — return 401 if not logged in ────────────
  if (pathname.startsWith("/api/") && !isLoggedIn) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // ── Authenticated users hitting the login page → redirect to home ─────────
  if (isLoggedIn && pathname === "/") {
    return NextResponse.redirect(new URL("/dashboard", req.url));
  }

  // ── Unauthenticated users hitting any protected page → redirect to login ──
  const publicRoutes = ['/', '/signup'];
  if (!isLoggedIn && !publicRoutes.includes(pathname)) {
    return NextResponse.redirect(new URL("/", req.url));
  }

  return NextResponse.next();
});

export const config = {
  // Match all routes except Next.js internals, static assets, and public files
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp|css|js)).*)"],
};
