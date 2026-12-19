import { test, expect, type Route } from '@playwright/test';

import path from 'node:path';
import fs from 'node:fs';
const SCRATCH_DIR = path.join(process.cwd(), 'test-results', 'appearance-screenshots');
const BASE_URL = 'http://localhost:3116';

const XMAS_THEME = {
  id: 'sthm_xmas_2026',
  slug: 'christmas-2026',
  name: 'Christmas 2026 Holiday Theme',
  presetKey: 'christmas',
  targetSurface: 'both',
  wallpaperKey: null,
  wallpaperUrl: null,
  wallpaperMeta: null,
  circlePattern: {
    enabled: true,
    style: 'geometric-orbit',
    opacity: 0.72,
    density: 'balanced',
    ornamentCircles: true,
  },
  accentPreset: 'christmas',
  decorations: {
    treeEnabled: true,
    treeScale: 'md',
    ornamentCount: 5,
    snowDots: true,
    dashboardIntensity: 'subtle',
  },
  startsAt: new Date(Date.now() - 60_000).toISOString(),
  endsAt: new Date(Date.now() + 86_400_000).toISOString(),
  version: 1,
};

test.describe('Seasonal Themes (Landing, Dashboard Light/Dark, Desktop/390px Mobile & Admin)', () => {
  test('renders Christmas preset on landing & dashboard (light/dark, desktop/390px mobile), honors wallpaper/opt-out, and supports admin workflow', async ({
    browser,
    context,
    page,
    baseURL,
  }) => {
    test.skip(baseURL !== BASE_URL, 'Use the isolated appearance Playwright config');
    const hydrationErrors: string[] = [];
    page.on('console', message => {
      if (/hydration failed|tree hydrated|hydration-mismatch/i.test(message.text())) {
        hydrationErrors.push(message.text().slice(0, 180));
      }
    });
    await context.addInitScript(() => localStorage.setItem('wakeru_consent_preferences_v1', JSON.stringify({ hasRecordedDecision: true, source: 'banner', updatedAt: new Date().toISOString(), location: false, camera: false, contacts: false, marketing: false, analytics: false })));
    fs.mkdirSync(SCRATCH_DIR, { recursive: true });
    // Deliberately use local existing art as a test response only; remote image availability is tested separately.
    await page.route(/https:\/\/(images\.pexels\.com|i\.pinimg\.com)\//, async route => {
      if (route.request().url().includes('pinimg')) return route.abort('failed');
      const files = ['image.png', 'heroImg.png', 'image copy.png'];
      const index = Number(route.request().url().match(/photos\/(\d+)/)?.[1] || 0) % files.length;
      return route.fulfill({ path: path.join(process.cwd(), 'public', files[index]), contentType: 'image/png' });
    });
    let liveLandingTheme: typeof XMAS_THEME | null = { ...XMAS_THEME };
    let liveDashboardTheme: typeof XMAS_THEME | null = { ...XMAS_THEME };
    let userAppearance: Record<string, unknown> = {
      themePreset: 'light',
      backgroundType: 'color',
      backgroundColor: null,
      backgroundImage: null,
      backgroundBlur: 50,
      backgroundImagePosition: { x: 0, y: 0, scale: 1 },
      backgroundPattern: { enabled: false, style: 'geometric-orbit' },
      seasonalThemesEnabled: true,
    };
    let userThemeMode = 'light';
    let userRole: 'user' | 'admin' = 'admin';

    const publications: { startsAt: string | null; endsAt: string }[] = [];
    const themesDb: Array<typeof XMAS_THEME & {
      status: string; timezone: string; publishedAt: string | null; disabledAt: string | null;
      rollbackOfThemeId: string | null; createdBy: string; publishedBy: string | null;
      disabledBy: string | null; updatedBy: string; createdAt: string; updatedAt: string;
    }> = [
      {
        ...XMAS_THEME,
        status: 'active',
        timezone: 'Asia/Kolkata',
        publishedAt: new Date().toISOString(),
        disabledAt: null,
        rollbackOfThemeId: null,
        createdBy: 'usr_admin',
        publishedBy: 'usr_admin',
        disabledBy: null,
        updatedBy: 'usr_admin',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];
    const auditLogsDb = [
      {
        id: 'sthmlog_1',
        themeId: 'sthm_xmas_2026',
        action: 'published',
        actorUserId: 'usr_admin',
        actorEmail: 'admin@wakeru.test',
        previousStatus: 'draft',
        nextStatus: 'active',
        targetSurface: 'both',
        metadata: null,
        createdAt: new Date().toISOString(),
      },
    ];

    const handleApi = async (route: Route) => {
      const url = route.request().url();
      const method = route.request().method();

      if (url.includes('/api/readiness')) return route.fulfill({ json: { ready: true } });
      if (url.includes('/api/v1/config/seasonal-theme/dashboard')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, data: { theme: liveDashboardTheme } }),
        });
      }

      if (url.includes('/api/v1/config/seasonal-theme')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, data: { theme: liveLandingTheme } }),
        });
      }

      if ((url.includes('/api/v1/auth/me') || url.includes('/api/v1/users/preferences')) && ['PATCH', 'PUT'].includes(method)) {
        const body = route.request().postDataJSON();
        if (body.appearance) userAppearance = { ...userAppearance, ...body.appearance };
        return route.fulfill({ json: { success: true, data: {} } });
      }
      if (url.includes('/api/v1/auth/me')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: {
              user: {
                _id: 'usr_qa',
                id: 'usr_qa',
                name: 'Manish',
                displayName: 'Manish',
                email: userRole === 'admin' ? 'admin@wakeru.test' : 'traveler@wakeru.test',
                role: userRole,
                roles: [userRole],
                activeMode: 'customer',
                preferences: {
                  theme: userThemeMode,
                  defaultCurrency: 'INR',
                  language: 'en',
                  timezone: 'Asia/Kolkata',
                  appearance: userAppearance,
                },
              },
              vendor: null,
              hasVendorAccount: false,
              regionCode: 'IN',
            },
          }),
        });
      }

      if (url.includes('/api/v1/dashboard/summary') || url.includes('/api/v1/dashboard')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: {
              balances: [],
              activeTrips: [],
              recentlyCompleted: [],
              categories: [],
              monthlyTrend: [],
              recentExpenses: [],
              pendingActions: [],
              quickStats: { activeTripsCount: 0, upcomingTripsCount: 0, totalSpentBase: 0 },
            },
          }),
        });
      }

      if (url.includes('/api/v1/admin/seasonal-themes') && method === 'GET') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: {
              themes: themesDb,
              auditLogs: auditLogsDb,
              presets: [
                {
                  presetKey: 'christmas',
                  label: 'Christmas',
                  description: 'Christmas preset',
                  defaultName: 'Christmas Holiday Theme',
                  accentPreset: 'christmas',
                  circlePattern: XMAS_THEME.circlePattern,
                  decorations: XMAS_THEME.decorations,
                },
                {
                  presetKey: 'default',
                  label: 'Wakeru Default',
                  description: 'Clean default',
                  defaultName: 'Default Atmosphere',
                  accentPreset: 'minimal-frost',
                  circlePattern: {
                    enabled: true,
                    style: 'geometric-orbit',
                    opacity: 0.55,
                    density: 'minimal',
                    ornamentCircles: false,
                  },
                  decorations: {
                    treeEnabled: false,
                    treeScale: 'sm',
                    ornamentCount: 0,
                    snowDots: false,
                    dashboardIntensity: 'minimal',
                  },
                },
              ],
              accents: [
                { key: 'christmas', label: 'Christmas Pine & Cranberry', description: '', primaryHex: '#166534', secondaryHex: '#be123c', goldHex: '#d97706' },
                { key: 'minimal-frost', label: 'Minimal Frost', description: '', primaryHex: '#0f766e', secondaryHex: '#334155', goldHex: '#94a3b8' },
              ],
              curatedWallpapers: [
                { id: 'cover_12', label: 'Alpine Cabin', previewHint: 'Winter pine' },
                { id: 'cover_6', label: 'Twilight Pines', previewHint: 'Calm dusk' },
              ],
              defaultTimezone: 'Asia/Kolkata',
            },
          }),
        });
      }

      if (url.endsWith('/api/v1/admin/seasonal-themes') && method === 'POST') {
        const body = route.request().postDataJSON();
        const created = { ...themesDb[0], ...body, id: body.scheduleOnCreate ? 'scheduled_qa' : 'immediate_qa', status: body.scheduleOnCreate ? 'scheduled' : 'draft', publishedAt: null };
        themesDb.push(created);
        return route.fulfill({ json: { success: true, data: { theme: created } } });
      }
      if (url.endsWith('/api/v1/admin/seasonal-themes/immediate_qa/publish') && method === 'POST') {
        const body = route.request().postDataJSON();
        publications.push(body);
        const theme = themesDb.find(t => t.id === 'immediate_qa')!;
        Object.assign(theme, body, { status: 'active', publishedAt: new Date().toISOString() });
        return route.fulfill({ json: { success: true, data: { theme } } });
      }
      if (url.includes('/api/v1/admin/seasonal-themes') && url.endsWith('/rollback') && method === 'POST') {
        themesDb[0] = { ...themesDb[0], status: 'disabled', disabledAt: new Date().toISOString() };
        liveLandingTheme = null;
        liveDashboardTheme = null;
        auditLogsDb.unshift({
          id: `sthmlog_${Date.now()}`,
          themeId: 'sthm_xmas_2026',
          action: 'rolled_back',
          actorUserId: 'usr_qa',
          actorEmail: 'admin@wakeru.test',
          previousStatus: 'active',
          nextStatus: 'disabled',
          targetSurface: 'both',
          metadata: null,
          createdAt: new Date().toISOString(),
        });
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, data: { disabled: themesDb[0], restored: null } }),
        });
      }

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: {} }),
      });
    };
    await page.route('**/api/**', handleApi);

    // 1. Landing Hero (Desktop 1280x800 + Mobile 390x844)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    const rejectConsent = page.getByRole('button', { name: 'Reject non-essential' });
    if (await rejectConsent.isVisible().catch(() => false)) {
      await rejectConsent.click();
    }
    await expect(page.locator('[data-seasonal-theme="christmas"][data-seasonal-surface="landing"]')).toBeVisible();
    await page.screenshot({ path: `${SCRATCH_DIR}/landing-christmas-desktop.png` });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('[data-seasonal-theme="christmas"][data-seasonal-surface="landing"]')).toBeVisible();
    await page.screenshot({ path: `${SCRATCH_DIR}/landing-christmas-mobile.png` });

    await page.setViewportSize({ width: 360, height: 800 });
    await page.screenshot({ path: `${SCRATCH_DIR}/landing-christmas-360.png` });

    // 2. Signed-in Dashboard (Light Desktop, Dark Desktop, Dark 390px Mobile)
    await context.addCookies([
      { name: 'wakeru_access_token', value: 'qa_admin_token', url: BASE_URL },
    ]);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/dashboard');
    await expect(page.locator('[data-seasonal-theme="christmas"][data-seasonal-surface="dashboard"]')).toBeVisible();
    await page.screenshot({ path: `${SCRATCH_DIR}/dashboard-christmas-light-desktop.png` });

    // Switch user mode to Dark and verify seasonal theme remains high contrast in dark mode
    userThemeMode = 'dark';
    userAppearance = { ...userAppearance, themePreset: 'dark' };
    await page.evaluate(() => {
      window.localStorage.setItem('themeMode', 'dark');
      window.localStorage.setItem('themePreset', 'dark');
    });
    await page.goto('/dashboard');
    await expect(page.locator('[data-seasonal-theme="christmas"][data-seasonal-surface="dashboard"]')).toBeVisible();
    await page.screenshot({ path: `${SCRATCH_DIR}/dashboard-christmas-dark-desktop.png` });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/dashboard');
    await expect(page.locator('[data-seasonal-theme="christmas"][data-seasonal-surface="dashboard"]')).toBeVisible();
    await page.screenshot({ path: `${SCRATCH_DIR}/dashboard-christmas-dark-mobile.png` });

    // Actual appearance gallery: preview is local, cancel preserves saved value, apply then reset.
    userThemeMode = 'light';
    userAppearance = { ...userAppearance, themePreset: 'light', backgroundType: 'image', backgroundImage: 'cover_94' };
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto('/appearance');
    await page.getByText('Backdrop & Wallpaper', { exact: true }).click();
    await expect(page.getByRole('region', { name: 'Wallpaper gallery' })).toBeVisible();
    await page.getByRole('button', { name: 'Nature', exact: true }).click();
    const preview = page.getByRole('button', { name: 'Preview Autumn road' });
    await preview.click();
    await expect(page.getByText('Preview only')).toBeVisible();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('backgroundImage'))).toBe('cover_94');
    await page.getByRole('button', { name: 'Cancel preview' }).click();
    await expect(page.getByText('Current wallpaper')).toBeVisible();
    await preview.click();
    await expect(page.getByRole('button', { name: 'Apply wallpaper' })).toBeEnabled();
    await page.getByRole('button', { name: 'Apply wallpaper' }).click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('backgroundImage'))).toBe('cover_95');
    const gallery = page.getByRole('region', { name: 'Wallpaper gallery' });
    const banner = page.getByRole('button', { name: 'Reject non-essential' });
    if (await banner.isVisible().catch(() => false)) await banner.click();
    await gallery.scrollIntoViewIfNeeded();
    await gallery.screenshot({ path: `${SCRATCH_DIR}/appearance-gallery-desktop.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => (await gallery.boundingBox())?.width ?? 0).toBeGreaterThan(300);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await gallery.scrollIntoViewIfNeeded();
    await gallery.evaluate(element => element.scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: `${SCRATCH_DIR}/appearance-gallery-mobile.png` });
    await page.getByRole('button', { name: 'Preview Autumn road' }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCRATCH_DIR}/appearance-gallery-mobile-selection.png` });
    await page.getByRole('button', { name: 'Use solid canvas' }).click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('backgroundType'))).toBe('color');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('backgroundImage'))).toBe('cover_95');

    // Expiry while the same page remains open, no refresh needed.
    liveLandingTheme = { ...XMAS_THEME, endsAt: new Date(Date.now() + 8000).toISOString() };
    await page.goto('/');
    await expect(page.locator('[data-seasonal-theme="christmas"][data-seasonal-surface="landing"]')).toBeVisible();
    await expect(page.locator('[data-seasonal-theme="default"]')).toBeVisible({ timeout: 15_000 });
    liveLandingTheme = { ...XMAS_THEME };

    // 3. Personal Wallpaper wins on dashboard
    userThemeMode = 'light';
    userAppearance = { ...userAppearance, themePreset: 'light', backgroundType: 'image', backgroundImage: 'cover_6' };
    await page.evaluate(() => {
      window.localStorage.setItem('themeMode', 'light');
      window.localStorage.setItem('themePreset', 'light');
      window.localStorage.setItem('backgroundType', 'image');
      window.localStorage.setItem('backgroundImage', 'cover_6');
    });
    await page.goto('/dashboard');
    await expect(page.locator('[data-seasonal-theme="default"]')).toBeVisible();

    // 4. User Opt-out hides seasonal decorations cleanly
    userAppearance = { ...userAppearance, backgroundType: 'color', backgroundImage: null, seasonalThemesEnabled: false };
    await page.evaluate(() => {
      window.localStorage.setItem('backgroundType', 'color');
      window.localStorage.removeItem('backgroundImage');
      window.localStorage.setItem('wakeru-seasonal-themes-enabled', 'false');
    });
    await page.goto('/dashboard');
    await expect(page.locator('[data-seasonal-theme="default"]')).toBeVisible();

    // 5. Use a separate session for the non-admin redirect.
    userRole = 'user';
    const travelerContext = await browser.newContext({ baseURL });
    try {
      await travelerContext.route('**/api/**', handleApi);
      await travelerContext.addCookies([
        { name: 'wakeru_access_token', value: 'qa_user_token', url: BASE_URL },
      ]);
      const travelerPage = await travelerContext.newPage();
      await travelerPage.goto('/admin/appearance');
      await expect(travelerPage).not.toHaveURL(/\/admin\/appearance/);
    } finally {
      await travelerContext.close();
    }

    // 6. Admin Seasonal Themes screen (Desktop + Mobile Preview + Rollback)
    userRole = 'admin';
    await context.addCookies([
      { name: 'wakeru_access_token', value: 'qa_admin_token', url: BASE_URL },
    ]);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/admin/appearance');
    await expect(page.getByRole('heading', { name: 'Seasonal Event Themes' })).toBeVisible();
    await page.getByText('Christmas 2026 Holiday Theme').first().click();
    await page.getByRole('button', { name: 'Dashboard Greeting' }).click();
    await page.getByRole('button', { name: 'Mobile (390px)' }).click();
    await page.getByRole('button', { name: 'Light Preview' }).click();
    await expect(page.locator('[data-seasonal-theme="christmas"][data-seasonal-surface="dashboard"]')).toBeVisible();
    await page.screenshot({ path: `${SCRATCH_DIR}/admin-seasonal-themes-desktop.png` });

    // Dismiss consent banner if still docked, then roll back theme
    const dismissBanner = page.getByRole('button', { name: 'Reject non-essential' });
    if (await dismissBanner.isVisible().catch(() => false)) {
      await dismissBanner.click();
    }
    await page.getByRole('button', { name: 'Roll Back' }).click();
    await page.getByRole('button', { name: 'Confirm Rollback' }).click();
    await expect.poll(() => liveLandingTheme).toBeNull();
    // Schedule a future fictional default; this must not publish immediately.
    await page.getByRole('button', { name: 'New Seasonal Theme' }).click();
    const future = new Date(Date.now() + 86400000 * 2);
    const local = (d: Date) => new Date(d.getTime() + 330 * 60000).toISOString().slice(0, 16);
    await page.getByRole('button', { name: 'Publish Now' }).click();
    await expect(page.getByText('Choose a future expiry date and time.')).toBeInViewport();
    await expect(page.getByLabel('Auto-Expiry End', { exact: false })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Confirm publish' })).toHaveCount(0);
    await page.getByLabel('Schedule Start', { exact: false }).fill(local(future));
    await page.getByLabel('Auto-Expiry End', { exact: false }).fill(local(new Date(future.getTime() + 86400000)));
    await page.getByRole('button', { name: 'Schedule Window' }).click();
    await expect.poll(() => themesDb.find(t => t.id === 'scheduled_qa')?.status).toBe('scheduled');
    expect(liveLandingTheme).toBeNull();
    // A failed catalog request must be distinguishable from a successful empty catalog.
    let catalogUnavailable = true;
    await page.route('**/api/v1/admin/seasonal-themes', async (route) => {
      if (catalogUnavailable && route.request().method() === 'GET') {
        return route.fulfill({ status: 500, json: { success: false } });
      }
      return route.fallback();
    });
    await page.reload();
    await expect(page.getByText('Could not load seasonal themes or publication history.')).toBeVisible();
    await expect(page.getByText('No seasonal themes created yet.', { exact: false })).toHaveCount(0);
    await expect(page.getByText('No publish or rollback activity yet.')).toHaveCount(0);
    await expect(page.getByText('Saved Seasonal Themes (0)')).toHaveCount(0);
    catalogUnavailable = false;
    await page.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(page.getByText('Saved Seasonal Themes', { exact: false })).toBeVisible();
    await expect(page.getByText(/Safe Non-Live Preview/)).toBeVisible();
    await expect(page.getByText('No publish or rollback activity yet.')).toHaveCount(0);
    expect(publications).toHaveLength(0);
    await page.getByRole('button', { name: 'New Seasonal Theme' }).click();
    const expiry = new Date(future.getTime() - 86400000);
    expiry.setSeconds(0, 0);
    await page.getByLabel('Auto-Expiry End', { exact: false }).fill(local(expiry));
    await page.getByRole('button', { name: 'Publish Now' }).click();
    await page.getByRole('button', { name: 'Confirm publish' }).click();
    await expect(page.getByText('ACTIVE', { exact: true })).toBeVisible();
    expect(publications).toHaveLength(1);
    expect(publications[0].startsAt).toBeNull();
    expect(Date.parse(publications[0].endsAt)).toBe(expiry.getTime());
    themesDb.length = 0;
    auditLogsDb.length = 0;
    await page.reload();
    await expect(page.getByText('No seasonal themes created yet.', { exact: false })).toBeVisible();
    await expect(page.getByText('No publish or rollback activity yet.')).toBeVisible();
    expect(hydrationErrors).toEqual([]);
  });
});
