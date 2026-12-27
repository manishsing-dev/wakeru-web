import test from 'node:test';
import assert from 'node:assert/strict';
import { APIError, apiClient } from '../../src/api/client.ts';

const originalFetch = globalThis.fetch;
const originalWindow = globalThis.window;

function installBrowserLocation() {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: { origin: 'https://wakeru.test' } },
  });
}

test.afterEach(() => {
  globalThis.fetch = originalFetch;
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: originalWindow,
  });
});

test('GET requests use the same-origin BFF, cookies, and no mutation key', async () => {
  installBrowserLocation();
  let capturedUrl = '';
  let capturedInit: RequestInit | undefined;
  globalThis.fetch = (async (input, init) => {
    capturedUrl = String(input);
    capturedInit = init;
    return Response.json({ success: true, data: [{ id: 'trip-1' }] });
  }) as typeof fetch;

  const result = await apiClient.get<{ success: boolean; data: { id: string }[] }>(
    'trips',
    { params: { page: 2 } },
  );

  assert.equal(capturedUrl, '/api/v1/trips?page=2');
  assert.equal(capturedInit?.credentials, 'include');
  assert.equal(capturedInit?.method, 'GET');
  const headers = new Headers(capturedInit?.headers);
  assert.equal(headers.get('X-Region-Code'), 'IN');
  assert.equal(headers.has('Authorization'), false);
  assert.equal(headers.has('Idempotency-Key'), false);
  assert.deepEqual(result.data, [{ id: 'trip-1' }]);
});

test('mutations serialize JSON and forward idempotency without exposing bearer tokens', async () => {
  installBrowserLocation();
  let capturedInit: RequestInit | undefined;
  globalThis.fetch = (async (_input, init) => {
    capturedInit = init;
    return Response.json({ success: true, data: { id: 'trip-1' } });
  }) as typeof fetch;

  await apiClient.post('/trips', { name: 'Coast trip' }, { idempotencyKey: 'request-1' });

  const headers = new Headers(capturedInit?.headers);
  assert.equal(headers.get('Content-Type'), 'application/json');
  assert.equal(headers.get('Idempotency-Key'), 'request-1');
  assert.equal(headers.has('Authorization'), false);
  assert.equal(capturedInit?.credentials, 'include');
  assert.equal(capturedInit?.body, JSON.stringify({ name: 'Coast trip' }));
});

test('absolute upstream URLs are rejected before fetch', async () => {
  installBrowserLocation();
  let requested = false;
  globalThis.fetch = (async () => {
    requested = true;
    return Response.json({});
  }) as typeof fetch;

  await assert.rejects(
    apiClient.get('https://api.wakeru.test/trips'),
    /same-origin BFF path/,
  );
  assert.equal(requested, false);
});

test('undefined or null URL segments are rejected before fetch', async () => {
  installBrowserLocation();
  let requested = false;
  globalThis.fetch = (async () => {
    requested = true;
    return Response.json({});
  }) as typeof fetch;

  await assert.rejects(apiClient.get('/trips/undefined'), (error: unknown) => {
    assert.ok(error instanceof APIError);
    assert.equal(error.status, 400);
    assert.equal(error.statusCode, 400);
    assert.equal(error.code, 'INVALID_URL');
    return true;
  });
  assert.equal(requested, false);
});

test('API failures normalize status, code, message, and details', async () => {
  installBrowserLocation();
  globalThis.fetch = (async () => Response.json({
    success: false,
    error: {
      code: 'TRIP_FORBIDDEN',
      message: 'Trip access denied',
      details: { tripId: 'trip-1' },
    },
  }, { status: 403 })) as typeof fetch;

  await assert.rejects(apiClient.get('/trips/trip-1'), (error: unknown) => {
    assert.ok(error instanceof APIError);
    assert.equal(error.status, 403);
    assert.equal(error.statusCode, 403);
    assert.equal(error.code, 'TRIP_FORBIDDEN');
    assert.equal(error.message, 'Trip access denied');
    assert.deepEqual(error.details, { tripId: 'trip-1' });
    return true;
  });
});

test('concurrent 401 responses perform a single-flight session refresh and retry once', async () => {
  installBrowserLocation();
  let refreshCalls = 0;
  let tripsAttempt = 0;
  let expensesAttempt = 0;

  globalThis.fetch = (async (input) => {
    const url = String(input);
    if (url === '/api/v1/auth/refresh-token') {
      refreshCalls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return Response.json({ success: true, data: { refreshed: true } });
    }
    if (url === '/api/v1/trips') {
      tripsAttempt += 1;
      if (tripsAttempt === 1) {
        return Response.json(
          { success: false, error: { code: 'UNAUTHORIZED', message: 'Expired' } },
          { status: 401 },
        );
      }
      return Response.json({ success: true, data: [{ id: 'trip-after-refresh' }] });
    }
    if (url === '/api/v1/expenses') {
      expensesAttempt += 1;
      if (expensesAttempt === 1) {
        return Response.json(
          { success: false, error: { code: 'UNAUTHORIZED', message: 'Expired' } },
          { status: 401 },
        );
      }
      return Response.json({ success: true, data: [{ id: 'exp-after-refresh' }] });
    }
    return Response.json({ success: true, data: null });
  }) as typeof fetch;

  const [trips, expenses] = await Promise.all([
    apiClient.get<{ success: boolean; data: { id: string }[] }>('/trips'),
    apiClient.get<{ success: boolean; data: { id: string }[] }>('/expenses'),
  ]);

  assert.equal(refreshCalls, 1);
  assert.equal(tripsAttempt, 2);
  assert.equal(expensesAttempt, 2);
  assert.deepEqual(trips.data, [{ id: 'trip-after-refresh' }]);
  assert.deepEqual(expenses.data, [{ id: 'exp-after-refresh' }]);
});

test('transient 503 errors retry idempotent requests up to MAX_TRANSIENT_RETRIES', async () => {
  installBrowserLocation();
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    if (calls < 3) {
      return Response.json(
        { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'Try again' } },
        { status: 503 },
      );
    }
    return Response.json({ success: true, data: { ok: true } });
  }) as typeof fetch;

  const res = await apiClient.get<{ success: boolean; data: { ok: boolean } }>('/trips');
  assert.equal(calls, 3);
  assert.equal(res.data.ok, true);
});

test('vendor review marker prevents generic auth replay on vendor-scoped service mutation',async()=>{
  installBrowserLocation();
  const calls:Array<{url:string;key:string|null}>=[];
  globalThis.fetch=(async(input,init)=>{
    calls.push({url:String(input),key:new Headers(init?.headers).get('Idempotency-Key')});
    return Response.json({success:false,error:{code:'VENDOR_SESSION_REVIEW_REQUIRED',message:'Refresh Business Mode and review before retrying.'}},{status:401,headers:{'X-Wakeru-Vendor-Review-Required':'true'}});
  }) as typeof fetch;
  const key='f08d5b75-289a-4ba7-a5c8-35bef358acec';
  await assert.rejects(apiClient.patch('/services/fixture-service',{serviceName:'Synthetic change'},{idempotencyKey:key}),(error:unknown)=>error instanceof APIError&&error.code==='VENDOR_SESSION_REVIEW_REQUIRED');
  assert.deepEqual(calls,[{url:'/api/v1/services/fixture-service',key}]);
});
