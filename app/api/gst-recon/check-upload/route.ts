import { NextRequest, NextResponse } from 'next/server';

const PY_API_URL = process.env.PY_API_URL || 'https://dev-api.ksvca.com';

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();

    const response = await fetch(`${PY_API_URL}/api/check-gst-reconciliation-upload`, {
      method: 'POST',
      body: formData,
    });

    const data = response.headers.get('content-type')?.includes('application/json')
      ? await response.json()
      : await response.text();

    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
