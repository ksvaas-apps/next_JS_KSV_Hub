import { auth } from "@/auth";
import { encrypt } from "@/app/lib/crypto";

/**
 * GET /api/secure-session
 *
 * Returns the current session as AES-GCM encrypted base64 text/plain so the
 * response body (name, email, userId, etc.) is opaque in the browser network tab.
 */
export async function GET() {
  try {
  const session = await auth();

  const payload = session
    ? {
        user: {
          name: session.user?.name ?? null,
          email: session.user?.email ?? null,
          image: session.user?.image ?? null,
          userId: session.user?.userId ?? null,
          permissions: session.user?.permissions ?? [],
          photoUrl: session.user?.photoUrl ?? null,
        },
        expires: session.expires,
      }
    : null;

  const enc = await encrypt(JSON.stringify(payload));
  return new Response(enc, {
    headers: {
      "Content-Type": "text/plain",
      "Cache-Control": "no-store",
    },
  });
  } catch {
    return new Response(JSON.stringify(null), {
      headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
    });
  }
}
