import { NextResponse } from 'next/server';
import { S3Client, ListObjectsV2Command } from '@aws-sdk/client-s3';

const s3Client = new S3Client({
  region: process.env.S3_REGION || 'us-east-1',
  endpoint: process.env.S3_URL,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY || '',
    secretAccessKey: process.env.S3_SECRET_KEY || '',
  },
  forcePathStyle: true,
});

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const bucketName = url.searchParams.get('bucket');
    
    if (!bucketName) {
      return NextResponse.json({ error: 'bucket query param required' }, { status: 400 });
    }
    const cmd = new ListObjectsV2Command({ Bucket: bucketName });
    const res = await s3Client.send(cmd);

    const files = (res.Contents || []).map((item) => ({
      fileName: item.Key || '',
      url: `${process.env.S3_URL}/${bucketName}/${encodeURIComponent(item.Key || '')}`,
      uploadedAt: item.LastModified ? new Date(item.LastModified).toLocaleString() : new Date().toLocaleString(),
      size: item.Size || 0,
    }));

    return NextResponse.json({ success: true, files });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error('List files error:', errorMessage, err);
    return NextResponse.json({ error: 'Internal server error', details: errorMessage }, { status: 500 });
  }
}
