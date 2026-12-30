import { test, expect, type BrowserContext } from '@playwright/test';

type Material = 'solid' | 'glass' | 'soft' | 'outlined';
const surfaceClasses: Record<Material, string> = { solid: 'card-solid', glass: 'glass-panel', soft: 'card-soft', outlined: 'card-outlined' };

async function fixture(context: BrowserContext, origin: string, dark: boolean, material: Material = 'glass', wallpaper = true) {
  const theme = dark ? 'dark' : 'light';
  const user = { _id: 'fixture-hero', id: 'fixture-hero', name: 'Fixture Hero', displayName: 'Fixture Hero',
    email: 'fixture@example.test', role: 'user', roles: ['user'], activeMode: 'customer',
    preferences: { theme, defaultCurrency: 'INR', language: 'en', timezone: 'UTC',
      appearance: { themePreset: theme, backgroundType: wallpaper ? 'image' : 'color', backgroundImage: wallpaper ? 'cover_1' : null, cardSurfaceStyle: material, seasonalThemesEnabled: false } } };
  await context.addCookies([{ name: 'wakeru_access_token', value: 'qa_fixture_hero', url: origin }]);
  await context.addInitScript(() => localStorage.setItem('wakeru_consent_preferences_v1', JSON.stringify({ hasRecordedDecision: true, source: 'banner', updatedAt: new Date().toISOString(), location: false, camera: false, contacts: false, marketing: false, analytics: false })));
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname;
    if (url.origin !== origin) {
      if (req.resourceType() === 'image') return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="800" height="400" fill="#607e80"/><path d="M0 0 L800 300 L0 400 Z" fill="#cde0da"/></svg>' });
      return route.abort();
    }
    if (!path.startsWith('/api/')) return route.continue();
    if (req.method() !== 'GET') return route.fulfill({ status: 405, json: { success: false } });
    const ok = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (path.includes('/auth/me')) return ok({ user, vendor: null, hasVendorAccount: false, regionCode: 'IN' });
    if (path.includes('/readiness')) return route.fulfill({ json: { ready: true, status: 'ready' } });
    if (path.includes('/seasonal-theme')) return ok({ theme: null });
    if (path === '/api/v1/finance/dashboard') return ok({ monthlyOverview: { currency: 'INR', totalExpense: 120, totalIncome: 300, budget: 1000 }, categoryBreakdown: [], recentTransactions: [], stats: { transactionCount: 0 } });
    if (path.includes('/finance/bills') || path.includes('/finance/goals')) return ok([]);
    if (path.includes('/analytics/user')) return ok({ currency:'INR', summary:{baseCurrency:'INR',totalSpent:0,totalExpenses:0,averagePerExpense:0,averagePerDay:0,medianExpense:0}, categories:[],monthlySpending:[] });
    if (path.includes('/dashboard')) return ok({ balances: { baseCurrency:'INR', totalOwed:0, totalLent:0, netBalance:0 }, activeTrips:[], recentlyCompleted:[], categories:[], monthlyTrend:[], recentExpenses:[], pendingActions:[], quickStats:{activeTripsCount:0, upcomingTripsCount:0,totalSpentBase:0} });
    if (path.endsWith('/expenses/mine')) return ok({expenses:[],pagination:{page:1,total:0,limit:30,totalPages:1}});
    if (path.includes('/discover/businesses/')) return ok({ businesses:[], pagination:{ page:1,total:0,limit:20,totalPages:1 } });
    if (path.includes('/bookings')) return ok({ bookings:[], pagination:{ page:1,total:0,limit:20,totalPages:1 } });
    if (path.includes('/trips')) return ok({ trips:[], pagination:{ page:1,total:0,limit:20,totalPages:1 } });
    return ok({});
  });
}

for (const width of [390, 1280, 1920]) {
  test(`primary workspace hero follows a single rhythm at ${width}px`, async ({ page, context, baseURL }, testInfo) => {
    test.skip(!baseURL || !['localhost','127.0.0.1'].includes(new URL(baseURL).hostname), 'Loopback fixture only');
    await fixture(context, new URL(baseURL!).origin, width === 390);
    await page.setViewportSize({ width, height: 960 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const measurements: Record<string,number> = {};
    const routes = [
      { path:'/discover', title:'Explore Local Venues & Stays', actions:['Near Me','Blueprints','Bookings'] },
      { path:'/finance', title:'Regular Expenses', actions:['Log Expense','Refresh finance data'] },
      { path:'/analytics', title:'Spending Analytics', actions:['Refresh'] },
      { path:'/dashboard', title:/Fixture/, actions:['Search trips','Refresh dashboard'] },
      { path:'/trips', title:'Your Journeys', actions:['Create Trip','Join Code'] },
      { path:'/expenses', title:'Expenses', actions:['Add Expense','Balances','Scan Receipt'] },
      { path:'/bookings', title:'Bookings & Reservations', actions:['Explore venues'] },
    ];
    for (const route of routes) {
      await page.goto(route.path);
      const hero = page.locator('.workspace-page-hero').first();
      await expect(hero).toBeVisible({timeout:30000});
      const heading=hero.getByRole('heading',{name:route.title,exact:typeof route.title==='string'});
      await expect(heading).toBeVisible({timeout:30000});
      for (const name of route.actions) await expect(hero.getByRole('button',{name,exact:true})).toBeVisible();
      const metrics=await hero.evaluate(el=>{
        const rect=el.getBoundingClientRect(), nodes=Array.from(el.querySelectorAll('h1, h2, button, [role="button"]'));
        return {height:rect.height, titleHeight:el.querySelector('h1,h2')?.getBoundingClientRect().height??0,
          titleFont:parseFloat(getComputedStyle(el.querySelector('h1,h2')!).fontSize),
          overflow:document.documentElement.scrollWidth>innerWidth+1,
          clipped:nodes.some(n=>{const r=n.getBoundingClientRect();return r.width>0&&(r.left<rect.left-1||r.right>rect.right+1||r.bottom>rect.bottom+1||r.top<rect.top-1);})};
      });
      expect(metrics.overflow,route.path).toBe(false);
      expect(metrics.clipped,route.path).toBe(false);
      expect(metrics.titleFont,route.path).toBe(width===390?24:30);
      if(width>=1280) {
        expect(metrics.height,route.path).toBeGreaterThanOrEqual(119);
        expect(metrics.height,route.path).toBeLessThanOrEqual(132);
        expect(metrics.titleHeight,route.path).toBeLessThanOrEqual(40);
      }
      measurements[route.path]=metrics.height; console.log('Hero measured', width, route.path, JSON.stringify(metrics));
      if(route.path==='/discover') {
        await expect(hero.locator('img')).toBeVisible();
        await page.screenshot({path:testInfo.outputPath('compact-discover.png')});
      }
    }
    console.log('Hero measurements',width,JSON.stringify(measurements));
  });
}

// The primary headers must use the same saved material as the dashboard,
// without relying on the decorative artwork to paint an opaque/card surface.
for (const material of ['solid','glass','soft','outlined'] as const) {
  test(`primary hero material ${material} follows Appearance`, async ({ page, context, baseURL }) => {
    test.skip(!baseURL || !['localhost','127.0.0.1'].includes(new URL(baseURL).hostname), 'Loopback fixture only');
    const dark = material === 'soft' || material === 'outlined';
    const wallpaper = material === 'glass' || material === 'solid';
    await fixture(context, new URL(baseURL!).origin, dark, material, wallpaper);
    await page.setViewportSize({ width: dark ? 390 : 1280, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    let expectedPaint: string[] | undefined;
    for (const path of ['/dashboard','/trips','/expenses','/finance','/bookings','/discover','/analytics','/reminders']) {
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('data-card-style', material);
      const hero = page.locator('.workspace-page-hero').first();
      await expect(hero).toBeVisible({timeout:30000});
      await expect(hero).toHaveClass(new RegExp('(?:^|\\s)' + surfaceClasses[material] + '(?:\\s|$)'));
      const paint = await hero.evaluate(el => {
        const style = getComputedStyle(el);
        return [style.backgroundColor, style.backgroundImage, style.backdropFilter, style.borderTopWidth];
      });
      if (!expectedPaint) expectedPaint = paint;
      expect(paint, path).toEqual(expectedPaint);
      expect(paint[2] !== 'none', path).toBe(material === 'glass');
      if (material === 'outlined') expect(paint[3], path).toBe('2px');
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    }
  });
}
