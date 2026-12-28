import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';

const nodeRequire = createRequire(import.meta.url);
const moduleCache = new Map<string, unknown>();

function loadTsModule<T>(relPathFromRoot: string): T {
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
          return loadTsModule<Record<string, unknown>>(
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

  return mod.exports as T;
}

interface CapturedRequest {
  url: string;
  method: string;
  body?: unknown;
}

function withMockedFetch(
  responder: (req: CapturedRequest) => { status?: number; body?: unknown },
) {
  const captured: CapturedRequest[] = [];
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const method = (init?.method || 'GET').toUpperCase();
    let body: unknown;
    if (typeof init?.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    const entry: CapturedRequest = { url, method, body };
    captured.push(entry);

    const reply = responder(entry);
    const status = reply.status ?? 200;
    return new Response(JSON.stringify(reply.body ?? { success: true, data: {} }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  return {
    captured,
    restore: () => {
      globalThis.fetch = originalFetch;
    },
  };
}

test('ROAD-301: usersApi covers custom themes CRUD, apply, and contrast validation', async () => {
  const { usersApi } = loadTsModule<typeof import('@/api/users')>('src/api/users.ts');

  const mock = withMockedFetch((req) => {
    if (req.url.endsWith('/users/validate-contrast')) {
      return { body: { success: true, data: { ratio: 5.18, wcagLevel: 'AA' } } };
    }
    if (req.url.endsWith('/users/appearance/custom-themes') && req.method === 'POST') {
      return {
        status: 201,
        body: {
          success: true,
          data: { theme: { id: 'theme-1', name: 'Sunset', tokens: { colors: {} } } },
        },
      };
    }
    if (req.url.endsWith('/users/appearance/custom-themes/theme-1/apply')) {
      return { body: { success: true, data: { user: { _id: 'u-1', email: 'a@b.com' } } } };
    }
    return { body: { success: true, data: { theme: { id: 'theme-1', name: 'Sunset 2' } } } };
  });

  try {
    const contrastRes = await usersApi.validateContrast('#2563EB', '#F8FAFC');
    assert.equal(contrastRes.data?.wcagLevel, 'AA');

    const created = await usersApi.createCustomTheme({
      name: 'Sunset',
      tokens: { colors: { primary: '#2563EB' } },
    });
    assert.equal(created.data?.theme?.id, 'theme-1');

    await usersApi.updateCustomTheme('theme-1', { name: 'Sunset 2' });
    await usersApi.applyCustomTheme('theme-1');
    await usersApi.deleteCustomTheme('theme-1');

    assert.equal(mock.captured[0].url.includes('/users/validate-contrast'), true);
    assert.equal(mock.captured[1].method, 'POST');
    assert.equal(mock.captured[2].method, 'PATCH');
    assert.equal(mock.captured[3].url.endsWith('/apply'), true);
    assert.equal(mock.captured[4].method, 'DELETE');
  } finally {
    mock.restore();
  }
});

test('ROAD-302 & ROAD-303: syncApi, devLogsApi client upload, and admin review endpoints conform to backend', async () => {
  const { syncApi } = loadTsModule<typeof import('@/api/sync')>('src/api/sync.ts');
  const { devLogsApi } = loadTsModule<typeof import('@/api/devLogs')>('src/api/devLogs.ts');
  const { localAdminApi } = loadTsModule<typeof import('@/api/admin')>('src/api/admin.ts');

  const mock = withMockedFetch((req) => {
    if (req.url.endsWith('/sync/status')) {
      return { body: { success: true, data: { status: 'online', serverTime: '2026-12-08T00:00:00.000Z', userId: 'u-1' } } };
    }
    if (req.url.endsWith('/sync/pull')) {
      return { body: { success: true, data: { trips: [], expenses: [], settlements: [] } } };
    }
    if (req.url.endsWith('/sync/push')) {
      return { body: { success: true, data: { results: [], processedAt: '2026-12-08T00:00:00.000Z' } } };
    }
    if (req.url.endsWith('/dev/logs/client')) {
      return { status: 202, body: { success: true, data: { accepted: 1 } } };
    }
    if (req.url.includes('/admin/reviews/rev-1')) {
      return { body: { success: true, data: { id: 'rev-1', rating: 4, comment: 'Nice stay' } } };
    }
    return { body: { success: true, data: { ok: true } } };
  });

  try {
    const st = await syncApi.getStatus();
    assert.equal(st.data?.status, 'online');

    await syncApi.pull({ sinceTimestamp: '2026-12-01T00:00:00.000Z' });
    await syncApi.push([
      {
        clientOperationId: 'op-1',
        entityType: 'expense',
        entityId: 'exp-1',
        operationType: 'CREATE',
        payload: { title: 'Taxi' },
      },
    ]);

    const sentLogs = await devLogsApi.sendClientLogs([
      { level: 'info', category: 'WEB', message: 'Diagnostic ping' },
    ]);
    assert.equal(sentLogs.data?.accepted, 1);

    const rev = await localAdminApi.getReviewDetail('rev-1');
    assert.equal(rev.data?.id, 'rev-1');
    await localAdminApi.reviewVerification('ver-1', { action: 'verify', documentsVerified: true });

    const paths = mock.captured.map((c) => `${c.method} ${c.url}`);
    assert.equal(paths.some((p) => p.includes('GET /api/v1/sync/status')), true);
    assert.equal(paths.some((p) => p.includes('POST /api/v1/sync/pull')), true);
    assert.equal(paths.some((p) => p.includes('POST /api/v1/sync/push')), true);
    assert.equal(paths.some((p) => p.includes('POST /api/v1/dev/logs/client')), true);
    assert.equal(paths.some((p) => p.includes('GET /api/v1/admin/reviews/rev-1')), true);
    assert.equal(paths.some((p) => p.includes('POST /api/v1/admin/verifications/ver-1/review')), true);
  } finally {
    mock.restore();
  }
});

test('Auth Recovery Parity: registration defers backend creation until verification, login auto-completes 404 verified users, and /auth/action exists', () => {
  const authContextSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/features/auth/AuthContext.tsx'),
    'utf-8',
  );
  const firebaseAuthSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/lib/firebaseAuth.ts'),
    'utf-8',
  );
  const actionPageExists = fs.existsSync(
    path.resolve(process.cwd(), 'src/app/auth/action/AuthActionClient.tsx'),
  );
  assert.equal(actionPageExists, true);
  assert.equal(authContextSource.includes('PENDING_REG_KEY'), true);
  assert.equal(authContextSource.includes('EMAIL_NOT_VERIFIED'), true);
  assert.equal(authContextSource.includes('authApi.forgotPassword'), true);
  assert.equal(authContextSource.includes('firebaseSendPasswordReset'), true);
  assert.equal(
    authContextSource.indexOf('authApi.forgotPassword') <
      authContextSource.indexOf('firebaseSendPasswordReset(trimmedEmail)'),
    true,
  );
  assert.equal(authContextSource.includes('authApi.register(idToken'), true);
  assert.equal(authContextSource.includes('isCredentialMiss'), true);
  assert.equal(firebaseAuthSource.includes('/auth/action'), true);
});
