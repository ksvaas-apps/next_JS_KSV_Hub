"use client";

/**
 * Inline button spinner.
 * @param color - "white" (default, for use on dark/indigo buttons) or "indigo" (for light backgrounds)
 */
export default function SmallSpinner({ color = "white" }: { color?: "white" | "indigo" }) {
  const borderColor = color === "indigo" ? "border-indigo-600" : "border-white";
  return (
    <span className="inline-block align-middle">
      <span className={`animate-spin rounded-full h-3.5 w-3.5 border-b-2 ${borderColor} block`} />
    </span>
  );
}
