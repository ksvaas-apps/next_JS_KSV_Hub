import { NextResponse } from 'next/server';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getS3Client, s3PublicUrl } from '@/app/lib/s3';

// ── helpers ──────────────────────────────────────────────────────────────────

function sanitize(name: string) {
  return name.replace(/\s+/g, '_').replace(/[^\w\-\.\/]/g, '');
}

async function gql(query: string, variables?: Record<string, unknown>) {
  const gqlUrl = process.env.GQL_URL;
  const gqlPwd = process.env.GQL_PWD;
  if (!gqlUrl) throw new Error('GQL_URL not configured');

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (gqlPwd) {
    headers['x-hasura-admin-secret'] = gqlPwd;
    headers['x-hasura-access-key'] = gqlPwd;
  }

  let res: Response;
  try {
    res = await fetch(gqlUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ query, variables }),
    });
  } catch (err) {
    const cause = err instanceof Error ? err.message : String(err);
    throw new Error(`Cannot reach GraphQL server: ${cause}`);
  }

  const text = await res.text();
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`GraphQL server returned non-JSON response (status ${res.status})`);
  }

  if (data.errors) throw new Error(data.errors[0]?.message || 'GraphQL error');
  return data.data;
}

async function uploadToMinio(file: File, bucket: string, key: string) {
  const buffer = Buffer.from(await file.arrayBuffer());
  await getS3Client().send(
    new PutObjectCommand({ Bucket: bucket, Key: key, Body: buffer, ContentType: file.type })
  );
  return s3PublicUrl(bucket, key.split('/').map(encodeURIComponent).join('/'));
}

// ── POST /api/public/signup ───────────────────────────────────────────────────

export async function POST(request: Request) {
  try {
    const formData = await request.formData();

    // ── 1. Extract form fields ──
    const fields = {
      first_name:     formData.get('first_name') as string,
      middle_name:    formData.get('middle_name') as string | null,
      last_name:      formData.get('last_name') as string,
      date_of_birth:  formData.get('dob') as string,
      marital_status: formData.get('marital_status') as string,
      sex:            formData.get('gender') as string,
      blood_type:     formData.get('blood_group') as string,
      pan:            formData.get('pan') as string,
      ct_number:      formData.get('contact_no') as string,
      ct_email:       formData.get('email') as string,
    };
    const photoFile  = formData.get('photo') as File | null;
    const resumeFile = formData.get('resume') as File | null;

    if (!fields.first_name || !fields.last_name || !fields.ct_email) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }
    if (!photoFile || !resumeFile) {
      return NextResponse.json({ error: 'Photo and resume are required' }, { status: 400 });
    }

    // ── 2. Insert employee application ──
    const insertData = await gql(
      `mutation InsertApplication($obj: hr_emp_appl_t_insert_input!) {
        insert_hr_emp_appl_t(objects: [$obj]) { returning { int_id } }
      }`,
      { obj: { ...fields, middle_name: fields.middle_name || null } }
    ).catch((err) => { throw new Error(`Step 2 (insert application): ${err.message}`); });

    const intId: string = insertData?.insert_hr_emp_appl_t?.returning?.[0]?.int_id;
    if (!intId) throw new Error('No int_id returned from database');

    // ── 3. Get attachment type LOV ids ──
    const lovData = await gql(
      `query GetLOV {
        common_lov_t(where: {
          field_name: { _eq: "Attachment Type" }
          value: { _in: ["Photo", "Resume"] }
          active_flag: { _eq: true }
        }) { lov_id value }
      }`
    ).catch((err) => { throw new Error(`Step 3 (fetch LOV): ${err.message}`); });
    const lovItems: { lov_id: string; value: string }[] = lovData?.common_lov_t ?? [];
    const photoTypeId  = lovItems.find((l) => l.value === 'Photo')?.lov_id;
    const resumeTypeId = lovItems.find((l) => l.value === 'Resume')?.lov_id;
    if (!photoTypeId || !resumeTypeId) throw new Error('Attachment type LOV not found');

    const bucket = 'master-docs';

    // ── 4. Upload photo ──
    const photoExt   = photoFile.name.split('.').pop() || 'bin';
    const photoKey   = sanitize(`emp_int_t/${intId}/Photo.${photoExt}`);
    const photoUrl   = await uploadToMinio(photoFile, bucket, photoKey)
      .catch((err) => { throw new Error(`Step 4 (upload photo): ${err.message}`); });

    // ── 5. Upload resume ──
    const resumeExt  = resumeFile.name.split('.').pop() || 'bin';
    const resumeKey  = sanitize(`emp_int_t/${intId}/Resume.${resumeExt}`);
    const resumeUrl  = await uploadToMinio(resumeFile, bucket, resumeKey)
      .catch((err) => { throw new Error(`Step 5 (upload resume): ${err.message}`); });

    // ── 6. Insert attachment records ──
    const attachBucketFromUrl = (url: string) => url.split('/')[3];
    const attachPathFromUrl   = (url: string, bkt: string) => url.split(`${bkt}/`)[1];

    await gql(
      `mutation InsertAttachments($objects: [common_attachment_t_insert_input!]!) {
        insert_common_attachment_t(objects: $objects) { returning { attachment_id } }
      }`,
      {
        objects: [
          {
            ref_id: String(intId), ref_table: 'emp_int_t',
            attach_bkt: attachBucketFromUrl(photoUrl),
            attach_path: attachPathFromUrl(photoUrl, attachBucketFromUrl(photoUrl)),
            attach_url: photoUrl, attachment_type_id: photoTypeId, added_by: '1',
          },
          {
            ref_id: String(intId), ref_table: 'emp_int_t',
            attach_bkt: attachBucketFromUrl(resumeUrl),
            attach_path: attachPathFromUrl(resumeUrl, attachBucketFromUrl(resumeUrl)),
            attach_url: resumeUrl, attachment_type_id: resumeTypeId, added_by: '1',
          },
        ],
      }
    );

    return NextResponse.json({
      success: true,
      intId,
      firstName: fields.first_name,
      lastName:  fields.last_name,
      email:     fields.ct_email,
      photoUrl,
      resumeUrl,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Signup failed';
    console.error('[/api/public/signup]', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
