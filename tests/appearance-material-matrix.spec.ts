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
    if (path.endsWith('/reminders')) return route.fulfill({ json:{success:true,data:{reminders:[],total:0,activeCount:0}} });
    if (path.endsWith('/reminders/incoming')) return route.fulfill({ json:{success:true,data:{reminders:[],count:0}} });
    if (path.endsWith('/invitations/pending') || path.endsWith('/invitations/sent')) return route.fulfill({ json:{success:true,data:{invitations:[],count:0}} });
    if (path.endsWith('/trips/join-requests/all')) return route.fulfill({ json:{success:true,data:{requests:[],count:0}} });
    if (path.endsWith('/expenses/mine')) {
      const expenses=Array.from({length:12},(_,i)=>({_id:'fixture-expense-'+i,id:'fixture-expense-'+i,title:'Fixture Expense '+(i+1),date:'2026-12-18T12:00:00Z',amount:100+i,amountLocal:100+i,localCurrency:'INR',baseCurrency:'INR',amountBase:100+i,category:'food',paidBy:'fixture-appearance',isSettled:false}));
      return route.fulfill({json:{success:true,data:{expenses,pagination:{page:1,limit:30,total:12,totalPages:1},totalAmount:1266}}});
    }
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

// Shared workspace width is compared with the actual shell, not viewport width.
// Loading, normal content and collapsed-sidebar navigation all use the same gutter.
for (const width of [390, 1280, 1920]) {
  test(`workspace width and attached header at ${width}px`, async ({ page, context, baseURL }, testInfo) => {
    test.skip(baseURL !== LOCAL, 'Use the isolated local theme fixture');
    await fixture(context, width === 1280 ? 'dark' : 'light', true, 'glass');
    await page.setViewportSize({ width, height: 960 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/friends');
    const pageRoot = page.locator('main > .workspace-page').first();
    const header = page.locator('.workspace-header-panel');
    const panel = page.getByRole('tablist', { name: 'Friends sections' }).locator('xpath=ancestor::section[1]');
    await expect(panel).toBeVisible();
    await expect(pageRoot).toBeVisible();
    async function assertShell() {
      const geometry = await pageRoot.evaluate(el => {
        const parent = el.parentElement!;
        const s = getComputedStyle(parent);
        const rect = el.getBoundingClientRect(), pr = parent.getBoundingClientRect();
        return {
          left: rect.left - pr.left - parseFloat(s.paddingLeft),
          right: pr.right - rect.right - parseFloat(s.paddingRight),
          overflow: document.documentElement.scrollWidth > innerWidth + 1
        };
      });
      expect(Math.abs(geometry.left)).toBeLessThanOrEqual(1);
      expect(Math.abs(geometry.right)).toBeLessThanOrEqual(1);
      expect(geometry.overflow).toBe(false);
      const radii = await header.evaluate(el => {
        const s = getComputedStyle(el);
        return [s.borderTopLeftRadius,s.borderTopRightRadius,s.borderBottomLeftRadius,s.borderBottomRightRadius].map(parseFloat);
      });
      expect(radii[0]).toBe(0); expect(radii[1]).toBe(0);
      expect(radii[2]).toBeGreaterThan(0); expect(radii[3]).toBe(radii[2]);
    }
    await assertShell();
    const headerCard = pageRoot.locator('header').first();
    await expect(headerCard.getByRole('button', {name:'Add Friend'})).toBeVisible();
    await expect(headerCard.getByRole('button', {name:'Settlements'})).toBeVisible();
    await expect(headerCard).toHaveClass(/card-solid/);
    expect((await panel.boundingBox())!.height).toBeLessThan(580);
    if (width >= 1280) {
      await page.getByRole('button', {name:'Collapse sidebar'}).click();
      await expect(page.locator('.app-shell-main')).toHaveClass(/app-shell-main-collapsed/);
      await assertShell();
    }
    await page.screenshot({ path: testInfo.outputPath('workspace-friends.png') });
  });
}

for (const width of [390,1920]) {
  test(`wide reminders, invitations and scrollable expense list at ${width}px`, async ({ page, context, baseURL }, testInfo) => {
    test.skip(baseURL !== LOCAL, 'Use the isolated local theme fixture');
    await fixture(context, width === 390 ? 'dark' : 'light', true, 'solid');
    await page.setViewportSize({ width, height: 960 });
    async function assertFullWidth() {
      const root = page.locator('main > .workspace-page').first();
      await expect(root).toBeVisible();
      const geometry = await root.evaluate(el => {
        const p=el.parentElement!, s=getComputedStyle(p), r=el.getBoundingClientRect(), pr=p.getBoundingClientRect();
        return { left:r.left-pr.left-parseFloat(s.paddingLeft), right:pr.right-r.right-parseFloat(s.paddingRight), overflow:document.documentElement.scrollWidth>innerWidth+1 };
      });
      expect(Math.abs(geometry.left)).toBeLessThanOrEqual(1);
      expect(Math.abs(geometry.right)).toBeLessThanOrEqual(1);
      expect(geometry.overflow).toBe(false);
    }
    await page.goto('/reminders');
    await expect(page.getByText('No Reminders Found',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'Previous',exact:true})).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Next',exact:true})).toHaveCount(0);
    await assertFullWidth();
    await page.screenshot({path:testInfo.outputPath('workspace-reminders.png')});
    await page.goto('/invitations');
    const empty=page.getByText('No pending invitations',{exact:true});
    await expect(empty).toBeVisible();
    await expect(empty.locator('xpath=ancestor::div[contains(@class,"card-solid")][1]')).toBeVisible();
    await assertFullWidth();
    await page.screenshot({path:testInfo.outputPath('workspace-invitations.png')});
    await page.goto('/expenses');
    const expense=page.getByRole('button',{name:/Fixture Expense 12,/});
    await expect(expense).toBeVisible();
    await assertFullWidth();
    const list=expense.locator('xpath=ancestor::div[contains(@class,"card-solid")][1]');
    await expect(list).toHaveCSS('backdrop-filter','none');
    await expect(expense).toHaveCSS('filter','none');
    const beforeScroll = await page.evaluate(() => window.scrollY);
    const filterBar = page.getByRole('button',{name:'Filters',exact:true});
    const beforeFilter = await filterBar.boundingBox();
    await expense.scrollIntoViewIfNeeded();
    await expect(expense).toBeInViewport();
    if (width >= 1024) {
      const panel = expense.locator('xpath=ancestor::div[contains(@class,"expense-list-scroll")][1]');
      await expect.poll(() => panel.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
      expect(await page.evaluate(() => window.scrollY)).toBe(beforeScroll);
      const afterFilter = await filterBar.boundingBox();
      expect(Math.abs(afterFilter!.y - beforeFilter!.y)).toBeLessThanOrEqual(1);
      expect((await panel.boundingBox())!.y + (await panel.boundingBox())!.height).toBeGreaterThanOrEqual(900);
      await expect(filterBar).toBeInViewport();
    }
    await expect(page.locator('.workspace-header-panel')).toBeInViewport();
    await page.screenshot({path:testInfo.outputPath('workspace-expenses.png')});
  });
}
