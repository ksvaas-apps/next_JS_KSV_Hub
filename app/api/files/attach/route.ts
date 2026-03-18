import { NextRequest, NextResponse } from 'next/server';

interface AttachmentRequest {
  ref_id: string;
  ref_table: string;
  attachment_type: string;
}

/**
 * API Route: POST /api/files/attach
 * 
 * Handles complete workflow:
 * 1. Upload file to Minio
 * 2. Get attachment type ID from LOV table
 * 3. Insert attachment record into database via GraphQL
 * 
 * @param request - FormData containing: file, ref_id, ref_table, attachment_type, bucket
 */
export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File;
    const ref_id = formData.get('ref_id') as string;
    const ref_table = formData.get('ref_table') as string;
    const attachment_type = formData.get('attachment_type') as string;
    const bucket = (formData.get('bucket') as string) || 'attachments';

    // Step 1: Validate inputs
    if (!file || !ref_id || !ref_table || !attachment_type) {
      return NextResponse.json(
        { 
          success: false, 
          error: 'Missing required fields: file, ref_id, ref_table, attachment_type' 
        },
        { status: 400 }
      );
    }

    // Step 2: Extract file extension and generate filename
    const fileExtension = file.name.split('.').pop() || 'bin';
    const fileName = `${attachment_type}.${fileExtension}`;
    const filePath = `${ref_table}/${ref_id}/${fileName}`;

    console.log(`[Attachment Upload] Starting upload: ${filePath}`);

    // Step 3: Upload file to Minio (using existing file upload endpoint)
    const uploadFormData = new FormData();
    uploadFormData.append('file', file);
    uploadFormData.append('bucket', bucket);

    const uploadResponse = await fetch(
      `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/api/files/upload`,
      {
        method: 'POST',
        body: uploadFormData,
      }
    );

    if (!uploadResponse.ok) {
      const uploadError = await uploadResponse.json();
      throw new Error(`File upload failed: ${uploadError.error || 'Unknown error'}`);
    }

    const uploadData = await uploadResponse.json();

    if (!uploadData.success || !uploadData.url) {
      throw new Error('Failed to retrieve signed URL after upload');
    }

    console.log(`[Attachment Upload] File uploaded successfully: ${uploadData.fileName}`);

    // Step 4: Extract S3 URL components
    const s3_url = uploadData.url.split('?')[0]; // Remove signed URL params
    const s3_bucket = s3_url.split('/')[3]; // Extract bucket name
    const s3_path = s3_url.split(`${s3_bucket}/`)[1]; // Extract path after bucket

    // Step 5: Get attachment type ID from LOV table via GraphQL
    const lovQuery = `
      query GetAttachmentType($value: String!) {
        common_lov_t(
          where: {
            field_name: { _eq: "Attachment Type" }
            value: { _eq: $value }
            active_flag: { _eq: true }
          }
          limit: 1
        ) {
          lov_id
          value
        }
      }
    `;

    const lovResponse = await fetch(
      `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/api/graphql`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: lovQuery,
          variables: { value: attachment_type },
        }),
      }
    );

    if (!lovResponse.ok) {
      throw new Error('Failed to fetch attachment type from LOV');
    }

    const lovData = await lovResponse.json();

    if (!lovData.data?.common_lov_t || lovData.data.common_lov_t.length === 0) {
      throw new Error(`Invalid attachment type: ${attachment_type}`);
    }

    const attachment_type_id = lovData.data.common_lov_t[0].lov_id;

    console.log(`[Attachment Upload] Attachment type ID: ${attachment_type_id}`);

    // Step 6: Validate all required data before insertion
    if (!ref_id || !ref_table || !attachment_type_id || !s3_bucket || !s3_path || !s3_url) {
      throw new Error('Missing required data for attachment insertion');
    }

    // Step 7: Insert attachment record into database via GraphQL
    const insertMutation = `
      mutation InsertAttachment($object: common_attachment_t_insert_input!) {
        action: insert_common_attachment_t(objects: [$object]) {
          returning {
            attachment_id
            ref_id
            ref_table
            attachment_type_id
            attach_url
          }
        }
      }
    `;

    const insertResponse = await fetch(
      `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/api/graphql`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: insertMutation,
          variables: {
            object: {
              ref_id,
              ref_table,
              attach_bkt: s3_bucket,
              attach_path: s3_path,
              attach_url: s3_url,
              attachment_type_id,
              // added_by can be added if userId is available in headers
            },
          },
        }),
      }
    );

    if (!insertResponse.ok) {
      throw new Error('Failed to insert attachment record into database');
    }

    const insertData = await insertResponse.json();

    if (insertData.errors) {
      throw new Error(`GraphQL Error: ${JSON.stringify(insertData.errors)}`);
    }

    if (!insertData.data?.action?.returning || insertData.data.action.returning.length === 0) {
      throw new Error('Failed to insert attachment record');
    }

    const attachmentRecord = insertData.data.action.returning[0];

    console.log(`[Attachment Upload] Attachment inserted successfully: ${attachmentRecord.attachment_id}`);

    return NextResponse.json({
      success: true,
      message: 'File uploaded and attachment record created successfully',
      attachment: {
        attachment_id: attachmentRecord.attachment_id,
        ref_id: attachmentRecord.ref_id,
        ref_table: attachmentRecord.ref_table,
        url: attachmentRecord.attach_url,
        bucket: s3_bucket,
        path: s3_path,
      },
    });

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    console.error('[Attachment Upload Error]', errorMessage);

    return NextResponse.json(
      {
        success: false,
        error: errorMessage,
      },
      { status: 500 }
    );
  }
}
