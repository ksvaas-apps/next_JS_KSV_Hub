import { NextResponse } from 'next/server';
import { S3Client, DeleteObjectCommand } from '@aws-sdk/client-s3';

const s3Client = new S3Client({
  region: process.env.S3_REGION || 'us-east-1',
  endpoint: process.env.S3_URL,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY || '',
    secretAccessKey: process.env.S3_SECRET_KEY || '',
  },
  forcePathStyle: true,
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const key = body?.key;
    const bucketName = body?.bucket;
    if (!key) return NextResponse.json({ error: 'key required in body' }, { status: 400 });
    if (!bucketName) return NextResponse.json({ error: 'bucket required in body' }, { status: 400 });
    const cmd = new DeleteObjectCommand({ Bucket: bucketName, Key: key });
    await s3Client.send(cmd);

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Delete error:', err);
    const errorMessage = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: 'Internal server error', details: errorMessage }, { status: 500 });
  }
}
