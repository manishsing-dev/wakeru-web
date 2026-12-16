import type { NextRequest } from 'next/server';
import { proxyMcpOrOAuthRequest } from '@/server/mcpProxy';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest): Promise<Response> {
  return proxyMcpOrOAuthRequest(request, '/oauth/register');
}

export async function OPTIONS(request: NextRequest): Promise<Response> {
  return proxyMcpOrOAuthRequest(request, '/oauth/register');
}
