/**
 * Isomorphic AES-GCM encrypt / decrypt helpers.
 * Uses the Web Crypto API which is available in modern browsers,
 * Node 18+ and the Next.js Edge runtime.
 *
 * Key resolution order (same result on both sides of the wire):
 *   server  → GQL_PROXY_KEY  →  NEXT_PUBLIC_GQL_PROXY_KEY  →  built-in default
 *   browser → NEXT_PUBLIC_GQL_PROXY_KEY (inlined at build time) →  built-in default
 */

function _keySrc(): string {
  return (
    (typeof process !== "undefined" &&
      (process.env.GQL_PROXY_KEY || process.env.NEXT_PUBLIC_GQL_PROXY_KEY)) ||
    "ksv-gql-px-aes-gcm-default-key!!"
  );
}

async function _importKey(usage: KeyUsage[]): Promise<CryptoKey> {
  const raw = new TextEncoder().encode(_keySrc().padEnd(32, "!").slice(0, 32));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, usage);
}

/** Encrypt any string → base64 ciphertext (IV prepended). */
export async function encrypt(plaintext: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await _importKey(["encrypt"]);
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(plaintext)
  );
  const buf = new Uint8Array(12 + cipher.byteLength);
  buf.set(iv);
  buf.set(new Uint8Array(cipher), 12);
  return btoa(String.fromCharCode(...buf));
}

/** Decrypt base64 ciphertext back to the original string. */
export async function decrypt(encrypted: string): Promise<string> {
  const buf = Uint8Array.from(atob(encrypted), (c) => c.charCodeAt(0));
  const iv = buf.slice(0, 12);
  const cipher = buf.slice(12);
  const key = await _importKey(["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher);
  return new TextDecoder().decode(plain);
}
