import { NextRequest } from 'next/server';
import { auth } from '@/auth';
import { buildAuthHeader, encRes } from '@/app/lib/py-api';

const PY_API_URL = process.env.PY_API_URL;

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return encRes({ error: 'Unauthorized' }, 401);
  try {
    const formData = await req.formData();
    const response = await fetch(`${PY_API_URL}/api/check-attachment-upload-hash`, {
      method: 'POST',
      headers: { Authorization: buildAuthHeader() },
      body: formData,
    });
    const data = await response.json();
    return encRes(data, response.status);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request failed';
    return encRes({ error: message }, 500);
  }
}
