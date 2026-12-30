import { test, expect, type BrowserContext, type Page } from '@playwright/test';

const USER = 'fixture-command-center';
const asOf = '2026-12-29T11:00:00Z';
type Material = 'glass' | 'outlined' | 'solid';
type Theme = 'light' | 'dark';
const trips = [
  { _id: 'fixture-goa', tripId: 'fixture-goa', title: 'Goa coastal weekend', destination: 'Goa, India', coverImage: '/heroImg.png', startDate: '2026-12-28T00:00:00Z', endDate: '2027-01-03T00:00:00Z', daysLeft: 4, status: 'active', totalSpent: 9600, totalBudget: 18000, baseCurrency: 'INR', memberCount: 3, memberPreviews: [{ userId: USER, displayName: 'Alex' }, { userId: 'fixture-ria', displayName: 'Ria' }, { userId: 'fixture-dev', displayName: 'Dev' }] },
  { _id: 'fixture-manali', tripId: 'fixture-manali', title: 'Manali mountain escape', destination: 'Manali, India', coverImage: '/wallpapers/wakeru-mountain-night.webp', startDate: '2027-01-07T00:00:00Z', endDate: '2027-01-12T00:00:00Z', daysLeft: 12, status: 'planning', totalSpent: 2100, totalBudget: 12000, baseCurrency: 'INR', memberCount: 2 },
];
const actions = [
  { actionType: 'view_you_owe', title: 'Fixture payment pending', message: 'Review the outstanding transfer.', priority: 'urgent', count: 1 },
  { actionType: 'view_friend_requests', title: 'Fixture friend request', message: 'A new travel companion has requested to connect.', priority: 'normal', count: 2 },
  { actionType: 'view_trips', title: 'Fixture trip ending soon', message: 'Review your upcoming trip plans.', priority: 'normal', count: 3, actionData: { filter: 'ending-soon' } },
];
const notifications = [
  { _id: 'fixture-invite', userId: USER, type: 'TRIP_INVITATION', title: 'Fixture invitation', message: 'Review this trip invitation.', isRead: false, isActionable: true, data: { invitationId: 'fixture-invitation', tripId: 'fixture-goa' }, createdAt: asOf },
  { _id: 'fixture-expense-notice', userId: USER, type: 'EXPENSE_ADDED', title: 'Fixture expense update', message: 'A shared cost was logged.', isRead: false, createdAt: asOf },
];

async function fixture(context: BrowserContext, baseURL: string | undefined, count: number, theme: Theme, material: Material, wallpaper: boolean) {
  if (!baseURL || !['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)) throw new Error('Dashboard acceptance requires isolated loopback');
  const origin = new URL(baseURL).origin;
  const writes: string[] = [];
  const user = {
    id: USER, _id: USER, name: 'Alex Traveler', displayName: 'Alex Traveler', email: 'alex@example.test', role: 'user', roles: ['user'], activeMode: 'customer', stats: { totalExpenses: 3 },
    preferences: { theme, defaultCurrency: 'INR', language: 'en', timezone: 'UTC',
      appearance: { themePreset: theme, backgroundType: wallpaper ? 'image' : 'color', backgroundImage: wallpaper ? 'wakeru-mountain-night' : null, backgroundBlur: 0, cardSurfaceStyle: material, seasonalThemesEnabled: false } },
  };
  await context.addCookies([{ name: 'wakeru_access_token', value: 'fixture-command-session', url: origin }]);
  await context.addInitScript(() => {
    localStorage.setItem('dismiss_onboarding', 'true');
    localStorage.setItem('wakeru_consent_preferences_v1', JSON.stringify({ hasRecordedDecision: true, source: 'banner', updatedAt: new Date().toISOString(), location: false, camera: false, contacts: false, marketing: false, analytics: false }));
  });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url()), path = url.pathname;
    if (url.origin !== origin) return route.abort();
    if (!path.startsWith('/api/')) return route.continue();
    if (route.request().method() !== 'GET') { writes.push(path); return route.fulfill({ status: 405, json: { success: false } }); }
    const ok = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (path.includes('/auth/me')) return ok({ user, vendor: null, hasVendorAccount: false, regionCode: 'IN' });
    if (path.includes('/readiness')) return route.fulfill({ json: { ready: true, status: 'ready' } });
    if (path.includes('/seasonal-theme')) return ok({ theme: null });
    if (path.includes('/users/consent')) return ok({ consent: { essential: true, hasRecordedDecision: true, source: 'settings', updatedAt: asOf, location: false, camera: false, contacts: false, marketing: false, analytics: false } });
    if (path.includes('/users/preferences')) return ok({ preferences: user.preferences });
    if (path.endsWith('/notifications/unread-count')) return ok({ unreadCount: 2 });
    if (path.endsWith('/notifications/stats')) return ok({ stats: [{ _id: 'GENERAL', total: 2, unread: 2 }] });
    if (path.endsWith('/notifications')) return ok({ notifications, viewerId: USER, unreadCount: 2, asOf, pagination: { total: 2, page: Number(url.searchParams.get('page') || 1), limit: Number(url.searchParams.get('limit') || 50), pages: 1, hasMore: false } });
    if (path.endsWith('/reminders')) return ok({ reminders: [{ _id: 'fixture-reminder', userId: USER, type: 'general', title: 'Fixture packing reminder', message: 'Pack a charger.', status: 'active', nextTriggerAt: '2027-01-01T10:00:00Z', updatedAt: asOf }], total: 1, activeCount: 1 });
    if (path.endsWith('/reminders/incoming')) return ok({ reminders: [], count: 0 });
    if (path.includes('/finance/overview')) return ok({ month: '2026-12', monthLabel: 'December 2026', currency: 'INR', totalIncome: 12000, totalExpense: 8000, netBalance: 4000, totalTransactions: 4, amountPaidByMe: 8000, myShare: 4000, amountLent: 1000, amountBorrowed: 500, peopleBreakdown: [{ userId: 'fixture-ria', name: 'Ria', net: 1000, direction: 'they_owe_you' }] });
    if (path.includes('/dashboard')) return ok({
      stats: { totalTripsCount: count, totalSpent: 9600 },
      balances: { totalOwed: 500, totalLent: 1000, netBalance: 500, baseCurrency: 'INR' },
      activeTrips: trips.slice(0, count), recentlyCompleted: [], recentExpenses: [],
      monthlyTrend: [{ month: '2026-10', monthName: 'Oct', total: 2000 }, { month: '2026-11', monthName: 'Nov', total: 4500 }, { month: '2026-12', monthName: 'Dec', total: 9600 }],
      categories: [{ category: 'stay', totalAmount: 6000, percentage: 62.5 }, { category: 'food', totalAmount: 3600, percentage: 37.5 }],
      pendingActions: actions, quickStats: { totalTrips: count, totalExpenses: 3, activeTripsCount: count },
    });
    if (path.endsWith('/trips')) return ok({ trips: trips.slice(0, count), pagination: { page: 1, limit: 10, totalPages: 1, totalCount: count } });
    return ok({});
  });
  return writes;
}

async function assertNoOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
}
async function ready(page: Page, theme: Theme, material: Material) {
  await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await expect(page.locator('html')).toHaveAttribute('data-card-style', material);
  await expect(page.getByTestId('dashboard-primary-grid')).toBeVisible();
  const center = page.getByTestId('dashboard-action-center');
  await expect(center.getByTestId('dashboard-status-tile')).toHaveCount(3);
  await expect(center.getByTestId('dashboard-status-tile').nth(0)).toHaveText(/Unread notifications\s*2/);
  await expect(center.getByTestId('dashboard-status-tile').nth(1)).toHaveText(/Needs review\s*1/);
  await expect(center.getByTestId('dashboard-status-tile').nth(2)).toHaveText(/Your active reminders\s*1/);
  const alerts = page.locator('[aria-label="Pending actions"] > button');
  await expect(alerts).toHaveCount(3);
  for (let i = 0; i < actions.length; i++) await expect(alerts.nth(i)).toContainText(actions[i].title);
  await expect(page.getByRole('button', { name: 'Search trips' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Refresh dashboard' })).toBeVisible();
  await expect(page.getByText('Total Net Balance', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hide balance amounts' })).toBeVisible();
  const quick = page.locator('[aria-labelledby="quick-actions-heading"]');
  for (const label of ['Add Expense','New Trip','Settle Up','Analytics']) await expect(quick.getByRole('button', { name: new RegExp(label) })).toBeVisible();
  const finance = page.getByTestId('dashboard-finance-strip');
  await expect(finance).toBeVisible();
  for (const label of ['MONTHLY NET BALANCE','Paid by me','My share','Lent','Borrowed']) await expect(finance.getByText(label, { exact: true })).toBeVisible();
  await expect(finance.getByRole('button', { name: 'Finance Overview' })).toBeVisible();
  await expect(finance.getByRole('button', { name: /Remind/ })).toBeVisible();
  await expect(page.getByText('Monthly Spending Trend', { exact: true })).toBeVisible();
  await expect(page.getByText('Spending Breakdown', { exact: true })).toBeVisible();
  await assertNoOverflow(page);
}

test('single-trip command center: real responsive composition, light glass wallpaper, status and finance controls', async ({ page, context, baseURL }, testInfo) => {
  const writes = await fixture(context, baseURL, 1, 'light', 'glass', true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await ready(page, 'light', 'glass');
  const grid = page.getByTestId('dashboard-primary-grid');
  const left = grid.locator(':scope > div').first(), right = grid.locator(':scope > div').last();
  const card = page.locator('[data-trip-card]');
  await expect(card).toHaveCount(1);
  await expect(card).toHaveAttribute('data-trip-card-presentation', 'dashboard');
  await expect(card.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '53');
  await expect(card.getByRole('button', { name: 'Open trip Goa coastal weekend' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Open finance overview for Goa coastal weekend' })).toBeVisible();
  for (const width of [1920, 1280]) {
    await page.setViewportSize({ width, height: 1080 });
    expect((await right.boundingBox())!.x).toBeGreaterThan((await left.boundingBox())!.x);
    expect((await right.boundingBox())!.y).toBeCloseTo((await left.boundingBox())!.y, 0);
    expect((await card.boundingBox())!.width).toBeGreaterThan((await left.boundingBox())!.width * 0.95);
    await expect(card).toHaveCSS('display', 'grid');
    expect((await card.boundingBox())!.height).toBeLessThanOrEqual(340);
    const tripBox = (await card.boundingBox())!, actionBox = (await right.boundingBox())!;
    expect(Math.abs(tripBox.y + tripBox.height - actionBox.y - actionBox.height)).toBeLessThanOrEqual(2);
    await expect(card.getByRole('button', { name: 'Open trip Goa coastal weekend' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Open finance overview for Goa coastal weekend' })).toBeVisible();
    const alerts = page.locator('[aria-label="Pending actions"] > button');
    expect((await alerts.nth(0).boundingBox())!.width).toBeCloseTo((await alerts.nth(2).boundingBox())!.width, 0);
    await assertNoOverflow(page);
    await page.screenshot({ animations: 'disabled', path: testInfo.outputPath(`command-center-${width}.png`) });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await right.boundingBox())!.y).toBeGreaterThan((await left.boundingBox())!.y);
  await expect(card).toHaveCSS('display', 'flex');
  await assertNoOverflow(page);
  await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('command-center-mobile.png') });
  await page.getByTestId('dashboard-finance-strip').scrollIntoViewIfNeeded();
  await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('command-center-mobile-finance.png') });
  await page.getByRole('button', { name: 'Hide balance amounts' }).click();
  await expect(page.getByRole('button', { name: 'Show balance amounts' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Show balance amounts' }).click();
  await page.getByTestId('dashboard-action-center').getByRole('button', { name: 'Open inbox' }).click();
  await expect(page).toHaveURL(/\/notifications/);
  expect(writes).toEqual([]);
});

test('multi-trip dark outlined carousel preserves keyboard selection and actual trip controls', async ({ page, context, baseURL }, testInfo) => {
  const writes = await fixture(context, baseURL, 2, 'dark', 'outlined', false);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 1000 });
  await ready(page, 'dark', 'outlined');
  const carousel = page.getByRole('region', { name: 'Trips carousel' });
  const cards = carousel.locator('[data-trip-card]');
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toHaveAttribute('data-trip-card-mode', 'immersive');
  await expect(cards.first()).toHaveAttribute('data-trip-card-presentation', 'dashboard');
  await carousel.focus();
  await carousel.press('ArrowRight');
  await expect(page.getByRole('tab', { name: /View trip 2 of 2/ })).toHaveAttribute('aria-selected', 'true');
  await carousel.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: /View trip 1 of 2/ })).toHaveAttribute('aria-selected', 'true');
  await assertNoOverflow(page);
  await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('command-center-multi-dark.png') });
  expect(writes).toEqual([]);
});

test('verified zero active trips retains conventional create-trip empty state and no fake trip cards', async ({ page, context, baseURL }, testInfo) => {
  const writes = await fixture(context, baseURL, 0, 'light', 'solid', false);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page, 'light', 'solid');
  await expect(page.locator('[data-trip-card]')).toHaveCount(0);
  await expect(page.getByText('No active trips yet', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create Trip', exact: true })).toBeVisible();
  await assertNoOverflow(page);
  await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('command-center-zero-mobile.png') });
  expect(writes).toEqual([]);
});
