import type { NextRequest } from 'next/server';
import { getUpstreamApiBaseUrl } from './wakeruApiClient';

export function getWakeruBackendOrigin(): string {
  return getUpstreamApiBaseUrl().replace(/\/api\/v1\/?$/i, '').replace(/\/+$/, '');
}

const FORWARDED_REQUEST_HEADERS = [
  'authorization',
  'content-type',
  'accept',
  'mcp-session-id',
  'mcp-protocol-version',
  'x-request-id',
  'last-event-id',
];

const FORWARDED_RESPONSE_HEADERS = [
  'content-type',
  'www-authenticate',
  'mcp-session-id',
  'mcp-protocol-version',
  'cache-control',
  'x-ratelimit-limit',
  'x-ratelimit-remaining',
  'x-ratelimit-reset',
];

export async function proxyMcpOrOAuthRequest(
  request: NextRequest,
  upstreamPath: string,
): Promise<Response> {
  const upstreamOrigin = getWakeruBackendOrigin();
  const targetUrl = new URL(upstreamPath, `${upstreamOrigin}/`);
  targetUrl.search = request.nextUrl.search;

  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const val = request.headers.get(name);
    if (val) {
      headers.set(name, val);
    }
  }
  headers.set('x-forwarded-host', request.nextUrl.host);
  headers.set('x-forwarded-proto', request.nextUrl.protocol.replace(/:$/, ''));

  const method = request.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
  const bodyBuffer = hasBody ? await request.arrayBuffer() : undefined;

  try {
    const upstreamResponse = await fetch(targetUrl.toString(), {
      method,
      headers,
      body: bodyBuffer && bodyBuffer.byteLength > 0 ? bodyBuffer : undefined,
      redirect: 'manual',
      cache: 'no-store',
    });

    const responseHeaders = new Headers();
    for (const name of FORWARDED_RESPONSE_HEADERS) {
      const val = upstreamResponse.headers.get(name);
      if (val) {
        responseHeaders.set(name, val);
      }
    }

    const location = upstreamResponse.headers.get('location');
    if (location) {
      responseHeaders.set('location', location);
    }

    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      headers: responseHeaders,
    });
  } catch (err) {
    return Response.json(
      {
        error: 'upstream_unavailable',
        error_description:
          err instanceof Error
            ? `Failed to reach Wakeru MCP backend: ${err.message}`
            : 'Failed to reach Wakeru MCP backend',
      },
      { status: 502 },
    );
  }
}
