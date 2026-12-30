import { test, expect, type BrowserContext } from '@playwright/test';

const WALLPAPER = '/wallpapers/wakeru-mountain-night.webp';
type Mode = 'light' | 'dark';
type Material = 'glass' | 'solid' | 'outlined';

async function fixture(context: BrowserContext, base: string, theme: Mode, material: Material, wallpaper: boolean) {
  const writes: string[] = [];
  const backgroundType = wallpaper ? 'image' : 'default';
  const user = {
    _id: 'fixture-sessions', id: 'fixture-sessions', displayName: 'Fixture Traveler',
    email: 'fixture@example.test', role: 'user', roles: ['user'], activeMode: 'customer',
    preferences: {
      theme, defaultCurrency: 'INR', language: 'en', timezone: 'UTC',
      appearance: { themePreset: theme, backgroundType, backgroundImage: 'wakeru-mountain-night',
        backgroundBlur: 0, cardStyle: material, cardSurfaceStyle: material },
    },
  };
  await context.addCookies([{ name: 'wakeru_access_token', value: 'qa_session_canvas', url: base }]);
  await context.addInitScript(({ theme, material, backgroundType }) => {
    localStorage.setItem('themeMode', theme);
    localStorage.setItem('themePreset', theme);
    localStorage.setItem('backgroundType', backgroundType);
    localStorage.setItem('backgroundImage', 'wakeru-mountain-night');
    localStorage.setItem('cardStyle', material);
    localStorage.setItem('cardSurfaceStyle', material);
    localStorage.setItem('wakeru-card-style-explicit', '1');
    localStorage.setItem('wakeru_consent_preferences_v1', JSON.stringify({
      hasRecordedDecision: true, source: 'settings', updatedAt: new Date().toISOString(),
      location: false, camera: false, contacts: false, marketing: false, analytics: false,
    }));
  }, { theme, material, backgroundType });
  const origin = new URL(base).origin;
  await context.route('**/*', route => {
    const url = new URL(route.request().url()), path = url.pathname, method = route.request().method();
    if (url.origin !== origin) return route.abort();
    if (!path.startsWith('/api/')) return route.continue();
    if (method !== 'GET' && method !== 'HEAD') {
      writes.push(method + ' ' + path);
      return route.fulfill({ status: 405, json: { success: false, message: 'Read-only local fixture' } });
    }
    if (path.endsWith('/auth/me')) return route.fulfill({ json: { success: true, data: { user, regionCode: 'IN' } } });
    if (path.endsWith('/users/consent')) return route.fulfill({ json: { success: true, data: { consent: {
      essential: true, hasRecordedDecision: true, source: 'settings', updatedAt: new Date().toISOString(),
      location: false, camera: false, contacts: false, marketing: false, analytics: false,
    } } } });
    if (path.endsWith('/auth/sessions')) return route.fulfill({ json: { success: true, data: {
      sessions: [
        { token: 'synthetic-current', device: 'Windows Chrome', ip: '192.0.2.1', location: 'Fixture', lastActive: '2026-01-01T12:00:00Z', isCurrent: true },
        { token: 'synthetic-other', device: 'Android Wakeru', ip: '192.0.2.2', location: 'Fixture', lastActive: '2026-01-01T10:00:00Z', isCurrent: false },
      ],
    } } });
    if (path.includes('/readiness')) return route.fulfill({ json: { success: true, status: 'ready', ready: true } });
    if (path.includes('/config/seasonal-theme')) return route.fulfill({ json: { success: true, data: { theme: null } } });
    return route.fulfill({ json: { success: true, data: {} } });
  });
  return writes;
}

for (const row of [
  { width: 1440, theme: 'dark', material: 'glass', wallpaper: true },
  { width: 1440, theme: 'dark', material: 'solid', wallpaper: true },
  { width: 390, theme: 'light', material: 'outlined', wallpaper: true },
  { width: 390, theme: 'dark', material: 'outlined', wallpaper: false },
  { width: 1440, theme: 'light', material: 'solid', wallpaper: false },
] as const) {
  test('active sessions inherits workspace canvas: ' + JSON.stringify(row), async ({ page, context, baseURL }) => {
    const base = baseURL ?? '';
    test.skip(!/^http:\/\/(localhost|127\.0\.0\.1):\d+\/?$/.test(base), 'Read-only loopback fixture only');
    const writes = await fixture(context, base, row.theme, row.material, row.wallpaper);
    await page.setViewportSize({ width: row.width, height: 900 });
    await page.goto('/profile/sessions', { waitUntil: 'domcontentloaded' });
    const heading = page.getByText('Active Sessions & Devices', { exact: true });
    await expect(heading).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', row.theme);
    await expect(page.locator('html')).toHaveAttribute('data-card-style', row.material);
    const table = page.getByRole('region', { name: 'Signed-in devices table' });
    await expect(table).toBeVisible();
    await expect(table.getByText('Windows', { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(table.getByText('Android', { exact: true }).filter({ visible: true })).toBeVisible();
    const pageSurface = page.locator('main .workspace-page');
    await expect(pageSurface).toHaveCount(1);
    // No page-owned opaque viewport/canvas anywhere inside the shell content.
    const chain = await pageSurface.evaluate(el => {
      const result: Array<{ tag: string; color: string; background: string }> = [];
      let node: Element | null = el;
      while (node) {
        const s = getComputedStyle(node);
        result.push({ tag: node.tagName, color: s.backgroundColor, background: s.backgroundImage });
        if (node.tagName === 'MAIN') break;
        node = node.parentElement;
      }
      return result;
    });
    expect(chain.at(-1)?.tag).toBe('MAIN');
    expect(chain.every(n => n.color === 'rgba(0, 0, 0, 0)' && n.background === 'none')).toBe(true);
    const wallpaper = page.locator('img[src="' + WALLPAPER + '"]');
    await expect(wallpaper).toHaveCount(row.wallpaper ? 1 : 0);
    if (row.wallpaper) await expect.poll(() => wallpaper.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    const kpi = page.getByText('ACTIVE SESSIONS', { exact: true }).locator('xpath=ancestor::div[contains(@class,"appearance-border-emphasis")][1]');
    await expect(kpi).toHaveClass(row.material === 'glass' ? /glass-panel/ : row.material === 'solid' ? /card-solid/ : /card-outlined/);
    // Existing session table retains its deliberate readable raised surface.
    expect(await table.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    // No sign-out or revocation operation was performed.
    expect(writes).toEqual([]);
  });
}
