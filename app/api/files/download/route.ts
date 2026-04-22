import { NextResponse } from 'next/server';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { getS3Client } from '@/app/lib/s3';
import { auth } from '@/auth';

const ALLOWED_BUCKETS = new Set(['master-docs', 'bank-statements', 'inv-processing', 'gst-reconciliation']);

async function streamToBuffer(stream: any) {
  const chunks: any[] = [];
  for await (const chunk of stream) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

export async function GET(request: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const url = new URL(request.url);
    const key = url.searchParams.get('key');
    const bucketName = url.searchParams.get('bucket');
    const view = url.searchParams.get('view') === '1';
    if (!key) return NextResponse.json({ error: 'key query param required' }, { status: 400 });
    if (!bucketName) return NextResponse.json({ error: 'bucket query param required' }, { status: 400 });
    if (!ALLOWED_BUCKETS.has(bucketName)) return NextResponse.json({ error: 'Invalid bucket' }, { status: 400 });

    const cmd = new GetObjectCommand({ Bucket: bucketName, Key: key });
    const resp = await getS3Client().send(cmd);

    const body = resp.Body as any;
    const buffer = await streamToBuffer(body);

    const safeName = (key.split('/').pop() ?? 'download').replace(/[^\w.\-]/g, '_');
    const disposition = view ? `inline; filename="${safeName}"` : `attachment; filename="${safeName}"`;
    const headers: Record<string, string> = {
      'Content-Type': (resp.ContentType as string) || 'application/octet-stream',
      'Content-Length': String(buffer.byteLength),
      'Content-Disposition': disposition,
    };

    return new Response(buffer, { status: 200, headers });
  } catch (err) {
    console.error('Download error:', err);
    const errorMessage = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
