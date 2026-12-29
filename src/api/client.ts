export class APIError extends Error {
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
    this.name = 'APIError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  get statusCode(): number {
    return this.status;
  }
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  message?: string;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  timestamp?: string;
  pagination?: {
    total: number;
    page: number;
    limit: number;
    pages: number;
    totalPages?: number;
    hasMore?: boolean;
  };
}

export interface PaginatedResponse<T> {
  items?: T[];
  expenses?: T[];
  trips?: T[];
  transactions?: T[];
  notifications?: T[];
  friends?: T[];
  pagination: {
    total?: number;
    totalCount?: number;
    totalPages?: number;
    page: number;
    limit: number;
    pages?: number;
    hasMore?: boolean;
  };
}

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  params?: Record<string, string | number | boolean | undefined | null | string[]>;
  idempotencyKey?: string;
  regionCode?: RegionCode;
  body?: BodyInit | object | null;
  responseType?: 'json' | 'blob' | 'text';
  skipRetry?: boolean;
  skipAuthRefresh?: boolean;
}

export type RegionCode = 'IN' | 'US' | 'EU' | 'SEA';

let activeRegionCode: RegionCode = 'IN';

function isRegionCode(value: string): value is RegionCode {
  return value === 'IN' || value === 'US' || value === 'EU' || value === 'SEA';
}

export function getRegionCode(): RegionCode {
  if (typeof document !== 'undefined') {
    const match = document.cookie.match(/(?:^|;\s*)wakeru_region_code=([^;]+)/);
    if (match?.[1]) {
      const code = decodeURIComponent(match[1]).toUpperCase();
      if (isRegionCode(code)) {
        activeRegionCode = code;
      }
    }
  }
  return activeRegionCode;
}

export function getApiBaseUrl(): string {
  // Browser requests stay on the same-origin BFF; its server-side upstream is Render.
  return '/api/v1';
}

const regionChangeListeners = new Set<(regionCode: RegionCode) => void>();

export function subscribeRegionChange(
  listener: (regionCode: RegionCode) => void,
): () => void {
  regionChangeListeners.add(listener);
  return () => {
    regionChangeListeners.delete(listener);
  };
}

export async function setRegionCode(regionCode: RegionCode): Promise<void> {
  activeRegionCode = regionCode;
  inFlightGetRequests.clear();
  for (const listener of regionChangeListeners) {
    try {
      listener(regionCode);
    } catch {
      // Ignore listener errors
    }
  }
  if (typeof document !== 'undefined') {
    document.cookie = `wakeru_region_code=${encodeURIComponent(regionCode)}; Path=/; SameSite=Lax; Max-Age=${30 * 24 * 60 * 60}`;
  }
}

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  throw new Error('A secure random UUID implementation is required for API mutations.');
}

const MAX_TRANSIENT_RETRIES = 2;
const RETRYABLE_STATUS_CODES = new Set([408, 429, 500, 502, 503, 504]);

type RefreshResult = { kind: 'refreshed' | 'expired' } | { kind: 'unavailable'; error: APIError };
let refreshPromise: Promise<RefreshResult> | null = null;
let logoutInFlight = false;
const sessionExpiredListeners = new Set<() => void>();
const inFlightGetRequests = new Map<string, Promise<unknown>>();

export function setLogoutInFlight(inFlight: boolean): void {
  logoutInFlight = inFlight;
  if (inFlight) {
    inFlightGetRequests.clear();
  }
}

export function subscribeSessionExpired(listener: () => void): () => void {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

function emitSessionExpired(): void {
  for (const listener of sessionExpiredListeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors
    }
  }
}

async function refreshBffSession(): Promise<RefreshResult> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async (): Promise<RefreshResult> => {
    try {
      const response = await fetch(`${getApiBaseUrl()}/auth/refresh-token`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-Region-Code': getRegionCode(),
        },
        body: JSON.stringify({}),
        credentials: 'include',
        cache: 'no-store',
      });
      if (response.ok) return { kind: 'refreshed' };
      if (response.status === 401 || response.status === 403) return { kind: 'expired' };
      // A retryable infrastructure failure does not prove refresh revocation.
      // Surface it without dispatching logout or deleting user data.
      try {
        throwApiError(response, await readResponseBody(response, 'json'));
      } catch (err) {
        return { kind: 'unavailable', error: err instanceof APIError ? err :
          new APIError(response.status, 'SERVICE_UNAVAILABLE', 'Session refresh is temporarily unavailable.') };
      }
    } catch {
      return { kind: 'unavailable', error: new APIError(0, 'NETWORK_ERROR', 'Session refresh could not reach the server. Please try again.') };
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

function sleep(ms: number, signal?: AbortSignal | null): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(
      signal.reason instanceof Error ? signal.reason : new DOMException('Aborted', 'AbortError'),
    );
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(
        signal?.reason instanceof Error ? signal.reason : new DOMException('Aborted', 'AbortError'),
      );
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

function computeRetryDelayMs(attempt: number): number {
  const base = 50 * 2 ** (attempt - 1);
  return Math.round(base + Math.random() * Math.max(20, base * 0.5));
}

function isRetryableMethod(method: string, headers: Headers): boolean {
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  return headers.has('Idempotency-Key');
}

function shouldAttemptAuthRefresh(endpoint: string): boolean {
  if (logoutInFlight) return false;
  const clean = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  if (clean.startsWith('/auth/')) return false;
  // Direct vendor email/password sessions have no traveler refresh token; BFF handles switched-mode vendor refresh.
  if (clean.startsWith('/vendor/')) return false;
  return true;
}

function buildRequestUrl(
  endpoint: string,
  params?: RequestOptions['params'],
): string {
  if (/^https?:\/\//i.test(endpoint) || endpoint.startsWith('//')) {
    throw new Error('API requests must use the same-origin BFF path.');
  }

  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  if (
    /(?:^|\/)(undefined|null)(?:\/|\?|$)/.test(cleanEndpoint)
  ) {
    throw new APIError(
      400,
      'INVALID_URL',
      'Invalid request URL (undefined/null segment)',
    );
  }

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost';
  const url = new URL(`${getApiBaseUrl()}${cleanEndpoint}`, origin);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null || value === '') continue;
      if (Array.isArray(value)) {
        for (const item of value) {
          if (item !== undefined && item !== null && item !== '') {
            url.searchParams.append(key, String(item));
          }
        }
      } else {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return `${url.pathname}${url.search}`;
}

async function readResponseBody(
  response: Response,
  responseType: RequestOptions['responseType'],
): Promise<unknown> {
  if (response.status === 204) {
    return undefined;
  }
  if (responseType === 'blob') {
    if (!response.ok) {
      const text = await response.text();
      try {
        return JSON.parse(text);
      } catch {
        return { message: text };
      }
    }
    return response.blob();
  }
  if (responseType === 'text') {
    return response.text();
  }
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

function throwApiError(response: Response, body: unknown): never {
  const payload =
    body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const error =
    payload.error && typeof payload.error === 'object'
      ? (payload.error as Record<string, unknown>)
      : {};
  const message = String(
    error.message ||
      payload.message ||
      (response.status === 401
        ? 'Session expired or unauthorized.'
        : response.statusText || 'An error occurred during the request.'),
  );
  const code = String(error.code || payload.code || 'API_ERROR');
  throw new APIError(
    response.status,
    code,
    message,
    error.details || payload.details,
  );
}

export async function fetchClient<T>(
  endpoint: string,
  options: RequestOptions = {},
): Promise<T> {
  const {
    params,
    idempotencyKey,
    regionCode,
    body,
    headers: suppliedHeaders,
    responseType = 'json',
    skipRetry = false,
    skipAuthRefresh = false,
    ...requestOptions
  } = options;
  const method = (requestOptions.method || 'GET').toUpperCase();
  const requestUrl = buildRequestUrl(endpoint, params);

  const headers = new Headers(suppliedHeaders);
  if (!headers.has('Accept')) {
    headers.set(
      'Accept',
      responseType === 'blob'
        ? 'application/octet-stream, text/csv, application/pdf, application/json'
        : 'application/json',
    );
  }
  headers.set('X-Region-Code', regionCode || getRegionCode());

  const isFormData =
    typeof FormData !== 'undefined' && body instanceof FormData;
  if (
    body !== undefined &&
    body !== null &&
    !isFormData &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }
  if (
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) &&
    !headers.has('Idempotency-Key')
  ) {
    headers.set('Idempotency-Key', idempotencyKey || createIdempotencyKey());
  }

  let serializedBody: BodyInit | undefined;
  if (
    body !== undefined &&
    body !== null &&
    !['GET', 'HEAD'].includes(method)
  ) {
    if (
      typeof body === 'string' ||
      isFormData ||
      (typeof Blob !== 'undefined' && body instanceof Blob) ||
      body instanceof ArrayBuffer ||
      body instanceof URLSearchParams
    ) {
      serializedBody = body as BodyInit;
    } else {
      serializedBody = JSON.stringify(body);
    }
  }

  const canRetryTransient = !skipRetry && isRetryableMethod(method, headers);

  const canDedupeGet =
    method === 'GET' &&
    responseType === 'json' &&
    !requestOptions.signal &&
    !logoutInFlight;
  const resolvedRegion = regionCode || getRegionCode();
  const dedupeKey = `${resolvedRegion}:${requestUrl}`;

  if (canDedupeGet) {
    const existing = inFlightGetRequests.get(dedupeKey);
    if (existing) {
      return existing as Promise<T>;
    }
  }

  const execute = async (): Promise<T> => {
    let attempt = 0;
    let hasRetried401 = false;

    while (true) {
      let response: Response;
      try {
        response = await fetch(requestUrl, {
          ...requestOptions,
          method,
          body: serializedBody,
          headers,
          credentials: 'include',
          cache: 'no-store',
        });
      } catch (error) {
        if (requestOptions.signal?.aborted) {
          throw error;
        }
        if (canRetryTransient && attempt < MAX_TRANSIENT_RETRIES) {
          attempt += 1;
          await sleep(computeRetryDelayMs(attempt), requestOptions.signal);
          continue;
        }
        throw new APIError(
          0,
          'NETWORK_ERROR',
          error instanceof Error
            ? error.message
            : 'Network error. Please check your connection.',
        );
      }

      const vendorReviewRequired=response.status===401&&response.headers.get('X-Wakeru-Vendor-Review-Required')==='true';
      if (
        response.status === 401 &&
        !vendorReviewRequired &&
        !hasRetried401 &&
        !skipAuthRefresh &&
        shouldAttemptAuthRefresh(endpoint)
      ) {
        hasRetried401 = true;
        const refreshed = await refreshBffSession();
        if (refreshed.kind === 'refreshed') {
          continue;
        }
        if (refreshed.kind === 'unavailable') throw refreshed.error;
        emitSessionExpired();
      } else if (
        response.status === 401 &&
        !vendorReviewRequired &&
        hasRetried401 &&
        shouldAttemptAuthRefresh(endpoint)
      ) {
        emitSessionExpired();
      }

      if (
        canRetryTransient &&
        !requestOptions.signal?.aborted &&
        RETRYABLE_STATUS_CODES.has(response.status) &&
        attempt < MAX_TRANSIENT_RETRIES
      ) {
        attempt += 1;
        await sleep(computeRetryDelayMs(attempt), requestOptions.signal);
        continue;
      }

      const responseBody = await readResponseBody(response, responseType);

      if (!response.ok) {
        throwApiError(response, responseBody);
      }

      if (
        responseType === 'json' &&
        responseBody &&
        typeof responseBody === 'object' &&
        'success' in responseBody &&
        !(responseBody as { success?: boolean }).success
      ) {
        throwApiError(response, responseBody);
      }

      return responseBody as T;
    }
  };

  if (!canDedupeGet) {
    return execute();
  }

  const pending = execute().finally(() => {
    if (inFlightGetRequests.get(dedupeKey) === pending) {
      inFlightGetRequests.delete(dedupeKey);
    }
  });
  inFlightGetRequests.set(dedupeKey, pending);
  return pending;
}

export const apiClient = {
  get: <T = unknown>(endpoint: string, options?: RequestOptions): Promise<T> =>
    fetchClient<T>(endpoint, { ...options, method: 'GET' }),
  post: <T = unknown>(
    endpoint: string,
    body?: RequestOptions['body'],
    options?: RequestOptions,
  ): Promise<T> => fetchClient<T>(endpoint, { ...options, method: 'POST', body }),
  put: <T = unknown>(
    endpoint: string,
    body?: RequestOptions['body'],
    options?: RequestOptions,
  ): Promise<T> => fetchClient<T>(endpoint, { ...options, method: 'PUT', body }),
  patch: <T = unknown>(
    endpoint: string,
    body?: RequestOptions['body'],
    options?: RequestOptions,
  ): Promise<T> => fetchClient<T>(endpoint, { ...options, method: 'PATCH', body }),
  delete: <T = unknown>(endpoint: string, options?: RequestOptions): Promise<T> =>
    fetchClient<T>(endpoint, { ...options, method: 'DELETE' }),
  upload: <T = unknown>(
    endpoint: string,
    formData: FormData,
    options?: RequestOptions,
  ): Promise<T> => fetchClient<T>(endpoint, { ...options, method: 'POST', body: formData }),
};

export default apiClient;
