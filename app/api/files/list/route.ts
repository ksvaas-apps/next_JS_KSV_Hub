import { NextResponse } from 'next/server';
import { ListObjectsV2Command } from '@aws-sdk/client-s3';
import { getS3Client, s3PublicUrl } from '@/app/lib/s3';
import { auth } from '@/auth';

const ALLOWED_BUCKETS = new Set(['master-docs', 'bank-statements', 'inv-processing', 'gst-reconciliation']);

export async function GET(request: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const url = new URL(request.url);
    const bucketName = url.searchParams.get('bucket');
    
    if (!bucketName) {
      return NextResponse.json({ error: 'bucket query param required' }, { status: 400 });
    }
    if (!ALLOWED_BUCKETS.has(bucketName)) {
      return NextResponse.json({ error: 'Invalid bucket' }, { status: 400 });
    }
    const cmd = new ListObjectsV2Command({ Bucket: bucketName });
    const res = await getS3Client().send(cmd);

    const files = (res.Contents || []).map((item) => ({
      fileName: item.Key || '',
      url: s3PublicUrl(bucketName, encodeURIComponent(item.Key || '')),
      uploadedAt: item.LastModified ? new Date(item.LastModified).toLocaleString() : new Date().toLocaleString(),
      size: item.Size || 0,
    }));

    return NextResponse.json({ success: true, files });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error('List files error:', errorMessage, err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
