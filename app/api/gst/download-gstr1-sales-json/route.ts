import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";

const PY_API_URL = process.env.PY_API_URL;
if (!PY_API_URL) throw new Error("PY_API_URL environment variable is not configured");

function buildAuthHeader() {
  const u = process.env.API_USERNAME ?? "";
  const p = process.env.API_PASSWORD ?? "";
  return "Basic " + Buffer.from(`${u}:${p}`).toString("base64");
}

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { searchParams } = new URL(req.url);
    const gstin = searchParams.get("gstin");
    const fp    = searchParams.get("fp");

    if (!gstin || !fp) {
      return NextResponse.json({ error: "gstin and fp are required" }, { status: 400 });
    }

    const qs = new URLSearchParams({ gstin, fp }).toString();
    const res = await fetch(`${PY_API_URL}/api/download-gstr1-sales-json?${qs}`, {
      method: "GET",
      headers: { Authorization: buildAuthHeader() },
    });

    const contentType = res.headers.get("content-type") ?? "application/json";
    const data = await res.arrayBuffer();
    return new NextResponse(data, {
      status: res.status,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition":
          res.headers.get("content-disposition") ??
          `attachment; filename="GSTR1_${gstin}_${fp}.json"`,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Request failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
