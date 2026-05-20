import { NextRequest } from 'next/server';
import { auth } from '@/auth';
import { buildAuthHeader, encRes } from '@/app/lib/py-api';

const PY_API_URL = process.env.PY_API_URL;

/**
 * POST /api/client/check-attachment-hash-with-ref
 * FormData: file, ref_table
 *
 * Proxies to Python API: check_attachment_upload_with_ref_table
 * Returns { status, message, attachments[], sha256_hash }
 * When status === false the file is a duplicate (same hash exists for same ref_table).
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return encRes({ error: 'Unauthorized' }, 401);
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const refTable = formData.get('ref_table') as string | null;

    // Build clean payload — only file + ref_table (no ref_id)
    const pyForm = new FormData();
    if (file) pyForm.append('file', file);
    if (refTable) pyForm.append('ref_table', refTable);

    console.log("[check-attachment-hash-with-ref] payload →", {
      file: file ? { name: file.name, size: file.size, type: file.type } : null,
      ref_table: refTable,
      py_url: `${PY_API_URL}/api/check-attachment-upload-hash`,
    });
    const response = await fetch(`${PY_API_URL}/api/check-attachment-upload-hash`, {
      method: 'POST',
      headers: { Authorization: buildAuthHeader() },
      body: pyForm,
    });
    const data = await response.json();
    console.log("[check-attachment-hash-with-ref] py status:", response.status, "body:", JSON.stringify(data));
    return encRes(data, response.status);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request failed';
    return encRes({ error: message }, 500);
  }
}
