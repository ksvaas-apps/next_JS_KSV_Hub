import NextAuth, { type DefaultSession } from "next-auth";
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";
import PostgresAdapter from "@auth/pg-adapter";
import { Pool } from "pg";

// ─── Extend Session type to include our app's user_id ─────────────────────────
declare module "next-auth" {
  interface Session {
    user: {
      userId: number | null;
    } & DefaultSession["user"];
  }
}

// ─── Direct PostgreSQL pool for session storage ────────────────────────────────
// NOTE: This must be a direct PostgreSQL URL, NOT the Hasura/GraphQL endpoint.
//       NextAuth tables live in the next_auth schema (see db/nextauth-schema.sql).
//       search_path ensures the @auth/pg-adapter resolves table names there.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : undefined,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  // Route all adapter queries to the next_auth schema
  options: "-c search_path=next_auth",
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PostgresAdapter(pool),

  providers: [
    MicrosoftEntraID({
      clientId: process.env.AUTH_MICROSOFT_ENTRA_ID_ID!,
      clientSecret: process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET!,
      // Setting a tenant-specific issuer restricts sign-in to your org only (single-tenant).
      issuer: `https://login.microsoftonline.com/${process.env.AUTH_MICROSOFT_ENTRA_ID_TENANT_ID}/v2.0`,
    }),
  ],

  // Store sessions in the database (not JWT cookies)
  session: { strategy: "database" },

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

    // ── Enrich session with app's user_id from sysadmin.user_t ──────────────
    async session({ session, user }) {
      if (user?.email) {
        try {
          const result = await pool.query(
            `SELECT user_id FROM sysadmin.user_t WHERE LOWER(user_name) = LOWER($1)`,
            [user.email]
          );
          session.user.userId = result.rows[0]?.user_id ?? null;
        } catch {
          session.user.userId = null;
        }
      }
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
