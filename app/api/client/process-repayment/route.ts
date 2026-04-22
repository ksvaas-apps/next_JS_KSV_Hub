import { NextRequest } from 'next/server';
import { encrypt } from '@/app/lib/crypto';
import { auth } from '@/auth';

const PY_API_URL = process.env.PY_API_URL;
if (!PY_API_URL) throw new Error("PY_API_URL environment variable is not configured");

async function encRes(data: object, status = 200): Promise<Response> {
  const text = await encrypt(JSON.stringify(data));
  return new Response(text, { status, headers: { 'Content-Type': 'text/plain' } });
}

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return encRes({ error: 'Unauthorized' }, 401);
  try {
    const { searchParams } = new URL(req.url);
    const params = searchParams.toString();
    const response = await fetch(
      `${PY_API_URL}/api/start-repayment-schedule-processing${params ? `?${params}` : ''}`,
      { method: 'GET' }
    );
    const data = await response.json();
    return encRes(data, response.status);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to trigger repayment processing';
    return encRes({ error: message }, 500);
  }
}
