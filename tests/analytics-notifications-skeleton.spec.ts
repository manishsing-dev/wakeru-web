import { expect, test, type BrowserContext, type Route } from '@playwright/test';

const USER = 'fixture-skeleton-user';
const fixtureData = {
  summary: { baseCurrency: 'INR', totalSpent: 1000, totalExpenses: 2, averagePerExpense: 500, averagePerDay: 50, medianExpense: 500 },
  currency: 'INR', categories: [{ category: 'food', totalAmount: 600, count: 1 }, { category: 'transport', totalAmount: 400, count: 1 }],
  monthlySpending: [{ month: '2026-11', totalAmount: 400 }, { month: '2026-12', totalAmount: 600 }], tripBreakdown: [],
};
const notificationRows = [
  { _id: 'fixture-notice-1', userId: USER, type: 'EXPENSE_ADDED', title: 'Fixture trip expense update', message: 'An expense was added.', isRead: false, createdAt: '2026-12-29T10:00:00Z' },
  { _id: 'fixture-notice-2', userId: USER, type: 'FRIEND_ACCEPTED', title: 'Fixture travel companion update', message: 'A companion joined.', isRead: true, createdAt: '2026-12-29T09:00:00Z' },
];
function deferred() {
  let resolve!: () => void;
  const wait = new Promise<void>(r => { resolve = r; });
  return { wait, resolve };
}
async function fixture(context: BrowserContext, baseURL: string | undefined, handle: (route: Route) => Promise<boolean>) {
  if (!baseURL || !['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)) throw new Error('Skeleton regression requires isolated loopback');
  const origin = new URL(baseURL).origin;
  const writes: string[] = [];
  const user = { id: USER, _id: USER, name: 'Skeleton Fixture', displayName: 'Skeleton Fixture', role: 'user', roles: ['user'], activeMode: 'customer', email: 'skeleton@example.test', preferences: { theme: 'dark', defaultCurrency: 'INR', timezone: 'UTC', appearance: { themePreset: 'dark', cardSurfaceStyle: 'glass', backgroundType: 'color' } } };
  await context.addCookies([{ name: 'wakeru_access_token', value: 'qa-skeleton-session', url: origin }]);
  await context.addInitScript(() => localStorage.setItem('wakeru_consent_preferences_v1', JSON.stringify({ hasRecordedDecision: true, source: 'banner', updatedAt: new Date().toISOString(), location: false, camera: false, contacts: false, marketing: false, analytics: false })));
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const ok = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (route.request().method() !== 'GET') { writes.push(url.pathname); return route.fulfill({ status: 405, json: { success: false } }); }
    if (url.pathname.includes('/auth/me')) return ok({ user, vendor: null, hasVendorAccount: false, regionCode: 'IN' });
    if (url.pathname.includes('/readiness')) return route.fulfill({ json: { ready: true, status: 'ready' } });
    if (url.pathname.includes('/seasonal-theme')) return ok({ theme: null });
    if (url.pathname.includes('/users/consent')) return ok({ consent: { essential: true, hasRecordedDecision: true, source: 'settings', updatedAt: '2026-12-28T00:00:00Z', location: false, camera: false, contacts: false, marketing: false, analytics: false } });
    if (url.pathname.includes('/users/preferences')) return ok({ preferences: user.preferences });
    if (url.pathname.includes('/notifications/unread-count')) return ok({ unreadCount: 1 });
    if (url.pathname.includes('/notifications/stats')) return ok({ stats: [{ _id: 'GENERAL', total: 2, unread: 1 }] });
    if (await handle(route)) return;
    return ok({});
  });
  return writes;
}

test('analytics keeps real range controls and shaped charts while loading; no stale period or false empty on retry', async ({ page, context, baseURL }, testInfo) => {
  let gate = deferred();
  let hold = true, fail = false, userRequests = 0;
  const writes = await fixture(context, baseURL, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.includes('/analytics/yearly/')) { await route.fulfill({ json: { success: true, data: { currency: 'INR', totalSpent: 10000, totalExpenses: 10, monthlyBreakdown: [], categories: [] } } }); return true; }
    if (!path.includes('/analytics/user')) return false;
    userRequests++;
    if (hold) await gate.wait;
    if (fail) await route.fulfill({ status: 503, json: { success: false, message: 'Fixture request unavailable' } });
    else await route.fulfill({ json: { success: true, data: fixtureData } });
    return true;
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/analytics', { waitUntil: 'domcontentloaded' });
  const loading = page.getByTestId('analytics-loading-content');
  await expect(page.getByRole('heading', { name: 'Spending Analytics' })).toBeVisible();
  await expect(page.getByRole('tab', { name: '3M', exact: true })).toBeVisible();
  await expect(loading).toBeVisible();
  await expect(loading.getByTestId('analytics-kpi-placeholder')).toHaveCount(5);
  await expect(loading.getByTestId('analytics-chart-placeholder')).toHaveCount(2);
  const cards = loading.getByTestId('analytics-kpi-placeholder');
  expect((await cards.nth(4).boundingBox())!.y).toBeCloseTo((await cards.nth(0).boundingBox())!.y, 0);
  await expect(page.getByText('No Monthly Data', { exact: true })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('analytics-loading-desktop.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await cards.nth(2).boundingBox())!.y).toBeGreaterThan((await cards.nth(0).boundingBox())!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({ path: testInfo.outputPath('analytics-loading-mobile.png') });
  hold = false; gate.resolve();
  const chart = page.getByRole('figure', { name: 'Monthly spend trend' });
  await expect(chart).toBeVisible();
  await expect(loading).toHaveCount(0);
  // New period: header and range control remain mounted, prior data is never used.
  gate = deferred(); hold = true; fail = true;
  await page.getByRole('tab', { name: '1M', exact: true }).click();
  await expect(loading).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Spending Analytics' })).toBeVisible();
  await expect(page.getByRole('tab', { name: '1M', exact: true })).toBeVisible();
  await expect(chart).toHaveCount(0);
  await expect(page.getByText('No Monthly Data', { exact: true })).toHaveCount(0);
  hold = false; gate.resolve();
  await expect(page.getByRole('heading', { name: 'Unable to load spending analytics' })).toBeVisible();
  await expect(loading).toHaveCount(0);
  await expect(page.getByText(/No other period is substituted/)).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Retry analytics' }).click();
  await expect(chart).toBeVisible();
  // Cached refresh must keep the verified selected-period chart visible.
  gate = deferred(); hold = true; fail = true;
  const beforeRefresh = userRequests;
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect.poll(() => userRequests).toBeGreaterThan(beforeRefresh);
  await expect(chart).toBeVisible();
  await expect(loading).toHaveCount(0);
  hold = false; gate.resolve();
  await expect(page.getByText('Refresh failed. Showing last loaded figures for the selected period, not current totals.', { exact: true })).toBeVisible();
  await expect(chart).toBeVisible();
  await expect(loading).toHaveCount(0);
  fail = false;
  await page.getByRole('button', { name: 'Retry analytics' }).click();
  await expect(page.getByText(/Refresh failed. Showing last loaded figures/)).toHaveCount(0);
  await expect(chart).toBeVisible();
  expect(writes).toEqual([]);
});

test('notifications use the same responsive card grid, accurate loading copy and safe retry', async ({ page, context, baseURL }, testInfo) => {
  let gate = deferred(), hold = true, fail = false, listRequests = 0;
  const writes = await fixture(context, baseURL, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path !== '/api/v1/notifications') return false;
    listRequests++;
    if (hold) await gate.wait;
    if (fail) await route.fulfill({ status: 503, json: { success: false, message: 'Fixture feed unavailable' } });
    else await route.fulfill({ json: { success: true, data: { notifications: notificationRows, viewerId: USER, unreadCount: 1, asOf: '2026-12-29T11:00:00Z', pagination: { total: 2, page: 1, limit: 50, pages: 1, hasMore: false } } } });
    return true;
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/notifications', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('main').getByRole('heading', { name: 'Notifications' })).toBeVisible();
  await expect(page.getByText('Loading notification counts…')).toBeVisible();
  const loading = page.getByTestId('notification-grid-skeleton');
  await expect(loading).toBeVisible();
  await expect(loading.getByTestId('notification-card-placeholder')).toHaveCount(4);
  await expect(page.getByText('No notifications', { exact: true })).toHaveCount(0);
  const cards = loading.getByTestId('notification-card-placeholder');
  expect((await cards.nth(1).boundingBox())!.y).toBeGreaterThan((await cards.nth(0).boundingBox())!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({ path: testInfo.outputPath('notifications-loading-mobile.png') });
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await cards.nth(1).boundingBox())!.y).toBeCloseTo((await cards.nth(0).boundingBox())!.y, 0);
  await page.screenshot({ path: testInfo.outputPath('notifications-loading-desktop.png') });
  hold = false; gate.resolve();
  const notice = page.getByText('Fixture trip expense update', { exact: true });
  await expect(notice).toBeVisible();
  await expect(loading).toHaveCount(0);
  await expect(page.getByText('1 unread update', { exact: true })).toBeVisible();
  // Refresh with cached data keeps the verified feed visible until failure.
  gate = deferred(); hold = true; fail = true;
  const beforeRefresh = listRequests;
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect.poll(() => listRequests).toBeGreaterThan(beforeRefresh);
  await expect(notice).toBeVisible();
  await expect(loading).toHaveCount(0);
  hold = false; gate.resolve();
  await expect(page.getByRole('heading', { name: 'Unable to load notifications' })).toBeVisible();
  await expect(page.getByText('No notifications', { exact: true })).toHaveCount(0);
  fail = false;
  await page.getByRole('button', { name: 'Try Again' }).click();
  await expect(notice).toBeVisible();
  await expect(loading).toHaveCount(0);
  expect(writes).toEqual([]);
});
