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
      return encRes({ success: false, error: 'File type not allowed' }, 400);
    }

    const meta = JSON.parse(await decrypt(encMeta)) as Record<string, string>;
    const ref_id          = meta.ref_id;
    const ref_table       = meta.ref_table;
    const attachment_type = meta.attachment_type;
    const bucket          = meta.bucket || 'master-docs';
    const doc_hash        = meta.doc_hash || null;

    if (!ALLOWED_BUCKETS.has(bucket)) {
      return encRes({ success: false, error: 'Invalid bucket' }, 400);
    }

    if (!ref_id || !ref_table || !attachment_type) {
      return encRes(
        { success: false, error: 'Missing required fields: ref_id, ref_table, attachment_type' },
        400
      );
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
    const pyFd = new FormData();
    pyFd.append('file', new Blob([body], { type: file.type }), file.name);
    pyFd.append('ref_table', ref_table);
    const pyRes = await fetch(`${PY_API_URL}/api/check_attachment_upload_with_ref_table`, {
      method: 'POST',
      headers: { Authorization: buildAuthHeader() },
      body: pyFd,
    });
    if (!pyRes.ok) throw new Error('Hash check service unavailable');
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
    const effectiveHash = pyData.sha256_hash ?? null;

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

    // ── Step 5b: Check if record already exists for this ref+type ───────────
    const existRes = await fetch(gqlUrl, {
      method: 'POST', headers: gqlHeaders,
      body: JSON.stringify({
        query: `query ($rid: Int!, $rtbl: String!, $tid: Int!) {
          common_attachment_t(
            where: { ref_id: { _eq: $rid }, ref_table: { _eq: $rtbl }, attachment_type_id: { _eq: $tid } }
            limit: 1
          ) { attachment_id }
        }`,
        variables: { rid: parseInt(ref_id), rtbl: ref_table, tid: attachment_type_id },
      }),
    });
    const existData = await existRes.json();
    const existingId: number | null = existData.data?.common_attachment_t?.[0]?.attachment_id ?? null;

    let attachmentId: number;

    if (existingId !== null) {
      // ── Step 5a: UPDATE existing record – preserve attachment_id and all other fields ──
      const userId = (session.user as any)?.userId ?? null;
      const now    = new Date().toISOString();
      const updateSet: Record<string, unknown> = { attach_path, attach_bkt, attach_url, added_by: userId, added_at: now };
      if (effectiveHash) updateSet.doc_hash = effectiveHash;
      const updRes = await fetch(gqlUrl, {
        method: 'POST', headers: gqlHeaders,
        body: JSON.stringify({
          query: `mutation ($aid: Int!, $set: common_attachment_t_set_input!) {
            update_common_attachment_t(where: { attachment_id: { _eq: $aid } }, _set: $set) {
              returning { attachment_id }
            }
          }`,
          variables: { aid: existingId, set: updateSet },
        }),
      });
      const updData = await updRes.json();
      if (updData.errors) throw new Error(`GraphQL Error: ${JSON.stringify(updData.errors)}`);
      attachmentId = existingId;
      // console.log(`[Attach] Record updated: attachment_id=${attachmentId}`);
    } else {
      // ── Step 5b: INSERT new record ───────────────────────────────────────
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
              ref_id: parseInt(ref_id), ref_table, attach_bkt, attach_path, attach_url, attachment_type_id,
              added_by: (session.user as any)?.userId ?? null,
              added_at: new Date().toISOString(),
              ...(effectiveHash ? { doc_hash: effectiveHash } : {}),
            },
          },
        }),
      });
      const insData = await insRes.json();
      if (insData.errors) throw new Error(`GraphQL Error: ${JSON.stringify(insData.errors)}`);
      if (!insData.data?.action?.returning?.length) throw new Error('Failed to insert attachment record');
      attachmentId = insData.data.action.returning[0].attachment_id;
      // console.log(`[Attach] Record created: attachment_id=${attachmentId}`);
    }

    return encRes({
      success: true,
      message: 'File uploaded and attachment record created successfully',
      attachment: { attachment_id: attachmentId, ref_id, ref_table, url: attach_url },
    });

  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error occurred';
    console.error('[Attach Error]', msg);
    return encRes({ success: false, error: msg }, 500);
  }
}
