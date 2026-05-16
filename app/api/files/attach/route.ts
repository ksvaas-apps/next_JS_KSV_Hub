import { NextRequest } from 'next/server';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getS3Client, s3PublicUrl } from '@/app/lib/s3';
import { encrypt, decrypt } from '@/app/lib/crypto';
import { auth } from '@/auth';

const PY_API_URL = process.env.PY_API_URL;

function buildAuthHeader() {
  const u = process.env.API_USERNAME ?? '';
  const p = process.env.API_PASSWORD ?? '';
  return 'Basic ' + Buffer.from(`${u}:${p}`).toString('base64');
}

const ALLOWED_BUCKETS = new Set(['master-docs', 'bank-statements', 'inv-processing', 'gst-reconciliation']);
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg', 'image/png', 'image/gif', 'image/webp',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'application/zip',
  'application/json',
  'text/plain',
]);

async function encRes(data: object, status = 200): Promise<Response> {
  const text = await encrypt(JSON.stringify(data));
  return new Response(text, { status, headers: { 'Content-Type': 'text/plain' } });
}

/**
 * POST /api/files/attach
 * FormData: file, ref_id, ref_table, attachment_type, bucket
 *
 * Directly uploads to Minio and inserts a record into common_attachment_t.
 * Does NOT make internal HTTP calls (avoids auth middleware interception).
 */
export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session) return encRes({ error: 'Unauthorized' }, 401);

  try {
    const formData = await request.formData();
    const file = formData.get('file') as File;
    const encMeta = formData.get('meta') as string;

    if (!file || !encMeta) {
      return encRes({ success: false, error: 'Missing required fields: file, meta' }, 400);
    }
    if (file.size > MAX_FILE_SIZE) {
      return encRes({ success: false, error: 'File too large (max 50 MB)' }, 400);
    }
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      console.error(`[Attach] Rejected MIME type: "${file.type}" for file "${file.name}"`);
      return encRes({ success: false, error: `File type not allowed: ${file.type}` }, 400);
    }

    const meta = JSON.parse(await decrypt(encMeta)) as Record<string, string>;
    const ref_id          = meta.ref_id;
    const ref_table       = meta.ref_table;
    const attachment_type = meta.attachment_type;
    const bucket          = meta.bucket || 'master-docs';
    const doc_hash        = meta.doc_hash || null;

    // ── SECURITY: Never trust active_flag from client meta.
    // NEXT_PUBLIC_GQL_PROXY_KEY is exposed in the browser bundle, so the
    // encrypted meta can be forged by a determined user. Determine privilege
    // server-side from the authenticated session's RBAC permissions instead.
    //
    // Map each ref_table to the form_route whose 'admin' perm grants approval rights.
    const REF_TABLE_FORM_MAP: Record<string, string> = {
      employee_t: '/hr/employee-profile',
    };
    const formRouteForTable = REF_TABLE_FORM_MAP[ref_table] ?? null;
    const sessionPerms = (session.user as any).permissions as { form_route: string; perm_level: string }[] ?? [];
    const active_flag = formRouteForTable
      ? sessionPerms.some((p) => p.form_route === formRouteForTable && p.perm_level === 'admin')
      : (meta.active_flag !== 'false'); // fallback for tables not in map (pre-existing behaviour)

    if (!ALLOWED_BUCKETS.has(bucket)) {
      return encRes({ success: false, error: 'Invalid bucket' }, 400);
    }

    if (!ref_id || !ref_table || !attachment_type) {
      return encRes(
        { success: false, error: 'Missing required fields: ref_id, ref_table, attachment_type' },
        400
      );
    }

    const userId = (session.user as any)?.userId as number | null ?? null;

    // ── SECURITY: For employee_t uploads by non-privileged users, verify the
    // ref_id matches the authenticated user's own employee record. This prevents
    // a non-privileged user forging a meta payload with another employee's ref_id.
    if (!active_flag && ref_table === 'employee_t') {
      if (!userId) {
        return encRes({ success: false, error: 'Unauthorized: no user identity in session' }, 401);
      }
      const empCheckRes = await fetch(process.env.GQL_URL!, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-hasura-admin-secret': process.env.GQL_PWD || '' },
        body: JSON.stringify({
          query: `query ($uid: Int!) { sysadmin_user_t(where:{user_id:{_eq:$uid}}) { employee_id } }`,
          variables: { uid: userId },
        }),
      });
      const empCheckData = await empCheckRes.json();
      const myEmpId = empCheckData.data?.sysadmin_user_t?.[0]?.employee_id ?? null;
      if (myEmpId === null || myEmpId !== parseInt(ref_id)) {
        return encRes({ success: false, error: 'Forbidden: cannot upload on behalf of another employee' }, 403);
      }
    }

    // ── Step 1: Build S3 key (matches Appsmith pattern: cleanType_YYYYMMDD_HHmmss.ext) ─────
    const fileExtension = file.name.split('.').pop() || 'bin';
    const cleanType   = attachment_type.replace(/\s+/g, '');
    const _now        = new Date();
    const _pad        = (n: number) => String(n).padStart(2, '0');
    const _ts         = `${_now.getFullYear()}${_pad(_now.getMonth()+1)}${_pad(_now.getDate())}_${_pad(_now.getHours())}${_pad(_now.getMinutes())}${_pad(_now.getSeconds())}`;
    const fileName    = `${cleanType}_${_ts}.${fileExtension}`;
    const attach_path = `${ref_table}/${ref_id}/${fileName}`;   // e.g. "client_asset_t/35/RCProof_20240101_120000.pdf"
    const attach_bkt  = bucket;

    // ── Step 2: Read file bytes ─────────────────────────────────────────────
    const body = Buffer.from(await file.arrayBuffer());

    // ── Step 3: Hash + duplicate check via Python API ───────────────────────
    // If the caller already ran a ref-scoped hash check and supplied doc_hash,
    // skip the global Python duplicate check (the encrypted meta prevents tampering).
    let effectiveHash: string | null = doc_hash;
    if (!doc_hash) {
      if (!PY_API_URL) {
        console.error('[Attach] PY_API_URL is not set in environment');
        return encRes({ success: false, error: 'Server configuration error: PY_API_URL is not configured.' }, 500);
      }
      const pyFd = new FormData();
      pyFd.append('file', new Blob([body], { type: file.type }), file.name);
      const pyUrl = `${PY_API_URL.replace(/\/$/, '')}/api/check-attachment-upload-hash`;
      let pyRes: Response;
      try {
        pyRes = await fetch(pyUrl, {
          method: 'POST',
          headers: { Authorization: buildAuthHeader() },
          body: pyFd,
        });
      } catch (fetchErr) {
        console.error('[Attach] Network error reaching Python API:', fetchErr);
        return encRes({ success: false, error: 'Could not connect to the duplicate-check service. Please try again.' }, 503);
      }
      if (!pyRes.ok) {
        const pyBody = await pyRes.text().catch(() => '');
        console.error(`[Attach] Hash check failed: HTTP ${pyRes.status} — URL: ${pyUrl} — Response: ${pyBody}`);
        return encRes({ success: false, error: `Duplicate-check service error (HTTP ${pyRes.status}). Please try again.` }, 503);
      }
      const pyData = await pyRes.json() as {
        status: boolean;
        message?: string;
        sha256_hash?: string;
        attachments?: { attachment_id: number; ref_table?: string; ref_id?: number }[];
      };
      if (pyData.status === false) {
        const first = pyData.attachments?.[0];
        const detail = first ? ` (Attachment #${first.attachment_id}, record: ${first.ref_table} #${first.ref_id})` : '';
        return encRes({ success: false, error: `${pyData.message ?? 'Duplicate file'}${detail}` }, 409);
      }
      effectiveHash = pyData.sha256_hash ?? null;
    }

    // ── Step 4: Resolve attachment_type_id from LOV (direct Hasura GQL) ────
    const gqlUrl     = process.env.GQL_URL!;
    const gqlHeaders = {
      'Content-Type':            'application/json',
      'x-hasura-admin-secret':   process.env.GQL_PWD || '',
    };

    const lovRes  = await fetch(gqlUrl, {
      method: 'POST', headers: gqlHeaders,
      body: JSON.stringify({
        query: `query ($v: String!) {
          common_lov_t(where: { field_name: { _eq: "Attachment Type" }, value: { _eq: $v }, active_flag: { _eq: true } } limit: 1)
          { lov_id }
        }`,
        variables: { v: attachment_type },
      }),
    });
    const lovData = await lovRes.json();
    if (!lovData.data?.common_lov_t?.length) throw new Error(`Invalid attachment type: ${attachment_type}`);
    const attachment_type_id = lovData.data.common_lov_t[0].lov_id;

    // ── Step 5: Upload directly to Minio ─────────────────────────────────────
    // console.log(`[Attach] Uploading to S3: ${attach_bkt}/${attach_path}`);
    await getS3Client().send(new PutObjectCommand({
      Bucket:      attach_bkt,
      Key:         attach_path,
      Body:        body,
      ContentType: file.type,
    }));

    const attach_url = s3PublicUrl(attach_bkt, attach_path);

    const now    = new Date().toISOString();

    // ── Step 5b: If active_flag=true, deactivate any existing active record of same type ──
    // This ensures only one active Photo/Resume exists per employee at a time.
    if (active_flag) {
      await fetch(gqlUrl, {
        method: 'POST', headers: gqlHeaders,
        body: JSON.stringify({
          query: `mutation ($rid: Int!, $rtbl: String!, $tid: Int!, $now: timestamptz!, $uid: Int) {
            update_common_attachment_t(
              where: { ref_id: { _eq: $rid }, ref_table: { _eq: $rtbl }, attachment_type_id: { _eq: $tid }, approved_flag: { _eq: true } }
              _set: { approved_flag: false, last_updated_by: $uid, last_updated_date: $now }
            ) { affected_rows }
          }`,
          variables: { rid: parseInt(ref_id), rtbl: ref_table, tid: attachment_type_id, now, uid: userId },
        }),
      });
    }

    // ── Step 5c: INSERT new record with the given active_flag ──────────────
    const insRes = await fetch(gqlUrl, {
      method: 'POST', headers: gqlHeaders,
      body: JSON.stringify({
        query: `mutation ($obj: common_attachment_t_insert_input!) {
          action: insert_common_attachment_t(objects: [$obj]) {
            returning { attachment_id }
          }
        }`,
        variables: {
          obj: {
            ref_id: parseInt(ref_id), ref_table, attach_bkt, attach_path, attach_url,
            attachment_type_id, approved_flag: active_flag,
            added_by: userId,
            added_at: now,
            ...(effectiveHash ? { doc_hash: effectiveHash } : {}),
          },
        },
      }),
    });
    const insData = await insRes.json();
    if (insData.errors) throw new Error(`GraphQL Error: ${JSON.stringify(insData.errors)}`);
    if (!insData.data?.action?.returning?.length) throw new Error('Failed to insert attachment record');
    const attachmentId = insData.data.action.returning[0].attachment_id;

    // ── Step 5d: For non-privileged employee document uploads, auto-create change request ──
    // This avoids a separate client-side GraphQL call (which requires userId in session).
    let changeRequestId: number | null = null;
    if (!active_flag && ref_table === 'employee_t' && userId) {
      const crRes = await fetch(gqlUrl, {
        method: 'POST', headers: gqlHeaders,
        body: JSON.stringify({
          query: `mutation ($d: hr_emp_change_request_t_insert_input!) {
            insert_hr_emp_change_request_t_one(object: $d) { request_id }
          }`,
          variables: {
            d: {
              employee_id: parseInt(ref_id),
              section: 'documents',
              action: 'upsert',
              ref_id: null,
              change_data: { attachment_id: attachmentId, attachment_type },
              requested_by: userId,
              created_by: userId,
            },
          },
        }),
      });
      const crData = await crRes.json();
      if (crData.errors) {
        console.error('[Attach] Change request creation failed:', JSON.stringify(crData.errors));
      } else {
        changeRequestId = crData.data?.insert_hr_emp_change_request_t_one?.request_id ?? null;
      }
    }

    return encRes({
      success: true,
      message: 'File uploaded and attachment record created successfully',
      change_request_created: changeRequestId !== null,
      attachment: { attachment_id: attachmentId, ref_id, ref_table, url: attach_url },
    });

  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error occurred';
    console.error('[Attach Error]', msg);
    return encRes({ success: false, error: msg }, 500);
  }
}
