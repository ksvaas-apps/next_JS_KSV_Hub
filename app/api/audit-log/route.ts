import { auth } from "@/auth";
import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: true } : undefined,
  max: 5,
  idleTimeoutMillis: 30000,
});

interface AuditChange {
  field_name: string;
  old_value: string;
  new_value: string;
}

interface AuditPayload {
  form_id: number;
  record_id: string;
  changes: AuditChange[];
  session_ref?: string;
}

// Only allow safe identifiers as field names to prevent SQL injection
const SAFE_IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.userId) {
    return Response.json({ error: "Unauthorised" }, { status: 401 });
  }

  let body: AuditPayload;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { form_id, record_id, changes, session_ref } = body;

  if (
    !form_id ||
    !record_id ||
    !Array.isArray(changes) ||
    changes.length === 0 ||
    changes.length > 200
  ) {
    return Response.json({ error: "Invalid payload" }, { status: 400 });
  }

  // Validate field names to prevent injection via field_name values
  if (changes.some((c) => !SAFE_IDENT.test(c.field_name))) {
    return Response.json({ error: "Invalid field_name" }, { status: 400 });
  }

  const userId = session.user.userId;
  const now = new Date().toISOString();

  try {
    // Insert all changed fields in one query using unnest for efficiency
    await pool.query(
      `INSERT INTO sysadmin.proc_audit_log_t
         (form_id, record_id, field_name, old_value, new_value,
          changed_by, changed_at, session_ref)
       SELECT $1, $2,
         unnest($3::text[]),
         unnest($4::text[]),
         unnest($5::text[]),
         $6, $7, $8`,
      [
        form_id,
        record_id,
        changes.map((c) => c.field_name),
        changes.map((c) => c.old_value),
        changes.map((c) => c.new_value),
        userId,
        now,
        session_ref ?? null,
      ]
    );

    return Response.json({ ok: true, logged: changes.length });
  } catch (err: unknown) {
    console.error("[audit-log] insert failed:", err);
    return Response.json({ error: "Failed to write audit log" }, { status: 500 });
  }
}
