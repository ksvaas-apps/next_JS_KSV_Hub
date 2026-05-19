import { NextRequest } from 'next/server';
import { auth } from '@/auth';
import { encRes } from '@/app/lib/py-api';

const PY_API_URL = process.env.PY_API_URL;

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
