"use client";

import { signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

// ─── Microsoft four-square logo (official colours) ────────────────────────────
function MicrosoftLogo() {
  return (
    <svg width="20" height="20" viewBox="0 0 21 21" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="1"  y="1"  width="9" height="9" fill="#F25022" />
      <rect x="11" y="1"  width="9" height="9" fill="#7FBA00" />
      <rect x="1"  y="11" width="9" height="9" fill="#00A4EF" />
      <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
    </svg>
  );
}

function LoginContent() {
  const searchParams = useSearchParams();
  const error = searchParams.get("error");

  const errorMessage =
    error === "AccessDenied"
      ? "Your Microsoft account is not registered in KSV Hub. Please contact the system administrator."
      : error
      ? "Sign-in failed. Please try again."
      : null;

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-950 via-indigo-900 to-blue-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md">

        {/* ── Brand ── */}
        <div className="text-center mb-8">
          {/* KSV Logo */}
          <div className="inline-flex items-center justify-center mb-5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/KSV.jpg" alt="KSV" className="h-24 w-auto drop-shadow-lg" />
          </div>
          <h1 className="text-3xl font-bold text-white tracking-tight">KSV Hub</h1>
          <p className="text-indigo-300 mt-1 text-sm tracking-wide">Centralized Practice Management</p>
        </div>

        {/* ── Card ── */}
        <div className="bg-white rounded-3xl shadow-2xl p-8 border-2 border-white/10">
          <h2 className="text-xl font-bold text-indigo-900 mb-1">Welcome back</h2>
          <p className="text-gray-500 text-sm mb-8">Sign in to access KSV Hub</p>

          {/* Error banner */}
          {errorMessage && (
            <div className="mb-6 p-4 bg-red-50 border-2 border-red-200 rounded-xl">
              <p className="text-red-800 text-sm font-medium">{errorMessage}</p>
            </div>
          )}

          {/* Microsoft sign-in button */}
          <button
            onClick={() => signIn("microsoft-entra-id", { callbackUrl: "/dashboard" })}
            className="w-full flex items-center justify-center gap-3 px-6 py-3 bg-indigo-900 text-white rounded-xl font-semibold hover:bg-indigo-800 active:scale-[0.98] transition-all shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:ring-offset-2"
          >
            <MicrosoftLogo />
            Sign in with Microsoft
          </button>

          <div className="mt-6 pt-6 border-t border-gray-100">
            <p className="text-gray-400 text-xs text-center">
              Access restricted to KSV organization accounts only
            </p>
            <p className="text-center text-sm text-gray-500 mt-4">
              New to KSV Hub?{" "}
              <a href="/signup" className="text-indigo-700 font-semibold hover:text-indigo-900 hover:underline transition-colors">
                Request Access
              </a>
            </p>
          </div>
        </div>

        {/* ── Footer ── */}
        <p className="text-center text-indigo-400 text-xs mt-6">
          © {new Date().getFullYear()} KSV &amp; Associates. All rights reserved.
        </p>
      </div>
    </div>
  );
}

// Suspense boundary required because useSearchParams() suspends during SSR
export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gradient-to-br from-indigo-950 via-indigo-900 to-blue-900 flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-white" />
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}

