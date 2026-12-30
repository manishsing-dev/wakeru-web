import { expect, test } from '@playwright/test';

const USER = 'fixture-search-user';
const ok = (data: unknown) => ({ success: true, data });
const user = {
  id: USER, _id: USER, name: 'Search Fixture', displayName: 'Search Fixture',
  role: 'user', roles: ['user'], activeMode: 'customer', email: 'search@example.test',
  preferences: { theme: 'light', defaultCurrency: 'INR', timezone: 'UTC',
    appearance: { themePreset: 'light', cardSurfaceStyle: 'glass', backgroundType: 'color' } },
};

test('scoped travel search: branded initial and short states, real results, empty vs unavailable, responsive and read-only', async ({ page, context, baseURL }, testInfo) => {
  if (!baseURL || !['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)) throw new Error('Travel search regression requires isolated loopback');
  const origin = new URL(baseURL).origin;
  const writes: string[] = [], searchTerms: string[] = [];
  let resolveSearch!: () => void;
  const searchGate = new Promise<void>(resolve => { resolveSearch = resolve; });
  await context.addCookies([{ name: 'wakeru_access_token', value: 'qa-search-session', url: origin }]);
  await context.addInitScript(() => localStorage.setItem('wakeru_consent_preferences_v1', JSON.stringify({
    hasRecordedDecision: true, source: 'banner', updatedAt: '2026-12-28T00:00:00Z',
    location: false, camera: false, contacts: false, marketing: false, analytics: false,
  })));
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const success = (data: unknown) => route.fulfill({ json: ok(data) });
    if (route.request().method() !== 'GET') {
      writes.push(url.pathname);
      return route.fulfill({ status: 405, json: { success: false } });
    }
    if (url.pathname.includes('/auth/me')) return success({ user, vendor: null, hasVendorAccount: false, regionCode: 'IN' });
    if (url.pathname.includes('/readiness')) return route.fulfill({ json: { ready: true, status: 'ready' } });
    if (url.pathname.includes('/seasonal-theme')) return success({ theme: null });
    if (url.pathname.includes('/users/consent')) return success({ consent: {
      essential: true, hasRecordedDecision: true, source: 'settings', updatedAt: '2026-12-28T00:00:00Z',
      location: false, camera: false, contacts: false, marketing: false, analytics: false,
    } });
    if (url.pathname.includes('/users/preferences')) return success({ preferences: user.preferences });
    if (url.pathname.includes('/notifications/unread-count')) return success({ unreadCount: 0 });
    if (url.pathname.endsWith('/trips')) {
      const term = url.searchParams.get('searchName');
      if (term) {
        searchTerms.push(term);
        if (term === 'goa') await searchGate;
        if (term === 'offline') return route.fulfill({ status: 503, json: { success: false, message: 'Fixture unavailable' } });
        return success({
          trips: term === 'goa' ? [
            { _id: 'fixture-own-trip', title: 'Goa fixture weekend', destination: 'Goa', ownerId: USER },
            { _id: 'fixture-foreign-trip', title: 'Goa foreign private trip', destination: 'Goa', ownerId: 'fixture-other-user' },
          ] : [],
          pagination: { page: 1, totalPages: 1, hasMore: false },
        });
      }
      return success({ trips: [], pagination: { page: 1, totalPages: 0, total: 0 } });
    }
    return success({});
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/search', { waitUntil: 'domcontentloaded' });
  const workspace = page.locator('main.workspace-page');
  const input = workspace.getByLabel('Search my trips', { exact: true });
  const initial = workspace.getByRole('heading', { name: 'Where did you go?' });
  const brand = workspace.locator('[data-wakeru-brand-mark="true"]');
  await expect(workspace.getByRole('heading', { name: 'Search travel', exact: true })).toBeVisible();
  await expect(initial).toBeVisible();
  await expect(brand).toBeVisible();
  await expect(brand).toHaveAttribute('src', '/brand/wakeru-mark-v1.webp');
  await expect.poll(() => brand.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('search-desktop.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(initial).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({ path: testInfo.outputPath('search-mobile.png') });

  await input.fill('G');
  await expect(workspace.getByRole('heading', { name: 'Keep typing' })).toBeVisible();
  // Wait out the actual 300ms debounce to prove short queries make no search call.
  await page.waitForTimeout(450);
  expect(searchTerms).toEqual([]);
  await input.fill('Goa');
  await expect(workspace.getByRole('heading', { name: 'Searching your workspace…' })).toBeVisible();
  await expect.poll(() => searchTerms.includes('goa')).toBe(true);
  resolveSearch();
  await expect(workspace.getByText('Goa fixture weekend', { exact: true })).toBeVisible();
  await expect(workspace.getByText('Goa foreign private trip', { exact: true })).toHaveCount(0);
  await expect(workspace.getByRole('button', { name: 'Search within', exact: true })).toBeVisible();
  await expect(workspace.getByRole('button', { name: 'Previous', exact: true })).toBeDisabled();
  await expect(workspace.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();

  await input.fill('Ladakh');
  await expect(workspace.getByRole('heading', { name: 'No matches on this page' })).toBeVisible();
  await expect(workspace.getByText('Goa fixture weekend', { exact: true })).toHaveCount(0);
  await input.fill('Offline');
  await expect(workspace.getByText('This source could not be verified. Retry search.', { exact: true })).toBeVisible();
  await expect(workspace.getByRole('heading', { name: 'No matches on this page' })).toHaveCount(0);
  await expect(workspace.getByText('Goa fixture weekend', { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await input.fill('');
  await expect(initial).toBeVisible();
  expect(writes).toEqual([]);
});
