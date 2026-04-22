import { S3Client } from '@aws-sdk/client-s3';

// Parse S3_URL (e.g. "https://dev-s3.ksvca.com") to extract the host and
// build the full endpoint URL. Falls back to "http://localhost:9000" for local dev.
export function getS3Endpoint(): string {
  const rawUrl = process.env.S3_URL;
  if (!rawUrl) throw new Error("S3_URL environment variable is not configured");
  return new URL(rawUrl).origin;
}

/** Lazily-created S3Client — reads env vars at call time, not at import time. */
let _s3Client: S3Client | null = null;
export function getS3Client(): S3Client {
  if (!_s3Client) {
    _s3Client = new S3Client({
      region: process.env.S3_REGION || 'us-east-1',
      endpoint: getS3Endpoint(),
      credentials: {
        accessKeyId:     process.env.S3_ACCESS_KEY || '',
        secretAccessKey: process.env.S3_SECRET_KEY || '',
      },
      forcePathStyle: true,   // required for Minio path-style buckets
    });
  }
  return _s3Client;
}

/** Build a public URL to an object: https://<host>/<bucket>/<key> */
export function s3PublicUrl(bucket: string, key: string): string {
  return `${getS3Endpoint()}/${bucket}/${key}`;
}
