import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";

const PY_API_URL = process.env.PY_API_URL;
if (!PY_API_URL) throw new Error("PY_API_URL environment variable is not configured");

function buildAuthHeader() {
  const username = process.env.API_USERNAME ?? "";
  const password = process.env.API_PASSWORD ?? "";
  return "Basic " + Buffer.from(`${username}:${password}`).toString("base64");
}

const MAX_FILE_SIZE = 15 * 1024 * 1024; // 15 MB

/**
 * POST /api/gst/extract-trade-names
 *
 * Accepts multipart form-data with:
 *   - file: GST Excel file (.xlsx/.xls) — max 15 MB
 *
 * Forwards to the Python API at /api/upload-gst-excel-to-minio/
 * and returns { url: string } pointing to the processed file.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "Invalid form data" }, { status: 400 });
  }

  const file = formData.get("file");
  if (!file || !(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "A file is required." }, { status: 400 });
  }

  if (file.size > MAX_FILE_SIZE) {
    return NextResponse.json(
      { error: "File exceeds the 15 MB size limit." },
      { status: 413 }
    );
  }

  const arrayBuf = await file.arrayBuffer();
  const blob = new Blob([arrayBuf], {
    type: file.type || "application/octet-stream",
  });

  const upstreamForm = new FormData();
  upstreamForm.append("file", blob, file.name || "upload.xlsx");

  const endpoint = `${PY_API_URL}/api/upload-gst-excel-to-minio/`;

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: buildAuthHeader() },
      body: upstreamForm,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Upstream request failed";
    console.error("[extract-trade-names] fetch error:", message);
    return NextResponse.json({ error: message }, { status: 502 });
  }

  if (!res.ok) {
    const errBody = await res.text();
    console.error(
      `[extract-trade-names] upstream ${res.status}:`,
      errBody.slice(0, 500)
    );
    return NextResponse.json(
      { error: `Processing failed (${res.status}): ${errBody.slice(0, 300)}` },
      { status: res.status }
    );
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    return NextResponse.json(
      { error: "Unexpected response from processing server." },
      { status: 502 }
    );
  }

  if (
    typeof data !== "object" ||
    data === null ||
    typeof (data as Record<string, unknown>).url !== "string"
  ) {
    return NextResponse.json(
      { error: "No download URL returned from processing server." },
      { status: 502 }
    );
  }

  return NextResponse.json({ url: (data as { url: string }).url });
}
