import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const res = await fetch(
      "https://eportal.incometax.gov.in/iec/paymentapi/commapi/generateOtp",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Origin": "https://eportal.incometax.gov.in",
          "Referer": "https://eportal.incometax.gov.in/",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
        body: JSON.stringify(body),
      }
    );
    const data = await res.json();
    console.log("[PAN generate-otp] status:", res.status, "response:", JSON.stringify(data));
    return NextResponse.json(data, { status: res.status });
  } catch (err: any) {
    return NextResponse.json({ error: err.message ?? "Failed to reach IT portal" }, { status: 502 });
  }
}
