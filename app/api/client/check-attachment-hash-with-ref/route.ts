import { NextRequest } from 'next/server';
import { auth } from '@/auth';
import { buildAuthHeader, encRes } from '@/app/lib/py-api';

const PY_API_URL = process.env.PY_API_URL;

/**
 * POST /api/client/check-attachment-hash-with-ref
 * FormData: file, ref_table, ref_id
 *
 * Proxies to Python API: check-attachment-upload-hash-with-ref-table
 * Returns { status, message, attachments[], sha256_hash }
 * When status === false the file is a duplicate (same hash exists for same ref_table/ref_id).
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return encRes({ error: 'Unauthorized' }, 401);
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    // console.log("[check-attachment-hash-with-ref] payload →", {
    //   file: file ? { name: file.name, size: file.size, type: file.type } : null,
    //   ref_table: formData.get('ref_table'),
    // });
    const response = await fetch(`${PY_API_URL}/api/check_attachment_upload_with_ref_table`, {
      method: 'POST',
      headers: { Authorization: buildAuthHeader() },
      body: formData,
    });
    const data = await response.json();
    // console.log("[check-attachment-hash-with-ref] py status:", response.status, "body:", JSON.stringify(data));
    return encRes(data, response.status);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request failed';
    return encRes({ error: message }, 500);
  }
}
