import { test, expect, type BrowserContext } from '@playwright/test';

const LOCAL = 'http://127.0.0.1:3219';
const materials = ['solid', 'glass', 'soft', 'outlined'] as const;
type Material = typeof materials[number];
const surfaceClass: Record<Material, string> = { solid: 'card-solid', glass: 'glass-panel', soft: 'card-soft', outlined: 'card-outlined' };

async function fixture(context: BrowserContext, theme: 'light' | 'dark', wallpaper: boolean, material: Material) {
  const user = { id: 'fixture-appearance', _id: 'fixture-appearance', displayName: 'Appearance Fixture', name: 'Appearance Fixture',
    email: 'fixture@example.test', role: 'user', roles: ['user'], activeMode: 'customer',
    preferences: { theme, defaultCurrency: 'INR', language: 'en', timezone: 'UTC',
      appearance: { themePreset: theme, backgroundType: wallpaper ? 'image' : 'color',
        backgroundImage: wallpaper ? 'cover_1' : null, backgroundBlur: 0, cardSurfaceStyle: material, seasonalThemesEnabled: false } } };
  await context.addCookies([{ name: 'wakeru_access_token', value: 'fixture_appearance', url: LOCAL }]);
  await context.addInitScript(() => localStorage.setItem('wakeru_consent_preferences_v1', JSON.stringify({ hasRecordedDecision: true, source: 'banner', updatedAt: new Date().toISOString(), location: false, camera: false, contacts: false, marketing: false, analytics: false })));
  await context.route('**/*', async route => {
    const url = new URL(route.request().url()), path = url.pathname;
    if (url.origin !== LOCAL) {
      if (route.request().resourceType() === 'image') return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#607e80"/><path d="M0 0 L800 300 L0 600 Z" fill="#cde0da"/></svg>' });
      return route.abort();
    }
    if (!path.startsWith('/api/')) return route.continue();
    if (route.request().method() !== 'GET') return route.fulfill({ status: 405, json: { success: false } });
    if (path.includes('/auth/me')) return route.fulfill({ json: { success: true, data: { user, vendor: null, hasVendorAccount: false, regionCode: 'IN' } } });
    if (path.includes('/readiness')) return route.fulfill({ json: { ready: true, status: 'ready' } });
    if (path.includes('/seasonal-theme')) return route.fulfill({ json: { success: true, data: { theme: null } } });
    if (path.endsWith('/friends')) return route.fulfill({ json: { success: true, data: { friends: [], count: 0 } } });
    if (path.endsWith('/friends/requests')) return route.fulfill({ json: { success: true, data: { requests: [], count: 0 } } });
    if (path.endsWith('/friends/trip-invites')) return route.fulfill({ json: { success: true, data: { invites: [], count: 0 } } });
    if (path.endsWith('/friends/suggestions')) return route.fulfill({ json: { success: true, data: { suggestions: [] } } });
    if (path.includes('/dashboard')) return route.fulfill({ json: { success: true, data: { balances: { baseCurrency:'INR', totalOwed:0, totalLent:0, netBalance:0 }, activeTrips:[], recentlyCompleted:[], categories:[], monthlyTrend:[], recentExpenses:[], pendingActions:[], quickStats:{activeTripsCount:0, upcomingTripsCount:0,totalSpentBase:0} } } });
    return route.fulfill({ json: { success: true, data: {} } });
  });
}

for (const width of [390, 1280]) for (const theme of ['light', 'dark'] as const) for (const wallpaper of [false, true]) for (const material of materials) {
  test(`appearance ${width}px ${theme} wallpaper=${wallpaper} ${material}`, async ({ page, context, baseURL }, testInfo) => {
    test.skip(baseURL !== LOCAL, 'Use the isolated local theme fixture');
    await fixture(context, theme, wallpaper, material);
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/dashboard');
    await expect(page.locator('html')).toHaveAttribute('data-card-style', material);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const dashboard = page.getByRole('button', { name: 'Search trips' }).locator('xpath=ancestor::section[1]');
    await expect(dashboard).toBeVisible();
    await expect.poll(() => dashboard.evaluate(el => getComputedStyle(el).backdropFilter !== 'none')).toBe(material === 'glass');
    await expect(dashboard).toHaveClass(new RegExp('(?:^|\\s)' + surfaceClass[material] + '(?:\\s|$)'));
    await expect.poll(() => page.evaluate(() => localStorage.getItem('cardSurfaceStyle'))).toBe(material);
    await page.goto('/friends');
    const friends = page.getByRole('tablist', { name: 'Friends sections' }).locator('xpath=ancestor::section[1]');
    await expect(friends).toBeVisible();
    await expect(friends).toHaveClass(new RegExp('(?:^|\\s)' + surfaceClass[material] + '(?:\\s|$)'));
    await expect.poll(() => friends.evaluate(el => getComputedStyle(el).backdropFilter !== 'none')).toBe(material === 'glass');
    const kpi = page.getByText('Active connections', { exact: true }).locator('xpath=ancestor::div[contains(@class,"card-") or contains(@class,"glass-panel")][1]');
    await expect(kpi).toHaveClass(new RegExp('(?:^|\\s)' + surfaceClass[material] + '(?:\\s|$)'));
    // A matching class alone is not sufficient: compare the resolved CSS paint.
    const paint = (element: Element) => { const style = getComputedStyle(element); return [style.backgroundColor, style.backgroundImage, style.backdropFilter]; };
    expect(await friends.evaluate(paint)).toEqual(await kpi.evaluate(paint));
    if (material === 'outlined') await expect(friends).toHaveCSS('border-top-width', '2px');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    if (wallpaper && material === 'glass') await page.screenshot({ path: testInfo.outputPath('friends.png') });
  });
}
