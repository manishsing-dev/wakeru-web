import { createHash, createHmac, randomUUID } from 'node:crypto';
import type { SupportedRegionCode } from './auth.ts';

export interface RefreshedSessionTokens {
  accessToken: string;
  refreshToken?: string;
}

export interface SessionRefreshResponse {
  status: number;
  data: unknown;
  tokens?: RefreshedSessionTokens;
}

const refreshInFlight = new Map<string, Promise<SessionRefreshResponse>>();

function createTimeoutSignal(timeoutMs: number): AbortSignal | undefined {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(timeoutMs);
  }
  return undefined;
}

export function createBffRefreshProof(
  refreshToken: string,
  secret = process.env.WAKERU_BFF_REFRESH_SECRET || '',
): string | undefined {
  if (secret.length < 32) return undefined;
  return createHmac('sha256', secret)
    .update(`wakeru-bff-refresh-v1:${refreshToken}`)
    .digest('hex');
}

async function performSessionRefresh(
  refreshToken: string,
  regionCode: SupportedRegionCode,
  upstreamBaseUrl: string,
  nodeEnv: string,
): Promise<SessionRefreshResponse> {
  const secret = process.env.WAKERU_BFF_REFRESH_SECRET || '';
  if (secret.length < 32 && nodeEnv === 'production') {
    return {
      status: 503,
      data: {
        success: false,
        error: {
          code: 'REFRESH_COORDINATION_NOT_CONFIGURED',
          message: 'Session refresh is temporarily unavailable.',
        },
      },
    };
  }
  const proof = createBffRefreshProof(refreshToken, secret);
  const response = await fetch(`${upstreamBaseUrl}/auth/refresh-token`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-Region-Code': regionCode,
      'Idempotency-Key': randomUUID(),
      ...(proof ? { 'X-Wakeru-Bff-Refresh-Proof': proof } : {}),
    },
    body: JSON.stringify({ refreshToken }),
    cache: 'no-store',
    signal: createTimeoutSignal(15_000),
  });
  const text = await response.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = { success: false, message: text || response.statusText };
  }

  if (!response.ok) {
    return { status: response.status, data };
  }

  const root = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  const payload =
    root.data && typeof root.data === 'object' ? (root.data as Record<string, unknown>) : root;
  const tokenData =
    payload.tokens && typeof payload.tokens === 'object'
      ? (payload.tokens as Record<string, unknown>)
      : payload;
  const accessToken = tokenData.accessToken;
  const rotatedRefreshToken = tokenData.refreshToken;

  if (typeof accessToken !== 'string' || accessToken.length === 0) {
    return {
      status: 502,
      data: {
        success: false,
        error: {
          code: 'AUTH_INVALID_RESPONSE',
          message: 'Upstream refresh did not return an access token.',
        },
      },
    };
  }

  return {
    status: response.status,
    data,
    tokens: {
      accessToken,
      ...(typeof rotatedRefreshToken === 'string' && rotatedRefreshToken
        ? { refreshToken: rotatedRefreshToken }
        : {}),
    },
  };
}

export async function refreshSessionTokensWithCoordinator(
  refreshToken: string,
  regionCode: SupportedRegionCode,
  upstreamBaseUrl: string,
  nodeEnv = process.env.NODE_ENV || 'development',
): Promise<SessionRefreshResponse> {
  const key = createHash('sha256').update(refreshToken).digest('hex');
  const current = refreshInFlight.get(key);
  if (current) return current;

  const pending = performSessionRefresh(refreshToken, regionCode, upstreamBaseUrl, nodeEnv);
  refreshInFlight.set(key, pending);
  try {
    return await pending;
  } finally {
    if (refreshInFlight.get(key) === pending) {
      refreshInFlight.delete(key);
    }
  }
}
