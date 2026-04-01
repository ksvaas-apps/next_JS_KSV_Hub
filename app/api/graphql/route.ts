import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    // console.log('api/graphql request body:', JSON.stringify(body));
    const gqlUrl = process.env.GQL_URL;
    const gqlPwd = process.env.GQL_PWD;

    if (!gqlUrl) {
      // console.error('GQL_URL not configured');
      return NextResponse.json({ error: 'Server configuration error: GQL_URL not set' }, { status: 500 });
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    // Hasura expects the admin/access key in a custom header rather than Bearer
    if (gqlPwd) {
      headers['x-hasura-admin-secret'] = gqlPwd;
      headers['x-hasura-access-key'] = gqlPwd;
    }

    // Add timeout to prevent hanging requests
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout

    const resp = await fetch(gqlUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const text = await resp.text();
    if (!resp.ok) {
      console.error('GraphQL upstream error', resp.status, text);
    }

    // forward raw response with status so client can inspect
    return new Response(text, { status: resp.status, headers: { 'Content-Type': 'application/json' } });
  } catch (err: any) {
    if (err.name === 'AbortError') {
      return NextResponse.json({ error: 'GraphQL endpoint timeout' }, { status: 504 });
    }
    console.error('GraphQL proxy error:', err.message);
    return NextResponse.json({ error: 'Internal server error', detail: err.message }, { status: 500 });
  }
}
