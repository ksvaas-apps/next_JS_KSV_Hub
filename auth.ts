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
      /** Employee profile photo URL from hr.employee_t (overrides MS Azure photo). */
      photoUrl: string | null;
    } & DefaultSession["user"];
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

// ─── Separate pool for session callback queries ────────────────────────────────
// The adapter pool uses search_path=next_auth, which causes PostgreSQL to resolve
// unqualified table references inside VIEWs (e.g. sysadmin.user_permissions_v)
// against the next_auth schema — making the view fail. A dedicated pool with
// search_path=sysadmin,common,public avoids this and prevents pool contention
// between adapter queries and session-enrichment queries.
const cbPool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: true } : undefined,
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
  options: "-c search_path=sysadmin,common,public",
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PostgresAdapter(pool),
  trustHost: true,

  providers: [
    MicrosoftEntraID({
      clientId: process.env.AUTH_MICROSOFT_ENTRA_ID_ID!,
      clientSecret: process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET!,
      // Setting a tenant-specific issuer restricts sign-in to your org only (single-tenant).
      issuer: `https://login.microsoftonline.com/${process.env.AUTH_MICROSOFT_ENTRA_ID_TENANT_ID}/v2.0`,
    }),
  ],

  callbacks: {
    // ── Validate user exists and is active in sysadmin.user_t ───────────────
    async signIn({ user }) {
      if (!user.email) return false;
      try {
        const result = await cbPool.query(
          `SELECT user_id FROM sysadmin.user_t
           WHERE LOWER(user_name) = LOWER($1)
             AND active_flag = true
             AND (end_date IS NULL OR end_date >= CURRENT_DATE)`,
          [user.email]
        );
        if (result.rows.length === 0) {
          return false; // Auth.js will redirect to pages.error with ?error=AccessDenied
        }
        return true;
      } catch {
        return false;
      }
    },

    // ── Enrich session with user_id + RBAC permissions + profile photo ───────
    async session({ session, user }) {
      // Always initialise to safe defaults so callers never see `undefined`
      session.user.userId      = null;
      session.user.permissions = [];
      session.user.photoUrl    = null;

      if (user?.email) {
        // ── Critical: user_id + permissions (must not fail login) ───────────
        try {
          const result = await cbPool.query(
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
          session.user.userId      = result.rows[0]?.user_id     ?? null;
          session.user.permissions = result.rows[0]?.permissions ?? [];
        } catch (e) {
          console.error("[Auth] session callback — permissions query failed:", e);
        }

        // ── Non-critical: photo_url from attachment_t active Photo record ────
        try {
          if (session.user.userId) {
            const photoRes = await cbPool.query(
              `SELECT a.attach_url
               FROM   common.attachment_t a
               JOIN   common.lov_t lt   ON lt.lov_id    = a.attachment_type_id
               JOIN   sysadmin.user_t ut ON ut.employee_id = a.ref_id
               WHERE  ut.user_id      = $1
                 AND  a.ref_table     = 'employee_t'
                 AND  lt.field_name   = 'Attachment Type'
                 AND  lt.value        = 'Photo'
                 AND  a.approved_flag = true
               LIMIT  1`,
              [session.user.userId]
            );
            session.user.photoUrl = photoRes.rows[0]?.attach_url ?? null;
          }
        } catch { /* table may not exist yet — ignore */ }
      }
      return session;
    },
  },

  events: {
    // ── Record login time after every successful sign-in ─────────────────────
    async signIn({ user }) {
      if (!user.email) return;
      try {
        const result = await cbPool.query(
          `SELECT user_id FROM sysadmin.user_t WHERE LOWER(user_name) = LOWER($1)`,
          [user.email]
        );
        if (result.rows.length > 0) {
          await cbPool.query(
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
