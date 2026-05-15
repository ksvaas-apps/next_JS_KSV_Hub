import { NextRequest } from "next/server";
import { auth } from "@/auth";
import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: true } : undefined,
  max: 5,
  idleTimeoutMillis: 30000,
});

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.userId) {
    return Response.json({ error: "Unauthorised" }, { status: 401 });
  }

  const formIdParam = new URL(request.url).searchParams.get("form_id");
  const formId = formIdParam ? parseInt(formIdParam, 10) : NaN;
  if (!formId || isNaN(formId)) {
    return Response.json({ error: "Missing or invalid form_id" }, { status: 400 });
  }

  try {
    const result = await pool.query<{
      field_reg_id: number;
      field_id: string;
      field_name: string;
      form_section: string | null;
      display_order: number | null;
      field_type: string | null;
      db_schema: string | null;
      table_name: string | null;
      column_name: string | null;
    }>(
      `SELECT
        field_reg_id,
        field_id,
        field_name,
        form_section,
        display_order,
        field_type,
        db_schema,
        table_name,
        column_name
      FROM sysadmin.form_field_t
      WHERE form_id = $1
        AND (active_flag IS NULL OR active_flag = true)
      ORDER BY form_section NULLS LAST, display_order NULLS LAST`,
      [formId]
    );

    return Response.json({ fields: result.rows });
  } catch (err: unknown) {
    return Response.json({ error: `Query failed: ${String(err)}` }, { status: 500 });
  }
}
