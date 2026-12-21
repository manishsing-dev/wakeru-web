import { test, expect, type Route } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const base = '/vendor/businesses/biz_qa';
const ok = (route: Route, data: unknown) => route.fulfill({ json: { success: true, data } });
const fail = (route: Route) => route.fulfill({ status: 503, json: { success: false, message: 'Unavailable' } });

test.beforeEach(async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: 'wakeru_access_token', value: 'qa_vendor_token', url: baseURL! }]);
  await page.addInitScript(() => localStorage.setItem('wakeru_consent_preferences_v1', JSON.stringify({
    hasRecordedDecision: true, source: 'banner', updatedAt: new Date().toISOString(),
    location: false, camera: false, contacts: false, marketing: false, analytics: false,
  })));
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/me')) return ok(route, { user: {
      id: 'usr_vendor_qa', _id: 'usr_vendor_qa', role: 'vendor', roles: ['vendor'], name: 'QA', email: 'vendor@wakeru.test',
    } });
    if (path.includes('/vendor/session')) return ok(route, {
      hasVendorAccount: true, vendor: { id: 'ven_qa', businessName: 'Villa QA' }, role: 'vendor', authenticated: true,
    });
    if (path.includes('/platform/flags')) return ok(route, { adsEnabled: true, marketplaceEnabled: true });
    if (path.endsWith(base)) return ok(route, { id: 'biz_qa', businessName: 'Villa QA', city: 'Goa', status: 'active' });
    if (path.endsWith('/services')) return ok(route, [{ id: 'svc1', name: 'Tour' }]);
    if (path.endsWith('/setup-checklist')) return ok(route, null);
    if (path.endsWith('/overview')) return ok(route, { id: 'biz_qa', businessName: 'Villa QA', status: 'active', kycState: 'APPROVED_LIVE' });
    return ok(route, []);
  });
});

test('WEB-67 protects amenities on failed read and saves explicit removal', async ({ page }) => {
  const pool = { id: '3b70b368-11fc-4d46-8c78-25f8144348f5', name: 'Pool' };
  let items = [pool];
  let broken = true;
  const writes: string[][] = [];
  await page.route('**/master/amenities**', route => ok(route, [pool]));
  await page.route('**/master/businesses/biz_qa/items**', route => broken ? fail(route) : ok(route, items));
  await page.route('**/biz_qa/master-items', route => {
    const ids = route.request().postDataJSON().masterItemIds;
    writes.push(ids);
    items = [pool].filter(item => ids.includes(item.id));
    return ok(route, items);
  });
  await page.goto(base + '/overview');
  const save = page.getByRole('button', { name: 'Save Amenities' });
  await expect(save).toBeDisabled();
  const retry = page.getByRole('button', { name: 'Retry amenities' });
  await expect(retry).toBeVisible();
  expect(writes).toEqual([]);
  broken = false;
  await retry.click();
  const toggle = page.getByRole('button', { name: /Pool/ });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await save.click();
  await expect.poll(() => writes).toEqual([[]]);
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
});

test('WAK-VENDOR-A11Y-003 exposes the active analytics date range for mouse and keyboard', async ({ page }) => {
  await page.route('**/api/v1/vendor/businesses/biz_qa/analytics**', route =>
    ok(route, { views: 0, revenueMinor: 0, totalSpentMinor: 0, currency: 'INR' }));
  await page.goto(base + '/analytics');

  const ranges = page.getByRole('group', { name: 'Analytics date range' });
  const selected = ranges.getByRole('button', { pressed: true });
  const sevenDays = ranges.getByRole('button', { name: '7 Days', exact: true });
  const oneYear = ranges.getByRole('button', { name: '1 Year', exact: true });

  await expect(selected).toHaveCount(1);
  await expect(selected).toHaveText('30 Days');
  await oneYear.click();
  await expect(selected).toHaveCount(1);
  await expect(selected).toHaveText('1 Year');

  await sevenDays.press('Enter');
  await expect(selected).toHaveCount(1);
  await expect(selected).toHaveText('7 Days');
  await expect(sevenDays).toBeFocused();
  await expect(oneYear).toHaveAttribute('aria-pressed', 'false');
});

test('WEB-63 export requires a successful current timeframe, including genuine zeros', async ({ page }) => {
  let broken = true;
  await page.route('**/api/v1/vendor/businesses/biz_qa/analytics**', route =>
    broken ? fail(route) : ok(route, { views: 0, revenueMinor: 0, totalSpentMinor: 0, currency: 'INR' }));
  await page.goto(base + '/analytics');
  const button = page.getByRole('button', { name: 'Export CSV' });
  await expect(button).toBeDisabled();
  const retry = page.getByRole('button', { name: 'Retry analytics' });
  await expect(retry).toBeVisible();
  broken = false;
  await retry.click();
  await expect(button).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
  expect(await readFile(await file.path(), 'utf8')).toContain('"Views","0"');
  broken = true;
  await page.getByRole('button', { name: '7 Days', exact: true }).click();
  await expect(button).toBeDisabled();
  await expect(retry).toBeVisible();
});

for (const [currency, revenue, spend] of [['KWD','1.234','0.123'], ['JPY','1234','123'], ['INR','12.34','1.23']]) {
  test('WEB-64 CSV matches dashboard for ' + currency, async ({ page }) => {
    await page.route('**/api/v1/vendor/businesses/biz_qa/analytics**', route => ok(route, {
      views: 20, revenueMinor: 1234, totalSpentMinor: 123, currency,
    }));
    await page.goto(base + '/analytics');
    const displayed = page.getByText('Generated Revenue', { exact: true }).locator('..');
    await expect(displayed).toBeVisible();
    expect((await displayed.innerText()).replaceAll(',', '')).toContain(revenue);
    expect((await page.getByText(/Ad Spend:/).first().innerText()).replaceAll(',', '')).toContain(spend);
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
    const csv = await readFile(await file.path(), 'utf8');
    expect(csv).toContain('"Revenue (' + currency + ')","' + revenue + '"');
    expect(csv).toContain('"Ad Spend (' + currency + ')","' + spend + '"');
  });
}

test('WEB-65 upload validation preserves the empty gallery', async ({ page }) => {
  await page.goto(base + '/media');
  const empty = page.getByText('No photos uploaded yet');
  await expect(empty).toBeVisible();
  await page.getByRole('button', { name: /Add Photo \/ Media/ }).click();
  await page.getByRole('button', { name: 'External HTTPS URL' }).click();
  await page.locator('input[type=url]').fill('http://example.test/photo.jpg');
  await page.getByRole('button', { name: 'Upload & Submit for Review' }).click();
  await expect(page.getByText(/External media URLs must/)).toBeVisible();
  await expect(empty).toBeVisible();
  await expect(page.getByText(/Media could not be loaded/)).toHaveCount(0);
});

test('WEB-68 clear and replace description survive refresh, cancel sends nothing', async ({ page }) => {
  const listing = { id: 'biz_qa', businessName: 'Villa QA', city: 'Goa', address: '10 Road', description: 'Old text', category: 'stays', status: 'active' };
  const writes: string[] = [];
  await page.route(/\/api\/v1\/vendor\/businesses\/biz_qa(\?.*)?$/, route => {
    if (route.request().method() === 'PATCH') {
      const body = route.request().postDataJSON();
      writes.push(body.description);
      Object.assign(listing, body);
    }
    return ok(route, listing);
  });
  await page.goto(base);
  const open = page.getByRole('button', { name: 'Edit Location & Info' });
  const desc = page.getByLabel('Description', { exact: true });
  await open.click();
  await desc.fill('Discard');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(writes).toEqual([]);
  for (const value of ['', 'New text']) {
    await open.click();
    await desc.fill(value);
    await page.getByRole('button', { name: 'Save Details' }).click();
    await expect.poll(() => writes.at(-1)).toBe(value);
    await page.reload();
    await open.click();
    await expect(desc).toHaveValue(value);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  }
});

test('WEB-70 failed slot reads retry without publishing twice', async ({ page }) => {
  let broken = true;
  let posts = 0;
  const slots = [{ id: 'a', slotDate: '2031-06-10', startTime: '09:00', availableSeats: 5, totalSeats: 8 }];
  await page.route('**/services/svc1/time-slots**', route => {
    if (route.request().method() === 'POST') { posts++; broken = true; return ok(route, slots); }
    return broken ? fail(route) : ok(route, slots);
  });
  await page.goto(base + '/availability');
  const retry = page.getByRole('button', { name: 'Retry time slots' });
  await expect(retry).toBeVisible();
  broken = false;
  await retry.click();
  await expect(page.getByText('5 / 8 open')).toBeVisible();
  await page.locator('#slot-date').fill('2031-06-10');
  await page.getByRole('button', { name: 'Publish Time Slot' }).click();
  await expect(retry).toBeVisible();
  await expect(page.getByText(/may be outdated/)).toBeVisible();
  await expect(page.getByText('5 / 8 open')).toBeVisible();
  broken = false;
  slots.length = 0;
  await retry.click();
  await expect(page.getByText('No time slots scheduled.')).toBeVisible();
  expect(posts).toBe(1);
});

