import { createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  VENDOR_TOKEN_COOKIE,
  REGION_COOKIE,
  getSessionTokensFromRequest,
  normalizeRegionCode,
  type SupportedRegionCode,
} from './auth';
import { jsonError } from './response';
import {
  callWakeruUpstream,
  getUpstreamPayload,
  isRecord,
  proxyToWakeru,
} from './wakeruApiClient';

export interface VerifiedAdminResult {
  authorized: boolean;
  status: number;
  role: string | null;
  isSuperAdmin: boolean;
  user: Record<string, unknown> | null;
  unreachable?: boolean;
  accessToken?: string | null;
  refreshToken?: string | null;
  setCookieHeaders?: string[];
}

function extractAdminStatus(user: Record<string, unknown> | null): {
  isAdmin: boolean;
  isSuperAdmin: boolean;
  role: string | null;
} {
  if (!user) return { isAdmin: false, isSuperAdmin: false, role: null };
  const rawRole =
    typeof user.role === 'string' ? user.role.trim().toLowerCase() : '';
  const rolesArr = Array.isArray(user.roles)
    ? user.roles.map((r) => String(r).trim().toLowerCase())
    : [];
  const isSuperAdmin = rawRole === 'superadmin' || rolesArr.includes('superadmin');
  const isAdmin =
    isSuperAdmin ||
    rawRole === 'admin' ||
    rolesArr.includes('admin');
  return {
    isAdmin,
    isSuperAdmin,
    role: rawRole || (isAdmin ? 'admin' : null),
  };
}

const ADMIN_VERIFY_CACHE_TTL_MS = 15_000;
const ADMIN_VERIFY_CACHE_MAX = 200;
const adminVerifyCache = new Map<
  string,
  { expiresAt: number; result: VerifiedAdminResult }
>();

function buildAdminCacheKey(
  accessToken: string,
  regionCode: SupportedRegionCode,
): string {
  const hash = createHash('sha256')
    .update(`${regionCode}:${accessToken}`)
    .digest('hex');
  return hash;
}

export async function verifyAdminFromTokens(params: {
  accessToken?: string | null;
  refreshToken?: string | null;
  vendorToken?: string | null;
  regionCode?: SupportedRegionCode;
}): Promise<VerifiedAdminResult> {
  if (!params.accessToken && !params.refreshToken) {
    return {
      authorized: false,
      status: 401,
      role: null,
      isSuperAdmin: false,
      user: null,
    };
  }

  const region = params.regionCode || 'IN';
  const cacheKey = params.accessToken
    ? buildAdminCacheKey(params.accessToken, region)
    : null;
  if (cacheKey) {
    const cached = adminVerifyCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.result;
    }
    if (cached) adminVerifyCache.delete(cacheKey);
  }

  try {
    const meRes = await callWakeruUpstream('/auth/me', {
      method: 'GET',
      accessToken: params.accessToken,
      refreshToken: params.refreshToken,
      vendorToken: params.vendorToken,
      regionCode: params.regionCode || 'IN',
    });

    if (meRes.status === 401 || meRes.status === 403) {
      return {
        authorized: false,
        status: meRes.status,
        role: null,
        isSuperAdmin: false,
        user: null,
      };
    }

    if (meRes.status >= 500) {
      return {
        authorized: false,
        status: meRes.status,
        role: null,
        isSuperAdmin: false,
        user: null,
        unreachable: true,
      };
    }

    const payload = getUpstreamPayload(meRes.data);
    const user = isRecord(payload.user) ? payload.user : isRecord(payload) ? payload : null;
    const { isAdmin, isSuperAdmin, role } = extractAdminStatus(user);

    const verified: VerifiedAdminResult = {
      authorized: isAdmin,
      status: isAdmin ? 200 : 403,
      role,
      isSuperAdmin,
      user,
      accessToken: meRes.accessToken,
      refreshToken: meRes.refreshToken,
      setCookieHeaders: meRes.setCookieHeaders,
    };

    if (cacheKey && isAdmin && !meRes.setCookieHeaders?.length) {
      if (adminVerifyCache.size >= ADMIN_VERIFY_CACHE_MAX) {
        const oldest = adminVerifyCache.keys().next().value;
        if (oldest !== undefined) adminVerifyCache.delete(oldest);
      }
      adminVerifyCache.set(cacheKey, {
        expiresAt: Date.now() + ADMIN_VERIFY_CACHE_TTL_MS,
        result: verified,
      });
    }

    return verified;
  } catch {
    return {
      authorized: false,
      status: 502,
      role: null,
      isSuperAdmin: false,
      user: null,
      unreachable: true,
    };
  }
}

export async function verifyAdminFromServerCookies(): Promise<VerifiedAdminResult> {
  const store = await cookies();
  return verifyAdminFromTokens({
    accessToken: store.get(ACCESS_TOKEN_COOKIE)?.value || null,
    refreshToken: store.get(REFRESH_TOKEN_COOKIE)?.value || null,
    vendorToken: store.get(VENDOR_TOKEN_COOKIE)?.value || null,
    regionCode: normalizeRegionCode(store.get(REGION_COOKIE)?.value),
  });
}

export async function proxyAdminToWakeru(
  req: NextRequest,
  explicitPath?: string,
): Promise<Response> {
  const tokens = getSessionTokensFromRequest(req);
  const check = await verifyAdminFromTokens(tokens);

  if (!check.authorized) {
    if (check.status === 401) {
      return jsonError('UNAUTHORIZED', 'Admin sign-in is required.', 401);
    }
    if (check.status === 403) {
      return jsonError(
        'ADMIN_FORBIDDEN',
        'Administrator privileges are required for this endpoint.',
        403,
      );
    }
    return jsonError(
      'UPSTREAM_UNAVAILABLE',
      'Unable to verify admin privileges with upstream authentication.',
      502,
    );
  }

  return proxyToWakeru(req, explicitPath, {
    accessToken: check.accessToken ?? tokens.accessToken,
    refreshToken: check.refreshToken ?? tokens.refreshToken,
    initialSetCookies: check.setCookieHeaders,
  });
}
