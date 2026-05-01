import { auth } from "@/auth";
import { Pool } from "pg";

// Isolated pool for HR operations (no next_auth search_path override)
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: true } : undefined,
  max: 5,
  idleTimeoutMillis: 30000,
});

// Fields allowed for profile updates (prevent arbitrary column injection)
const PROFILE_FIELDS = [
  "first_name", "middle_name", "last_name", "date_of_birth", "sex",
  "blood_type", "marital_status", "ct_number", "ct_email", "pan",
  "emp_type_id", "emp_number",
];
const CONTACT_FIELDS = ["ct_type_id", "ct_person", "ct_number", "ct_email", "primary_flag"];
const ADDRESS_FIELDS = [
  "address_type_id", "door_no", "street", "address_line_1", "address_line_2",
  "area_locality", "district", "taluk_city", "post", "state", "pincode",
];
const QUALIFICATION_FIELDS = [
  "qualification", "university_board", "institution", "percentage", "grade", "month_year_passing",
];

/** Build a safe SET clause from a JSONB object, returning [sql, params] */
function buildSetClause(
  changeData: Record<string, unknown>,
  allowedFields: string[],
  startIdx: number
): { setClauses: string[]; params: unknown[] } {
  const setClauses: string[] = [];
  const params: unknown[] = [];
  let idx = startIdx;
  for (const field of allowedFields) {
    if (changeData[field] !== undefined) {
      setClauses.push(`${field} = $${idx++}`);
      params.push(changeData[field] === "" ? null : changeData[field]);
    }
  }
  return { setClauses, params };
}

export async function POST(request: Request) {
  // Auth check
  const session = await auth();
  if (!session?.user?.userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Only admin-perm users on this form can approve/reject
  const grant = (session.user.permissions ?? []).find(
    (p) => p.form_route === "/hr/employee-profile"
  );
  if (!grant || grant.perm_level !== "admin") {
    return Response.json({ error: "Forbidden: admin permission required" }, { status: 403 });
  }

  let body: { requestId: number; action: "approve" | "reject"; remarks?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { requestId, action, remarks } = body;
  if (!requestId || !["approve", "reject"].includes(action)) {
    return Response.json({ error: "requestId and action (approve|reject) are required" }, { status: 400 });
  }

  const reviewedBy = session.user.userId as number;
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Fetch and lock the pending request
    const { rows } = await client.query(
      `SELECT * FROM hr.emp_change_request_t WHERE request_id = $1 AND status = 'pending' FOR UPDATE`,
      [requestId]
    );
    if (rows.length === 0) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Request not found or already processed" }, { status: 404 });
    }

    const req = rows[0];
    const changeData: Record<string, unknown> = req.change_data;

    if (action === "reject") {
      await client.query(
        `UPDATE hr.emp_change_request_t
         SET status = 'rejected', reviewed_by = $1, reviewed_at = NOW(),
             reviewer_remarks = $2, last_updated_by = $1, last_updated_date = NOW()
         WHERE request_id = $3`,
        [reviewedBy, remarks ?? null, requestId]
      );
    } else {
      // ── Apply the change ────────────────────────────────────────────────────

      if (req.section === "profile") {
        const { setClauses, params } = buildSetClause(changeData, PROFILE_FIELDS, 1);
        if (setClauses.length > 0) {
          const idx = params.length + 1;
          setClauses.push(`last_updated_by = $${idx}`, `last_updated_date = NOW()`);
          params.push(reviewedBy);
          await client.query(
            `UPDATE hr.employee_t SET ${setClauses.join(", ")} WHERE employee_id = $${idx + 1}`,
            [...params, req.employee_id]
          );
        }

      } else if (req.section === "contact") {
        if (req.action === "delete") {
          await client.query(
            `UPDATE common.contact_t
             SET active_flag = false, end_date = CURRENT_DATE,
                 last_updated_by = $1, last_updated_date = NOW()
             WHERE ct_id = $2`,
            [reviewedBy, req.ref_id]
          );
        } else if (req.ref_id) {
          const { setClauses, params } = buildSetClause(changeData, CONTACT_FIELDS, 1);
          if (setClauses.length > 0) {
            const idx = params.length + 1;
            setClauses.push(`last_updated_by = $${idx}`, `last_updated_date = NOW()`);
            params.push(reviewedBy);
            await client.query(
              `UPDATE common.contact_t SET ${setClauses.join(", ")} WHERE ct_id = $${idx + 1}`,
              [...params, req.ref_id]
            );
          }
        } else {
          await client.query(
            `INSERT INTO common.contact_t
               (ref_table, ref_id, ct_type_id, ct_person, ct_number, ct_email, primary_flag,
                active_flag, creation_date, created_by)
             VALUES ('employee_t', $1, $2, $3, $4, $5, $6, true, NOW(), $7)`,
            [
              req.employee_id,
              changeData.ct_type_id ?? null,
              changeData.ct_person ?? null,
              changeData.ct_number ?? null,
              changeData.ct_email ?? null,
              changeData.primary_flag ?? false,
              reviewedBy,
            ]
          );
        }

      } else if (req.section === "address") {
        if (req.action === "delete") {
          await client.query(
            `UPDATE common.location_t
             SET active_flag = false, end_date = CURRENT_DATE,
                 last_updated_by = $1, last_updated_date = NOW()
             WHERE address_id = $2`,
            [reviewedBy, req.ref_id]
          );
        } else if (req.ref_id) {
          const { setClauses, params } = buildSetClause(changeData, ADDRESS_FIELDS, 1);
          if (setClauses.length > 0) {
            const idx = params.length + 1;
            setClauses.push(`last_updated_by = $${idx}`, `last_updated_date = NOW()`);
            params.push(reviewedBy);
            await client.query(
              `UPDATE common.location_t SET ${setClauses.join(", ")} WHERE address_id = $${idx + 1}`,
              [...params, req.ref_id]
            );
          }
        } else {
          await client.query(
            `INSERT INTO common.location_t
               (ref_table, ref_id, address_type_id, door_no, street, address_line_1, address_line_2,
                area_locality, district, taluk_city, post, state, pincode,
                active_flag, country, creation_date, created_by)
             VALUES ('employee_t', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, true, 'India', NOW(), $13)`,
            [
              req.employee_id,
              changeData.address_type_id ?? null,
              changeData.door_no ?? null,
              changeData.street ?? null,
              changeData.address_line_1 ?? null,
              changeData.address_line_2 ?? null,
              changeData.area_locality ?? null,
              changeData.district ?? null,
              changeData.taluk_city ?? null,
              changeData.post ?? null,
              changeData.state ?? null,
              changeData.pincode ?? null,
              reviewedBy,
            ]
          );
        }

      } else if (req.section === "documents") {
        // Activate the pending attachment and deactivate the old active one of same type
        const attachmentId = changeData.attachment_id as number | null;
        const attachmentType = changeData.attachment_type as string | null;
        if (attachmentId && attachmentType) {
          // Deactivate old active record(s) for this employee + type
          await client.query(
            `UPDATE common.attachment_t a
             SET    approved_flag = false, last_updated_by = $1, last_updated_date = NOW()
             FROM   common.lov_t lt
             WHERE  a.attachment_type_id = lt.lov_id
               AND  lt.field_name = 'Attachment Type'
               AND  lt.value      = $2
               AND  a.ref_table   = 'employee_t'
               AND  a.ref_id      = $3
               AND  a.approved_flag = true
               AND  a.attachment_id <> $4`,
            [reviewedBy, attachmentType, req.employee_id, attachmentId]
          );
          // Activate the newly uploaded record
          await client.query(
            `UPDATE common.attachment_t
             SET    approved_flag = true, last_updated_by = $1, last_updated_date = NOW()
             WHERE  attachment_id = $2`,
            [reviewedBy, attachmentId]
          );
        }

      } else if (req.section === "qualification") {
        if (req.action === "delete") {
          await client.query(
            `DELETE FROM hr.emp_qualification_t WHERE qualification_id = $1`,
            [req.ref_id]
          );
        } else if (req.ref_id) {
          const { setClauses, params } = buildSetClause(changeData, QUALIFICATION_FIELDS, 1);
          if (setClauses.length > 0) {
            const idx = params.length + 1;
            setClauses.push(`last_updated_by = $${idx}`, `last_updated_date = NOW()`);
            params.push(reviewedBy);
            await client.query(
              `UPDATE hr.emp_qualification_t SET ${setClauses.join(", ")} WHERE qualification_id = $${idx + 1}`,
              [...params, req.ref_id]
            );
          }
        } else {
          await client.query(
            `INSERT INTO hr.emp_qualification_t
               (emp_id, qualification, university_board, institution,
                percentage, grade, month_year_passing, creation_date, created_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), $8)`,
            [
              req.employee_id,
              changeData.qualification ?? null,
              changeData.university_board ?? null,
              changeData.institution ?? null,
              changeData.percentage ?? null,
              changeData.grade ?? null,
              changeData.month_year_passing ?? null,
              reviewedBy,
            ]
          );
        }
      }

      // Mark approved
      await client.query(
        `UPDATE hr.emp_change_request_t
         SET status = 'approved', reviewed_by = $1, reviewed_at = NOW(),
             reviewer_remarks = $2, last_updated_by = $1, last_updated_date = NOW()
         WHERE request_id = $3`,
        [reviewedBy, remarks ?? null, requestId]
      );
    }

    await client.query("COMMIT");
    return Response.json({ success: true });
  } catch (err: unknown) {
    await client.query("ROLLBACK");
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("[approve-change] Error:", message);
    return Response.json({ error: message }, { status: 500 });
  } finally {
    client.release();
  }
}
