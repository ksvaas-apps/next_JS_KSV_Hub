import { NextRequest } from "next/server";
import { encrypt } from "@/app/lib/crypto";

const PY_API_URL = process.env.PY_API_URL || "https://dev-api.ksvca.com";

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
  try {
    const formData = await req.formData();
    const response = await fetch(`${PY_API_URL}/api/check-excel-upload-statement/`, {
      method: "POST",
      headers: { Authorization: buildAuthHeader() },
      body: formData,
    });
    const data = await response.json();
    return encRes(data, response.status);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Request failed";
    return encRes({ error: message }, 502);
  }
}
