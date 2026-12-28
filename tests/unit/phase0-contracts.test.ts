import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';

const nodeRequire = createRequire(import.meta.url);
process.env.AUTH_SECRET = 'unit-test-only-bff-signing-secret-not-for-production';
const moduleCache = new Map<string, unknown>();

function loadTsWithAliases<T>(relPathFromRoot: string): T {
  const absPath = path.resolve(process.cwd(), relPathFromRoot);
  if (moduleCache.has(absPath)) {
    return moduleCache.get(absPath) as T;
  }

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
  moduleCache.set(absPath, mod.exports);

  const localRequire = (specifier: string) => {
    const resolveBase = (base: string) => {
      for (const candidate of [...(/\.tsx?$/.test(base) ? [base] : []), `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
        if (fs.existsSync(candidate)) {
          return loadTsWithAliases<Record<string, unknown>>(
            path.relative(process.cwd(), candidate),
          );
        }
      }
      return undefined;
    };

    if (specifier.startsWith('@/')) {
      const resolved = resolveBase(path.resolve(process.cwd(), 'src', specifier.slice(2)));
      if (resolved) return resolved;
    }
    if (specifier.startsWith('.')) {
      const resolved = resolveBase(path.resolve(path.dirname(absPath), specifier));
      if (resolved) return resolved;
    }
    return nodeRequire(specifier);
  };

  vm.runInNewContext(transpiled.outputText, {
    module: mod,
    exports: mod.exports,
    require: localRequire,
    __filename: absPath,
    __dirname: path.dirname(absPath),
    process,
    console,
    fetch: (...args: Parameters<typeof fetch>) => globalThis.fetch(...args),
    Headers,
    Request,
    Response,
    FormData,
    Blob,
    crypto,
    AbortController,
    AbortSignal,
    URL,
    URLSearchParams,
    setTimeout,
    clearTimeout,
  });

  moduleCache.set(absPath, mod.exports);
  return mod.exports as T;
}

const originalFetch = globalThis.fetch;
const originalWindow = globalThis.window;

function installBrowserEnv() {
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

test('Task 0.3: Health probes reach root endpoints without forwarding credentials', async () => {
  const seen: Array<{ url: string; headers: Record<string, string> }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const hdrs: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => {
      hdrs[k.toLowerCase()] = v;
    });
    seen.push({ url: String(input), headers: hdrs });
    return Response.json({ status: 'healthy' });
  }) as typeof fetch;

  const { proxyPublicHealthCheck } = loadTsWithAliases<
    typeof import('../../src/server/healthProxy.ts')
  >('src/server/healthProxy.ts');

  const [r1, r2, r3] = await Promise.all([
    proxyPublicHealthCheck('/health'),
    proxyPublicHealthCheck('/readiness'),
    proxyPublicHealthCheck('/ws-health'),
  ]);

  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  assert.equal(r3.status, 200);
  assert.equal(seen[0].url.endsWith('/health'), true);
  assert.equal(seen[0].url.includes('/api/v1'), false);
  assert.equal(seen[1].url.endsWith('/readiness'), true);
  assert.equal(seen[2].url.endsWith('/ws-health'), true);
  assert.equal(seen.every((s) => !s.headers['authorization'] && !s.headers['cookie']), true);
});

test('Task 0.5: Friends muteFriend submits explicit boolean payload', async () => {
  installBrowserEnv();
  const captured: Array<{ url: string; body: unknown }> = [];
  globalThis.fetch = (async (input, init) => {
    captured.push({
      url: String(input),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    return Response.json({ success: true });
  }) as typeof fetch;

  const { friendsApi } = loadTsWithAliases<{
    friendsApi: typeof import('../../src/api/friends.ts')['friendsApi'];
  }>('src/api/friends.ts');

  await friendsApi.muteFriend('uid_friend_1', true);
  await friendsApi.muteFriend('uid_friend_1', false);

  assert.equal(captured[0].url, '/api/v1/friends/uid_friend_1/mute');
  assert.deepEqual(captured[0].body, { mute: true });
  assert.deepEqual(captured[1].body, { mute: false });
});

test('Task 0.2: receiptsApi updateReceipt & validateReceiptExpense match backend endpoints', async () => {
  installBrowserEnv();
  const captured: Array<{ url: string; method: string; body: unknown }> = [];
  globalThis.fetch = (async (input, init) => {
    captured.push({
      url: String(input),
      method: String(init?.method || 'GET'),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    return Response.json({ success: true, data: {} });
  }) as typeof fetch;

  const { receiptsApi } = loadTsWithAliases<{
    receiptsApi: typeof import('../../src/api/receipts.ts')['receiptsApi'];
  }>('src/api/receipts.ts');

  await receiptsApi.updateReceipt('rcpt_1', {
    ocrData: { merchantName: 'Blue Tokai', totalAmount: 420 },
    status: 'REVIEWED',
  });
  await receiptsApi.validateReceiptExpense({
    tripId: '65f1234567890abcdef12345',
    amountMinor: 42000,
    currency: 'INR',
  });

  assert.equal(captured[0].url, '/api/v1/receipts/rcpt_1');
  assert.equal(captured[0].method, 'PUT');
  assert.deepEqual(captured[0].body, {
    ocrData: { merchantName: 'Blue Tokai', totalAmount: 420 },
    status: 'REVIEWED',
  });
  assert.equal(captured[1].url, '/api/v1/receipts/validate');
  assert.equal(captured[1].method, 'POST');
});

test('Task 0.7: Vendor 401 with expired traveler accessToken refreshes once and re-exchanges vendor token', async () => {
  const seen: Array<{ url: string; auth: string | null }> = [];
  let refreshCount = 0;

  globalThis.fetch = (async (input, init) => {
    const url = String(input);
    const auth = new Headers(init?.headers).get('Authorization');
    seen.push({ url, auth });

    if (url.endsWith('/vendor/wallet')) {
      if (auth === 'Bearer old_ven_tok') {
        return Response.json({ success: false }, { status: 401 });
      }
      if (auth === 'Bearer new_ven_tok') {
        return Response.json({ success: true, data: { walletBalanceMinor: '100' } });
      }
    }
    if (url.endsWith('/vendor/session')) {
      if (auth === 'Bearer expired_usr_tok') {
        return Response.json({ success: false }, { status: 401 });
      }
      if (auth === 'Bearer fresh_usr_tok') {
        return Response.json({
          success: true,
          data: { token: 'new_ven_tok', vendor: { id: 'v1' } },
        });
      }
    }
    if (url.endsWith('/auth/refresh-token')) {
      refreshCount += 1;
      return Response.json({
        success: true,
        data: { accessToken: 'fresh_usr_tok', refreshToken: 'fresh_ref_tok' },
      });
    }
    return Response.json({ success: false }, { status: 404 });
  }) as typeof fetch;

  const { callWakeruUpstream } = loadTsWithAliases<
    typeof import('../../src/server/wakeruApiClient.ts')
  >('src/server/wakeruApiClient.ts');

  const res = await callWakeruUpstream('/vendor/wallet', {
    method: 'GET',
    accessToken: 'expired_usr_tok',
    refreshToken: 'ref_tok_1',
    vendorToken: 'old_ven_tok',
  });

  assert.equal(res.status, 200);
  assert.equal(refreshCount, 1);
  assert.ok(res.setCookieHeaders.some((c) => c.includes('wakeru_access_token=fresh_usr_tok')));
  assert.ok(res.setCookieHeaders.some((c) => c.includes('wakeru_vendor_token=new_ven_tok')));
});

test('Task 0.7: proxyAdminToWakeru reuses refreshed admin token without double-spending refresh token', async () => {
  let refreshCount = 0;
  let adminCalls = 0;

  globalThis.fetch = (async (input, init) => {
    const url = String(input);
    const auth = new Headers(init?.headers).get('Authorization');

    if (url.endsWith('/auth/me')) {
      if (auth === 'Bearer expired_admin_tok') {
        return Response.json({ success: false }, { status: 401 });
      }
      if (auth === 'Bearer fresh_admin_tok') {
        return Response.json({
          success: true,
          data: { user: { _id: 'a1', role: 'admin', roles: ['admin'] } },
        });
      }
    }
    if (url.endsWith('/auth/refresh-token')) {
      refreshCount += 1;
      return Response.json({
        success: true,
        data: { accessToken: 'fresh_admin_tok', refreshToken: 'fresh_admin_ref' },
      });
    }
    if (url.endsWith('/admin/stats')) {
      adminCalls += 1;
      assert.equal(auth, 'Bearer fresh_admin_tok');
      return Response.json({ success: true, data: { totalUsers: 42 } });
    }
    return Response.json({ success: false }, { status: 404 });
  }) as typeof fetch;

  const { proxyAdminToWakeru } = loadTsWithAliases<
    typeof import('../../src/server/adminGuard.ts')
  >('src/server/adminGuard.ts');

  const req = new Request('https://wakeru.test/api/v1/admin/stats', {
    headers: {
      cookie: 'wakeru_access_token=expired_admin_tok; wakeru_refresh_token=single_use_ref',
    },
  });

  const res = await proxyAdminToWakeru(req as unknown as import('next/server').NextRequest, '/admin/stats');
  assert.equal(res.status, 200);
  assert.equal(refreshCount, 1);
  assert.equal(adminCalls, 1);
  const cookies = res.headers.get('set-cookie') || '';
  assert.match(cookies, /wakeru_access_token=fresh_admin_tok/);
});
