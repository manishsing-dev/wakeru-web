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

function mockFetchRecorder() {
  const requests: Array<{ url: string; method: string; body: string }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    requests.push({
      url,
      method: init?.method || 'GET',
      body: typeof init?.body === 'string' ? init.body : '',
    });
    if (url.includes('/finance/export')) {
      return new Response('Date,Title,Amount,Currency\n2026-12-01,Train,450,INR\n2026-12-02,Train,5,USD\n', {
        status: 200,
        headers: { 'Content-Type': 'text/csv' },
      });
    }
    return new Response(JSON.stringify({ success: true, data: {} }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
  return requests;
}

test.afterEach(() => {
  globalThis.fetch = originalFetch;
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: originalWindow,
  });
});

test('ROAD-201: financeApi exercises streak, budget CRUD, bill/goal CRUD, restore, bulk-delete, debt, categories, tags, export & reports', async () => {
  installBrowserEnv();
  const requests = mockFetchRecorder();

  const { financeApi } = loadTsModule<{
    financeApi: {
      getSpendingStreak: () => Promise<unknown>;
      restoreTransaction: (id: string) => Promise<unknown>;
      bulkDeleteTransactions: (ids: string[]) => Promise<unknown>;
      updateBudget: (id: string, data: Record<string, unknown>) => Promise<unknown>;
      deleteBudget: (id: string) => Promise<unknown>;
      getBudgetCategories: () => Promise<unknown>;
      getBillById: (id: string) => Promise<unknown>;
      updateBill: (id: string, data: Record<string, unknown>) => Promise<unknown>;
      deleteBill: (id: string) => Promise<unknown>;
      getGoalById: (id: string) => Promise<unknown>;
      updateGoal: (id: string, data: Record<string, unknown>) => Promise<unknown>;
      deleteGoal: (id: string) => Promise<unknown>;
      getLendingSummary: () => Promise<unknown>;
      createDebt: (data: Record<string, unknown>) => Promise<unknown>;
      settleDebt: (debtId: string) => Promise<unknown>;
      getDebtDetails: (params?: Record<string, unknown>) => Promise<unknown>;
      getCategories: (params?: Record<string, unknown>) => Promise<unknown>;
      getTags: () => Promise<unknown>;
      exportTransactions: (params?: Record<string, unknown>) => Promise<Blob>;
      getMonthlyReport: (month?: string) => Promise<unknown>;
      getYearlyReport: (year?: string) => Promise<unknown>;
    };
  }>('src/api/finance.ts');

  await financeApi.getSpendingStreak();
  await financeApi.restoreTransaction('tx-1');
  await financeApi.bulkDeleteTransactions(['tx-1', 'tx-2']);
  await financeApi.updateBudget('bgt-1', { totalBudget: 60000 });
  await financeApi.deleteBudget('bgt-1');
  await financeApi.getBudgetCategories();
  await financeApi.getBillById('bill-1');
  await financeApi.updateBill('bill-1', { amount: 1200 });
  await financeApi.deleteBill('bill-1');
  await financeApi.getGoalById('goal-1');
  await financeApi.updateGoal('goal-1', { targetAmount: 25000 });
  await financeApi.deleteGoal('goal-1');
  await financeApi.getLendingSummary();
  await financeApi.createDebt({
    type: 'lent',
    amount: 500,
    name: 'Sam',
    reason: 'Cab split',
  });
  await financeApi.settleDebt('debt-1');
  await financeApi.getDebtDetails({ includeTrips: true });
  await financeApi.getCategories({ type: 'expense' });
  await financeApi.getTags();
  const blob = await financeApi.exportTransactions({ format: 'csv', type: 'all' });
  assert.ok(blob instanceof Blob);
  assert.equal(await blob.text(), 'Date,Title,Amount,Currency\n2026-12-01,Train,450,INR\n2026-12-02,Train,5,USD\n');
  await financeApi.getMonthlyReport('2026-12');
  await financeApi.getYearlyReport('2026');

  assert.deepEqual(
    requests.map((r) => `${r.method} ${r.url}`),
    [
      'GET /api/v1/finance/streak',
      'POST /api/v1/finance/transactions/tx-1/restore',
      'POST /api/v1/finance/transactions/bulk-delete',
      'PUT /api/v1/finance/budget/bgt-1',
      'DELETE /api/v1/finance/budget/bgt-1',
      'GET /api/v1/finance/budget/categories',
      'GET /api/v1/finance/bills/bill-1',
      'PUT /api/v1/finance/bills/bill-1',
      'DELETE /api/v1/finance/bills/bill-1',
      'GET /api/v1/finance/goals/goal-1',
      'PUT /api/v1/finance/goals/goal-1',
      'DELETE /api/v1/finance/goals/goal-1',
      'GET /api/v1/finance/lending/summary',
      'POST /api/v1/finance/debt',
      'POST /api/v1/finance/debt/debt-1/settle',
      'GET /api/v1/finance/debt/details?includeTrips=true',
      'GET /api/v1/finance/categories?type=expense',
      'GET /api/v1/finance/tags',
      'GET /api/v1/finance/export?format=csv&type=all',
      'GET /api/v1/finance/report/monthly?month=2026-12',
      'GET /api/v1/finance/report/yearly?year=2026',
    ],
  );
  assert.equal(
    TransactionEditClientUsesHook(),
    true,
    'TransactionEditClient must delegate to useUpdateTransaction',
  );
});

function TransactionEditClientUsesHook(): boolean {
  const filePath = path.resolve(
    process.cwd(),
    'src/app/(traveler)/finance/transaction/edit/[id]/TransactionEditClient.tsx',
  );
  const src = fs.readFileSync(filePath, 'utf-8');
  return (
    src.includes('useUpdateTransaction') && !src.includes('useMutation(')
  );
}

test('ROAD-203 & ROAD-204: community, notifications, friends, reminders, ledger, person & discover contracts match backend', async () => {
  installBrowserEnv();
  const requests = mockFetchRecorder();

  const { communityApi } = loadTsModule<{
    communityApi: {
      publishFromTrip: (tripId: string, body: Record<string, unknown>) => Promise<unknown>;
      getMine: () => Promise<unknown>;
      updateVisibility: (slug: string, visibility: string) => Promise<unknown>;
      deleteBlueprint: (slug: string) => Promise<unknown>;
    };
  }>('src/api/community.ts');

  const { notificationsApi } = loadTsModule<{
    notificationsApi: {
      getNotificationStats: () => Promise<unknown>;
      markAsReadByType: (type: string) => Promise<unknown>;
      deleteAll: () => Promise<unknown>;
      deleteOld: (days?: number) => Promise<unknown>;
    };
  }>('src/api/notifications.ts');

  const { friendsApi } = loadTsModule<{
    friendsApi: {
      checkFriendship: (uid: string) => Promise<unknown>;
      getFriendDetails: (uid: string) => Promise<unknown>;
      blockFriend: (uid: string) => Promise<unknown>;
      muteFriend: (uid: string, mute?: boolean) => Promise<unknown>;
      sendTripInvite: (data: Record<string, unknown>) => Promise<unknown>;
      respondToTripInvite: (data: Record<string, unknown>) => Promise<unknown>;
      getMyTripInvites: () => Promise<unknown>;
    };
  }>('src/api/friends.ts');

  const { remindersApi } = loadTsModule<{
    remindersApi: {
      createSettlementReminder: (data: Record<string, unknown>) => Promise<unknown>;
      createBudgetReminder: (data: Record<string, unknown>) => Promise<unknown>;
      getTripReminders: (tripId: string) => Promise<unknown>;
      complete: (reminderId: string) => Promise<unknown>;
    };
  }>('src/api/reminders.ts');

  const { ledgerApi } = loadTsModule<{
    ledgerApi: { getBalances: (tripId?: string) => Promise<unknown> };
  }>('src/api/ledger.ts');

  const { personApi } = loadTsModule<{
    personApi: {
      getPersonDetail: (uid: string) => Promise<unknown>;
      getFullDetail: (uid: string) => Promise<unknown>;
    };
  }>('src/api/person.ts');

  const { localDiscoverApi } = loadTsModule<{
    localDiscoverApi: {
      checkAvailability: (bizId: string, params: Record<string, unknown>) => Promise<unknown>;
      getEligibleCampaigns: (cat?: string, city?: string) => Promise<unknown>;
      recordAdEvent: (cid: string, type: string, meta?: Record<string, unknown>) => Promise<unknown>;
      reportReview: (revId: string, reason: string) => Promise<unknown>;
      getConversations: () => Promise<unknown>;
    };
  }>('src/api/discover.ts');

  await communityApi.publishFromTrip('trip-7', { visibility: 'PUBLIC_COMMUNITY', title: 'Goa Plan' });
  await communityApi.getMine();
  await communityApi.updateVisibility('goa-plan', 'PRIVATE_LINK');
  await communityApi.deleteBlueprint('goa-plan');

  await notificationsApi.getNotificationStats();
  await notificationsApi.markAsReadByType('EXPENSE_ADDED');
  await notificationsApi.deleteAll();
  await notificationsApi.deleteOld(30);

  await friendsApi.checkFriendship('u-2');
  await friendsApi.getFriendDetails('u-2');
  await friendsApi.blockFriend('u-2');
  await friendsApi.muteFriend('u-2', true);
  await friendsApi.sendTripInvite({ tripId: 'trip-7', friendUids: ['u-2'] });
  await friendsApi.respondToTripInvite({
    tripId: 'trip-7',
    inviterUid: 'u-1',
    response: 'going',
  });
  await friendsApi.getMyTripInvites();

  await remindersApi.createSettlementReminder({
    toUserId: 'u-2',
    tripId: 'trip-7',
    amount: 900,
    currency: 'INR',
  });
  await remindersApi.createBudgetReminder({
    category: 'Food',
    spentPercent: 85,
    month: '2026-12',
  });
  await remindersApi.getTripReminders('trip-7');
  await remindersApi.complete('rem-1');

  await ledgerApi.getBalances();
  await personApi.getPersonDetail('u-2');
  await personApi.getFullDetail('u-2');

  await localDiscoverApi.checkAvailability('biz-1', { checkIn: '2026-12-20' });
  await localDiscoverApi.getEligibleCampaigns('STAY', 'Goa');
  await localDiscoverApi.recordAdEvent('camp-1', 'click', { businessId: 'biz-1' });
  await localDiscoverApi.reportReview('rev-1', 'Spam');
  await localDiscoverApi.getConversations();

  assert.deepEqual(
    requests.map((r) => `${r.method} ${r.url}`),
    [
      'POST /api/v1/community/blueprints/from-trip/trip-7',
      'GET /api/v1/community/blueprints/mine',
      'PATCH /api/v1/community/blueprints/goa-plan/visibility',
      'DELETE /api/v1/community/blueprints/goa-plan',
      'GET /api/v1/notifications/stats',
      'POST /api/v1/notifications/read-by-type',
      'DELETE /api/v1/notifications',
      'POST /api/v1/notifications/delete-old',
      'GET /api/v1/friends/check/u-2',
      'GET /api/v1/friends/u-2/details',
      'POST /api/v1/friends/u-2/block',
      'POST /api/v1/friends/u-2/mute',
      'POST /api/v1/friends/trip-invite',
      'POST /api/v1/friends/trip-invite/respond',
      'GET /api/v1/friends/trip-invites',
      'POST /api/v1/reminders/settlement',
      'POST /api/v1/reminders/budget',
      'GET /api/v1/reminders/trip/trip-7',
      'PATCH /api/v1/reminders/rem-1/complete',
      'GET /api/v1/ledger/balances',
      'GET /api/v1/person/u-2',
      'GET /api/v1/person/u-2/full',
      'GET /api/v1/discover/businesses/biz-1/availability?checkIn=2026-12-20',
      'GET /api/v1/discover/campaigns/eligible?category=STAY&city=Goa',
      'POST /api/v1/discover/events',
      'POST /api/v1/discover/reviews/rev-1/report',
      'GET /api/v1/discover/traveler/conversations',
    ],
  );
});

test('ROAD-202: localVendorApi and localServicesApi cover all 21 Phase 2 Vendor and Services endpoints', async () => {
  installBrowserEnv();
  const requests = mockFetchRecorder();

  const { localVendorApi } = loadTsModule<{
    localVendorApi: {
      register: (d: Record<string, unknown>) => Promise<unknown>;
      getVerification: (id: string) => Promise<unknown>;
      getCompleteness: (id: string) => Promise<unknown>;
      getAnalytics: (id: string, tf?: string) => Promise<unknown>;
      updateProfile: (d: Record<string, unknown>) => Promise<unknown>;
      updateMediaOrder: (mId: string, order: number) => Promise<unknown>;
      setMediaCover: (mId: string) => Promise<unknown>;
      reorderMedia: (bId: string, updates: Array<{ id: string; sortOrder: number }>) => Promise<unknown>;
      updateService: (sId: string, d: Record<string, unknown>) => Promise<unknown>;
      getOfferDetail: (oId: string) => Promise<unknown>;
      updateOffer: (oId: string, d: Record<string, unknown>) => Promise<unknown>;
      getReservationDetail: (rId: string) => Promise<unknown>;
      getOverview: (id: string) => Promise<unknown>;
      getFreshness: (id: string) => Promise<unknown>;
    };
  }>('src/api/vendor.ts');

  const { localServicesApi } = loadTsModule<{
    localServicesApi: {
      getServiceTypes: (cat?: string) => Promise<unknown>;
      getPublicBusinessServices: (bId: string) => Promise<unknown>;
      getBusinessServicesByType: (bId: string, type: string) => Promise<unknown>;
      createBusinessService: (bId: string, d: Record<string, unknown>) => Promise<unknown>;
      manageBusinessServices: (bId: string) => Promise<unknown>;
      updateService: (sId: string, d: Record<string, unknown>) => Promise<unknown>;
      deleteService: (sId: string) => Promise<unknown>;
    };
  }>('src/api/master.ts');

  await localVendorApi.register({ email: 'host@wakeru.test', password: 'password123' });
  await localVendorApi.getVerification('biz-1');
  await localVendorApi.getCompleteness('biz-1');
  await localVendorApi.getAnalytics('biz-1', '30d');
  await localVendorApi.updateProfile({ phone: '+919999999999' });
  await localVendorApi.updateMediaOrder('med-1', 2);
  await localVendorApi.setMediaCover('med-1');
  await localVendorApi.reorderMedia('biz-1', [{ id: 'med-1', sortOrder: 0 }]);
  await localVendorApi.updateService('svc-1', { serviceName: 'Deluxe Room' });
  await localVendorApi.getOfferDetail('off-1');
  await localVendorApi.updateOffer('off-1', { title: 'Monsoon Deal' });
  await localVendorApi.getReservationDetail('res-1');
  await localVendorApi.getOverview('biz-1');
  await localVendorApi.getFreshness('biz-1');

  await localServicesApi.getServiceTypes('stay');
  await localServicesApi.getPublicBusinessServices('biz-1');
  await localServicesApi.getBusinessServicesByType('biz-1', 'room');
  await localServicesApi.createBusinessService('biz-1', { serviceName: 'Suite' });
  await localServicesApi.manageBusinessServices('biz-1');
  await localServicesApi.updateService('svc-1', { serviceName: 'Suite XL' });
  await localServicesApi.deleteService('svc-1');

  assert.deepEqual(
    requests.map((r) => `${r.method} ${r.url}`),
    [
      'POST /api/v1/vendor/register',
      'GET /api/v1/vendor/businesses/biz-1/verification',
      'GET /api/v1/vendor/businesses/biz-1/completeness',
      'GET /api/v1/vendor/businesses/biz-1/analytics?timeframe=30d',
      'PATCH /api/v1/vendor/me',
      'PATCH /api/v1/vendor/media/med-1/order',
      'PATCH /api/v1/vendor/media/med-1/cover',
      'PATCH /api/v1/vendor/businesses/biz-1/media/reorder',
      'PATCH /api/v1/vendor/services/svc-1',
      'GET /api/v1/vendor/offers/off-1',
      'PUT /api/v1/vendor/offers/off-1',
      'GET /api/v1/vendor/reservations/res-1',
      'GET /api/v1/vendor/businesses/biz-1/overview',
      'GET /api/v1/vendor/businesses/biz-1/freshness',
      'GET /api/v1/services/types?category=stay',
      'GET /api/v1/services/businesses/biz-1',
      'GET /api/v1/services/businesses/biz-1/type/room',
      'POST /api/v1/services/businesses/biz-1',
      'GET /api/v1/services/businesses/biz-1/manage',
      'PUT /api/v1/services/svc-1',
      'DELETE /api/v1/services/svc-1',
    ],
  );
});

test('generic vendor COMPLETE never uses booking ID as a reservation or falls back to another mutation',async()=>{
  installBrowserEnv();
  const requests=mockFetchRecorder();
  const {localVendorApi,vendorApi}=loadTsModule<typeof import('../../src/api/vendor')>('src/api/vendor.ts');
  await assert.rejects(localVendorApi.updateBookingRequestStatus('booking-only','COMPLETED'),(error:unknown)=>(error as {code?:string;status?:number}).code==='RESERVATION_COMPLETION_REQUIRES_RESERVATION'&&(error as {status?:number}).status===409);
  await assert.rejects(vendorApi.reviewBookingRequest('booking-only','complete'),(error:unknown)=>(error as {code?:string}).code==='RESERVATION_COMPLETION_REQUIRES_RESERVATION');
  assert.equal(requests.length,0);
  await localVendorApi.updateBookingRequestStatus('booking-only','DECLINED');
  assert.deepEqual(requests.map(r=>[r.method,r.url,JSON.parse(r.body)]),[['PATCH','/api/v1/vendor/booking-requests/booking-only',{action:'decline'}]]);
});

test('scoped dashboard summary strict actual envelope and explicit no-retry vendor booking action',async()=>{
  installBrowserEnv();
  const {localVendorApi}=loadTsModule<typeof import('../../src/api/vendor')>('src/api/vendor.ts');
  const calls:Array<{method:string;region:string|null;key:string|null;body:string}>=[];
  let mode:'invalid'|'restricted'|'mutation-failure'='invalid';
  globalThis.fetch=(async(_input,init)=>{
    const headers=new Headers(init?.headers);
    calls.push({method:init?.method||'GET',region:headers.get('X-Region-Code'),key:headers.get('Idempotency-Key'),body:typeof init?.body==='string'?init.body:''});
    if(mode==='mutation-failure')return Response.json({success:false,error:{code:'FIXTURE_UNCERTAIN',message:'Synthetic booking outcome unknown'}},{status:503});
    if(mode==='invalid')return Response.json({success:true,data:{businessesCount:0,pendingRequestsTotal:0}});
    return Response.json({success:true,data:{todayNewRequests:0,pendingRequestsTotal:0,upcomingBookings:0,monthEarningsMinor:null,currency:null,financialSummaryAccess:'restricted',averageRating:null,totalReviews:0,unreadMessages:0,businessesCount:0,verifiedCount:0,underReviewCount:0}});
  }) as typeof fetch;
  await assert.rejects(localVendorApi.getDashboardSummary({regionCode:'US',signal:new AbortController().signal}),/contract mismatch/i);
  mode='restricted';
  const parsed=await localVendorApi.getDashboardSummary({regionCode:'US',signal:new AbortController().signal});
  assert.equal(parsed.businessesCount,0);assert.equal(parsed.pendingRequestsTotal,null);assert.equal(parsed.currency,null);
  assert.deepEqual(calls.map(c=>c.region),['US','US']);
  calls.length=0;mode='mutation-failure';
  const key='7a54a9d2-772c-415c-abe6-c56c7604f5aa';
  await assert.rejects(localVendorApi.updateBookingRequestStatus('request','ACCEPTED',undefined,{regionCode:'US',skipRetry:true,skipAuthRefresh:true,idempotencyKey:key},{expectedStatus:'pending',expectedVersion:4}),/Synthetic booking outcome unknown/);
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0],{method:'PATCH',region:'US',key,body:JSON.stringify({action:'accept',expectedStatus:'pending',expectedVersion:4})});
});
