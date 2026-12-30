import { test, expect, type BrowserContext } from '@playwright/test';

async function fixture(context: BrowserContext, origin: string, dark: boolean, recentCount: number) {
  const user = { _id: 'fixture-layout', id: 'fixture-layout', name: 'Finance Layout', displayName: 'Finance Layout',
    email: 'fixture@example.test', role: 'user', roles: ['user'], activeMode: 'customer',
    preferences: { theme: dark ? 'dark' : 'light', defaultCurrency: 'INR', language: 'en', timezone: 'UTC',
      appearance: { themePreset: dark ? 'dark' : 'light', backgroundType: 'image', backgroundImage: 'cover_1', cardSurfaceStyle: 'glass', backgroundBlur: 0, seasonalThemesEnabled: false } } };
  const recentTransactions = Array.from({ length: recentCount }, (_, index) => ({
    _id: 'fixture-tx-' + index, title: 'Fixture expense ' + (index + 1), date: '2026-12-03T21:26:00Z',
    type: 'expense', category: 'General', amount: 50000, currency: 'INR', paymentMethod: 'Cash',
  }));
  const sample = {
    currency: 'INR', summary: { baseCurrency: 'INR', totalSpent: 100000, totalExpenses: 13, averagePerExpense: 7692.31, medianExpense: 2500, averagePerDay: 3333.33 },
    monthlySpending: [{month:'2026-09',totalAmount:16500},{month:'2026-10',totalAmount:2500},{month:'2026-11',totalAmount:0},{month:'2026-12',totalAmount:81000}],
    categories: [{ category: 'food', totalAmount: 58000, percentage: 58 },{ category: 'transport', totalAmount: 23000, percentage: 23 },{ category: 'other', totalAmount: 19000, percentage: 19 }],
    tripBreakdown: [{tripId:'fixture-coast',tripTitle:'Coastal break',totalAmount:58000,count:1,percentage:58},{tripId:'fixture-hills',tripTitle:'Mountain trek',totalAmount:42000,count:12,percentage:42}],
  };
  const writes: string[] = [];
  await context.addCookies([{ name: 'wakeru_access_token', value: 'qa_layout_fixture', url: origin }]);
  await context.addInitScript(() => localStorage.setItem('wakeru_consent_preferences_v1', JSON.stringify({ hasRecordedDecision: true, source: 'banner', updatedAt: new Date().toISOString(), location: false, camera: false, contacts: false, marketing: false, analytics: false })));
  await context.route('**/*', async route => {
    const url = new URL(route.request().url()), path = url.pathname;
    if (url.origin !== origin) {
      if(route.request().resourceType() === 'image') return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600"><rect width="800" height="600" fill="#638794"/><path d="M0 0 L800 300 L0 600Z" fill="#b0d0d7"/></svg>'});
      return route.abort();
    }
    if (!path.startsWith('/api/')) return route.continue();
    if (route.request().method() !== 'GET') {
      writes.push(route.request().method() + ' ' + path);
      return route.fulfill({ status: 405, json: { success: false } });
    }
    const ok = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (path.includes('/auth/me')) return ok({ user, vendor: null, hasVendorAccount: false, regionCode: 'IN' });
    if (path.includes('/readiness')) return route.fulfill({ json: { ready: true, status: 'ready' } });
    if (path.includes('/seasonal-theme')) return ok({ theme: null });
    if(path.includes('/users/consent')) return ok({consent:{essential:true,location:false,camera:false,contacts:false,marketing:false,analytics:false,hasRecordedDecision:true,source:'banner',updatedAt:'2026-12-20T00:00:00.000Z'}});
    if (path === '/api/v1/finance/dashboard') return ok({
      monthlyOverview: { currency: 'INR', totalExpense: recentCount * 50000, totalIncome: 0, budget: 0 },
      recentTransactions, categoryBreakdown: [{category:'General',spent:recentCount * 50000,percentOfTotal:100}], stats:{transactionCount: recentCount,pendingDebtsCount:0}
    });
    if (path === '/api/v1/finance/streak') return ok({ currentStreak: 0, longestStreak: 2, isActive: false });
    if (path.includes('/finance/bills') || path.includes('/finance/goals')) return ok([]);
    if (path.includes('/analytics/user')) return ok(sample);
    if (path.includes('/analytics/yearly/')) return ok({currency:'INR',totalSpent:100000,totalExpenses:13,monthlyBreakdown:sample.monthlySpending,categories:sample.categories});
    return ok({});
  });
  return writes;
}

for (const { width, dark, recentCount } of [{width:1920,dark:false,recentCount:1},{width:1280,dark:false,recentCount:4},{width:390,dark:true,recentCount:1}]) {
  test(`finance overview and analytics cards at ${width}px, ${recentCount} real fixture rows`, async ({page,context,baseURL},testInfo) => {
    test.skip(!baseURL || !['localhost','127.0.0.1'].includes(new URL(baseURL).hostname), 'Synthetic loopback only');
    const writes = await fixture(context,new URL(baseURL!).origin,dark,recentCount);
    await page.setViewportSize({width,height:960});
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto('/finance');
    const overview=page.getByTestId('finance-overview');
    await expect(overview.getByText('Fixture expense 1',{exact:true})).toBeVisible({timeout:30_000});
    await expect(overview.getByText('Fixture expense '+recentCount,{exact:true})).toBeVisible();
    await expect(overview.getByText('UNDER-BUDGET STREAK',{exact:true})).toBeVisible();
    await expect(overview.getByText('Category Breakdown',{exact:true})).toBeVisible();
    const ledger=overview.locator(':scope > div').first();
    const secondary=overview.locator(':scope > div').last();
    if (width >= 1280 && recentCount <= 2) {
      const [grid,l,r] = await Promise.all([overview.boundingBox(), ledger.boundingBox(), secondary.boundingBox()]);
      expect(l!.width).toBeCloseTo(grid!.width,0);
      expect(r!.y).toBeGreaterThan(l!.y+l!.height);
      expect(r!.width).toBeCloseTo(grid!.width,0);
    } else if (width >= 1280) {
      const [l,r] = await Promise.all([ledger.boundingBox(), secondary.boundingBox()]);
      expect(l!.y).toBeCloseTo(r!.y,0);
      expect(r!.x).toBeGreaterThan(l!.x+l!.width);
    }
    await expect(overview.getByRole('button',{name:/view all/i})).toBeEnabled();
    await expect(overview.getByRole('button',{name:/timeline/i})).toBeEnabled();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    await page.screenshot({path:testInfo.outputPath('finance-overview.png')});

    await page.goto('/analytics');
    const bar=page.getByRole('figure',{name:'Monthly spend trend'});
    const donut=page.getByRole('figure',{name:'Category distribution donut chart'});
    await expect(bar).toBeVisible({timeout:30_000}); await expect(donut).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme',dark?'dark':'light');
    const total=page.getByRole('heading',{name:/1,00,000|100,000/});
    await expect(total).toBeVisible();
    if(width===390) expect(await total.evaluate(el=>el.getBoundingClientRect().height <= parseFloat(getComputedStyle(el).lineHeight)+1)).toBe(true);
    await expect(bar.getByRole('img',{name:'Nov: 0'})).toBeVisible();
    const ring=donut.locator('svg');
    const [b,d]=await Promise.all([bar.boundingBox(),ring.boundingBox()]);
    expect(b!.height).toBeCloseTo(d!.height,0);
    expect(d!.height).toBeGreaterThan(190);
    await expect(donut.getByText(/1,00,000|100,000/)).toBeVisible();
    const food = donut.getByRole('button',{name:/Food\s*58%/i});
    await expect(food).toBeVisible(); await food.focus();
    await expect(food).toBeFocused(); await expect(donut.getByText('58%',{exact:true}).first()).toBeVisible();
    await food.blur();
    const coast=page.getByRole('article').filter({hasText:'Coastal break'});
    const hills=page.getByRole('article').filter({hasText:'Mountain trek'});
    await expect(coast.getByText('1 expense',{exact:true})).toBeVisible();
    await expect(coast.getByText('58.0% of total')).toBeVisible();
    await expect(hills.getByText('12 expenses',{exact:true})).toBeVisible();
    await expect(hills.getByText('42.0% of total')).toBeVisible();
    const [a,c]=await Promise.all([coast.boundingBox(),hills.boundingBox()]);
    if(width>=1280) {expect(a!.y).toBeCloseTo(c!.y,0);expect(c!.x).toBeGreaterThan(a!.x+a!.width);}
    else expect(c!.y).toBeGreaterThan(a!.y+a!.height);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    await page.screenshot({path:testInfo.outputPath('analytics-layout.png'),fullPage:true});
    expect(writes).toEqual([]);
  });
}
