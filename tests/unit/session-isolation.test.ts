import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  APIError,
  apiClient,
  setLogoutInFlight,
  subscribeSessionExpired,
} from '../../src/api/client.ts';
import { clearClientSessionData } from '../../src/lib/sessionCleanup.ts';
import { useWishlistStore } from '../../src/stores/wishlist.store.ts';
import { refreshSessionTokensWithCoordinator } from '../../src/server/refreshCoordinator.ts';

const originalFetch = globalThis.fetch;
const originalWindow = globalThis.window;

function createStorageMock(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
}

test.afterEach(() => {
  setLogoutInFlight(false);
  globalThis.fetch = originalFetch;
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: originalWindow,
  });
});

test('clearClientSessionData wipes user-scoped localStorage, sessionStorage, and wishlist store', () => {
  const localMock = createStorageMock({
    'wakeru:voucher_bookings_v1': '{"b1":{}}',
    'wakeru:vouchers_v1': '{"v1":{}}',
    wakeru_saved_venues_v1: '["v1"]',
    wakeru_saved_venues: '["v_legacy"]',
    wakeru_wishlist_ids_v1: '["v1"]',
    wakeru_last_active_mode: 'vendor',
    dismiss_onboarding: 'true',
    crew_invited: 'true',
    balances_checked: 'true',
    wakeru_community_feed_IN: '{"blueprints":[]}',
    wakeru_community_detail_goa: '{"title":"Goa"}',
    themePreset: 'dark',
  });
  const sessionMock = createStorageMock({
    wakeru_pending_receipt: '{"total":500}',
  });

  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      location: { origin: 'https://wakeru.test' },
      localStorage: localMock,
      sessionStorage: sessionMock,
    },
  });

  useWishlistStore.getState().setFavorites(['venue_1', 'venue_2']);
  assert.deepEqual(useWishlistStore.getState().favoriteIds, ['venue_1', 'venue_2']);

  clearClientSessionData({
    onBeforeClear: () => useWishlistStore.getState().clearFavorites(),
  });

  assert.equal(localMock.getItem('wakeru:voucher_bookings_v1'), null);
  assert.equal(localMock.getItem('wakeru:vouchers_v1'), null);
  assert.equal(localMock.getItem('wakeru_saved_venues_v1'), null);
  assert.equal(localMock.getItem('wakeru_saved_venues'), null);
  assert.equal(localMock.getItem('wakeru_wishlist_ids_v1'), null);
  assert.equal(localMock.getItem('wakeru_last_active_mode'), null);
  assert.equal(localMock.getItem('dismiss_onboarding'), null);
  assert.equal(localMock.getItem('crew_invited'), null);
  assert.equal(localMock.getItem('balances_checked'), null);
  assert.equal(localMock.getItem('wakeru_community_feed_IN'), null);
  assert.equal(localMock.getItem('wakeru_community_detail_goa'), null);
  assert.equal(sessionMock.getItem('wakeru_pending_receipt'), null);
  assert.deepEqual(useWishlistStore.getState().favoriteIds, []);
  // Non-PII UI theme preference remains untouched
  assert.equal(localMock.getItem('themePreset'), 'dark');
});

test('apiClient emits sessionExpired when a protected 401 fails refresh-token', async () => {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: { origin: 'https://wakeru.test' } },
  });

  let expiredEvents = 0;
  const unsubscribe = subscribeSessionExpired(() => {
    expiredEvents += 1;
  });

  globalThis.fetch = (async (input) => {
    const url = String(input);
    if (url.includes('/auth/refresh-token')) {
      return Response.json(
        { success: false, error: { code: 'UNAUTHORIZED', message: 'Refresh expired' } },
        { status: 401 },
      );
    }
    return Response.json(
      { success: false, error: { code: 'UNAUTHORIZED', message: 'Access expired' } },
      { status: 401 },
    );
  }) as typeof fetch;

  try {
    await assert.rejects(apiClient.get('/dashboard'), (error: unknown) => {
      assert.ok(error instanceof APIError);
      assert.equal(error.status, 401);
      return true;
    });
    assert.equal(expiredEvents, 1);
  } finally {
    unsubscribe();
  }
});

test('apiClient preserves the local session on transient refresh 503 and surfaces the real error', async () => {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: { origin: 'https://wakeru.test' } },
  });
  let events = 0;
  const unsubscribe = subscribeSessionExpired(() => { events++; });
  let attempts = 0;
  globalThis.fetch = (async (input) => {
    if (String(input).includes('/auth/refresh-token')) {
      return Response.json({ success: false, error: {
        code: 'REFRESH_COORDINATION_NOT_CONFIGURED', message: 'Session refresh is temporarily unavailable.',
      } }, { status: 503 });
    }
    attempts++;
    return Response.json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Access expired' } }, {status:401});
  }) as typeof fetch;
  try {
    await assert.rejects(apiClient.get('/dashboard'), (err: unknown) => {
      assert.ok(err instanceof APIError);
      assert.equal(err.status, 503);
      assert.equal(err.code, 'REFRESH_COORDINATION_NOT_CONFIGURED');
      return true;
    });
    assert.equal(events, 0);
    assert.equal(attempts, 1);
  } finally {
    unsubscribe();
  }
});

test('apiClient skips refresh attempts while logout is in flight', async () => {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: { origin: 'https://wakeru.test' } },
  });

  let refreshCalled = false;
  setLogoutInFlight(true);

  globalThis.fetch = (async (input) => {
    const url = String(input);
    if (url.includes('/auth/refresh-token')) {
      refreshCalled = true;
    }
    return Response.json(
      { success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } },
      { status: 401 },
    );
  }) as typeof fetch;

  await assert.rejects(apiClient.get('/trips'), (error: unknown) => {
    assert.ok(error instanceof APIError);
    assert.equal(error.status, 401);
    return true;
  });
  assert.equal(refreshCalled, false);
});

test('AuthContext and BFF auth/me enforce React Query clearing and refresh restoration', () => {
  const root = resolve(process.cwd());
  const authCtxSrc = readFileSync(resolve(root, 'src/features/auth/AuthContext.tsx'), 'utf8');
  const authMeSrc = readFileSync(resolve(root, 'src/app/api/v1/auth/me/route.ts'), 'utf8');
  const travelerLayoutSrc = readFileSync(resolve(root, 'src/app/(traveler)/layout.tsx'), 'utf8');

  assert.ok(authCtxSrc.includes('queryClient.clear()'), 'AuthContext must clear React Query cache');
  assert.ok(authCtxSrc.includes('clearClientSessionData()'), 'AuthContext must wipe client session data');
  assert.ok(authCtxSrc.includes('authEpochRef'), 'AuthContext must guard against stale async initAuth');
  assert.ok(authMeSrc.includes('refreshSessionTokens'), 'BFF /auth/me must restore session via refreshToken');
  assert.ok(authMeSrc.includes('no-store'), 'BFF /auth/me must disable caching');
  assert.ok(travelerLayoutSrc.includes("router.replace(`/login"), 'Traveler layout must redirect unauthenticated users');
});

test('WEB-02: useSocket is wired at the authenticated TravelerShell boundary with coalesced polling state', () => {
  const root = resolve(process.cwd());
  const travelerLayoutSrc = readFileSync(resolve(root, 'src/app/(traveler)/layout.tsx'), 'utf8');
  const useSocketSrc = readFileSync(resolve(root, 'src/hooks/useSocket.ts'), 'utf8');

  assert.ok(travelerLayoutSrc.includes("import { useSocket } from '@/hooks/useSocket';"));
  assert.ok(travelerLayoutSrc.includes('useSocket();'));
  assert.ok(useSocketSrc.includes('LIVE_FEED_COOLDOWN_MS'));
  assert.ok(useSocketSrc.includes('isConnected: false'));
  assert.ok(useSocketSrc.includes("transport: 'polling' as const"));
});

test('WEB-04: refreshSessionTokens deduplicates concurrent refreshes and attaches BFF HMAC proof', async () => {
  const prevSecret = process.env.WAKERU_BFF_REFRESH_SECRET;
  const secret = 'test-bff-refresh-coordination-secret-32chars!';
  process.env.WAKERU_BFF_REFRESH_SECRET = secret;

  let calls = 0;
  let capturedProof: string | null = null;
  const refreshToken = 'rt-concurrent-fixture-token';
  const expectedProof = createHmac('sha256', secret)
    .update(`wakeru-bff-refresh-v1:${refreshToken}`)
    .digest('hex');

  let releaseFetch!: () => void;
  const gate = new Promise<void>((resolveGate) => {
    releaseFetch = resolveGate;
  });

  globalThis.fetch = (async (_input, init) => {
    calls += 1;
    const headers = new Headers(init?.headers);
    capturedProof = headers.get('X-Wakeru-Bff-Refresh-Proof');
    await gate;
    return Response.json({
      success: true,
      data: {
        tokens: {
          accessToken: 'at-rotated-1',
          refreshToken: 'rt-rotated-1',
        },
      },
    });
  }) as typeof fetch;

  try {
    const p1 = refreshSessionTokensWithCoordinator(refreshToken, 'IN', 'https://api.wakeru.test/api/v1', 'production');
    const p2 = refreshSessionTokensWithCoordinator(refreshToken, 'IN', 'https://api.wakeru.test/api/v1', 'production');
    await new Promise((r) => setTimeout(r, 10));
    releaseFetch();
    const [r1, r2] = await Promise.all([p1, p2]);

    assert.equal(calls, 1);
    assert.equal(capturedProof, expectedProof);
    assert.equal(r1.tokens?.accessToken, 'at-rotated-1');
    assert.equal(r2.tokens?.refreshToken, 'rt-rotated-1');
  } finally {
    if (prevSecret === undefined) {
      delete process.env.WAKERU_BFF_REFRESH_SECRET;
    } else {
      process.env.WAKERU_BFF_REFRESH_SECRET = prevSecret;
    }
  }
});
