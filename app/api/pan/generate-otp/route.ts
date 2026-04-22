import { NextRequest } from "next/server";
import { encrypt, decrypt } from "@/app/lib/crypto";
import { auth } from "@/auth";

async function encRes(data: object, status = 200): Promise<Response> {
  const text = await encrypt(JSON.stringify(data));
  return new Response(text, { status, headers: { "Content-Type": "text/plain" } });
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return encRes({ error: 'Unauthorized' }, 401);
  try {
    const ct = req.headers.get("content-type") ?? "";
    const body = ct.includes("text/plain")
      ? JSON.parse(await decrypt(await req.text()))
      : await req.json();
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
    // console.log("[PAN generate-otp] status:", res.status, "response:", JSON.stringify(data));
    return encRes(data, res.status);
  } catch (err: any) {
    return encRes({ error: err.message ?? "Failed to reach IT portal" }, 502);
  }
}
