import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';
import {
  CommunityBlueprintsEnvelopeSchema,
  ContractValidationError,
  InsightsGroupComparisonSchema,
  LendingDetailsEnvelopeSchema,
  MasterCategorySchema,
  MasterItemSchema,
  MySettlementsResponseSchema,
  PlanSchema,
  PlatformFlagsSchema,
  RegionLaunchConfigSchema,
  TripInsightsEnvelopeSchema,
  normalizeLocationResults,
  normalizePaginationMeta,
  validateContract,
} from '../../src/api/schemas.ts';

const nodeRequire = createRequire(import.meta.url);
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

test('1. Zod contract validator rejects malformed payloads in test mode', () => {
  assert.throws(
    () =>
      validateContract(
        RegionLaunchConfigSchema,
        { regionCode: 'INVALID_REGION' },
        'GET /admin/regions',
        { strict: true },
      ),
    (err: unknown) =>
      err instanceof ContractValidationError && err.endpoint === 'GET /admin/regions',
  );
});

test('2. Pagination normalizer supports pages, totalPages, and raw counts', () => {
  const fromTotalPages = normalizePaginationMeta({ page: 1, limit: 20, total: 45, totalPages: 3 });
  assert.equal(fromTotalPages.totalPages, 3);
  assert.equal(fromTotalPages.pages, 3);
  assert.equal(fromTotalPages.hasMore, true);

  const fromRaw = normalizePaginationMeta({ page: 2, limit: 25, total: 40 });
  assert.equal(fromRaw.totalPages, 2);
  assert.equal(fromRaw.hasMore, false);
});

test('3. Friends trip invite & respond transmit backend-validated fields', async () => {
  installBrowserEnv();
  const captured: Array<{ url: string; method: string; body: Record<string, unknown> }> = [];
  globalThis.fetch = (async (input, init) => {
    captured.push({
      url: String(input),
      method: String(init?.method || 'GET'),
      body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {},
    });
    return Response.json({ success: true, data: {} });
  }) as typeof fetch;

  const { friendsApi } = loadTsWithAliases<{
    friendsApi: typeof import('../../src/api/friends.ts')['friendsApi'];
  }>('src/api/friends.ts');

  await friendsApi.sendTripInvite({
    tripId: '65f1234567890abcdef12345',
    friendUserId: 'fb_uid_123',
    message: 'Join Ladakh!',
  });

  await friendsApi.respondToTripInvite({
    tripId: '65f1234567890abcdef12345',
    response: 'going',
    inviterUid: 'fb_uid_999',
  });

  assert.equal(captured[0].url, '/api/v1/friends/trip-invite');
  assert.deepEqual(captured[0].body, {
    tripId: '65f1234567890abcdef12345',
    friendUids: ['fb_uid_123'],
    message: 'Join Ladakh!',
  });
  assert.equal(captured[1].url, '/api/v1/friends/trip-invite/respond');
  assert.deepEqual(captured[1].body, {
    tripId: '65f1234567890abcdef12345',
    response: 'going',
    inviterUid: 'fb_uid_999',
  });
});

test('3b. Expenses, finance, notifications, reminders & devLogs BFF endpoints send compliant requests', async () => {
  installBrowserEnv();
  const captured: Array<{ url: string; method: string }> = [];
  globalThis.fetch = (async (input, init) => {
    captured.push({ url: String(input), method: String(init?.method || 'GET') });
    return Response.json({ success: true, data: {} });
  }) as typeof fetch;

  const { expensesApi } = loadTsWithAliases<{ expensesApi: typeof import('../../src/api/expenses.ts')['expensesApi'] }>('src/api/expenses.ts');
  const { financeApi } = loadTsWithAliases<{ financeApi: typeof import('../../src/api/finance.ts')['financeApi'] }>('src/api/finance.ts');
  const { notificationsApi } = loadTsWithAliases<{ notificationsApi: typeof import('../../src/api/notifications.ts')['notificationsApi'] }>('src/api/notifications.ts');
  const { remindersApi } = loadTsWithAliases<{ remindersApi: typeof import('../../src/api/reminders.ts')['remindersApi'] }>('src/api/reminders.ts');
  const { devLogsApi } = loadTsWithAliases<{ devLogsApi: typeof import('../../src/api/devLogs.ts')['devLogsApi'] }>('src/api/devLogs.ts');

  await expensesApi.getTripExpenses('t1');
  await financeApi.getOverview();
  await notificationsApi.clearAll();
  await remindersApi.getMyReminders();
  await devLogsApi.getLogs({ limit: 50 });

  assert.equal(captured[0].url, '/api/v1/expenses/trip/t1');
  assert.equal(captured[1].url, '/api/v1/finance/overview');
  assert.equal(captured[2].url, '/api/v1/notifications/clear-all');
  assert.equal(captured[2].method, 'DELETE');
  assert.equal(captured[3].url, '/api/v1/reminders');
  assert.equal(captured[4].url.startsWith('/api/v1/dev/logs'), true);
});

test('4. Discover reportBusiness maps reasons to backend issueType & parses traveler bookings envelope', async () => {
  installBrowserEnv();
  const requests: Array<{ url: string; body?: unknown }> = [];
  globalThis.fetch = (async (input, init) => {
    const url = String(input);
    requests.push({
      url,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    if (url.includes('/traveler/bookings')) {
      return Response.json({
        success: true,
        data: {
          bookings: [{ id: 'bk1', bookingReference: 'WKR-1', businessId: 'b1', status: 'PENDING', createdAt: '2026-12-01' }],
          pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
        },
      });
    }
    return Response.json({ success: true, data: {} });
  }) as typeof fetch;

  const { localDiscoverApi } = loadTsWithAliases<{
    localDiscoverApi: typeof import('../../src/api/discover.ts')['localDiscoverApi'];
  }>('src/api/discover.ts');

  await localDiscoverApi.reportBusiness('biz_in_1', 'Listing appears closed', 'Confirmed closed');
  assert.deepEqual(requests[0].body, {
    issueType: 'closed',
    details: 'Confirmed closed',
  });

  const bookingsRes = await localDiscoverApi.getTravelerBookings();
  assert.equal(Array.isArray(bookingsRes.data), true);
  assert.equal(bookingsRes.data.length, 1);
  assert.equal(bookingsRes.pagination.totalPages, 1);
});

test('5. Vendor reservations & ledger endpoints unwrap nested backend envelopes', async () => {
  installBrowserEnv();
  globalThis.fetch = (async (input) => {
    const url = String(input);
    if (url.includes('/reservations')) {
      return Response.json({
        success: true,
        data: {
          reservations: [{ id: 'res_1', bookingRequestId: 'bk1', status: 'confirmed', vendorConfirmedAt: '2026-12-01' }],
          pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
        },
      });
    }
    if (url.includes('/ledger')) {
      return Response.json({
        success: true,
        data: {
          items: [{ id: 'led_1', amountMinor: '250000' }],
          total: 26,
          page: 1,
          limit: 25,
        },
      });
    }
    return Response.json({ success: true, data: {} });
  }) as typeof fetch;

  const { localVendorApi } = loadTsWithAliases<{
    localVendorApi: typeof import('../../src/api/vendor.ts')['localVendorApi'];
  }>('src/api/vendor.ts');

  const reservationsRes = await localVendorApi.getReservations('biz_in_1');
  assert.equal(reservationsRes.data.length, 1);
  assert.equal(reservationsRes.data[0].id, 'res_1');

  const ledgerRes = await localVendorApi.getLedger(1, 25);
  assert.equal(ledgerRes.data.items.length, 1);
  assert.equal(ledgerRes.data.pagination.totalPages, 2);
  assert.equal(ledgerRes.data.pagination.hasMore, true);
});

test('6. Location search, stop rate update & settlements/mine handle native + web envelopes', async () => {
  installBrowserEnv();
  let capturedRateBody: unknown = null;
  globalThis.fetch = (async (input, init) => {
    const url = String(input);
    if (url.includes('/location/search')) {
      return Response.json({
        success: true,
        data: { results: [{ name: 'Manali', countryCode: 'IN', currency: 'INR' }] },
      });
    }
    if (url.includes('/stops/s1/rate')) {
      capturedRateBody = init?.body ? JSON.parse(String(init.body)) : null;
      return Response.json({ success: true, data: { stop: { _id: 's1' } } });
    }
    if (url.includes('/settlements/mine')) {
      return Response.json({
        success: true,
        data: {
          transactions: [{ _id: 'tx1', amount: 450, status: 'pending' }],
          summary: { totalToReceive: 450, totalToPay: 0 },
        },
      });
    }
    return Response.json({ success: true, data: {} });
  }) as typeof fetch;

  assert.equal(normalizeLocationResults({ results: [{ name: 'Leh' }] }).length, 1);

  const { locationApi } = loadTsWithAliases<{
    locationApi: typeof import('../../src/api/location.ts')['locationApi'];
  }>('src/api/location.ts');
  const locRes = await locationApi.searchLocations('Manali');
  assert.equal(Array.isArray(locRes.data), true);
  assert.equal(locRes.data?.[0]?.name, 'Manali');

  const { tripsApi } = loadTsWithAliases<{
    tripsApi: typeof import('../../src/api/trips.ts')['tripsApi'];
  }>('src/api/trips.ts');
  await tripsApi.updateStopRate('t1', 's1', { exchangeRate: 84.5 });
  assert.equal((capturedRateBody as Record<string, unknown>).currentExchangeRate, 84.5);

  const { settlementsApi } = loadTsWithAliases<{
    settlementsApi: typeof import('../../src/api/settlements.ts')['settlementsApi'];
  }>('src/api/settlements.ts');
  const mine = await settlementsApi.getMySettlements();
  assert.equal(mine.data?.transactions?.length, 1);
});

test('7. Admin review reports pass lowercase pending status & master/region/plan schemas parse live shapes', async () => {
  installBrowserEnv();
  const capturedUrls: string[] = [];
  globalThis.fetch = (async (input) => {
    const url = String(input);
    capturedUrls.push(url);
    if (url.includes('/admin/flags')) {
      return Response.json({
        success: true,
        data: { adsEnabled: false, marketplaceEnabled: true, regions: [] },
      });
    }
    if (url.includes('/admin/regions')) {
      return Response.json({
        success: true,
        data: [
          {
            regionCode: 'IN',
            displayName: 'India',
            defaultCurrency: 'INR',
            countryCodes: ['IN'],
            isActive: true,
            readOnlyMode: false,
            marketplaceEnabled: true,
            checkoutEnabled: true,
          },
        ],
      });
    }
    if (url.includes('/master/admin/items')) {
      return Response.json({
        success: true,
        data: [{ id: 'i1', slug: 'hotel', name: 'Hotel', sortOrder: 1, isActive: true }],
      });
    }
    if (url.includes('/subscription/plans')) {
      return Response.json({
        success: true,
        data: [
          {
            key: 'pro',
            name: 'Pro',
            pricing: { amount: 299, yearlyAmount: 2999, currency: 'INR', billingInterval: 'month', tiers: { USD: { amount: 4.99, yearlyAmount: 49.99 } } },
            limits: { trips: 25 },
            features: { trip_creation: true },
          },
        ],
      });
    }
    return Response.json({ success: true, data: [] });
  }) as typeof fetch;

  const { localAdminApi } = loadTsWithAliases<{
    localAdminApi: typeof import('../../src/api/admin.ts')['localAdminApi'];
  }>('src/api/admin.ts');
  await localAdminApi.getReviewReports();
  assert.equal(capturedUrls.some((u) => u.includes('/admin/reviews/reports?status=pending')), true);

  const flags = await localAdminApi.getFlags();
  assert.equal(PlatformFlagsSchema.parse(flags).marketplaceEnabled, true);
  const regions = await localAdminApi.getRegions();
  assert.equal(regions[0]?.defaultCurrency, 'INR');

  const { masterAdminApi } = loadTsWithAliases<{
    masterAdminApi: typeof import('../../src/api/master.ts')['masterAdminApi'];
  }>('src/api/master.ts');
  const itemsRes = await masterAdminApi.listItems({ categorySlug: 'business_categories' });
  assert.equal(MasterItemSchema.parse(itemsRes.data[0]).slug, 'hotel');

  const { subscriptionApi } = loadTsWithAliases<{
    subscriptionApi: typeof import('../../src/api/subscription.ts')['subscriptionApi'];
  }>('src/api/subscription.ts');
  const plansRes = await subscriptionApi.getPublicPlans();
  assert.equal(PlanSchema.parse(plansRes.data?.[0]).pricing.tiers?.USD.amount, 4.99);
});

test('8. Insights, lending, community blueprints & master category schemas validate mixed envelopes', () => {
  assert.equal(
    MySettlementsResponseSchema.parse({ transactions: [], summary: { total: 0 } }).transactions?.length,
    0,
  );
  assert.equal(
    LendingDetailsEnvelopeSchema.parse({ record: { _id: 'l1' }, repayments: [] }).repayments?.length,
    0,
  );
  assert.equal(
    InsightsGroupComparisonSchema.parse({ mySpending: 1200, averageSpending: 1000 }).mySpending,
    1200,
  );
  assert.equal(
    TripInsightsEnvelopeSchema.parse({ topCategory: { category: 'food', total: 500 } }).topCategory !== undefined,
    true,
  );
  assert.equal(
    CommunityBlueprintsEnvelopeSchema.parse({ blueprints: [{ slug: 'goa-4d' }] }).blueprints.length,
    1,
  );
  assert.equal(
    MasterCategorySchema.parse({ id: 'c1', slug: 'amenities', name: 'Amenities', sortOrder: 4 }).slug,
    'amenities',
  );
});

test('vendor finance GETs carry exact region and per-query signals instead of sharing in-flight account requests',async()=>{
  installBrowserEnv();
  const calls:Array<{url:string;region:string|null;signal:AbortSignal|null|undefined}>=[];
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  globalThis.fetch=(async(input,init)=>{
    const url=String(input);
    calls.push({url,region:new Headers(init?.headers).get('X-Region-Code'),signal:init?.signal});
    await gate;
    return Response.json({success:true,data:url.includes('/ledger')?{items:[],total:0,page:1,limit:20}:url.includes('/invoices')?[]:{}});
  }) as typeof fetch;
  const {localVendorApi}=loadTsWithAliases<{localVendorApi:typeof import('../../src/api/vendor.ts')['localVendorApi']}>('src/api/vendor.ts');
  const first=new AbortController(),second=new AbortController();
  const opts={signal:second.signal,regionCode:'US' as const};
  // Both requests deliberately share URL and region but represent distinct scope queries.
  const pending=[localVendorApi.getSession({signal:first.signal,regionCode:'US'}),localVendorApi.getSession(opts),localVendorApi.getPayoutSettings(opts),localVendorApi.getWallet(opts),localVendorApi.getLedger(1,20,opts),localVendorApi.getGstStatements(undefined,opts),localVendorApi.getInvoices(opts)];
  await new Promise<void>(resolve=>setImmediate(resolve));
  release();
  await Promise.all(pending);
  assert.equal(calls.length,7);
  assert.equal(calls.filter(call=>call.url.endsWith('/vendor/session')).length,2);
  assert.equal(calls.every(call=>call.region==='US'),true);
  assert.equal(calls[0].signal,first.signal);
  assert.equal(calls.slice(1).every(call=>call.signal===second.signal),true);
});
