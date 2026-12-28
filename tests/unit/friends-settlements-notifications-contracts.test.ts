import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { reviewNotificationDestination } from '../../src/lib/notificationReview.ts';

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
    URL,
    URLSearchParams,
    crypto: globalThis.crypto,
    setTimeout,
    clearTimeout,
  });

  return mod.exports as T;
}

interface RecordedCall {
  method: string;
  url: string;
  body?: unknown;
}

async function withMockFetch(
  fn: (calls: RecordedCall[]) => Promise<void>,
): Promise<void> {
  const calls: RecordedCall[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const rawBody = typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body;
    calls.push({
      method: (init?.method || 'GET').toUpperCase(),
      url: String(input),
      body: rawBody,
    });
    return new Response(JSON.stringify({ success: true, data: {} }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    await fn(calls);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test('friendsApi supports toUserId or email, cancelRequest DELETE, mute POST, and trip-invite/respond', async () => {
  const { friendsApi } = loadTsWithAliases<{
    friendsApi: {
      sendRequest: (
        target: string | { toUserId?: string; email?: string; message?: string },
        message?: string,
      ) => Promise<unknown>;
      cancelRequest: (requestId: string) => Promise<unknown>;
      muteFriend: (friendUserId: string, mute?: boolean) => Promise<unknown>;
      respondToTripInvite: (data: {
        tripId: string;
        response: 'interested' | 'going' | 'maybe' | 'declined';
        inviterUid: string;
      }) => Promise<unknown>;
    };
  }>('src/api/friends.ts');

  await withMockFetch(async (calls) => {
    await friendsApi.sendRequest({ email: 'traveler@example.com', message: 'Hi!' });
    await friendsApi.sendRequest('uid-123', 'Let us split');
    await friendsApi.cancelRequest('req-456');
    await friendsApi.muteFriend('uid-123', true);
    await friendsApi.respondToTripInvite({
      tripId: '507f1f77bcf86cd799439011',
      response: 'going',
      inviterUid: 'uid-999',
    });

    assert.equal(calls.length, 5);
    assert.deepEqual(
      { method: calls[0].method, path: calls[0].url, body: calls[0].body },
      {
        method: 'POST',
        path: '/api/v1/friends/request',
        body: { email: 'traveler@example.com', message: 'Hi!' },
      },
    );
    assert.deepEqual(
      { method: calls[1].method, path: calls[1].url, body: calls[1].body },
      {
        method: 'POST',
        path: '/api/v1/friends/request',
        body: { toUserId: 'uid-123', message: 'Let us split' },
      },
    );
    assert.deepEqual(
      { method: calls[2].method, path: calls[2].url },
      { method: 'DELETE', path: '/api/v1/friends/request/req-456' },
    );
    assert.deepEqual(
      { method: calls[3].method, path: calls[3].url, body: calls[3].body },
      {
        method: 'POST',
        path: '/api/v1/friends/uid-123/mute',
        body: { mute: true },
      },
    );
    assert.deepEqual(
      { method: calls[4].method, path: calls[4].url, body: calls[4].body },
      {
        method: 'POST',
        path: '/api/v1/friends/trip-invite/respond',
        body: {
          tripId: '507f1f77bcf86cd799439011',
          response: 'going',
          inviterUid: 'uid-999',
        },
      },
    );
  });

  assert.throws(() => friendsApi.sendRequest({}), /toUserId or email is required/);
});

test('FriendsClient uses valid singular /friends/request, POST mute, and /friends/trip-invite/respond contracts', () => {
  const source = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/(traveler)/friends/FriendsClient.tsx'),
    'utf-8',
  );
  const activeSource = source.slice(0, source.indexOf('// \'use client\';'));

  assert.equal(activeSource.includes("apiClient.post('/friends/requests'"), false);
  assert.equal(activeSource.includes('`/friends/requests/'), false);
  assert.equal(activeSource.includes('`/friends/trip-invites/'), false);
  assert.equal(activeSource.includes('apiClient.patch(`/friends/'), false);

  assert.equal(activeSource.includes("'/friends/request'"), true);
  assert.equal(activeSource.includes('`/friends/request/${requestId}/accept`'), true);
  assert.equal(activeSource.includes('`/friends/request/${requestId}/decline`'), true);
  assert.equal(activeSource.includes('apiClient.delete(`/friends/request/${requestId}`)'), true);
  assert.equal(activeSource.includes('apiClient.post(`/friends/${userId}/mute`, { mute: isMuted })'), true);
  assert.equal(activeSource.includes("'/friends/trip-invite/respond'"), true);
});

test('Notifications hook does not swallow errors silently and NotificationsClient handles backend actionUrl & actionButtons', () => {
  const hookSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/hooks/useNotifications.ts'),
    'utf-8',
  );
  const useNotifBlock = hookSource.slice(
    hookSource.indexOf('export function useNotifications('),
    hookSource.indexOf('export function useUnreadCount('),
  );
  assert.equal(useNotifBlock.includes('catch {'), false);

  const clientSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/(traveler)/notifications/NotificationsClient.tsx'),
    'utf-8',
  );
  assert.equal(clientSource.includes('item.actionUrl || payload.actionUrl'), true);
  assert.equal(clientSource.includes('normalizeNotificationActionUrl('), true);
  const routes = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/trustedUpdateLink.ts'), 'utf-8');
  assert.equal(routes.includes('/settlements/${settleMatch[1]}'), true);
  assert.equal(routes.includes('/expenses/${expenseMatch[1]}'), true);
  // Requests are now reviewed in their dedicated, currently authorized workspace.
  assert.equal(reviewNotificationDestination({type:'FRIEND_REQUEST',isActionable:true,data:{requestId:'req'}}), '/friends');
  assert.equal(reviewNotificationDestination({type:'TRIP_INVITATION',isActionable:true,data:{invitationId:'inv',tripId:'trip'}}), '/invitations');
  assert.equal(reviewNotificationDestination({type:'TRIP_JOIN_REQUEST',isActionable:true,data:{requestId:'req',tripId:'trip'}}), '/requests');
  assert.equal(clientSource.includes('router.push(route)'), true);
  const friends = fs.readFileSync(path.resolve(process.cwd(),'src/app/(traveler)/friends/FriendsClient.tsx'),'utf-8');
  assert.equal(friends.includes('friendsService.acceptRequest'), true);
  assert.equal(friends.includes('friendsService.declineRequest'), true);
  assert.equal(friends.includes('friendsService.respondTripInvite'), true);
  const payment = {type:'SETTLEMENT_REQUEST',isActionable:true,data:{tripId:'trip',transactionId:'txn',claimId:'claim'},actionButtons:[{action:'confirm_payment'}]};
  assert.equal(reviewNotificationDestination(payment), '/settlements/trip');
  assert.equal(reviewNotificationDestination({...payment,actionButtons:[{action:'mark_paid'}]}), null);
  assert.equal(clientSource.includes('settlementsApi.confirmTransaction'), true);
  assert.equal(clientSource.includes('await refetch()'), true);
});

test('TripSettlementClient excludes confirmed transactions from owed/receivable totals and reads backend history fields', () => {
  const source = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/(traveler)/settlements/[tripId]/TripSettlementClient.tsx'),
    'utf-8',
  );

  assert.equal(source.includes('.filter((t) => isOutstandingSettlement(t.status))'), true);
  // Runtime status helper coverage in settlement-export-status-wak.test.ts now
  // also asserts unknown/missing status is excluded rather than treated as pending.
  assert.equal(source.includes('entry.amount ?? entry.amountBase'), true);
  assert.equal(source.includes('entry.timestamp || entry.createdAt'), true);
  assert.equal(source.includes('entry.notes || entry.metadata?.notes || entry.metadata?.reason'), true);
});

test('dashboardApi exposes modular section endpoints alongside getDashboard', async () => {
  const { dashboardApi } = loadTsWithAliases<{
    dashboardApi: {
      getDashboard: (params?: Record<string, unknown>) => Promise<unknown>;
      getSummary: () => Promise<unknown>;
      getBalances: () => Promise<unknown>;
      getTrips: () => Promise<unknown>;
      getAnalytics: () => Promise<unknown>;
      getActions: () => Promise<unknown>;
    };
  }>('src/api/dashboard.ts');

  await withMockFetch(async (calls) => {
    await dashboardApi.getDashboard({ sections: 'summary,balances', refresh: '1' });
    await dashboardApi.getSummary();
    await dashboardApi.getBalances();
    await dashboardApi.getTrips();
    await dashboardApi.getAnalytics();
    await dashboardApi.getActions();

    assert.equal(calls.length, 6);
    assert.equal(calls[0].url, '/api/v1/dashboard?sections=summary%2Cbalances&refresh=1');
    assert.equal(calls[1].url, '/api/v1/dashboard/summary');
    assert.equal(calls[2].url, '/api/v1/dashboard/balances');
    assert.equal(calls[3].url, '/api/v1/dashboard/trips');
    assert.equal(calls[4].url, '/api/v1/dashboard/analytics');
    assert.equal(calls[5].url, '/api/v1/dashboard/actions');
  });
});

test('NotificationsClient respects isActionable === false and handles inline reject_payment', () => {
  const clientSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/(traveler)/notifications/NotificationsClient.tsx'),
    'utf-8',
  );
  const payment = {type:'SETTLEMENT_REQUEST',isActionable:true,data:{tripId:'trip',transactionId:'txn',claimId:'claim'},actionButtons:[{action:'reject_payment'}]};
  assert.equal(reviewNotificationDestination(payment), '/settlements/trip');
  assert.equal(reviewNotificationDestination({...payment,isActionable:false}), null);
  assert.equal(reviewNotificationDestination({...payment,data:{...payment.data,claimStatus:'rejected'}}), null);
  assert.equal(clientSource.includes('fresh.actionButtons?.some(b=>b.action===action)'), true);
  assert.equal(clientSource.includes("action!=='reject_payment'"), true);
  assert.equal(clientSource.includes('settlementsApi.rejectPayment'), true);
  assert.equal(clientSource.includes('resolveNotificationLocally'), true);
});

test('tripsApi and financeApi support modular travelPlan & finance dashboard section endpoints', async () => {
  const { tripsApi } = loadTsWithAliases<{
    tripsApi: {
      getTravelPlan: (tripId: string, params?: { sections?: string }) => Promise<unknown>;
      getTravelPlanOverview: (tripId: string) => Promise<unknown>;
      getTravelPlanSection: (tripId: string, section: string) => Promise<unknown>;
    };
  }>('src/api/trips.ts');
  const { financeApi } = loadTsWithAliases<{
    financeApi: {
      getDashboard: (params?: { month?: string; sections?: string }) => Promise<unknown>;
      getDashboardSection: (section: string, params?: { month?: string }) => Promise<unknown>;
    };
  }>('src/api/finance.ts');

  await withMockFetch(async (calls) => {
    await tripsApi.getTravelPlan('trip_1', { sections: 'overview,budget' });
    await tripsApi.getTravelPlanOverview('trip_1');
    await tripsApi.getTravelPlanSection('trip_1', 'itinerary');
    await financeApi.getDashboard({ month: '2026-12', sections: 'budget,summary' });
    await financeApi.getDashboardSection('budget', { month: '2026-12' });

    assert.equal(calls.length, 5);
    assert.equal(calls[0].url, '/api/v1/trips/trip_1/plan?sections=overview%2Cbudget');
    assert.equal(calls[1].url, '/api/v1/trips/trip_1/plan/overview');
    assert.equal(calls[2].url, '/api/v1/trips/trip_1/plan/section/itinerary');
    assert.equal(calls[3].url, '/api/v1/finance/dashboard?month=2026-12&sections=budget%2Csummary');
    assert.equal(calls[4].url, '/api/v1/finance/dashboard/budget?month=2026-12');
  });
});

test('expensesApi supports summary/full view mode and ExpensesTabClient fetches full expense details on click', async () => {
  const { expensesApi } = loadTsWithAliases<{
    expensesApi: {
      getMyExpenses: (params?: { view?: 'summary' | 'full' }) => Promise<unknown>;
      getTripExpenses: (tripId: string, params?: { view?: 'summary' | 'full' }) => Promise<unknown>;
      getExpense: (expenseId: string) => Promise<unknown>;
    };
  }>('src/api/expenses.ts');

  await withMockFetch(async (calls) => {
    await expensesApi.getMyExpenses({ view: 'summary' });
    await expensesApi.getTripExpenses('trip_1', { view: 'full' });
    await expensesApi.getExpense('exp_1');

    assert.equal(calls.length, 3);
    assert.equal(calls[0].url, '/api/v1/expenses/mine?view=summary');
    assert.equal(calls[1].url, '/api/v1/expenses/trip/trip_1?view=full');
    assert.equal(calls[2].url, '/api/v1/expenses/exp_1');
  });

  const tabSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/(traveler)/expenses/ExpensesTabClient.tsx'),
    'utf-8',
  );
  assert.equal(tabSource.includes('useExpense(selectedId)'), true);

  const timelineSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/(traveler)/trips/[id]/TripExpenseTimeline.tsx'),
    'utf-8',
  );
  assert.equal(timelineSource.includes('expense.splitCount'), true);
});

test('tripsApi, useTrips, and receiptsApi pass summary/includeStats query params cleanly', async () => {
  const { tripsApi } = loadTsWithAliases<{
    tripsApi: {
      getMyTrips: (params?: { view?: 'summary' | 'full'; includeStats?: 'true' | 'false'; limit?: number }) => Promise<unknown>;
    };
  }>('src/api/trips.ts');
  const { receiptsApi } = loadTsWithAliases<{
    receiptsApi: {
      getReceipts: (params?: { view?: 'summary' | 'full' }) => Promise<unknown>;
    };
  }>('src/api/receipts.ts');

  await withMockFetch(async (calls) => {
    await tripsApi.getMyTrips({ limit: 1, includeStats: 'false' });
    await receiptsApi.getReceipts({ view: 'summary' });

    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, '/api/v1/trips?limit=1&includeStats=false');
    assert.equal(calls[1].url, '/api/v1/receipts?view=summary');
  });

  const receiptClientSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/(traveler)/receipts/ReceiptsClient.tsx'),
    'utf-8',
  );
  assert.equal(receiptClientSource.includes('receipt.lineItemCount'), true);
});


test('Expenses only requests the authorized dashboard balances subset, not the full dashboard', () => {
  const source = fs.readFileSync(path.resolve(process.cwd(),'src/app/(traveler)/expenses/ExpensesTabClient.tsx'),'utf-8');
  // Ignore historical commented implementation; test the active component.
  const active = source.split('// import { useDashboard }')[0];
  assert.match(active,/useDashboardBalances\(\)/);
  assert.doesNotMatch(active,/\buseDashboard\(\)/);
  assert.match(active,/dashData\?\.balances/);
  const hook = fs.readFileSync(path.resolve(process.cwd(),'src/hooks/useDashboard.ts'),'utf-8');
  assert.match(hook,/dashboardApi\.getBalances\(filters\)/);
  assert.match(hook,/sameNotificationScope\(scope,currentCollaborationScope\(\)\)/);
  assert.match(hook,/readDashboardResponse\(response,required\)/);
});
