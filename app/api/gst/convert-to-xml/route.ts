import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";

const PY_API_URL = process.env.PY_API_URL;
if (!PY_API_URL) throw new Error("PY_API_URL environment variable is not configured");

function buildAuthHeader() {
  const username = process.env.API_USERNAME ?? "";
  const password = process.env.API_PASSWORD ?? "";
  return "Basic " + Buffer.from(`${username}:${password}`).toString("base64");
}

/**
 * POST /api/gst/convert-to-xml
 *
 * Accepts multipart form-data with:
 *   - type: "1" (Journal XML) or "2" (Purchase Sales XML)
 *   - file: Excel file (.xlsx/.xls)
 *
 * Forwards to the external Python API and streams back the XML (or error text) response.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const type = req.nextUrl.searchParams.get("type");
  if (!type || !["1", "2"].includes(type)) {
    return NextResponse.json({ error: "type must be 1 or 2" }, { status: 400 });
  }

  // Parse the uploaded file and convert to base64 — the Python API (originally
  // called from Appsmith with bodyFormData type:"File") expects the `file` field
  // to be a base64-encoded string, not a raw binary multipart file attachment.
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "Invalid form data" }, { status: 400 });
  }

  const file = formData.get("file");
  if (!file || !(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "file is required" }, { status: 400 });
  }

  const arrayBuf = await file.arrayBuffer();
  // FastAPI UploadFile requires a proper binary file part with a filename.
  // Append as Blob with filename so the multipart part gets Content-Disposition: form-data; name="file"; filename="..."
  const blob = new Blob([arrayBuf], { type: file.type || "application/octet-stream" });

  const endpoint =
    type === "1"
      ? `${PY_API_URL}/api/convert-journal-excel-to-xml`
      : `${PY_API_URL}/api/convert-purchase-sales-excel-to-xml`;

  const upstreamForm = new FormData();
  upstreamForm.append("file", blob, file.name || "upload.xlsx");

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: buildAuthHeader() },
      body: upstreamForm,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Upstream request failed";
    console.error("[convert-to-xml] fetch error:", message);
    return NextResponse.json({ error: message }, { status: 502 });
  }

  const upstreamContentType = res.headers.get("content-type") ?? "";

  if (!res.ok) {
    const errBody = await res.text();
    console.error(`[convert-to-xml] upstream ${res.status}:`, errBody.slice(0, 500));
    return NextResponse.json(
      { error: `Upstream error ${res.status}: ${errBody.slice(0, 300)}` },
      { status: res.status }
    );
  }

  const buffer = await res.arrayBuffer();
  const contentDisposition = res.headers.get("content-disposition") ?? "attachment";

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": upstreamContentType || "application/octet-stream",
      "Content-Disposition": contentDisposition,
    },
  });
}
