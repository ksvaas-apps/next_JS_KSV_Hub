import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getS3Client, s3PublicUrl } from '@/app/lib/s3';
import { encrypt } from '@/app/lib/crypto';
import { auth } from '@/auth';

async function encRes(data: object, status = 200): Promise<Response> {
  const text = await encrypt(JSON.stringify(data));
  return new Response(text, { status, headers: { 'Content-Type': 'text/plain' } });
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session) return encRes({ error: 'Unauthorized' }, 401);

  try {
    const formData = await request.formData();
    const file = formData.get('file') as File;
    const bucketName = formData.get('bucket') as string;
    const customFileName = formData.get('fileName') as string | null;
    const filePath = formData.get('filePath') as string | null;

    if (!file) {
      return encRes({ error: 'No file provided' }, 400);
    }
    if (!bucketName) {
      return encRes({ error: 'bucket required in formData' }, 400);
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
      return encRes({ error: 'Upload failed', details: sendMsg }, 500);
    }

    const url = s3PublicUrl(bucketName, fullKey.split('/').map(part => encodeURIComponent(part)).join('/'));
    return encRes({ success: true, fileName: baseFileName, filePath: filePath || '', url });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error('Upload error:', errorMessage, err);
    return encRes({ error: 'Internal server error', details: errorMessage }, 500);
  }
}
