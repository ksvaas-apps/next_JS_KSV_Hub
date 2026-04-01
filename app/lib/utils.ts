/**
 * Shared date/number formatting utilities.
 */

/**
 * Converts ISO date (YYYY-MM-DD or YYYY-MM-DDTHH:mm...) to DD-MM-YYYY.
 * Returns "—" for null/undefined/empty.
 */
export function formatDate(str: string | null | undefined): string {
  if (!str) return "—";
  try {
    const parts = str.split(/[-/T]/);
    if (parts.length >= 3 && parts[0].length === 4) {
      const [y, m, d] = parts;
      return `${d.substring(0, 2)}-${m}-${y}`;
    }
    return str;
  } catch {
    return str;
  }
}

/**
 * Formats an ISO date string using en-IN locale (e.g. "02 Apr 2025").
 * Returns "—" for null/undefined/empty.
 */
export function formatDateLong(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/**
 * Formats an ISO datetime string using en-IN locale (e.g. "02 Apr 2025, 10:30 AM").
 * Returns "—" for null/undefined/empty.
 */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

/**
 * Formats a number as INR currency (e.g. "₹1,23,456.78").
 * Returns "—" for null/undefined/NaN/empty.
 */
export function formatINR(val: string | number | null | undefined): string {
  if (val === null || val === undefined || val === "" || val === "NA") return "—";
  const n = parseFloat(String(val).replace(/,/g, ""));
  if (isNaN(n)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(n);
}
