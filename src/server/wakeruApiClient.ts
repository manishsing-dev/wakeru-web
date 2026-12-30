import { randomUUID } from 'node:crypto';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  VENDOR_TOKEN_COOKIE,
  buildCookieHeader,
  buildExpiredCookieHeader,
  getSessionTokensFromRequest,
  normalizeRegionCode,
  type SupportedRegionCode,
} from './auth';
import { serverEnv } from '@/env/server';

export class UpstreamApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.name = 'UpstreamApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function getUpstreamPayload(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) return {};
  return isRecord(value.data) ? value.data : value;
}

/**
 * Safely converts a stringified BigInt minor-unit integer (paise/cents) to major currency units.
 */
export function formatMinorBigIntToMajor(val?: string | number | bigint | null): number {
  if (val === undefined || val === null || val === '') return 0;
  try {
    if (typeof val === 'bigint') {
      return Number(val) / 100;
    }
    const clean = String(val).trim().split('.')[0] || '0';
    return Number(BigInt(clean)) / 100;
  } catch {
    const num = Number(val);
    return Number.isFinite(num) ? num / 100 : 0;
  }
}

export function getUpstreamApiBaseUrl(): string {
  return serverEnv.WAKERU_API_BASE_URL.replace(/\/+$/, '');
}

import {
  type RefreshedSessionTokens,
  type SessionRefreshResponse,
  refreshSessionTokensWithCoordinator,
} from './refreshCoordinator';

export type { RefreshedSessionTokens, SessionRefreshResponse };

export interface UpstreamApiEnvelope extends Record<string, unknown> {
  success?: boolean;
  data?: Record<string, unknown>;
}

function createTimeoutSignal(timeoutMs: number): AbortSignal | undefined {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(timeoutMs);
  }
  return undefined;
}

function isAbortOrTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name) : '';
  return name === 'TimeoutError' || name === 'AbortError';
}

export async function refreshSessionTokens(
  refreshToken: string,
  regionCode: SupportedRegionCode,
): Promise<SessionRefreshResponse> {
  return refreshSessionTokensWithCoordinator(
    refreshToken,
    regionCode,
    getUpstreamApiBaseUrl(),
    serverEnv.NODE_ENV,
  );
}

export function isVendorScopedPath(apiPath: string, method = 'GET'): boolean {
  const normalized = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  if (normalized === '/vendor' || normalized.startsWith('/vendor/')) {
    return true;
  }
  if (normalized.startsWith('/master/vendor/')) {
    return true;
  }
  if (normalized.startsWith('/services/')) {
    const upper = method.toUpperCase();
    if (upper !== 'GET' || normalized.endsWith('/manage')) {
      return true;
    }
  }
  return false;
}

export function isPublicVendorAuthPath(apiPath: string): boolean {
  const normalized = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  return (
    normalized === '/vendor/login' ||
    normalized === '/vendor/register' ||
    normalized === '/vendor/session' ||
    normalized === '/vendor/onboard' ||
    normalized.startsWith('/vendor/assets/kyc/download')
  );
}

export interface UpstreamCallOptions {
  method?: string;
  body?: BodyInit | Record<string, unknown> | null;
  headers?: Record<string, string>;
  regionCode?: SupportedRegionCode;
  accessToken?: string | null;
  refreshToken?: string | null;
  vendorToken?: string | null;
  idempotencyKey?: string;
  queryString?: string;
  timeoutMs?: number;
  reviewedPlannerWrite?: boolean;
}

export interface ProxyToWakeruOverrides {
  accessToken?: string | null;
  refreshToken?: string | null;
  vendorToken?: string | null;
  initialSetCookies?: string[];
}

export interface UpstreamCallResult<T = UpstreamApiEnvelope> {
  status: number;
  data: T;
  rawBody?: ArrayBuffer;
  contentType?: string;
  contentDisposition?: string;
  etag?: string;
  cacheControl?: string;
  setCookieHeaders: string[];
  vendorReviewRequired?:boolean;
  accessToken?: string | null;
  refreshToken?: string | null;
}

/**
 * Exchanges a user accessToken for a scoped vendor JWT via `POST /api/v1/vendor/session`
 * and returns `{ vendorToken, vendor }` or `null` if unavailable.
 */
export async function exchangeVendorToken(
  accessToken: string,
  regionCode: SupportedRegionCode,
  timeoutMs = 4_000,
): Promise<{ token: string; vendor: Record<string, unknown> | null } | null> {
  const baseUrl = getUpstreamApiBaseUrl();
  const res = await fetch(`${baseUrl}/vendor/session`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
      'X-Region-Code': regionCode,
    },
    body: JSON.stringify({}),
    cache: 'no-store',
    signal: createTimeoutSignal(timeoutMs),
  });

  if (!res.ok) return null;
  const json: unknown = await res.json().catch(() => null);
  const root = isRecord(json) ? json : {};
  const payload = isRecord(root.data) ? root.data : root;
  if (typeof payload.token === 'string' && payload.token) {
    return {
      token: payload.token,
      vendor: isRecord(payload.vendor) ? payload.vendor : null,
    };
  }
  return null;
}

/**
 * Calls the upstream `wakeru` Express API using namespace-aware token routing:
 * - `/vendor/*` routes use `vendorToken` (auto-exchanging `accessToken` via `POST /vendor/session` if missing/expired)
 * - `/admin/*`, `/discover/*`, `/master/*`, `/auth/*`, `/trips/*` routes use `accessToken`
 * Clears HttpOnly session cookies cleanly when an unrecoverable 401 is returned.
 */
export async function callWakeruUpstream<T = UpstreamApiEnvelope>(
  apiPath: string,
  options: UpstreamCallOptions = {},
): Promise<UpstreamCallResult<T>> {
  const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const method = (options.method || 'GET').toUpperCase();
  const regionCode = normalizeRegionCode(options.regionCode);
  const baseUrl = getUpstreamApiBaseUrl();
  const targetUrl = `${baseUrl}${cleanPath}${options.queryString || ''}`;

  const setCookieHeaders: string[] = [];
  const vendorScoped = isVendorScopedPath(cleanPath, method) && !isPublicVendorAuthPath(cleanPath);
  // The public landing configuration is not an authenticated session probe.
  // A failed optional illustration fetch must never rotate or clear a session.
  const publicLandingConfig = (method === 'GET' || method === 'HEAD') && cleanPath === '/config/seasonal-theme';

  let activeVendorToken = publicLandingConfig ? null : options.vendorToken || null;
  let activeAccessToken = publicLandingConfig ? null : options.accessToken || null;

  if (vendorScoped && !activeVendorToken && activeAccessToken) {
    const exchanged = await exchangeVendorToken(activeAccessToken, regionCode);
    if (exchanged?.token) {
      activeVendorToken = exchanged.token;
      setCookieHeaders.push(buildCookieHeader(VENDOR_TOKEN_COOKIE, exchanged.token));
    }
  }

  const executeFetch = async (tokenToSend: string | null) => {
    const headers = new Headers(options.headers);
    headers.set('Accept', options.headers?.['Accept'] || 'application/json');
    headers.set('X-Region-Code', regionCode);
    if (publicLandingConfig) {
      headers.delete('Authorization');
      headers.delete('Cookie');
    }

    const isFormData =
      typeof FormData !== 'undefined' && options.body instanceof FormData;
    if (!isFormData && options.body !== undefined && options.body !== null && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && !headers.has('Idempotency-Key')) {
      headers.set('Idempotency-Key', options.idempotencyKey || randomUUID());
    }

    if (tokenToSend) {
      headers.set('Authorization', `Bearer ${tokenToSend}`);
    }

    let serializedBody: BodyInit | undefined;
    if (options.body !== undefined && options.body !== null && !['GET', 'HEAD'].includes(method)) {
      serializedBody =
        typeof options.body === 'string' ||
        isFormData ||
        options.body instanceof ArrayBuffer ||
        options.body instanceof Uint8Array
          ? (options.body as BodyInit)
          : JSON.stringify(options.body);
    }

    try {
      return await fetch(targetUrl, {
        method,
        headers,
        body: serializedBody,
        cache: 'no-store',
        signal: createTimeoutSignal(options.timeoutMs ?? 25_000),
      });
    } catch (err) {
      if (isAbortOrTimeoutError(err)) {
        throw new UpstreamApiError(504, 'UPSTREAM_TIMEOUT', 'Backend request timed out.');
      }
      throw err;
    }
  };

  let activeRefreshToken = publicLandingConfig ? null : options.refreshToken || null;
  let tokenUsed = vendorScoped ? activeVendorToken : activeAccessToken;
  let upstreamRes = await executeFetch(tokenUsed);
  const vendorReadOnly=method==='GET'||method==='HEAD';
  const vendorReviewRequired=vendorScoped&&!vendorReadOnly&&upstreamRes.status===401;
  // Only opt-in reviewed booking-link writes suppress the traveller 401
  // replay. The header cannot change unrelated routes or grant any authority.
  const reviewedPlannerWrite=options.reviewedPlannerWrite===true&&(
    method==='POST'&&/^\/trips\/[^/]+\/plan\/itinerary(?:\/booking-links)?$/.test(cleanPath)||
    method==='PATCH'&&/^\/trips\/[^/]+\/plan\/itinerary\/[^/]+$/.test(cleanPath)
  );
  const plannerReviewRequired=reviewedPlannerWrite&&upstreamRes.status===401;

  const refreshableAuthPaths = new Set([
    '/auth/login',
    '/auth/register',
    '/auth/refresh-token',
    '/auth/logout',
    '/auth/logout-all',
    '/auth/send-password-reset',
    '/auth/forgot-password',
    '/auth/send-verification-email',
    '/auth/2fa/verify-login',
  ]);

  // A vendor mutation was already submitted. Re-exchanging and replaying it would
  // act without a fresh user review. Only read-only requests may auto-refresh.
  if (upstreamRes.status === 401 && vendorScoped && vendorReadOnly) {
    if (activeAccessToken) {
      const exchanged = await exchangeVendorToken(activeAccessToken, regionCode);
      if (exchanged?.token) {
        tokenUsed = exchanged.token;
        setCookieHeaders.push(buildCookieHeader(VENDOR_TOKEN_COOKIE, exchanged.token));
        upstreamRes = await executeFetch(tokenUsed);
      }
    }

    if (upstreamRes.status === 401 && activeRefreshToken) {
      const refreshed = await refreshSessionTokens(activeRefreshToken, regionCode);
      if (refreshed.tokens) {
        activeAccessToken = refreshed.tokens.accessToken;
        activeRefreshToken = refreshed.tokens.refreshToken || activeRefreshToken;
        setCookieHeaders.push(buildCookieHeader(ACCESS_TOKEN_COOKIE, activeAccessToken));
        if (refreshed.tokens.refreshToken) {
          setCookieHeaders.push(buildCookieHeader(REFRESH_TOKEN_COOKIE, refreshed.tokens.refreshToken, 30 * 24 * 60 * 60));
        }
        const reExchanged = await exchangeVendorToken(activeAccessToken, regionCode);
        if (reExchanged?.token) {
          tokenUsed = reExchanged.token;
          setCookieHeaders.push(buildCookieHeader(VENDOR_TOKEN_COOKIE, reExchanged.token));
          upstreamRes = await executeFetch(tokenUsed);
        }
      } else if (refreshed.status === 401) {
        setCookieHeaders.push(buildExpiredCookieHeader(ACCESS_TOKEN_COOKIE));
        setCookieHeaders.push(buildExpiredCookieHeader(REFRESH_TOKEN_COOKIE));
      }
    }
  }

  if (
    upstreamRes.status === 401 &&
    !vendorScoped &&
    !plannerReviewRequired &&
    activeRefreshToken &&
    !refreshableAuthPaths.has(cleanPath)
  ) {
    const refreshed = await refreshSessionTokens(activeRefreshToken, regionCode);
    if (refreshed.tokens) {
      activeAccessToken = refreshed.tokens.accessToken;
      activeRefreshToken = refreshed.tokens.refreshToken || activeRefreshToken;
      setCookieHeaders.push(buildCookieHeader(ACCESS_TOKEN_COOKIE, activeAccessToken));
      if (refreshed.tokens.refreshToken) {
        setCookieHeaders.push(buildCookieHeader(REFRESH_TOKEN_COOKIE, refreshed.tokens.refreshToken, 30 * 24 * 60 * 60));
      }
      upstreamRes = await executeFetch(activeAccessToken);
    } else if (cleanPath === '/auth/me' && method === 'GET' &&
      (refreshed.status >= 500 || refreshed.status === 408 || refreshed.status === 429)) {
      // An expired access token is not proof of a revoked refresh session.
      // Preserve the refresh cookie and report the real refresh failure to
      // startup, especially the actionable configuration error. Protected data
      // is never returned and the upstream operation is not replayed.
      return {
        status: refreshed.status,
        data: (refreshed.data ?? { success: false, error: {
          code: 'SERVICE_UNAVAILABLE', message: 'Session refresh is temporarily unavailable.',
        } }) as T,
        contentType: 'application/json',
        setCookieHeaders,
        accessToken: null,
        refreshToken: activeRefreshToken,
      };
    } else if (refreshed.status === 401) {
      setCookieHeaders.push(buildExpiredCookieHeader(ACCESS_TOKEN_COOKIE));
      setCookieHeaders.push(buildExpiredCookieHeader(REFRESH_TOKEN_COOKIE));
    }
  }

  if (upstreamRes.status === 401 && !publicLandingConfig) {
    if (vendorScoped) {
      setCookieHeaders.push(buildExpiredCookieHeader(VENDOR_TOKEN_COOKIE));
    } else {
      setCookieHeaders.push(buildExpiredCookieHeader(ACCESS_TOKEN_COOKIE));
    }
  }

  let data: unknown = null;
  let rawBody: ArrayBuffer | undefined;
  const upstreamContentType = upstreamRes.headers.get('content-type') || '';
  const contentDisposition = upstreamRes.headers.get('content-disposition') || undefined;
  const etag = upstreamRes.headers.get('etag') || undefined;
  const cacheControl = upstreamRes.headers.get('cache-control') || undefined;

  if (upstreamRes.status !== 204 && upstreamRes.status !== 304) {
    if (
      upstreamRes.ok &&
      upstreamContentType &&
      !upstreamContentType.toLowerCase().includes('application/json') &&
      !upstreamContentType.toLowerCase().includes('text/plain')
    ) {
      rawBody = await upstreamRes.arrayBuffer();
    } else {
      const text = await upstreamRes.text();
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          if (upstreamRes.ok && upstreamContentType.toLowerCase().includes('text/csv')) {
            rawBody = new TextEncoder().encode(text).buffer;
          } else {
            data = { success: upstreamRes.ok, message: text };
          }
        }
      }
    }
  }

  if(plannerReviewRequired){
    data={success:false,error:{code:'PLANNER_SESSION_REVIEW_REQUIRED',message:'Refresh your current session and itinerary, then review the booking before explicitly retrying. The link request was not automatically replayed.'}};
    rawBody=undefined;
  }
  if(vendorReviewRequired){
    data={success:false,error:{code:'VENDOR_SESSION_REVIEW_REQUIRED',message:'Refresh your Business Mode session and review the action before explicitly retrying. The request was not automatically replayed.'}};
    rawBody=undefined;
  }
  return {
    status: upstreamRes.status,
    data: data as T,
    vendorReviewRequired,
    rawBody,
    contentType: vendorReviewRequired||plannerReviewRequired?'application/json':upstreamContentType||undefined,
    contentDisposition,
    etag,
    cacheControl,
    setCookieHeaders,
    accessToken: activeAccessToken,
    refreshToken: activeRefreshToken,
  };
}

export const wakeruApiClient = {
  get: <T = UpstreamApiEnvelope>(path: string, opts?: Omit<UpstreamCallOptions, 'method'>) =>
    callWakeruUpstream<T>(path, { ...opts, method: 'GET' }),
  post: <T = UpstreamApiEnvelope>(path: string, body?: UpstreamCallOptions['body'], opts?: Omit<UpstreamCallOptions, 'method' | 'body'>) =>
    callWakeruUpstream<T>(path, { ...opts, method: 'POST', body }),
  put: <T = UpstreamApiEnvelope>(path: string, body?: UpstreamCallOptions['body'], opts?: Omit<UpstreamCallOptions, 'method' | 'body'>) =>
    callWakeruUpstream<T>(path, { ...opts, method: 'PUT', body }),
  patch: <T = UpstreamApiEnvelope>(path: string, body?: UpstreamCallOptions['body'], opts?: Omit<UpstreamCallOptions, 'method' | 'body'>) =>
    callWakeruUpstream<T>(path, { ...opts, method: 'PATCH', body }),
  delete: <T = UpstreamApiEnvelope>(path: string, opts?: Omit<UpstreamCallOptions, 'method'>) =>
    callWakeruUpstream<T>(path, { ...opts, method: 'DELETE' }),
};

/**
 * Proxies an incoming Next.js App Router request transparently to `wakeru` Express API.
 */
export async function proxyToWakeru(
  request: Request,
  explicitPath?: string,
  overrides?: ProxyToWakeruOverrides,
): Promise<Response> {
  try {
    const reqUrl = new URL(request.url);
    const derivedPath =
      explicitPath || reqUrl.pathname.replace(/^\/api\/v1/, '') || '/';
    const extracted = getSessionTokensFromRequest(request);
    const accessToken =
      overrides?.accessToken !== undefined ? overrides.accessToken : extracted.accessToken;
    const refreshToken =
      overrides?.refreshToken !== undefined ? overrides.refreshToken : extracted.refreshToken;
    const vendorToken =
      overrides?.vendorToken !== undefined ? overrides.vendorToken : extracted.vendorToken;
    const { regionCode } = extracted;

    const contentType = request.headers.get('content-type') || '';
    const idempotencyKey = request.headers.get('idempotency-key') || undefined;

    let body: BodyInit | Record<string, unknown> | null = null;
    const forwardHeaders: Record<string, string> = {};
    const acceptHeader = request.headers.get('accept');
    if (acceptHeader) {
      forwardHeaders['Accept'] = acceptHeader;
    }
    const ifNoneMatch = request.headers.get('if-none-match');
    if (ifNoneMatch) {
      forwardHeaders['If-None-Match'] = ifNoneMatch;
    }

    if (!['GET', 'HEAD'].includes(request.method.toUpperCase())) {
      if (contentType.includes('multipart/form-data')) {
        body = await request.formData();
      } else {
        const rawText = await request.text();
        if (rawText) {
          body = rawText;
          forwardHeaders['Content-Type'] = contentType || 'application/json';
        }
      }
    }

    const upstream = await callWakeruUpstream(derivedPath, {
      method: request.method,
      body,
      headers: forwardHeaders,
      queryString: reqUrl.search,
      regionCode,
      accessToken,
      refreshToken,
      vendorToken,
      idempotencyKey,
      reviewedPlannerWrite: request.headers.get('X-Wakeru-Reviewed-Planner-Write')==='true',
    });

    const resHeaders = new Headers({
      'Content-Type': 'application/json',
      'X-Region-Code': regionCode,
    });
    if (upstream.etag) {
      resHeaders.set('ETag', upstream.etag);
    }
    if (upstream.cacheControl) {
      resHeaders.set('Cache-Control', upstream.cacheControl);
    }
    if(upstream.vendorReviewRequired){
      resHeaders.set('X-Wakeru-Vendor-Review-Required','true');
      resHeaders.set('Cache-Control','no-store');
    }
    for (const cookieHdr of overrides?.initialSetCookies || []) {
      resHeaders.append('Set-Cookie', cookieHdr);
    }
    for (const cookieHdr of upstream.setCookieHeaders) {
      resHeaders.append('Set-Cookie', cookieHdr);
    }

    if (upstream.status === 204 || upstream.status === 304) {
      return new Response(null, { status: upstream.status, headers: resHeaders });
    }

    if (upstream.rawBody) {
      if (upstream.contentType) {
        resHeaders.set('Content-Type', upstream.contentType);
      }
      if (upstream.contentDisposition) {
        resHeaders.set('Content-Disposition', upstream.contentDisposition);
      }
      return new Response(upstream.rawBody, {
        status: upstream.status,
        headers: resHeaders,
      });
    }

    if (
      (derivedPath === '/vendor/register' || derivedPath === '/vendor/login') &&
      upstream.status < 400
    ) {
      const payload = getUpstreamPayload(upstream.data);
      if (typeof payload.token === 'string' && payload.token) {
        resHeaders.append('Set-Cookie', buildCookieHeader(VENDOR_TOKEN_COOKIE, payload.token));
        const safeData = { ...payload };
        delete safeData.token;
        return new Response(
          JSON.stringify({
            success: true,
            data: { ...safeData, hasVendorAccount: true },
          }),
          {
            status: upstream.status,
            headers: resHeaders,
          },
        );
      }
    }

    return new Response(JSON.stringify(upstream.data ?? {}), {
      status: upstream.status,
      headers: resHeaders,
    });
  } catch (err: unknown) {
    const status = err instanceof UpstreamApiError ? err.status : 502;
    const code = err instanceof UpstreamApiError ? err.code : 'UPSTREAM_UNAVAILABLE';
    return new Response(
      JSON.stringify({
        success: false,
        error: {
          code,
          message: err instanceof Error ? err.message : 'Failed to reach Wakeru upstream API',
        },
      }),
      {
        status,
        headers: { 'Content-Type': 'application/json' },
      },
    );
  }
}
