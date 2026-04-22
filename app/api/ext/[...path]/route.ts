import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";

// Generic proxy to the external REST API defined by API_URL.
// Uses HTTP Basic Auth from API_USERNAME / API_PASSWORD env vars.
// Example: POST /api/ext/gst-details  →  POST {API_URL}/gst-details

function buildAuthHeader() {
  const username = process.env.API_USERNAME ?? "";
  const password = process.env.API_PASSWORD ?? "";
  return "Basic " + Buffer.from(`${username}:${password}`).toString("base64");
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { path } = await params;
  if (path.some((seg) => seg.includes('..'))) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }
  const endpoint = `${process.env.API_URL}/${path.join("/")}`;
  // console.log("[ext proxy] endpoint:", endpoint, "| auth user:", process.env.API_USERNAME ?? "(not set)");
  const contentType = req.headers.get("content-type") ?? "";

  // Pass multipart/form-data through as-is (e.g. file uploads)
  // For JSON, parse and re-serialize
  let upstreamBody: BodyInit;
  const upstreamHeaders: Record<string, string> = { Authorization: buildAuthHeader() };

  if (contentType.includes("multipart/form-data")) {
    upstreamBody = await req.formData();
    // Do NOT set Content-Type — fetch sets it automatically with the boundary
  } else {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    upstreamBody = JSON.stringify(body);
    upstreamHeaders["Content-Type"] = "application/json";
  }

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: upstreamHeaders,
      body: upstreamBody,
    });

    const data = await res.json().catch(() => null);
    return NextResponse.json(data ?? {}, { status: res.status });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Upstream request failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { path } = await params;
  if (path.some((seg) => seg.includes('..'))) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }
  const url = new URL(`${process.env.API_URL}/${path.join("/")}`);

  // Forward any query params from the incoming request
  req.nextUrl.searchParams.forEach((value, key) => url.searchParams.set(key, value));

  try {
    const res = await fetch(url.toString(), {
      method: "GET",
      headers: { Authorization: buildAuthHeader() },
    });

    const data = await res.json().catch(() => null);
    return NextResponse.json(data ?? {}, { status: res.status });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Upstream request failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
