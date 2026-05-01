import NextAuth, { type DefaultSession } from "next-auth";
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";
import PostgresAdapter from "@auth/pg-adapter";
import { Pool } from "pg";

// ─── Extend Session type to include app user_id and RBAC permissions ────────────
declare module "next-auth" {
  interface Session {
    user: {
      userId: number | null;
      /** Flat list of form routes this user may access, derived from
       *  sysadmin.user_permissions_v at session load time. */
      permissions: { form_route: string; perm_level: string }[];
    } & DefaultSession["user"];
  }
}

// ─── Extend JWT type to carry app-specific claims ─────────────────────────────
declare module "@auth/core/jwt" {
  interface JWT {
    userId?: number | null;
    permissions?: { form_route: string; perm_level: string }[];
  }
}

// ─── Direct PostgreSQL pool for session storage ────────────────────────────────
// NOTE: This must be a direct PostgreSQL URL, NOT the Hasura/GraphQL endpoint.
//       NextAuth tables live in the next_auth schema (see db/nextauth-schema.sql).
//       search_path ensures the @auth/pg-adapter resolves table names there.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: true } : undefined,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  // Route all adapter queries to the next_auth schema
  options: "-c search_path=next_auth",
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PostgresAdapter(pool),
  trustHost: true,

  // When running behind a reverse proxy (Nginx → HTTP container), NextAuth's
  // default __Host- prefixed cookies fail because __Host- requires the cookie
  // to be set over a validated HTTPS connection end-to-end.
  // Explicitly naming cookies without __Host- fixes CSRF and PKCE failures.
  cookies: {
    pkceCodeVerifier: {
      name: "authjs.pkce.code_verifier",
      options: { httpOnly: true, sameSite: "lax", path: "/", secure: true, maxAge: 900 },
    },
    state: {
      name: "authjs.state",
      options: { httpOnly: true, sameSite: "lax", path: "/", secure: true, maxAge: 900 },
    },
    csrfToken: {
      name: "authjs.csrf-token",
      options: { httpOnly: true, sameSite: "lax", path: "/", secure: false },
    },
    sessionToken: {
      name: "authjs.session-token",
      options: { httpOnly: true, sameSite: "lax", path: "/", secure: true },
    },
    callbackUrl: {
      name: "authjs.callback-url",
      options: { httpOnly: true, sameSite: "lax", path: "/", secure: true },
    },
  },

  providers: [
    MicrosoftEntraID({
      clientId: process.env.AUTH_MICROSOFT_ENTRA_ID_ID!,
      clientSecret: process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET!,
      // Setting a tenant-specific issuer restricts sign-in to your org only (single-tenant).
      issuer: `https://login.microsoftonline.com/${process.env.AUTH_MICROSOFT_ENTRA_ID_TENANT_ID}/v2.0`,
    }),
  ],

  // Use JWT sessions so middleware can verify the session in the Edge runtime
  // without a database round-trip. The PostgresAdapter above is still used for
  // OAuth account/user management (user, account, verification_token tables).
  session: { strategy: "jwt" },

  callbacks: {
    // ── Validate user exists in sysadmin.user_t before allowing sign-in ─────
    async signIn({ user }) {
      if (!user.email) return false;
      try {
        const result = await pool.query(
          `SELECT user_id FROM sysadmin.user_t WHERE LOWER(user_name) = LOWER($1)`,
          [user.email]
        );
        if (result.rows.length === 0) {
          // User authenticated with Microsoft but is not registered in the app
          return false; // Auth.js will redirect to pages.error with ?error=AccessDenied
        }
        return true;
      } catch {
        return false;
      }
    },

    // ── Load user_id + RBAC permissions into the JWT on sign-in ──────────────
    // `user` is only populated on the initial sign-in; subsequent calls reuse
    // the existing token so we skip the DB query.
    async jwt({ token, user }) {
      if (user?.email) {
        try {
          const result = await pool.query(
            `SELECT ut.user_id,
                    COALESCE(
                      json_agg(
                        json_build_object('form_route', upv.form_route, 'perm_level', upv.perm_level)
                      ) FILTER (WHERE upv.form_route IS NOT NULL),
                      '[]'::json
                    ) AS permissions
             FROM   sysadmin.user_t ut
             LEFT JOIN sysadmin.user_permissions_v upv ON upv.user_id = ut.user_id
             WHERE  LOWER(ut.user_name) = LOWER($1)
             GROUP  BY ut.user_id`,
            [user.email]
          );
          token.userId      = result.rows[0]?.user_id     ?? null;
          token.permissions = result.rows[0]?.permissions ?? [];
        } catch {
          token.userId      = null;
          token.permissions = [];
        }
      }
      return token;
    },

    // ── Forward JWT claims into the session object used by the app ────────────
    async session({ session, token }) {
      session.user.userId      = (token.userId as number | null) ?? null;
      session.user.permissions = (token.permissions as { form_route: string; perm_level: string }[]) ?? [];
      return session;
    },
  },

  events: {
    // ── Record login time after every successful sign-in ─────────────────────
    async signIn({ user }) {
      if (!user.email) return;
      try {
        const result = await pool.query(
          `SELECT user_id FROM sysadmin.user_t WHERE LOWER(user_name) = LOWER($1)`,
          [user.email]
        );
        if (result.rows.length > 0) {
          await pool.query(
            `INSERT INTO sysadmin.user_login_log_t (user_id, login_time) VALUES ($1, NOW())`,
            [result.rows[0].user_id]
          );
        }
      } catch { /* non-blocking — never fail a sign-in due to logging */ }
    },

  },

  pages: {
    signIn: "/",   // Login page
    error: "/",    // Show errors on the login page via ?error= query param
  },
});
