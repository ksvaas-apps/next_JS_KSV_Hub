/**
 * Shared GraphQL client helper — calls the internal /api/graphql proxy.
 * The request body is AES-GCM encrypted so query text and variables are
 * not visible as plain JSON in the browser network tab.
 * Use this in all client-side pages and hooks.
 * Server-side route handlers that need direct Hasura access should use GQL_URL directly.
 */

const _KEY_SRC = (typeof process !== "undefined" && (process.env as any).NEXT_PUBLIC_GQL_PROXY_KEY) || "";
if (!_KEY_SRC) {
  console.error("[gql] NEXT_PUBLIC_GQL_PROXY_KEY is not set — GraphQL requests will fail.");
}

async function _importKey(usage: KeyUsage[]): Promise<CryptoKey> {
  const raw = new TextEncoder().encode(_KEY_SRC.padEnd(32, "!").slice(0, 32));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, usage);
}

async function _encrypt(data: object): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await _importKey(["encrypt"]);
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(data))
  );
  const buf = new Uint8Array(12 + cipher.byteLength);
  buf.set(iv);
  buf.set(new Uint8Array(cipher), 12);
  return btoa(String.fromCharCode(...buf));
}

async function _decrypt(encrypted: string): Promise<object> {
  const buf = Uint8Array.from(atob(encrypted), (c) => c.charCodeAt(0));
  const iv = buf.slice(0, 12);
  const cipher = buf.slice(12);
  const key = await _importKey(["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher);
  return JSON.parse(new TextDecoder().decode(plain));
}

export async function gql(
  query: string,
  variables?: Record<string, unknown>
): Promise<any> {
  const body = await _encrypt({ query, variables });
  // Attach the current page route so the proxy can enforce per-form permissions
  const formRoute = typeof window !== "undefined" ? window.location.pathname : undefined;
  const res = await fetch("/api/graphql", {
    method: "POST",
    headers: {
      "Content-Type": "text/plain",
      ...(formRoute ? { "X-Form-Route": formRoute } : {}),
    },
    body,
  });
  const text = await res.text();

  // The proxy (proxy.ts) may return a plain JSON 401/403 before the route
  // handler runs — only decrypt when the response is also encrypted (text/plain).
  const isEncryptedResponse = res.headers.get("content-type")?.includes("text/plain") ?? false;
  const json: any = isEncryptedResponse ? await _decrypt(text) : JSON.parse(text);

  if (!res.ok || json.errors || json.error) {
    const msg = json.errors?.[0]?.message ?? json.error ?? `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return json.data;
}
