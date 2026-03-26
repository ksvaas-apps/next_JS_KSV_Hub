import { NextResponse } from 'next/server';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getS3Client, s3PublicUrl } from '@/app/lib/s3';

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File;
    const bucketName = formData.get('bucket') as string;
    const customFileName = formData.get('fileName') as string | null;
    const filePath = formData.get('filePath') as string | null;

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }
    if (!bucketName) {
      return NextResponse.json({ error: 'bucket required in formData' }, { status: 400 });
    }
    
    // Use custom fileName if provided, otherwise use original file.name
    const baseFileName = customFileName || file.name;
    
    // Build the full key: filePath/filename or just filename
    let fullKey = filePath ? `${filePath}/${baseFileName}` : baseFileName;
    
    // Replace any double slashes with single slash
    fullKey = fullKey.replace(/\/+/g, '/');

    const arrayBuffer = await file.arrayBuffer();
    const body = Buffer.from(arrayBuffer);

    const cmd = new PutObjectCommand({
      Bucket: bucketName,
      Key: fullKey,
      Body: body,
      ContentType: file.type,
    });

    console.log('Uploading with S3 client. Bucket:', bucketName, 'Key:', fullKey, 'ContentType:', file.type, 'Size:', body.byteLength);
    try {
      const result = await getS3Client().send(cmd);
      console.log('S3 put object result:', result);
    } catch (sendErr) {
      const sendMsg = sendErr instanceof Error ? sendErr.message : String(sendErr);
      console.error('S3 upload failed:', sendMsg, sendErr);
      return NextResponse.json({ error: 'Upload failed', details: sendMsg }, { status: 500 });
    }

    const url = s3PublicUrl(bucketName, fullKey.split('/').map(part => encodeURIComponent(part)).join('/'));
    return NextResponse.json({ success: true, fileName: baseFileName, filePath: filePath || '', url });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error('Upload error:', errorMessage, err);
    return NextResponse.json({ error: 'Internal server error', details: errorMessage }, { status: 500 });
  }
}
