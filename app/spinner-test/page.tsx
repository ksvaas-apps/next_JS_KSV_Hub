"use client";

// ─── Spinner Showcase ─────────────────────────────────────────────────────────
// Visit /spinner-test to preview all spinner styles.

export default function SpinnerTestPage() {
  return (
    <div className="min-h-screen bg-slate-100 p-8">
      <h1 className="text-xl font-bold text-slate-700 mb-1">Spinner Showcase</h1>
      <p className="text-xs text-slate-400 mb-8">Review all spinner styles currently used in the app. Pick the one you prefer.</p>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">

        {/* ── Style A: current design ── */}
        <Card label="Style A — Current (border-b-2, indigo)">
          <div className="flex items-center justify-center py-8">
            <div className="text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600 mx-auto mb-3"></div>
              <p className="text-slate-500 text-xs">Loading records...</p>
            </div>
          </div>
        </Card>

        {/* ── Style B: border-t-transparent (common in finance pages) ── */}
        <Card label="Style B — border-t-transparent, indigo">
          <div className="flex items-center justify-center py-8">
            <div className="text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-2 border-indigo-500 border-t-transparent mx-auto mb-3"></div>
              <p className="text-slate-500 text-xs">Loading records...</p>
            </div>
          </div>
        </Card>

        {/* ── Style C: border-4, two-tone (used in dashboard) ── */}
        <Card label="Style C — border-4, two-tone gray/indigo">
          <div className="flex items-center justify-center py-8">
            <div className="text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-4 border-gray-200 border-t-indigo-500 mx-auto mb-3"></div>
              <p className="text-slate-500 text-xs">Loading records...</p>
            </div>
          </div>
        </Card>

        {/* ── Style D: border-4 full indigo-t-transparent ── */}
        <Card label="Style D — border-4, indigo border-t-transparent">
          <div className="flex items-center justify-center py-8">
            <div className="text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-4 border-indigo-600 border-t-transparent mx-auto mb-3"></div>
              <p className="text-slate-500 text-xs">Loading records...</p>
            </div>
          </div>
        </Card>

        {/* ── Style E: larger, 40px, border-4 two-tone ── */}
        <Card label="Style E — Large (40px), border-4 two-tone">
          <div className="flex items-center justify-center py-8">
            <div className="text-center">
              <div className="animate-spin rounded-full h-10 w-10 border-4 border-indigo-200 border-t-indigo-600 mx-auto mb-3"></div>
              <p className="text-slate-500 text-xs">Loading records...</p>
            </div>
          </div>
        </Card>

        {/* ── Style F: double ring ── */}
        <Card label="Style F — Double ring (outer light, inner solid)">
          <div className="flex items-center justify-center py-8">
            <div className="text-center">
              <div className="relative h-9 w-9 mx-auto mb-3">
                <div className="absolute inset-0 animate-spin rounded-full border-4 border-indigo-100 border-t-indigo-600"></div>
                <div className="absolute inset-1.5 animate-spin rounded-full border-2 border-transparent border-b-indigo-400" style={{ animationDirection: "reverse", animationDuration: "0.6s" }}></div>
              </div>
              <p className="text-slate-500 text-xs">Loading records...</p>
            </div>
          </div>
        </Card>

        {/* ── Style G: pulse dots ── */}
        <Card label="Style G — Pulse dots">
          <div className="flex items-center justify-center py-8">
            <div className="text-center">
              <div className="flex items-center justify-center gap-1.5 mb-3">
                <div className="w-2 h-2 rounded-full bg-indigo-600 animate-bounce" style={{ animationDelay: "0ms" }}></div>
                <div className="w-2 h-2 rounded-full bg-indigo-600 animate-bounce" style={{ animationDelay: "150ms" }}></div>
                <div className="w-2 h-2 rounded-full bg-indigo-600 animate-bounce" style={{ animationDelay: "300ms" }}></div>
              </div>
              <p className="text-slate-500 text-xs">Loading records...</p>
            </div>
          </div>
        </Card>

        {/* ── Style H: spinning arc with shadow ── */}
        <Card label="Style H — Arc with indigo shadow">
          <div className="flex items-center justify-center py-8">
            <div className="text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-2 border-indigo-200 border-t-indigo-600 mx-auto mb-3 shadow-sm shadow-indigo-300"></div>
              <p className="text-slate-500 text-xs">Loading records...</p>
            </div>
          </div>
        </Card>

        {/* ── Style I: card wrapper (like LoadingCard component) ── */}
        <Card label="Style I — Full card wrapper (LoadingCard component)">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 flex items-center justify-center py-10 mx-2 my-2">
            <div className="text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600 mx-auto mb-3"></div>
              <p className="text-slate-500 text-xs">Loading records...</p>
            </div>
          </div>
        </Card>

      </div>

      {/* ── Small / button spinners ── */}
      <h2 className="text-base font-bold text-slate-700 mt-12 mb-1">Button / Inline Spinners</h2>
      <p className="text-xs text-slate-400 mb-6">Small spinners used inside buttons while an action is in progress.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

        <Card label="Button A — border-b-2 white">
          <div className="flex items-center justify-center py-5">
            <button disabled className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold opacity-80 cursor-not-allowed">
              <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white"></div>
              Searching...
            </button>
          </div>
        </Card>

        <Card label="Button B — border-t-transparent white">
          <div className="flex items-center justify-center py-5">
            <button disabled className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold opacity-80 cursor-not-allowed">
              <div className="animate-spin rounded-full h-3.5 w-3.5 border-2 border-white border-t-transparent"></div>
              Searching...
            </button>
          </div>
        </Card>

        <Card label="Button C — indigo on white button">
          <div className="flex items-center justify-center py-5">
            <button disabled className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-indigo-300 text-indigo-700 text-xs font-semibold opacity-80 cursor-not-allowed">
              <div className="animate-spin rounded-full h-3.5 w-3.5 border-2 border-indigo-500 border-t-transparent"></div>
              Searching...
            </button>
          </div>
        </Card>

        <Card label="Button D — two-tone arc on filled button">
          <div className="flex items-center justify-center py-5">
            <button disabled className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold opacity-80 cursor-not-allowed">
              <div className="animate-spin rounded-full h-3.5 w-3.5 border-2 border-indigo-300 border-t-white"></div>
              Searching...
            </button>
          </div>
        </Card>

      </div>
    </div>
  );
}

function Card({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
      <div className="px-4 py-2.5 bg-indigo-50 border-b border-slate-100">
        <p className="text-[11px] font-semibold text-slate-600">{label}</p>
      </div>
      {children}
    </div>
  );
}
