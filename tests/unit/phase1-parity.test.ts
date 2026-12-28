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

test('Phase 1A & 1B: tripPermissions honors viewer vs member vs admin edit capabilities', () => {
  const { isUserTripAdmin, isUserTripEditor } = loadTsModule<{
    isUserTripAdmin: (trip: unknown, user: unknown) => boolean;
    isUserTripEditor: (trip: unknown, user: unknown) => boolean;
  }>('src/lib/tripPermissions.ts');

  const trip = {
    createdBy: 'owner-uid',
    members: [
      { userId: 'owner-uid', role: 'admin' },
      { userId: 'editor-uid', role: 'member' },
      { userId: 'viewer-uid', role: 'viewer' },
    ],
  };

  assert.equal(isUserTripAdmin(trip, { firebaseUid: 'owner-uid' }), true);
  assert.equal(isUserTripEditor(trip, { firebaseUid: 'owner-uid' }), true);

  assert.equal(isUserTripAdmin(trip, { firebaseUid: 'editor-uid' }), false);
  assert.equal(isUserTripEditor(trip, { firebaseUid: 'editor-uid' }), true);

  assert.equal(isUserTripAdmin(trip, { firebaseUid: 'viewer-uid' }), false);
  assert.equal(isUserTripEditor(trip, { firebaseUid: 'viewer-uid' }), false);
});

test('Phase 1A & 1B: tripsApi exposes TravelPlan readiness & trip invite/member parity endpoints', async () => {
  installBrowserEnv();
  const requests: Array<{ url: string; method: string; body: string }> = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({
      url: String(input),
      method: init?.method || 'GET',
      body: typeof init?.body === 'string' ? init.body : '',
    });
    return new Response(
      JSON.stringify({
        success: true,
        data: [],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  const { tripsApi } = loadTsModule<{
    tripsApi: {
      revokeInvite: (tripId: string) => Promise<unknown>;
      getMembers: (tripId: string) => Promise<unknown>;
      getUrgentChecklist: (tripId: string) => Promise<unknown>;
      getUpcomingFlights: (tripId: string) => Promise<unknown>;
      getExpiringDocuments: (tripId: string) => Promise<unknown>;
      validateActivation: (tripId: string) => Promise<unknown>;
      generateItinerary: (tripId: string, expectedVersion: number) => Promise<unknown>;
      addItineraryDay: (tripId: string, data: { expectedVersion: number; day: string }) => Promise<unknown>;
      updateItineraryDay: (tripId: string, dayId: string, data: { expectedVersion: number; notes: string }) => Promise<unknown>;
      deleteItineraryDay: (tripId: string, dayId: string, expectedVersion: number) => Promise<unknown>;
    };
  }>('src/api/trips.ts');

  await tripsApi.revokeInvite('trip-1');
  await tripsApi.getMembers('trip-1');
  await tripsApi.getUrgentChecklist('trip-1');
  await tripsApi.getUpcomingFlights('trip-1');
  await tripsApi.getExpiringDocuments('trip-1');
  await tripsApi.validateActivation('trip-1');
  await tripsApi.generateItinerary('trip-1', 12);
  await tripsApi.addItineraryDay('trip-1', { expectedVersion: 12, day: 'Day 2' });
  await tripsApi.updateItineraryDay('trip-1', 'day-9', { expectedVersion: 12, notes: 'Reviewed' });
  await tripsApi.deleteItineraryDay('trip-1', 'day-9', 12);

  assert.deepEqual(
    requests.map((r) => `${r.method} ${r.url}`),
    [
      'DELETE /api/v1/trips/trip-1/invite',
      'GET /api/v1/trips/trip-1/members',
      'GET /api/v1/trips/trip-1/plan/checklist/urgent',
      'GET /api/v1/trips/trip-1/plan/flights/upcoming',
      'GET /api/v1/trips/trip-1/plan/documents/expiring',
      'GET /api/v1/trips/trip-1/plan/validate-activation',
      'POST /api/v1/trips/trip-1/plan/itinerary/generate',
      'POST /api/v1/trips/trip-1/plan/itinerary',
      'PATCH /api/v1/trips/trip-1/plan/itinerary/day-9',
      'DELETE /api/v1/trips/trip-1/plan/itinerary/day-9?expectedVersion=12',
    ],
  );
  assert.deepEqual(requests.slice(-4, -1).map(r => JSON.parse(r.body)), [{ expectedVersion: 12 }, { expectedVersion: 12, day: 'Day 2' }, { expectedVersion: 12, notes: 'Reviewed' }]);
});

test('Phase 1C: settlementsApi sends dispute reason, retry, settle-selected, and CSV/JSON exports', async () => {
  installBrowserEnv();
  const requests: Array<{ url: string; method: string; body: string }> = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    requests.push({
      url,
      method: init?.method || 'GET',
      body: typeof init?.body === 'string' ? init.body : '',
    });

    if (url.includes('format=csv')) {
      return new Response('from,to,amount\nAlice,Bob,250\n', {
        status: 200,
        headers: { 'Content-Type': 'text/csv' },
      });
    }

    return new Response(
      JSON.stringify({
        success: true,
        data: { settlement: { _id: 's1', transactions: [] } },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  const { settlementsApi } = loadTsModule<{
    settlementsApi: {
      disputePayment: (tripId: string, transactionId: string, reason: string) => Promise<unknown>;
      retryPayment: (tripId: string, transactionId: string, body: {claimId:string|null;version:number}, key:string) => Promise<unknown>;
      settleSelected: (tripId: string, transactionIds: string[]) => Promise<unknown>;
      getSummary: (tripId: string) => Promise<unknown>;
      exportSettlement: (tripId: string, format: 'json' | 'csv') => Promise<unknown>;
    };
  }>('src/api/settlements.ts');

  await settlementsApi.disputePayment('trip-1', 'txn-1', 'Amount mismatch');
  await settlementsApi.retryPayment('trip-1', 'txn-1', {claimId:null,version:3}, '00000000-0000-4000-8000-000000000100');
  await settlementsApi.settleSelected('trip-1', ['txn-1', 'txn-2']);
  await settlementsApi.getSummary('trip-1');
  const csv = await settlementsApi.exportSettlement('trip-1', 'csv');
  await settlementsApi.exportSettlement('trip-1', 'json');

  assert.equal(csv, 'from,to,amount\nAlice,Bob,250\n');
  assert.deepEqual(JSON.parse(requests[0].body), {
    transactionId: 'txn-1',
    reason: 'Amount mismatch',
  });
  assert.deepEqual(JSON.parse(requests[1].body), { transactionId: 'txn-1', claimId:null, version:3 });
  assert.deepEqual(JSON.parse(requests[2].body), {
    transactionIds: ['txn-1', 'txn-2'],
  });
  assert.equal(requests[3].url, '/api/v1/settlements/trip/trip-1/summary');
  assert.equal(requests[4].url, '/api/v1/settlements/trip/trip-1/export?format=csv');
  assert.equal(requests[5].url, '/api/v1/settlements/trip/trip-1/export?format=json');
});

test('Phase 1C: receiptsApi convert, reprocess, list trip receipts, and delete align with backend', async () => {
  installBrowserEnv();
  const requests: Array<{ url: string; method: string; body: string }> = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({
      url: String(input),
      method: init?.method || 'GET',
      body: typeof init?.body === 'string' ? init.body : '',
    });
    return new Response(
      JSON.stringify({ success: true, data: { receipts: [] } }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  const { receiptsApi } = loadTsModule<{
    receiptsApi: {
      getReceipts: (params?: { status?: string }) => Promise<unknown>;
      getTripReceipts: (tripId: string) => Promise<unknown>;
      reprocessReceipt: (receiptId: string) => Promise<unknown>;
      convertToExpense: (receiptId: string, tripId: string) => Promise<unknown>;
      deleteReceipt: (receiptId: string) => Promise<unknown>;
    };
  }>('src/api/receipts.ts');

  await receiptsApi.getReceipts({ status: 'COMPLETED' });
  await receiptsApi.getTripReceipts('trip-99');
  await receiptsApi.reprocessReceipt('rcpt-1');
  await receiptsApi.convertToExpense('rcpt-1', 'trip-99');
  await receiptsApi.deleteReceipt('rcpt-1');

  assert.deepEqual(
    requests.map((r) => `${r.method} ${r.url}`),
    [
      'GET /api/v1/receipts?status=COMPLETED',
      'GET /api/v1/receipts/trip/trip-99',
      'POST /api/v1/receipts/rcpt-1/reprocess',
      'POST /api/v1/receipts/rcpt-1/convert',
      'DELETE /api/v1/receipts/rcpt-1',
    ],
  );
  assert.deepEqual(JSON.parse(requests[3].body), { tripId: 'trip-99' });
});

test('ROAD-103 & ROAD-105: analyticsApi, usersApi, authApi, and invitationsApi match backend contracts', async () => {
  installBrowserEnv();
  const requests: Array<{ url: string; method: string; body: string }> = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({
      url: String(input),
      method: init?.method || 'GET',
      body: typeof init?.body === 'string' ? init.body : '',
    });
    return new Response(
      JSON.stringify({ success: true, data: {} }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  const { analyticsApi } = loadTsModule<{
    analyticsApi: {
      getTripAnalyticsSummary: (tripId: string, params?: Record<string, unknown>) => Promise<unknown>;
      getUserAnalytics: (params?: Record<string, unknown>) => Promise<unknown>;
    };
  }>('src/api/analytics.ts');
  const { usersApi } = loadTsModule<{
    usersApi: {
      getProfile: () => Promise<unknown>;
      getPreferences: () => Promise<unknown>;
      getLinkedAccounts: () => Promise<unknown>;
      getStats: () => Promise<unknown>;
      reactivateAccount: () => Promise<unknown>;
      registerFCMToken: (token: string) => Promise<unknown>;
      getPublicProfile: (userId: string) => Promise<unknown>;
      upgradeRole: (userId: string, data: { role: string }) => Promise<unknown>;
    };
  }>('src/api/users.ts');
  const { authApi } = loadTsModule<{
    authApi: {
      updateFcmToken: (fcmToken: string) => Promise<unknown>;
      deleteAccount: () => Promise<unknown>;
    };
  }>('src/api/auth.ts');
  const { invitationsApi } = loadTsModule<{
    invitationsApi: {
      send: (payload: { tripId: string; toUserId?: string; message?: string }) => Promise<unknown>;
      getById: (invitationId: string) => Promise<unknown>;
    };
  }>('src/api/invitations.ts');

  await analyticsApi.getUserAnalytics({ groupBy: 'month' });
  await analyticsApi.getTripAnalyticsSummary('507f1f77bcf86cd799439011');
  await usersApi.getProfile();
  await usersApi.getPreferences();
  await usersApi.getLinkedAccounts();
  await usersApi.getStats();
  await usersApi.reactivateAccount();
  await usersApi.registerFCMToken('web-push-endpoint-token');
  await usersApi.getPublicProfile('user-42');
  await usersApi.upgradeRole('user-42', { role: 'premium' });
  await authApi.updateFcmToken('fcm-tok-1');
  await authApi.deleteAccount();
  await invitationsApi.send({ tripId: 'trip-1', toUserId: 'user-42', message: 'Join us' });
  await invitationsApi.getById('inv-7');

  assert.deepEqual(
    requests.map((r) => `${r.method} ${r.url}`),
    [
      'GET /api/v1/analytics/user?groupBy=month',
      'GET /api/v1/analytics/trip/507f1f77bcf86cd799439011',
      'GET /api/v1/users/profile',
      'GET /api/v1/users/preferences',
      'GET /api/v1/users/linked-accounts',
      'GET /api/v1/users/stats',
      'POST /api/v1/users/reactivate',
      'POST /api/v1/users/fcm-token',
      'GET /api/v1/users/user-42',
      'PUT /api/v1/users/user-42/role',
      'PUT /api/v1/auth/me/fcm-token',
      'DELETE /api/v1/auth/me',
      'POST /api/v1/invitations/send',
      'GET /api/v1/invitations/inv-7',
    ],
  );
  assert.deepEqual(JSON.parse(requests[7].body), { token: 'web-push-endpoint-token' });
  assert.deepEqual(JSON.parse(requests[9].body), { role: 'premium' });
  assert.deepEqual(JSON.parse(requests[10].body), { fcmToken: 'fcm-tok-1' });
  assert.deepEqual(JSON.parse(requests[12].body), {
    tripId: 'trip-1',
    toUserId: 'user-42',
    message: 'Join us',
  });
});
