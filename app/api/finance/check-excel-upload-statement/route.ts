import { NextRequest } from "next/server";
import { auth } from "@/auth";
import { buildAuthHeader, encRes } from "@/app/lib/py-api";

const PY_API_URL = process.env.PY_API_URL;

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
