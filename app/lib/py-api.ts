/**
 * Shared helpers for API routes that call the Python backend.
 * Server-only — do not import from client components.
 */

import { encrypt } from "@/app/lib/crypto";

export function buildAuthHeader(): string {
  const u = process.env.API_USERNAME ?? "";
  const p = process.env.API_PASSWORD ?? "";
  return "Basic " + Buffer.from(`${u}:${p}`).toString("base64");
}

export async function encRes(data: object, status = 200): Promise<Response> {
  const text = await encrypt(JSON.stringify(data));
  return new Response(text, { status, headers: { "Content-Type": "text/plain" } });
}
