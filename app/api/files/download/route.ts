import { NextResponse } from 'next/server';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';

const s3Client = new S3Client({
  region: process.env.S3_REGION || 'us-east-1',
  endpoint: process.env.S3_URL,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY || '',
    secretAccessKey: process.env.S3_SECRET_KEY || '',
  },
  forcePathStyle: true,
});

async function streamToBuffer(stream: any) {
  const chunks: any[] = [];
  for await (const chunk of stream) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const key = url.searchParams.get('key');
    const bucketName = url.searchParams.get('bucket');
    if (!key) return NextResponse.json({ error: 'key query param required' }, { status: 400 });
    if (!bucketName) return NextResponse.json({ error: 'bucket query param required' }, { status: 400 });

    const cmd = new GetObjectCommand({ Bucket: bucketName, Key: key });
    const resp = await s3Client.send(cmd);

    const body = resp.Body as any;
    const buffer = await streamToBuffer(body);

    const headers: Record<string, string> = {
      'Content-Type': (resp.ContentType as string) || 'application/octet-stream',
      'Content-Length': String(buffer.byteLength),
      'Content-Disposition': `attachment; filename="${key}"`,
    };

    return new Response(buffer, { status: 200, headers });
  } catch (err) {
    console.error('Download error:', err);
    const errorMessage = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: 'Internal server error', details: errorMessage }, { status: 500 });
  }
}
