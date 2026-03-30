import { NextRequest, NextResponse } from 'next/server';

const PY_API_URL = process.env.PY_API_URL || 'https://dev-api.ksvca.com';

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const response = await fetch(`${PY_API_URL}/api/check-attachment-upload-hash`, {
      method: 'POST',
      body: formData,
    });
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to check attachment hash' }, { status: 500 });
  }
}
