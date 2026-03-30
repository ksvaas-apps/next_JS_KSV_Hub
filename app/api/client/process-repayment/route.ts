import { NextRequest, NextResponse } from 'next/server';

const PY_API_URL = process.env.PY_API_URL || 'https://dev-api.ksvca.com';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const params = searchParams.toString();
    const response = await fetch(
      `${PY_API_URL}/api/start-repayment-schedule-processing${params ? `?${params}` : ''}`,
      { method: 'GET' }
    );
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to trigger repayment processing' }, { status: 500 });
  }
}
