import type { NextRequest } from 'next/server';
import { proxyMcpOrOAuthRequest } from '@/server/mcpProxy';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest): Promise<Response> {
  return proxyMcpOrOAuthRequest(request, '/.well-known/oauth-protected-resource/mcp');
}

export async function OPTIONS(request: NextRequest): Promise<Response> {
  return proxyMcpOrOAuthRequest(request, '/.well-known/oauth-protected-resource/mcp');
}
