import { NextRequest, NextResponse } from "next/server";
import { decrypt } from "@/app/lib/crypto";
import { auth } from "@/auth";
import { buildAuthHeader, encRes } from "@/app/lib/py-api";

const PY_API_URL = process.env.PY_API_URL;

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return encRes({ error: 'Unauthorized' }, 401);
  let body: unknown;
  try {
    const ct = req.headers.get("content-type") ?? "";
    body = ct.includes("text/plain")
      ? JSON.parse(await decrypt(await req.text()))
      : await req.json();
  } catch {
    return encRes({ error: "Invalid request body" }, 400);
  }

  try {
    const response = await fetch(`${PY_API_URL}/api/extract-pdf-page-aspdf/`, {
      method: "POST",
      headers: {
        Authorization: buildAuthHeader(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    const contentType = response.headers.get("content-type") ?? "";

    if (contentType.includes("application/json")) {
      const data = await response.json();
      return encRes(data, response.status);
    }

    // Binary response (PDF blob) — stream through as-is
    const arrayBuffer = await response.arrayBuffer();
    return new NextResponse(arrayBuffer, {
      status: response.status,
      headers: {
        "Content-Type": contentType || "application/pdf",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Request failed";
    return encRes({ error: message }, 502);
  }
}
