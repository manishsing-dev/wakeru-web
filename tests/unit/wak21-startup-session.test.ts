import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';
import {
  resolveStartupSession,
  type StartupPhase,
} from '../../src/features/auth/startupSession.ts';

const nodeRequire = createRequire(import.meta.url);

function loadTsModule<T>(relPathFromRoot: string): T {
  const absPath = path.resolve(process.cwd(), relPathFromRoot);
  const source = fs.readFileSync(absPath, 'utf-8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: absPath,
  });

  const mod: { exports: Record<string, unknown> } = { exports: {} };
  const localRequire = (specifier: string) => {
    if (specifier.startsWith('.')) {
      const candidate = path.resolve(path.dirname(absPath), `${specifier}.ts`);
      if (fs.existsSync(candidate)) {
        return loadTsModule<Record<string, unknown>>(
          path.relative(process.cwd(), candidate),
        );
      }
    }
    if (specifier.startsWith('@/')) {
      const candidate = path.resolve(
        process.cwd(),
        'src',
        `${specifier.slice(2)}.ts`,
      );
      if (fs.existsSync(candidate)) {
        return loadTsModule<Record<string, unknown>>(
          path.relative(process.cwd(), candidate),
        );
      }
    }
    return nodeRequire(specifier);
  };

  const wrapper = new vm.Script(
    `(function(exports, require, module, __filename, __dirname) { ${transpiled.outputText} })`,
  );
  const fn = wrapper.runInThisContext();
  fn(mod.exports, localRequire, mod, absPath, path.dirname(absPath));
  return mod.exports as unknown as T;
}

test('WAK-21 warm start: authenticates in one call without readiness polling', async () => {
  const phases: StartupPhase[] = [];
  let readinessCalls = 0;

  const outcome = await resolveStartupSession({
    onPhaseChange: (phase) => phases.push(phase),
    loadProfile: async () => ({ user: { _id: 'usr_1', email: 'qa@wakeru.test' } }),
    probeReadiness: async () => {
      readinessCalls += 1;
      return { ready: true, status: 200 };
    },
  });

  assert.equal(outcome.kind, 'authenticated');
  assert.equal(readinessCalls, 0);
  assert.deepEqual(phases, ['checking_session']);
});

test('WAK-21 unauthenticated: stops immediately on 401 without readiness polling', async () => {
  let readinessCalls = 0;

  const outcome = await resolveStartupSession({
    loadProfile: async () => {
      throw Object.assign(new Error('Unauthorized'), { status: 401 });
    },
    probeReadiness: async () => {
      readinessCalls += 1;
      return { ready: true, status: 200 };
    },
  });

  assert.equal(outcome.kind, 'unauthenticated');
  assert.equal(readinessCalls, 0);
});

test('session refresh configuration failure prompts fresh sign-in immediately without treating it as revocation', async () => {
  let profiles = 0;
  let probes = 0;
  const configurationFailure = Object.assign(new Error('Session refresh is temporarily unavailable.'), {
    status: 503, code: 'REFRESH_COORDINATION_NOT_CONFIGURED',
  });
  const outcome = await resolveStartupSession({
    loadProfile: async () => { profiles++; throw configurationFailure; },
    probeReadiness: async () => { probes++; return { ready: true, status: 200 }; },
  });
  assert.deepEqual(outcome, { kind: 'reauthentication_required' });
  assert.equal(profiles, 1);
  assert.equal(probes, 0);
  // The same permanent code may arrive after an initial cold-start failure.
  profiles = 0;
  const afterCold = await resolveStartupSession({
    loadProfile: async () => {
      if (++profiles === 1) throw Object.assign(new Error('Waking'), { status: 503 });
      throw configurationFailure;
    },
    probeReadiness: async () => ({ ready: true, status: 200 }),
  });
  assert.deepEqual(afterCold, { kind: 'reauthentication_required' });
  assert.equal(profiles, 2);
});

test('WAK-21 cold start: polls readiness until server is ready, then loads session automatically', async () => {
  const phases: StartupPhase[] = [];
  let profileAttempts = 0;
  let readinessAttempts = 0;

  const outcome = await resolveStartupSession({
    onPhaseChange: (phase) => phases.push(phase),
    loadProfile: async () => {
      profileAttempts += 1;
      if (profileAttempts === 1) {
        throw Object.assign(new Error('Backend cold start'), { status: 503 });
      }
      return { user: { _id: 'usr_1', email: 'qa@wakeru.test' } };
    },
    probeReadiness: async () => {
      readinessAttempts += 1;
      if (readinessAttempts < 3) {
        return { ready: false, status: 503, detail: 'Server waking up' };
      }
      return { ready: true, status: 200 };
    },
    timeouts: {
      profileTimeoutMs: 500,
      readinessTimeoutMs: 300,
      readinessWindowMs: 2_000,
      readinessPollIntervalMs: 10,
    },
  });

  assert.equal(outcome.kind, 'authenticated');
  assert.equal(profileAttempts, 2);
  assert.equal(readinessAttempts, 3);
  assert.deepEqual(phases, [
    'checking_session',
    'waiting_for_server',
    'verifying_session',
  ]);
});

test('WAK-21 unavailable backend: terminates cleanly after bounded readiness window', async () => {
  const outcome = await resolveStartupSession({
    loadProfile: async () => {
      throw Object.assign(new Error('Upstream timeout'), { status: 504 });
    },
    probeReadiness: async () => ({
      ready: false,
      status: 503,
      detail: 'Backend unavailable',
    }),
    timeouts: {
      profileTimeoutMs: 200,
      readinessTimeoutMs: 100,
      readinessWindowMs: 80,
      readinessPollIntervalMs: 20,
    },
  });

  assert.equal(outcome.kind, 'error');
  if (outcome.kind === 'error') {
    assert.equal(outcome.failedStep, 'readiness');
    assert.match(outcome.message, /unavailable|waking/i);
  }
});

test('WAK-21 server ready but session fails: attributes failure to session step', async () => {
  const outcome = await resolveStartupSession({
    loadProfile: async () => {
      throw Object.assign(new Error('Database error loading user'), { status: 500 });
    },
    probeReadiness: async () => ({ ready: true, status: 200 }),
    timeouts: {
      profileTimeoutMs: 300,
      readinessTimeoutMs: 200,
      readinessWindowMs: 1_000,
      readinessPollIntervalMs: 10,
    },
  });

  assert.equal(outcome.kind, 'error');
  if (outcome.kind === 'error') {
    assert.equal(outcome.failedStep, 'session');
    assert.match(outcome.message, /Database error/);
  }
});

test('WAK-21 abort signal cancels waiting sleep without hanging', async () => {
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 25);

  const outcome = await resolveStartupSession({
    signal: controller.signal,
    loadProfile: async () => {
      throw Object.assign(new Error('Timeout'), { status: 504 });
    },
    probeReadiness: async () => ({ ready: false, status: 503 }),
    timeouts: {
      profileTimeoutMs: 200,
      readinessTimeoutMs: 200,
      readinessWindowMs: 5_000,
      readinessPollIntervalMs: 1_000,
    },
  });

  assert.equal(outcome.kind, 'aborted');
});

test('WAK-21 BFF GET /api/v1/auth/me preserves session cookies on 503/timeout and clears only on 401/403', async () => {
  const { GET } = loadTsModule<{
    GET: (req: Request) => Promise<Response>;
  }>('src/app/api/v1/auth/me/route.ts');

  const originalFetch = globalThis.fetch;
  try {
    // 1. Upstream /auth/me returns 503 -> must preserve cookies and return 503
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/vendor/session')) {
        return Response.json({ success: false }, { status: 404 });
      }
      return Response.json(
        { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'Waking up' } },
        { status: 503 },
      );
    }) as typeof fetch;

    const { NextRequest } = nodeRequire('next/server') as typeof import('next/server');
    const req503 = new NextRequest('https://wakeru.test/api/v1/auth/me', {
      headers: {
        cookie: 'wakeru_access_token=tok_access; wakeru_refresh_token=tok_refresh',
      },
    });
    const res503 = await GET(req503);
    assert.equal(res503.status, 503);
    const setCookies503 = res503.headers.getSetCookie?.() || [];
    assert.equal(
      setCookies503.some((c) => c.includes('Max-Age=0')),
      false,
      'Transient 503 must never wipe session cookies',
    );

    // 2. Refresh-only cookie with upstream 503 -> must return 503 (not 401) and keep refresh cookie
    globalThis.fetch = (async () =>
      Response.json(
        { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'Booting' } },
        { status: 503 },
      )) as typeof fetch;

    const reqRefresh503 = new NextRequest('https://wakeru.test/api/v1/auth/me', {
      headers: { cookie: 'wakeru_refresh_token=tok_refresh' },
    });
    const resRefresh503 = await GET(reqRefresh503);
    assert.equal(resRefresh503.status, 503);
    const refreshCookies503 = resRefresh503.headers.getSetCookie?.() || [];
    assert.equal(
      refreshCookies503.some((c) => c.includes('Max-Age=0')),
      false,
      'Transient refresh 503 must never clear refresh cookie',
    );

    // Expired access cookie + temporarily unavailable refresh must not be
    // mistaken for revoked credentials. Forward the actual refresh error.
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      if (String(input).includes('/auth/refresh-token')) {
        return Response.json({ success: false, error: { code: 'REFRESH_COORDINATION_NOT_CONFIGURED',
          message: 'Session refresh is temporarily unavailable.' } }, { status: 503 });
      }
      return Response.json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Access expired' } }, { status: 401 });
    }) as typeof fetch;
    const expiredAccess = await GET(new NextRequest('https://wakeru.test/api/v1/auth/me', {
      headers: { cookie: 'wakeru_access_token=expired_access; wakeru_refresh_token=retained_refresh' },
    }));
    assert.equal(expiredAccess.status, 503);
    assert.equal((await expiredAccess.json()).error.code, 'REFRESH_COORDINATION_NOT_CONFIGURED');
    assert.equal((expiredAccess.headers.getSetCookie?.() || []).some(c => c.includes('Max-Age=0')), false);

    // 3. Explicit 401 -> clears cookies
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/auth/refresh-token')) {
        return Response.json(
          { success: false, error: { code: 'UNAUTHORIZED', message: 'Expired' } },
          { status: 401 },
        );
      }
      return Response.json(
        { success: false, error: { code: 'UNAUTHORIZED', message: 'Invalid token' } },
        { status: 401 },
      );
    }) as typeof fetch;

    const req401 = new NextRequest('https://wakeru.test/api/v1/auth/me', {
      headers: { cookie: 'wakeru_access_token=bad_tok' },
    });
    const res401 = await GET(req401);
    assert.equal(res401.status, 401);
    const cookies401 = res401.headers.getSetCookie?.() || [];
    assert.equal(
      cookies401.some((c) => c.includes('Max-Age=0')),
      true,
      'Real 401 must clear invalid session cookies',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
