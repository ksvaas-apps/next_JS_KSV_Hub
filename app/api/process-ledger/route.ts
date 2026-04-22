import { NextRequest } from 'next/server';
import { encrypt, decrypt } from '@/app/lib/crypto';
import { auth } from '@/auth';

const PY_API_URL = process.env.PY_API_URL;
if (!PY_API_URL) throw new Error("PY_API_URL environment variable is not configured");

async function encRes(data: object, status = 200): Promise<Response> {
  const text = await encrypt(JSON.stringify(data));
  return new Response(text, { status, headers: { 'Content-Type': 'text/plain' } });
}

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session) return encRes({ error: 'Unauthorized' }, 401);
  try {
    const ct = request.headers.get('content-type') ?? '';
    const body = ct.includes('text/plain')
      ? JSON.parse(await decrypt(await request.text()))
      : await request.json();

    const response = await fetch(`${PY_API_URL}/api/process-ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const contentType = response.headers.get('content-type');
    const data = contentType?.includes('application/json')
      ? await response.json()
      : await response.text();

    return encRes(data as object, response.status);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return encRes({ error: message }, 500);
  }
}
