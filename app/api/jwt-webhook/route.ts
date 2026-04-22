import { NextRequest } from 'next/server';
import { encrypt, decrypt } from '@/app/lib/crypto';

async function encRes(data: object, status = 200): Promise<Response> {
  const text = await encrypt(JSON.stringify(data));
  return new Response(text, { status, headers: { 'Content-Type': 'text/plain' } });
}

interface JWTPayload {
  iat: number;
  exp: number;
}

/**
 * Base64 URL-safe encoding (used in JWT)
 */
function base64UrlEncode(data: string | Buffer | ArrayBuffer): string {
  let buffer: Buffer;
  
  if (typeof data === 'string') {
    buffer = Buffer.from(data, 'utf-8');
  } else if (data instanceof ArrayBuffer) {
    buffer = Buffer.from(data);
  } else {
    buffer = data;
  }
  
  return buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

/**
 * Generate JWT with HS256 signature
 */
async function generateJWT(passphrase: string): Promise<string> {
  const crypto = require('crypto');
  
  const header = {
    alg: 'HS256',
    typ: 'JWT'
  };

  const payload: JWTPayload = {
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600
  };

  const headerEncoded = base64UrlEncode(JSON.stringify(header));
  const payloadEncoded = base64UrlEncode(JSON.stringify(payload));
  const message = `${headerEncoded}.${payloadEncoded}`;

  // Create HMAC-SHA256 signature using Node.js crypto
  const signatureBuffer = crypto
    .createHmac('sha256', passphrase)
    .update(message, 'utf-8')
    .digest();

  const signatureEncoded = base64UrlEncode(signatureBuffer);

  return `${message}.${signatureEncoded}`;
}

export async function POST(request: NextRequest) {
  try {
    const encBody = await request.text();
    const body = JSON.parse(await decrypt(encBody));
    const { 
      url, 
      endpoint, 
      method = 'POST', 
      payload = {} 
    } = body;

    const inputUrl = url || endpoint;

    if (!inputUrl) {
      return encRes({ error: 'URL or endpoint is required' }, 400);
    }

    // Get passphrase from environment
    const passphrase = process.env.FLOWS_JWT_SECRET;

    if (!passphrase) {
      return encRes({ error: 'FLOWS_JWT_SECRET is not configured' }, 500);
    }

    // Construct full URL if endpoint is provided instead of full URL
    let fullUrl = inputUrl;
    if (!inputUrl.startsWith('http')) {
      const baseUrl = process.env.FLOWS_URL || 'https://flows.ksvca.com/webhook/';
      const cleanEndpoint = inputUrl.startsWith('/') ? inputUrl.slice(1) : inputUrl;
      fullUrl = `${baseUrl}${cleanEndpoint}`;
    }

    // SSRF protection: only allow requests to the configured FLOWS_URL origin
    const allowedOrigin = new URL(process.env.FLOWS_URL || 'https://flows.ksvca.com/webhook/').origin;
    const requestedOrigin = new URL(fullUrl).origin;
    if (requestedOrigin !== allowedOrigin) {
      return encRes({ error: 'Target URL is not permitted' }, 403);
    }

    // console.log('JWT Webhook Request:', {
    //   inputUrl,
    //   fullUrl,
    //   method,
    //   hasPayload: !!payload && Object.keys(payload).length > 0,
    //   flowsUrlConfigured: !!process.env.FLOWS_URL,
    // });

    // Generate JWT token
    const jwt = await generateJWT(passphrase);

    // Make request to external API
    const response = await fetch(fullUrl, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${jwt}`,
      },
      body: method !== 'GET' ? JSON.stringify(payload) : undefined,
    });

    let data: any;
    const contentType = response.headers.get('content-type');
    
    try {
      if (contentType && contentType.includes('application/json')) {
        data = await response.json();
      } else {
        // Handle non-JSON responses (plain text, HTML, etc.)
        data = await response.text();
      }
    } catch (parseError) {
      // If JSON parsing fails, try to get text instead
      console.error('Failed to parse response:', parseError);
      try {
        data = await response.text();
      } catch {
        data = `[Unable to parse response - ${response.statusText}]`;
      }
    }

    return encRes(
      {
        success: response.ok,
        status: response.status,
        url: fullUrl,
        method,
        data
      },
      response.status
    );
  } catch (error) {
    console.error('JWT Webhook POST Error:', error);
    const errorMessage = error instanceof Error ? error.message : JSON.stringify(error);
    
    let detailedError = String(error);
    if (error instanceof TypeError) {
      detailedError = `Network Error: ${error.message}. Check if the URL is valid and reachable.`;
    }
    
    return encRes(
      { 
        success: false,
        error: errorMessage,
        details: detailedError,
        hint: 'Ensure the URL is valid, starts with http:// or https://, and the API is accessible',
      },
      500
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const url = searchParams.get('url');
    const passphrase = searchParams.get('passphrase') || process.env.FLOWS_JWT_SECRET || '123456789';

    if (!url) {
      return encRes({ error: 'URL is required' }, 400);
    }

    // Generate JWT token
    const jwt = await generateJWT(passphrase);

    // Make request to external API
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${jwt}`,
      },
    });

    let data: any;
    const contentType = response.headers.get('content-type');
    
    if (contentType && contentType.includes('application/json')) {
      data = await response.json();
    } else {
      // Handle non-JSON responses (plain text, HTML, etc.)
      data = await response.text();
    }

    return encRes(
      {
        success: response.ok,
        status: response.status,
        url: url,
        method: 'GET',
        data
      },
      response.status
    );
  } catch (error) {
    console.error('JWT Webhook GET Error:', error);
    const errorMessage = error instanceof Error ? error.message : JSON.stringify(error);
    
    let detailedError = String(error);
    if (error instanceof TypeError) {
      detailedError = `Network Error: ${error.message}. Check if the URL is valid and reachable.`;
    }
    
    return encRes(
      { 
        success: false,
        error: errorMessage,
        details: detailedError,
        hint: 'Ensure the URL is valid, starts with http:// or https://, and the API is accessible'
      },
      500
    );
  }
}
