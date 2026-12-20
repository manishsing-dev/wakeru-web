import { expect, test } from '@playwright/test';

test('template discovery, preview and explicit retry-safe copy', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'wakeru_access_token', value: 'qa_demo_token', url: baseURL! }]);
  const template = {
    title: 'Coastal walk', slug: 'coastal', destinationCity: 'Goa', destinationCountry: 'India',
    durationDays: 2, recommendedGroupSize: 3, currency: 'INR', estimatedTotalMinor: 900000,
    stopCount: 4, days: [], budgetBenchmarks: [], creatorSnapshot: { displayName: 'Fixture' },
    creatorUserId: 'other', budgetTier: 'STANDARD', visibility: 'PUBLIC_COMMUNITY',
  };
  const keys: string[] = [];
  await page.route('**/api/v1/**', async route => {
    const req = route.request();
    const url = new URL(req.url());
    let data: unknown = {};
    if (url.pathname.endsWith('/auth/me')) data = { user: {
      id: 'usr_reader', _id: 'usr_reader', email: 'reader@example.test', name: 'Reader', role: 'user', displayName: 'Reader', activeMode: 'customer',
      preferences: { theme: 'light', language: 'en', defaultCurrency: 'INR' },
    } };
    if (url.pathname.endsWith('/blueprints')) {
      const empty = url.searchParams.get('q') === 'missing';
      data = { blueprints: empty ? [] : [template, { ...template, slug: 'other', title: 'Second', estimatedTotalMinor: 0 }],
        pagination: { page: 1, total: empty ? 0 : 2, totalPages: 1 } };
    }
    if (url.pathname.endsWith('/blueprints/mine')) data = { blueprints: [] };
    if (url.pathname.endsWith('/blueprints/coastal')) data = { blueprint: template };
    if (url.pathname.endsWith('/coastal/preview')) data = {
      previewId: 'a'.repeat(64), totalBudget: 12000, currency: 'JPY', dayCount: 2, activityCount: 4, expenseCount: 0,
    };
    if (url.pathname.endsWith('/coastal/clone')) {
      expect(req.postDataJSON().previewId).toBe('a'.repeat(64));
      expect(req.postDataJSON()).toMatchObject({ groupSize: 4, targetCurrency: 'JPY', includeBudgetExpenses: false });
      keys.push(req.headers()['idempotency-key']);
      if (keys.length === 2) return route.fulfill({ json: { success: true, data: { trip: { _id: 'fixture-trip' } } } });
      return route.fulfill({ status: 409, json: { success: false, message: 'Fixture refusal' } });
    }
    await route.fulfill({ json: { success: true, data } });
  });
  await page.goto('/community');
  const banner = page.getByRole('button', { name: 'Minimize privacy banner' });
  if (await banner.isVisible()) await banner.click();
  await expect(page.getByText('Budget not provided')).toBeVisible();
  for (const width of [390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 890 });
    await expect(page.getByRole('link', { name: 'Preview Coastal walk' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth), { timeout: 5000 }).toBeLessThanOrEqual(width + 1);
  }
  if (await banner.isVisible()) await banner.click();
  const search = page.getByPlaceholder('Search destinations or themes');
  await search.fill('missing');
  await expect(page.getByText('No matching templates')).toBeVisible();
  await search.clear();
  await page.getByRole('link', { name: 'Use template Coastal walk' }).click();
  await expect(page.getByText('Use this template', { exact: true })).toBeVisible();
  expect(keys).toEqual([]);
  await page.getByRole('spinbutton', { name: 'Travelers' }).fill('4');
  await page.getByRole('combobox', { name: 'Base currency' }).selectOption('JPY');
  await page.getByRole('button', { name: 'Review copy' }).click();
  await expect(page.getByText(/Plan limits checked/)).toBeVisible();
  expect(keys).toEqual([]);
  for (const count of [1, 2]) {
    await page.getByRole('button', { name: 'Create My Trip' }).click();
    await expect.poll(() => keys.length).toBe(count);
  }
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  await expect(page).toHaveURL(/\/trips\/fixture-trip$/);
});
