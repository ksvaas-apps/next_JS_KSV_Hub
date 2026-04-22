import { NextResponse } from 'next/server';
import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getS3Client } from '@/app/lib/s3';
import { auth } from '@/auth';

const ALLOWED_BUCKETS = new Set(['master-docs', 'bank-statements', 'inv-processing', 'gst-reconciliation']);

export async function POST(request: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await request.json();
    const key = body?.key;
    const bucketName = body?.bucket;
    if (!key) return NextResponse.json({ error: 'key required in body' }, { status: 400 });
    if (!bucketName) return NextResponse.json({ error: 'bucket required in body' }, { status: 400 });
    if (!ALLOWED_BUCKETS.has(bucketName)) return NextResponse.json({ error: 'Invalid bucket' }, { status: 400 });
    const cmd = new DeleteObjectCommand({ Bucket: bucketName, Key: key });
    await getS3Client().send(cmd);

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Delete error:', err);
    const errorMessage = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
