"use client";

import { useState, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { decrypt } from "@/app/lib/crypto";

// ─── Types ────────────────────────────────────────────────────────────────────

type SessionStatus = "loading" | "authenticated" | "unauthenticated";

interface SessionUser {
  name?: string | null;
  email?: string | null;
  image?: string | null;
  userId?: number | null;
  permissions?: { form_route: string; perm_level: string }[];
  photoUrl?: string | null;
}

interface SessionData {
  user: SessionUser;
  expires: string;
}

export interface SecureSessionResult {
  data: SessionData | null;
  status: SessionStatus;
}

// ─── Module-level singleton ───────────────────────────────────────────────────
// All hook instances share one fetch so only a single /api/secure-session
// request is fired per page, regardless of how many components call the hook.

let _cache: SecureSessionResult = { data: null, status: "loading" };
let _initialized = false;
const _listeners = new Set<() => void>();

function _notify() {
  _listeners.forEach((fn) => fn());
}

async function _loadSession() {
  try {
    const res = await fetch("/api/secure-session");
    if (!res.ok) {
      _cache = { data: null, status: "unauthenticated" };
    } else {
      const text = await res.text();
      let payload: any = null;
      try {
        payload = JSON.parse(await decrypt(text));
      } catch {
        // response was not valid encrypted content (e.g. server error page)
        payload = null;
      }
      _cache = payload
        ? { data: payload as SessionData, status: "authenticated" }
        : { data: null, status: "unauthenticated" };
    }
  } catch {
    _cache = { data: null, status: "unauthenticated" };
  }
  _notify();
}

function _init() {
  if (_initialized) return;
  _initialized = true;
  _loadSession();
  if (typeof window !== "undefined") {
    // Re-fetch when the user returns to the tab (mirrors NextAuth default behaviour)
    window.addEventListener("focus", _loadSession);
  }
}

// ─── Public refresh ───────────────────────────────────────────────────────────

/**
 * Imperatively re-fetch the session. Call this when a mutation handler
 * detects that the session user ID is missing so the component re-renders
 * with fresh data on the next attempt.
 */
export function refreshSession(): void {
  _loadSession();
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

// Pages that do not require RBAC permission checks
const NO_RBAC_PATHS = new Set(["/", "/signup", "/unauthorized", "/dashboard"]);

/**
 * Drop-in replacement for NextAuth's `useSession`.
 * Returns `{ data, status }` with an encrypted transport; the raw session
 * payload is never visible as plain JSON in the browser network tab.
 *
 * Also enforces client-side RBAC: once the session loads, if the user lacks
 * permission for the current path they are redirected to /unauthorized.
 */
export function useSecureSession(): SecureSessionResult {
  const [, forceRender] = useState(0);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    const listener = () => {
      forceRender((n) => n + 1);

      // RBAC check — run once after session resolves
      const { data, status } = _cache;
      if (status !== "authenticated") return;
      if (NO_RBAC_PATHS.has(pathname)) return;

      const permissions: { form_route: string }[] = data?.user?.permissions ?? [];
      const hasAccess = permissions.some(
        (p) => pathname === p.form_route || pathname.startsWith(p.form_route + "/")
      );
      if (!hasAccess) {
        router.replace("/unauthorized");
      }
    };
    _listeners.add(listener);
    _init();
    return () => {
      _listeners.delete(listener);
    };
  }, [pathname, router]);

  return _cache;
}
