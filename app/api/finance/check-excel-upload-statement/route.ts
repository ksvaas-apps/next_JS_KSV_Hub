import { NextRequest } from "next/server";
import { encrypt } from "@/app/lib/crypto";
import { auth } from "@/auth";

const PY_API_URL = process.env.PY_API_URL;
if (!PY_API_URL) throw new Error("PY_API_URL environment variable is not configured");

function buildAuthHeader() {
  const u = process.env.API_USERNAME ?? "";
  const p = process.env.API_PASSWORD ?? "";
  return "Basic " + Buffer.from(`${u}:${p}`).toString("base64");
}

async function encRes(data: object, status = 200): Promise<Response> {
  const text = await encrypt(JSON.stringify(data));
  return new Response(text, { status, headers: { "Content-Type": "text/plain" } });
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return encRes({ error: 'Unauthorized' }, 401);
  const targetUrl = `${PY_API_URL}/api/check-excel-upload-statement`;
  try {
    const formData = await req.formData();
    // console.log("[check-excel-upload-statement] Forwarding to:", targetUrl);
    const response = await fetch(targetUrl, {
      method: "POST",
      headers: { Authorization: buildAuthHeader() },
      body: formData,
    });
    const rawText = await response.text();
    // console.log("[check-excel-upload-statement] Status:", response.status, "Body:", rawText.slice(0, 500));
    let data: object;
    try {
      data = JSON.parse(rawText);
    } catch {
      data = { error: rawText };
    }
    return encRes(data, response.status);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Request failed";
    console.error("[check-excel-upload-statement] Fetch error:", message);
    return encRes({ error: message }, 502);
  }
}
