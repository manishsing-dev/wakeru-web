import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { QueryClient } from '@tanstack/react-query';
import { apiClient, setLogoutInFlight, setRegionCode } from '../../src/api/client.ts';
import { queryKeys } from '../../src/hooks/queryKeys.ts';
import {
  getActiveQueryScope,
  setActiveQueryRegion,
  setActiveQueryScope,
} from '../../src/lib/queryScope.ts';

const originalFetch = globalThis.fetch;
const originalWindow = globalThis.window;

function installBrowserWindow() {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: { origin: 'https://wakeru.test' } },
  });
}

test.afterEach(() => {
  setLogoutInFlight(false);
  setRegionCode('IN');
  setActiveQueryScope(null, 'IN');
  globalThis.fetch = originalFetch;
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: originalWindow,
  });
});

test('apiClient deduplicates concurrent identical GET requests and still allows subsequent manual refreshes', async () => {
  installBrowserWindow();
  let fetchCount = 0;

  globalThis.fetch = (async () => {
    fetchCount += 1;
    await new Promise((r) => setTimeout(r, 15));
    return Response.json({
      success: true,
      data: { trip: { _id: 'trip-1', callNumber: fetchCount } },
    });
  }) as typeof fetch;

  const [first, second] = await Promise.all([
    apiClient.get<{ data: { trip: { _id: string; callNumber: number } } }>('trips/trip-1'),
    apiClient.get<{ data: { trip: { _id: string; callNumber: number } } }>('trips/trip-1'),
  ]);

  assert.equal(fetchCount, 1);
  assert.equal(first.data?.trip.callNumber, 1);
  assert.equal(second.data?.trip.callNumber, 1);

  // Subsequent sequential GET (e.g. manual Refresh) issues a fresh network call.
  const refreshed = await apiClient.get<{ data: { trip: { _id: string; callNumber: number } } }>(
    'trips/trip-1',
  );
  assert.equal(fetchCount, 2);
  assert.equal(refreshed.data?.trip.callNumber, 2);
});

test('apiClient isolates in-flight GET deduplication across regions', async () => {
  installBrowserWindow();
  let fetchCount = 0;

  globalThis.fetch = (async (_input, init) => {
    fetchCount += 1;
    const region = new Headers(init?.headers).get('X-Region-Code');
    await new Promise((r) => setTimeout(r, 15));
    return Response.json({ success: true, data: { region } });
  }) as typeof fetch;

  setRegionCode('IN');
  const inPromise = apiClient.get<{ data: { region: string } }>('trips/shared');
  setRegionCode('EU');
  const euPromise = apiClient.get<{ data: { region: string } }>('trips/shared');

  const [inRes, euRes] = await Promise.all([inPromise, euPromise]);
  assert.equal(fetchCount, 2);
  assert.equal(inRes.data?.region, 'IN');
  assert.equal(euRes.data?.region, 'EU');
});

test('private query keys are scoped by userId and region to prevent cross-account or cross-region leakage', () => {
  setActiveQueryScope('user-alpha', 'IN');
  assert.deepEqual(getActiveQueryScope(), { userId: 'user-alpha', region: 'IN' });
  const keyAlphaIn = queryKeys.trips.detail('trip-goa');
  const keyDashboardAlphaIn = queryKeys.dashboard.full({ sections: 'balances,trips' });

  setActiveQueryScope('user-beta', 'IN');
  const keyBetaIn = queryKeys.trips.detail('trip-goa');
  assert.notDeepEqual(keyAlphaIn, keyBetaIn);

  setActiveQueryRegion('EU');
  const keyBetaEu = queryKeys.trips.detail('trip-goa');
  assert.notDeepEqual(keyBetaIn, keyBetaEu);
  assert.notDeepEqual(
    keyDashboardAlphaIn,
    queryKeys.dashboard.full({ sections: 'balances,trips' }),
  );
});

test('stale-only live refetch skips fresh queries and refetches only stale active queries', async () => {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
      },
    },
  });

  let freshCalls = 0;
  let staleCalls = 0;

  const observerFresh = await client.fetchQuery({
    queryKey: ['trips', 'fresh-check'],
    queryFn: async () => {
      freshCalls += 1;
      return { ok: true };
    },
    staleTime: 30_000,
  });
  assert.deepEqual(observerFresh, { ok: true });

  await client.fetchQuery({
    queryKey: ['settlements', 'stale-check'],
    queryFn: async () => {
      staleCalls += 1;
      return { ok: true };
    },
    staleTime: 30_000,
  });

  // Mark only the settlement query stale (simulating edit or expiry), leaving trips fresh.
  await client.invalidateQueries({
    queryKey: ['settlements', 'stale-check'],
    refetchType: 'none',
  });

  const liveTopKeys = new Set(['trips', 'settlements']);
  await client.refetchQueries({
    predicate: (query) => liveTopKeys.has(String(query.queryKey[0])) && query.isStale(),
    type: 'all',
  });

  assert.equal(freshCalls, 1);
  assert.equal(staleCalls, 2);
});

test('waterfall regressions remain eliminated in frontend providers, hooks, and screen modules', () => {
  const root = resolve(process.cwd());
  const read = (rel: string) => readFileSync(resolve(root, rel), 'utf8');

  const providers = read('src/app/providers.tsx');
  assert.match(providers, /staleTime:\s*30_000/);
  assert.match(providers, /refetchOnWindowFocus:\s*false/);

  const useSocket = read('src/hooks/useSocket.ts');
  assert.doesNotMatch(useSocket, /invalidateQueries/);
  assert.match(useSocket, /query\.isStale\(\)/);

  const journey = read('src/hooks/useUserJourneyState.ts');
  assert.doesNotMatch(journey, /useMyTrips/);
  assert.match(journey, /sections:\s*'balances,trips,analytics,actions'/);

  const tripDetails = read('src/app/(traveler)/trips/[id]/TripDetailsClient.tsx');
  assert.doesNotMatch(tripDetails, /refetchInterval:\s*activeTab === 'Members'/);
  assert.doesNotMatch(tripDetails, /window\.addEventListener\('focus'/);

  const prep = read('src/app/(traveler)/trips/[id]/TravelPlanPreparationSections.tsx');
  assert.doesNotMatch(prep, /useUrgentChecklist\(/);

  const hooksToCheck = [
    'src/hooks/useNotifications.ts',
    'src/hooks/useSettlements.ts',
  ];
  for (const rel of hooksToCheck) {
    assert.doesNotMatch(read(rel), /refetchOnWindowFocus:\s*'always'/);
  }
});
