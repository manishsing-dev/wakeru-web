import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';

const nodeRequire = createRequire(import.meta.url);
process.env.AUTH_SECRET = 'unit-test-only-bff-signing-secret-not-for-production';

function loadTsModule<T>(relPathFromRoot: string): T {
  const absPath = path.resolve(process.cwd(), relPathFromRoot);
  const source = fs.readFileSync(absPath, 'utf-8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: absPath,
  });

  const mod: { exports: Record<string, unknown> } = { exports: {} };
  const localRequire = (specifier: string) => {
    if (specifier.startsWith('.')) {
      const candidate = path.resolve(path.dirname(absPath), `${specifier}.ts`);
      if (fs.existsSync(candidate)) {
        return loadTsModule<Record<string, unknown>>(path.relative(process.cwd(), candidate));
      }
    }
    if (specifier.startsWith('@/')) {
      const candidate = path.resolve(process.cwd(), 'src', `${specifier.slice(2)}.ts`);
      if (fs.existsSync(candidate)) {
        return loadTsModule<Record<string, unknown>>(path.relative(process.cwd(), candidate));
      }
    }
    return nodeRequire(specifier);
  };

  const wrapper = new vm.Script(
    `(function(exports, require, module, __filename, __dirname) { ${transpiled.outputText} })`,
  );
  const fn = wrapper.runInThisContext();
  fn(mod.exports, localRequire, mod, absPath, path.dirname(absPath));
  return mod.exports as T;
}

const {
  buildCookieHeader,
  clearAllSessionCookieHeaders,
  normalizeRegionCode,
  signStepUpToken,
  verifyStepUpToken,
} = loadTsModule<typeof import('../../src/server/auth')>('src/server/auth.ts');

const {
  callWakeruUpstream,
  formatMinorBigIntToMajor,
  isVendorScopedPath,
  proxyToWakeru,
} = loadTsModule<typeof import('../../src/server/wakeruApiClient')>('src/server/wakeruApiClient.ts');

test('Region normalization defaults safely and accepts IN/US/EU/SEA', () => {
  assert.strictEqual(normalizeRegionCode('in'), 'IN');
  assert.strictEqual(normalizeRegionCode('EU'), 'EU');
  assert.strictEqual(normalizeRegionCode('sea'), 'SEA');
  assert.strictEqual(normalizeRegionCode('unknown'), 'IN');
  assert.strictEqual(normalizeRegionCode(undefined), 'IN');
});

test('HttpOnly cookies enforce SameSite=Lax and clear cleanly on logout/401', () => {
  const hdr = buildCookieHeader('wakeru_vendor_token', 'tok_abc', 3600, true);
  assert.ok(hdr.includes('HttpOnly'));
  assert.ok(hdr.includes('SameSite=Lax'));
  assert.ok(hdr.includes('Path=/'));

  const cleared = clearAllSessionCookieHeaders();
  assert.strictEqual(cleared.length, 4);
  assert.ok(cleared.every((c: string) => c.includes('Max-Age=0') && c.includes('HttpOnly')));
});

test('Step-up HMAC tokens bind to vendor subject and reject tampering/mismatch', () => {
  const signed = signStepUpToken('ven_123', 300);
  assert.strictEqual(verifyStepUpToken(signed, 'ven_123'), true);
  assert.strictEqual(verifyStepUpToken(signed, 'ven_999'), false);
  assert.strictEqual(verifyStepUpToken(`${signed}tamper`, 'ven_123'), false);
});

test('formatMinorBigIntToMajor safely converts >32-bit BigInt paise without precision overflow', () => {
  assert.strictEqual(formatMinorBigIntToMajor('5000000050'), 50000000.5);
  assert.strictEqual(formatMinorBigIntToMajor('125000.00'), 1250);
  assert.strictEqual(formatMinorBigIntToMajor('0'), 0);
  assert.strictEqual(formatMinorBigIntToMajor(null), 0);
  assert.strictEqual(formatMinorBigIntToMajor(undefined), 0);
});

test('wakeruApiClient routes tokens by namespace, auto-exchanges vendor token, and clears cookie on 401', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; headers: Record<string, string>; method: string }> = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const hdrs: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => {
      hdrs[k.toLowerCase()] = v;
    });
    calls.push({ url, headers: hdrs, method: init?.method || 'GET' });

    if (url.endsWith('/vendor/session')) {
      return new Response(
        JSON.stringify({ success: true, data: { token: 'ven_jwt_fresh', vendor: { id: 'ven_1' } } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.endsWith('/vendor/wallet')) {
      return new Response(
        JSON.stringify({ success: true, data: { walletBalanceMinor: '250000', pendingEscrowMinor: '0' } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.endsWith('/admin/stats')) {
      return new Response(
        JSON.stringify({ success: false, error: { code: 'UNAUTHORIZED', message: 'Expired' } }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
  }) as typeof fetch;

  try {
    assert.strictEqual(isVendorScopedPath('/vendor/wallet'), true);
    assert.strictEqual(isVendorScopedPath('/admin/stats'), false);

    // 1. Missing vendorToken auto-exchanges accessToken via POST /vendor/session and attaches X-Region-Code
    const vendorRes = await callWakeruUpstream('/vendor/wallet', {
      method: 'GET',
      accessToken: 'usr_jwt_1',
      regionCode: 'EU',
    });
    assert.strictEqual(vendorRes.status, 200);
    assert.strictEqual(calls[0].url.endsWith('/vendor/session'), true);
    assert.strictEqual(calls[0].headers['authorization'], 'Bearer usr_jwt_1');
    assert.strictEqual(calls[1].url.endsWith('/vendor/wallet'), true);
    assert.strictEqual(calls[1].headers['authorization'], 'Bearer ven_jwt_fresh');
    assert.strictEqual(calls[1].headers['x-region-code'], 'EU');
    assert.ok(vendorRes.setCookieHeaders.some((c: string) => c.startsWith('wakeru_vendor_token=')));

    // 2. /admin/* uses accessToken directly and clears access cookie on unrecoverable 401
    const adminRes = await callWakeruUpstream('/admin/stats', {
      method: 'GET',
      accessToken: 'usr_jwt_expired',
      regionCode: 'US',
    });
    assert.strictEqual(adminRes.status, 401);
    assert.strictEqual(calls[2].headers['authorization'], 'Bearer usr_jwt_expired');
    assert.strictEqual(calls[2].headers['x-region-code'], 'US');
    assert.ok(
      adminRes.setCookieHeaders.some(
        (c: string) => c.startsWith('wakeru_access_token=') && c.includes('Max-Age=0'),
      ),
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('BFF refreshes once across concurrent requests, rotates HttpOnly cookies, and omits tokens from JSON', async () => {
  const originalFetch = globalThis.fetch;
  let refreshRequests = 0;
  let expiredRequests = 0;
  let retriedRequests = 0;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/auth/refresh-token')) {
      refreshRequests += 1;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return Response.json({
        success: true,
        data: {
          tokens: {
            accessToken: 'rotated-access-token',
            refreshToken: 'rotated-refresh-token',
          },
        },
      });
    }

    if (url.endsWith('/trips/current')) {
      const authorization = new Headers(init?.headers).get('Authorization');
      if (authorization === 'Bearer expired-access-token') {
        expiredRequests += 1;
        return Response.json(
          { success: false, error: { code: 'UNAUTHORIZED', message: 'Expired' } },
          { status: 401 },
        );
      }
      if (authorization === 'Bearer rotated-access-token') {
        retriedRequests += 1;
        return Response.json({ success: true, data: { id: 'trip-1' } });
      }
    }

    return Response.json({ success: false }, { status: 404 });
  }) as typeof fetch;

  try {
    const request = new Request('https://wakeru.test/api/v1/trips/current', {
      headers: {
        cookie: 'wakeru_access_token=expired-access-token; wakeru_refresh_token=refresh-token',
      },
    });
    const responses = await Promise.all([
      proxyToWakeru(request),
      proxyToWakeru(request),
    ]);

    assert.equal(refreshRequests, 1);
    assert.equal(expiredRequests, 2);
    assert.equal(retriedRequests, 2);
    for (const response of responses) {
      assert.equal(response.status, 200);
      const body = await response.text();
      assert.equal(body.includes('rotated-access-token'), false);
      assert.equal(body.includes('rotated-refresh-token'), false);
      assert.equal(body.includes('accessToken'), false);
      assert.equal(body.includes('refreshToken'), false);
      const cookies = response.headers.get('set-cookie') || '';
      assert.match(cookies, /wakeru_access_token=rotated-access-token/);
      assert.match(cookies, /wakeru_refresh_token=rotated-refresh-token/);
      assert.match(cookies, /HttpOnly/);
      assert.match(cookies, /SameSite=Lax/);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Zero residual mock arrays or demo bypasses remain in core wakeru-web client & server layers', () => {
  const root = path.resolve(process.cwd(), 'src');
  const filesToCheck = [
    'server/db.ts',
    'server/auth.ts',
    'api/vendor.ts',
    'api/admin.ts',
    'api/discover.ts',
    'features/auth/AuthContext.tsx',
    'features/auth/RoleGuard.tsx',
    'app/(vendor)/vendor/businesses/[id]/reservations/page.tsx',
    'app/(traveler)/reservations/[id]/page.tsx',
  ];

  const forbidden = ['MOCK_BUSINESSES', 'MOCK_VENDORS', 'MOCK_AUDIT_LOGS', 'demo_jwt_', 'dev_token_', '849204'];
  for (const rel of filesToCheck) {
    const content = fs.readFileSync(path.join(root, rel), 'utf-8');
    for (const token of forbidden) {
      assert.strictEqual(
        content.includes(token),
        false,
        `Found forbidden mock token "${token}" in ${rel}`,
      );
    }
  }
});

test('proxyToWakeru maps upstream TimeoutError to 504 UPSTREAM_TIMEOUT and GET /auth/me bounds /vendor/session', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    const err = new Error('The operation was aborted due to timeout');
    err.name = 'TimeoutError';
    throw err;
  }) as typeof fetch;

  try {
    const req = new Request('https://wakeru.test/api/v1/trips', {
      headers: { cookie: 'wakeru_access_token=tok_1' },
    });
    const res = await proxyToWakeru(req);
    assert.strictEqual(res.status, 504);
    const body = (await res.json()) as { error?: { code?: string } };
    assert.strictEqual(body.error?.code, 'UPSTREAM_TIMEOUT');
  } finally {
    globalThis.fetch = originalFetch;
  }

  const meRouteSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/api/v1/auth/me/route.ts'),
    'utf-8',
  );
  assert.ok(meRouteSrc.includes('Promise.race('), 'BFF /auth/me should not block travelers on slow /vendor/session');
  assert.ok(meRouteSrc.includes('timeoutMs:'), 'BFF /auth/me should enforce upstream timeouts');
});

test('vendor BFF mutation 401 requires explicit review, never replays; read-only vendor session refresh stays scoped',async()=>{
  const originalFetch=globalThis.fetch;
  const calls:Array<{url:string;method:string;authorization:string|null;region:string|null;key:string|null;body:unknown}>=[];
  globalThis.fetch=(async(input,init)=>{
    const url=String(input),headers=new Headers(init?.headers);
    calls.push({url,method:String(init?.method),authorization:headers.get('Authorization'),region:headers.get('X-Region-Code'),key:headers.get('Idempotency-Key'),body:init?.body});
    if(url.endsWith('/vendor/session'))return Response.json({success:true,data:{token:'fixture-new-vendor',vendor:{id:'fixture-owner'}}});
    if(url.endsWith('/vendor/wallet')&&headers.get('Authorization')==='Bearer fixture-new-vendor')return Response.json({success:true,data:{vendorAccountId:'fixture-owner'}});
    return Response.json({success:false,error:{code:'UNAUTHORIZED',message:'Synthetic expired vendor session'}},{status:401});
  }) as typeof fetch;
  try{
    const key='f08d5b75-289a-4ba7-a5c8-35bef358acec';
    const response=await proxyToWakeru(new Request('https://wakeru.test/api/v1/services/fixture-service',{method:'PATCH',headers:{cookie:'wakeru_access_token=fixture-traveler; wakeru_refresh_token=fixture-refresh; wakeru_vendor_token=fixture-old-vendor; wakeru_region_code=US','content-type':'application/json','idempotency-key':key},body:JSON.stringify({serviceName:'Synthetic change'})}));
    assert.equal(response.status,401);
    assert.equal(response.headers.get('X-Wakeru-Vendor-Review-Required'),'true');
    assert.equal((await response.json()).error.code,'VENDOR_SESSION_REVIEW_REQUIRED');
    assert.equal(calls.length,1);
    assert.equal(calls[0].method,'PATCH');
    assert.equal(calls[0].authorization,'Bearer fixture-old-vendor');
    assert.equal(calls[0].region,'US');
    assert.equal(calls[0].key,key);
    assert.equal(calls[0].body,JSON.stringify({serviceName:'Synthetic change'}));
    assert.match(response.headers.get('set-cookie')||'',/wakeru_vendor_token=.*Max-Age=0/);
    assert.doesNotMatch(response.headers.get('set-cookie')||'',/wakeru_access_token=/);
    calls.length=0;
    const direct=await callWakeruUpstream('/vendor/booking-requests/fixture',{method:'PATCH',body:{action:'accept'},accessToken:'fixture-traveler',refreshToken:'fixture-refresh',vendorToken:'fixture-old-vendor',regionCode:'US',idempotencyKey:key});
    assert.equal(direct.status,401);
    assert.equal(direct.vendorReviewRequired,true);
    assert.equal(calls.length,1);
    assert.equal(calls[0].key,key);
    calls.length=0;
    const read=await callWakeruUpstream('/vendor/wallet',{method:'GET',accessToken:'fixture-traveler',vendorToken:'fixture-old-vendor',regionCode:'US'});
    assert.equal(read.status,200);
    assert.equal(read.vendorReviewRequired,false);
    assert.deepEqual(calls.map(call=>[call.method,call.authorization,call.region]),[['GET','Bearer fixture-old-vendor','US'],['POST','Bearer fixture-traveler','US'],['GET','Bearer fixture-new-vendor','US']]);
  }finally{globalThis.fetch=originalFetch;}
});

test('reviewed planner link POST/PATCH 401 never auto replay; unrelated manual/read refresh remains unaffected',async()=>{
  const originalFetch=globalThis.fetch;
  const calls:Array<{url:string;method:string;authorization:string|null;region:string|null;key:string|null;body:unknown;flag:string|null}>=[];
  globalThis.fetch=(async(input,init)=>{
    const url=String(input),headers=new Headers(init?.headers);
    calls.push({url,method:String(init?.method),authorization:headers.get('Authorization'),region:headers.get('X-Region-Code'),key:headers.get('Idempotency-Key'),body:init?.body,flag:headers.get('X-Wakeru-Reviewed-Planner-Write')});
    if(url.endsWith('/auth/refresh-token'))return Response.json({success:true,data:{accessToken:'fixture-planner-new-access',refreshToken:'fixture-planner-new-refresh'}});
    if(headers.get('Authorization')==='Bearer fixture-planner-new-access')return Response.json({status:'success',data:{tripId:'trip'}});
    return Response.json({success:false,error:{code:'UNAUTHORIZED',message:'Synthetic expired planner session'}},{status:401});
  }) as typeof fetch;
  try{
    const key='842cf914-7cc0-4ef9-9aa6-459b06e36966',body=JSON.stringify({activities:[]});
    const request=(path:string,method:string,flag:boolean)=>new Request('https://wakeru.test/api/v1'+path,{method,headers:{cookie:'wakeru_access_token=fixture-planner-old-access; wakeru_refresh_token=fixture-planner-refresh; wakeru_region_code=US','content-type':'application/json','idempotency-key':key,...(flag?{'X-Wakeru-Reviewed-Planner-Write':'true'}:{})},...((method==='GET')?{}:{body})});
    for(const [path,method] of [['/trips/trip/plan/itinerary','POST'],['/trips/trip/plan/itinerary/day','PATCH']]){
      calls.length=0;
      const response=await proxyToWakeru(request(path,method,true));
      assert.equal(response.status,401);
      assert.equal((await response.json()).error.code,'PLANNER_SESSION_REVIEW_REQUIRED');
      assert.equal(calls.length,1);
      assert.deepEqual([calls[0].method,calls[0].authorization,calls[0].region,calls[0].key,calls[0].body,calls[0].flag],[method,'Bearer fixture-planner-old-access','US',key,body,null]);
    }
    for(const [path,method,flag] of [['/trips/trip/plan','GET',true],['/trips/trip/plan/itinerary/day','PATCH',false],['/trips/trip/plan/flights/flight','PATCH',true]] as const){
      calls.length=0;
      const response=await proxyToWakeru(request(path,method,flag));
      assert.equal(response.status,200);
      assert.equal((await response.json()).status,'success');
      assert.equal(calls[0].authorization,'Bearer fixture-planner-old-access');
      assert.equal(calls.at(-1)?.authorization,'Bearer fixture-planner-new-access');
    }
  }finally{globalThis.fetch=originalFetch;}
});

test('Public landing seasonal lookup never sends, refreshes, or clears a session', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; authorization: string | null; cookie: string | null }> = [];
  globalThis.fetch = (async (input, init) => {
    const headers = new Headers(init?.headers);
    calls.push({ url: String(input), authorization: headers.get('authorization'), cookie: headers.get('cookie') });
    return Response.json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Synthetic misrouted public config' } }, { status: 401 });
  }) as typeof fetch;
  try {
    const response = await proxyToWakeru(new Request('https://wakeru.test/api/v1/config/seasonal-theme', {
      headers: { cookie: 'wakeru_access_token=synthetic-access; wakeru_refresh_token=synthetic-refresh; wakeru_vendor_token=synthetic-vendor', 'X-Region-Code': 'US' },
    }));
    assert.strictEqual(response.status, 401);
    assert.strictEqual(response.headers.get('set-cookie'), null);
    assert.strictEqual(calls.length, 1);
    assert.ok(calls[0].url.endsWith('/config/seasonal-theme'));
    assert.strictEqual(calls[0].authorization, null);
    assert.strictEqual(calls[0].cookie, null);
    calls.length = 0;
    const { seasonalThemesApi } = loadTsModule<typeof import('../../src/api/seasonalThemes')>('src/api/seasonalThemes.ts');
    await assert.rejects(seasonalThemesApi.getPublicLandingTheme(), (error: unknown) =>
      typeof error === 'object' && error !== null && 'status' in error && error.status === 401);
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0].url, '/api/v1/config/seasonal-theme');
    // A protected dashboard read must retain the existing session recovery policy.
    calls.length = 0;
    const dashboard = await proxyToWakeru(new Request('https://wakeru.test/api/v1/config/seasonal-theme/dashboard', {
      headers: { cookie: 'wakeru_access_token=dashboard-access; wakeru_refresh_token=dashboard-refresh' },
    }));
    assert.strictEqual(dashboard.status, 401);
    assert.strictEqual(calls[0].authorization, 'Bearer dashboard-access');
    assert.ok(calls.some(call => call.url.endsWith('/auth/refresh-token')));
    assert.match(dashboard.headers.get('set-cookie') || '', /wakeru_access_token=.*Max-Age=0/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
