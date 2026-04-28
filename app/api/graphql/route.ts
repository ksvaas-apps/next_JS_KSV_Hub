import { auth } from "@/auth";
import type { PermLevel } from "@/proxy";

// perm_level hierarchy used for API-level enforcement
const PERM_LEVELS: PermLevel[] = ["view", "edit", "admin"];

function hasPermLevel(actual: string, required: PermLevel): boolean {
  return PERM_LEVELS.indexOf(actual as PermLevel) >= PERM_LEVELS.indexOf(required);
}

const _KEY_SRC =
  process.env.GQL_PROXY_KEY ||
  process.env.NEXT_PUBLIC_GQL_PROXY_KEY;

async function _importKey(usage: KeyUsage[]): Promise<CryptoKey> {
  if (!_KEY_SRC) {
    throw new Error("GQL_PROXY_KEY environment variable is not configured");
  }
  const raw = new TextEncoder().encode(_KEY_SRC.padEnd(32, '!').slice(0, 32));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, usage);
}

async function _decrypt(encrypted: string): Promise<object> {
  const buf = Uint8Array.from(atob(encrypted), (c) => c.charCodeAt(0));
  const iv = buf.slice(0, 12);
  const cipher = buf.slice(12);
  const key = await _importKey(['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
  return JSON.parse(new TextDecoder().decode(plain));
}

async function _encrypt(data: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await _importKey(['encrypt']);
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(data)
  );
  const buf = new Uint8Array(12 + cipher.byteLength);
  buf.set(iv);
  buf.set(new Uint8Array(cipher), 12);
  // Use chunked conversion to avoid "Maximum call stack size exceeded"
  // when spreading large arrays as arguments to String.fromCharCode
  let binary = "";
  const CHUNK = 8192;
  for (let i = 0; i < buf.length; i += CHUNK) {
    binary += String.fromCharCode(...buf.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

export async function POST(request: Request) {
  const contentType = request.headers.get('content-type') ?? '';
  const isEncrypted = contentType.includes('text/plain');

  // Helper: build response matching the request style
  async function respond(payload: object | string, status = 200): Promise<Response> {
    if (isEncrypted) {
      const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
      const enc = await _encrypt(text);
      return new Response(enc, { status, headers: { 'Content-Type': 'text/plain' } });
    }
    const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
    return new Response(text, { status, headers: { 'Content-Type': 'application/json' } });
  }

  // ── Auth enforcement ────────────────────────────────────────────────────────
  const session = await auth();
  if (!session?.user?.userId) {
    return respond({ errors: [{ message: 'Unauthorised' }] }, 401);
  }

  // ── Per-route permission check (defence-in-depth, in addition to middleware) ─
  // The client attaches X-Form-Route: <pathname> automatically via gql().
  const formRoute = request.headers.get('x-form-route');
  if (formRoute) {
    const permissions = session.user.permissions ?? [];
    const grant = permissions.find(
      (p) => formRoute === p.form_route || formRoute.startsWith(p.form_route + '/')
    );
    if (!grant) {
      return respond({ errors: [{ message: 'Forbidden: no access to this form' }] }, 403);
    }
    // Detect mutation vs query so we can require edit/admin for writes
    // (body is not yet parsed here — we check after decryption below)
    // Store the grant for later use
    (request as any)._rbacGrant = grant;
  }
  // ────────────────────────────────────────────────────────────────────────────

  try {
    let body: object;
    if (isEncrypted) {
      const text = await request.text();
      body = await _decrypt(text);
    } else {
      body = await request.json();
    }

    // ── Mutation gate: mutations require edit or admin perm_level ─────────────
    const rbacGrant = (request as any)._rbacGrant as { perm_level: string } | undefined;
    if (rbacGrant) {
      const operationStr: string = ((body as any).query ?? '').trimStart();
      const isMutation = operationStr.startsWith('mutation');
      if (isMutation && !hasPermLevel(rbacGrant.perm_level, 'edit')) {
        return respond({ errors: [{ message: 'Forbidden: edit permission required for this action' }] }, 403);
      }
    }
    // ─────────────────────────────────────────────────────────────────────────

    const gqlUrl = process.env.GQL_URL;
    const gqlPwd = process.env.GQL_PWD;

    if (!gqlUrl) {
      return respond({ errors: [{ message: 'Server configuration error: GQL_URL not set' }] }, 500);
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (gqlPwd) {
      headers['x-hasura-admin-secret'] = gqlPwd;
      headers['x-hasura-access-key'] = gqlPwd;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    const resp = await fetch(gqlUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const text = await resp.text();
    if (!resp.ok) {
      console.error('GraphQL upstream error', resp.status);
    }

    return respond(text, resp.status);
  } catch (err: any) {
    if (err.name === 'AbortError') {
      return respond({ errors: [{ message: 'GraphQL endpoint timeout' }] }, 504);
    }
    console.error('GraphQL proxy error:', (err as Error).message);
    return respond({ errors: [{ message: 'Internal server error' }] }, 500);
  }
}
