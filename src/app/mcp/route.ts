import type { NextRequest } from 'next/server';
import { proxyMcpOrOAuthRequest } from '@/server/mcpProxy';

export const dynamic = 'force-dynamic';

async function handler(request: NextRequest): Promise<Response> {
  return proxyMcpOrOAuthRequest(request, '/mcp');
}

export const GET = handler;
export const POST = handler;
export const DELETE = handler;
export const OPTIONS = handler;
