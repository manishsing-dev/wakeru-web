import { test, expect } from '@playwright/test';

const SCRATCH_DIR =
  'C:/Users/msms5/.gemini/antigravity/brain/44dc6b3b-2756-4623-8743-f00fdb553904/scratch';

const XMAS_THEME = {
  id: 'sthm_xmas_2026',
  slug: 'christmas-2026',
  name: 'Christmas 2026 Holiday Theme',
  presetKey: 'christmas',
  targetSurface: 'both',
  wallpaperKey: 'cover_12',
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
    context,
    page,
  }) => {
    let liveLandingTheme: any = { ...XMAS_THEME };
    let liveDashboardTheme: any = { ...XMAS_THEME };
    let userAppearance: Record<string, any> = {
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

    const themesDb: any[] = [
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
    const auditLogsDb: any[] = [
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

    await page.route('**/api/**', async (route) => {
      const url = route.request().url();
      const method = route.request().method();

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
    });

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

    // 2. Signed-in Dashboard (Light Desktop, Dark Desktop, Dark 390px Mobile)
    await context.addCookies([
      { name: 'wakeru_access_token', value: 'qa_admin_token', url: 'http://localhost:3000' },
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

    // 5. Non-admin blocked from /admin/appearance by server layout or RoleGuard
    userRole = 'user';
    await context.addCookies([
      { name: 'wakeru_access_token', value: 'qa_user_token', url: 'http://localhost:3000' },
    ]);
    await page.goto('/admin/appearance');
    await expect(page.getByRole('heading', { name: 'Seasonal Event Themes' })).not.toBeVisible({
      timeout: 10000,
    });

    // 6. Admin Seasonal Themes screen (Desktop + Mobile Preview + Rollback)
    userRole = 'admin';
    await context.addCookies([
      { name: 'wakeru_access_token', value: 'qa_admin_token', url: 'http://localhost:3000' },
    ]);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/admin/appearance');
    await expect(page.getByRole('heading', { name: 'Seasonal Event Themes' })).toBeVisible();
    await page.getByText('Christmas 2026 Holiday Theme').first().click();
    await page.getByRole('button', { name: 'Mobile (390px)' }).click();
    await page.screenshot({ path: `${SCRATCH_DIR}/admin-seasonal-themes-desktop.png` });

    // Dismiss consent banner if still docked, then roll back theme
    const dismissBanner = page.getByRole('button', { name: 'Reject non-essential' });
    if (await dismissBanner.isVisible().catch(() => false)) {
      await dismissBanner.click();
    }
    await page.getByRole('button', { name: 'Roll Back' }).click();
    await page.getByRole('button', { name: 'Confirm Rollback' }).click();
    await expect.poll(() => liveLandingTheme).toBeNull();
  });
});
