import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { auth } from '@/auth';

/**
 * Generate JWT with HS256 signature
 */
async function generateJWT(passphrase: string): Promise<string> {
  const header = {
    alg: 'HS256',
    typ: 'JWT'
  };

  const payload: any = {
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600
  };

  const headerEncoded = Buffer.from(JSON.stringify(header)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
  const payloadEncoded = Buffer.from(JSON.stringify(payload)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
  const message = `${headerEncoded}.${payloadEncoded}`;

  const signatureBuffer = crypto
    .createHmac('sha256', passphrase)
    .update(message, 'utf-8')
    .digest();

  const signatureEncoded = Buffer.from(signatureBuffer).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');

  return `${message}.${signatureEncoded}`;
}

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const searchParams = request.nextUrl.searchParams;
    const messageId = searchParams.get('messageId');
    const attachId = searchParams.get('attachId');

    if (!messageId || !attachId) {
      return NextResponse.json(
        { error: 'messageId and attachId parameters are required' },
        { status: 400 }
      );
    }

    const passphrase = process.env.FLOWS_JWT_SECRET;
    if (!passphrase) {
      return NextResponse.json(
        { error: 'FLOWS_JWT_SECRET is not configured' },
        { status: 500 }
      );
    }

    const baseUrl = process.env.FLOWS_URL;
    if (!baseUrl) throw new Error('FLOWS_URL is not configured');
    const fullUrl = `${baseUrl}attachment_download?messageId=${messageId}&attachId=${attachId}`;

    // console.log('Downloading attachment:', { messageId, attachId, fullUrl });

    // Generate JWT token
    const jwt = await generateJWT(passphrase);

    // Make request to external API
    const response = await fetch(fullUrl, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${jwt}`,
      }
    });

    if (!response.ok) {
      console.error('Download failed:', response.status, response.statusText);
      return NextResponse.json(
        { error: `Download failed: ${response.statusText}` },
        { status: response.status }
      );
    }

    // Get the content type
    const contentType = response.headers.get('content-type');
    // console.log('Response content-type:', contentType);

    // Get the binary data
    const buffer = await response.arrayBuffer();
    // console.log('Buffer size:', buffer.byteLength);

    // Check if response is empty
    if (buffer.byteLength === 0) {
      console.error('Response buffer is empty - attachment API returned no data');
      return NextResponse.json(
        { error: 'Received empty response from attachment API' },
        { status: 400 }
      );
    }

    // Return the binary file directly
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': response.headers.get('content-type') || 'application/octet-stream',
        'Content-Disposition': `attachment; filename="attachment"`,
      }
    });
  } catch (error) {
    console.error('Download attachment error:', error);
    const errorMessage = error instanceof Error ? error.message : JSON.stringify(error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
