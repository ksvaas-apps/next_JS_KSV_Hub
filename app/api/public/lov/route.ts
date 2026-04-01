import { NextResponse } from 'next/server';

// Public endpoint — no auth required — only exposes LOV fields needed for signup
const ALLOWED_FIELDS = ['Blood Group', 'Marital Status'];

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const fields = searchParams.get('fields');

  if (!fields) {
    return NextResponse.json({ error: 'fields parameter is required' }, { status: 400 });
  }

  // Only allow whitelisted fields — reject any other requests
  const requestedFields = fields.split(',').map((f) => f.trim());
  const disallowed = requestedFields.filter((f) => !ALLOWED_FIELDS.includes(f));
  if (disallowed.length > 0) {
    return NextResponse.json({ error: 'Requested fields are not permitted on this endpoint' }, { status: 403 });
  }

  const fieldNames = requestedFields;

  const gqlUrl = process.env.GQL_URL;
  const gqlPwd = process.env.GQL_PWD;

  if (!gqlUrl) {
    return NextResponse.json({ error: 'Server configuration error' }, { status: 500 });
  }

  const fieldNamesString = fieldNames.map((f) => `"${f}"`).join(',');

  const query = `
    query GetPublicLOV {
      common_lov_t(where: {field_name: {_in: [${fieldNamesString}]}}) {
        field_name
        lov_id
        value
        addl_value1
      }
    }
  `;

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (gqlPwd) {
      headers['x-hasura-admin-secret'] = gqlPwd;
      headers['x-hasura-access-key'] = gqlPwd;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    const resp = await fetch(gqlUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ query }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const data = await resp.json();

    if (data.errors) {
      return NextResponse.json({ error: data.errors[0]?.message }, { status: 500 });
    }

    return NextResponse.json(data.data?.common_lov_t ?? []);
  } catch (err) {
    return NextResponse.json({ error: 'Failed to fetch LOV data' }, { status: 500 });
  }
}
