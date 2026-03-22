import { NextResponse } from "next/server";

// Proxy for https://ifsc.razorpay.com — avoids CORS issues and keeps auth boundary on the server
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ code: string }> }
) {
  const { code } = await params;
  const ifsc = code.trim().toUpperCase();

  // Validate IFSC format: 4 alpha + "0" + 6 alphanumeric (e.g. SBIN0001234)
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
    return NextResponse.json({ error: "Invalid IFSC format" }, { status: 400 });
  }

  try {
    const resp = await fetch(`https://ifsc.razorpay.com/${ifsc}`, {
      headers: { "User-Agent": "KSV-Hub/1.0" },
      next: { revalidate: 86400 }, // cache for 24h — IFSC data rarely changes
    });

    if (resp.status === 404) {
      return NextResponse.json({ error: "IFSC code not found" }, { status: 404 });
    }
    if (!resp.ok) {
      return NextResponse.json({ error: "Lookup failed" }, { status: 502 });
    }

    const data = await resp.json();
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: "Lookup service unavailable" }, { status: 503 });
  }
}
