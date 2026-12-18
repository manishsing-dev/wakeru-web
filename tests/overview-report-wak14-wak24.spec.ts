import fs from 'node:fs/promises';
import { test, expect, type BrowserContext, type Page } from '@playwright/test';

const TEST_USER = {
  _id: 'usr_manish',
  id: 'usr_manish',
  name: 'Manish',
  displayName: 'Manish',
  email: 'manish@wakeru.test',
  role: 'user',
  activeMode: 'customer',
  preferences: {
    theme: 'light',
    defaultCurrency: 'INR',
    language: 'en',
    timezone: 'Asia/Kolkata',
  },
};

const GOA_TRIP = {
  _id: 'trip_goa_1',
  tripId: 'trip_goa_1',
  title: 'QA Demo: Goa Weekend',
  baseCurrency: 'INR',
  totalSpentBase: 51800,
  startDate: '2026-12-14T00:00:00.000Z',
  endDate: '2026-12-19T00:00:00.000Z',
  members: [
    {
      userId: 'usr_manish',
      displayName: 'Manish',
      role: 'owner',
      totalPaidBase: 31800,
      totalOwesBase: 20720,
      isActive: true,
    },
    {
      userId: 'usr_friend',
      displayName: 'Trip Split',
      role: 'member',
      totalPaidBase: 1800,
      totalOwesBase: 31080,
      isActive: true,
    },
  ],
  stops: [
    {
      _id: 'stop_goa',
      title: 'Panjim',
      name: 'Panjim',
      currency: 'INR',
      totalSpentLocal: 51800,
      totalSpentBase: 51800,
      expenseCount: 3,
      order: 0,
    },
  ],
};

const GOA_EXPENSES = [
  {
    _id: 'exp_1',
    tripId: 'trip_goa_1',
    stopId: 'stop_goa',
    title: 'manish testing',
    category: 'transport',
    amountLocal: 50000,
    amountBase: 50000,
    currency: 'INR',
    baseCurrency: 'INR',
    paidBy: 'usr_manish',
    paidByName: 'Manish',
    date: '2026-12-14T10:00:00.000Z',
    splits: [
      { userId: 'usr_manish', amountLocal: 20000, amountBase: 20000 },
      { userId: 'usr_friend', amountLocal: 30000, amountBase: 30000 },
    ],
  },
  {
    _id: 'exp_2',
    tripId: 'trip_goa_1',
    stopId: 'stop_goa',
    title: 'Airport Cab',
    category: 'transport',
    amountLocal: 1000,
    amountBase: 1000,
    currency: 'INR',
    baseCurrency: 'INR',
    paidBy: 'usr_manish',
    paidByName: 'Manish',
    date: '2026-12-14T12:00:00.000Z',
    splits: [
      { userId: 'usr_manish', amountLocal: 500, amountBase: 500 },
      { userId: 'usr_friend', amountLocal: 500, amountBase: 500 },
    ],
  },
  {
    _id: 'exp_3',
    tripId: 'trip_goa_1',
    stopId: 'stop_goa',
    title: 'Ferry Pass',
    category: 'transport',
    amountLocal: 800,
    amountBase: 800,
    currency: 'INR',
    baseCurrency: 'INR',
    paidBy: 'usr_friend',
    paidByName: 'Trip Split',
    date: '2026-12-14T16:00:00.000Z',
    splits: [
      { userId: 'usr_manish', amountLocal: 220, amountBase: 220 },
      { userId: 'usr_friend', amountLocal: 580, amountBase: 580 },
    ],
  },
];

const GOA_SETTLEMENT = {
  _id: 'stl_goa_1',
  tripId: 'trip_goa_1',
  baseCurrency: 'INR',
  transactions: [
    {
      id: 'tx_conf_1',
      fromUserId: 'usr_friend',
      fromUserName: 'Trip Split',
      toUserId: 'usr_manish',
      toUserName: 'Manish',
      amount: 720,
      amountBase: 720,
      currency: 'INR',
      status: 'confirmed',
    },
    {
      id: 'tx_pending_1',
      fromUserId: 'usr_friend',
      fromUserName: 'Trip Split',
      toUserId: 'usr_manish',
      toUserName: 'Manish',
      amount: 30000,
      amountBase: 30000,
      currency: 'INR',
      status: 'pending',
    },
  ],
};

async function setupGoaOverviewMocks(context: BrowserContext, page: Page) {
  await context.addCookies([
    {
      name: 'wakeru_access_token',
      value: 'qa_demo_token',
      url: 'http://localhost:3000',
    },
  ]);

  await page.route('**/api/**', async (route) => {
    const url = route.request().url();

    if (url.includes('/api/v1/auth/me')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            user: TEST_USER,
            vendor: null,
            hasVendorAccount: false,
            regionCode: 'IN',
          },
        }),
      });
    }

    if (url.includes('/api/v1/expenses/trip/trip_goa_1/analytics')) {
      await new Promise((r) => setTimeout(r, 350));
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            overall: { totalSpent: 51800, expenseCount: 3 },
            byCategory: [{ category: 'transport', totalAmount: 51800 }],
            dailyTrend: [{ date: '2026-12-14', totalAmount: 51800 }],
          },
        }),
      });
    }

    if (url.includes('/api/v1/expenses/trip/trip_goa_1')) {
      await new Promise((r) => setTimeout(r, 350));
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            items: GOA_EXPENSES,
            expenses: GOA_EXPENSES,
            pagination: { page: 1, limit: 30, totalPages: 1, total: 3 },
          },
        }),
      });
    }

    if (url.includes('/api/v1/settlements/trip/trip_goa_1')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            settlement: GOA_SETTLEMENT,
            summary: { netBalance: 30000, pendingCount: 1 },
          },
        }),
      });
    }

    if (url.includes('/api/v1/trips/trip_goa_1')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { trip: GOA_TRIP } }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: {} }),
    });
  });
}

test('WAK-14 & WAK-24: Goa Overview first load stays consistent and Trip Report matches Settle Up ₹30,000 balance', async ({
  context,
  page,
}) => {
  await setupGoaOverviewMocks(context, page);

  await page.goto('/trips/trip_goa_1');

  // Dismiss DPDP cookie consent if shown
  const acceptConsent = page.getByRole('button', { name: 'Accept all' });
  if (await acceptConsent.isVisible({ timeout: 2_500 }).catch(() => false)) {
    await acceptConsent.click();
  }

  const overview = page.getByRole('region', { name: 'Trip spending overview' });

  // Spent metric is visible immediately; delayed sub-panels must show Loading…, never "No expenses"
  await expect(overview.locator('strong', { hasText: '₹51,800.00' })).toBeVisible({
    timeout: 10_000,
  });
  await expect(
    overview.getByText('Daily spend will appear after expenses are added.'),
  ).toHaveCount(0);

  // After delayed analytics + expenses resolve, All trip -> Budget immediately populates without switching tabs
  await expect(overview.getByText('Transport')).toBeVisible({ timeout: 10_000 });
  await expect(overview.getByText('100% of spend')).toBeVisible();
  await expect(overview.getByText('Recent Expenses (3)')).toBeVisible();
  await expect(
    overview.locator('figure[aria-label="Daily trip expenses"]'),
  ).toBeVisible();

  // Switch to Categories and confirm Transport donut + breakdown render consistently
  await overview.getByRole('tab', { name: 'Categories' }).click();
  await expect(
    overview.locator('figure[aria-label="Expense categories"]'),
  ).toBeVisible();
  await expect(overview.getByRole('listitem').getByText('Transport')).toBeVisible();

  // Return to Budget, toggle Last 3 days -> All trip and confirm data stays intact
  await overview.getByRole('tab', { name: 'Budget' }).click();
  await overview.getByRole('tab', { name: 'Last 3 days' }).click();
  await overview.getByRole('tab', { name: 'All trip' }).click();
  await expect(overview.getByText('Recent Expenses (3)')).toBeVisible();

  // WAK-24: Open PDF & Text Trip Report modal and verify Settle Up ₹30,000 balance matches Settle Up tab
  await page.getByRole('button', { name: /PDF Report/i }).click();
  const preview = page.getByRole('textbox', { name: 'Text report preview' });
  await expect(preview).toBeVisible();
  const previewText = await preview.inputValue();
  expect(previewText).toContain('SETTLE UP OUTSTANDING');
  expect(previewText).toContain('Manish: Gets back ₹30,000.00');
  expect(previewText).toContain('Trip Split: Owes ₹30,000.00');
  expect(previewText).toContain('Net before settlements: -₹29,280.00');

  // Verify downloaded printable HTML report uses the exact same Settle Up ₹30,000 figures
  await page.evaluate(() => {
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw new Error('Denied');}}});
    document.execCommand = () => false;
  });
  await page.getByRole('button',{name:'Copy Text Report'}).click();
  await expect(page.getByText('Clipboard Blocked').first()).toBeVisible({timeout:5000});
  await expect(preview).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: /Download Printable Report/i }).click();
  const download = await downloadPromise;
  const downloadedPath = await download.path();
  expect(downloadedPath).toBeTruthy();
  const htmlContent = await fs.readFile(downloadedPath!, 'utf-8');
  expect(htmlContent).toContain('Gets back ₹30,000.00');
  expect(htmlContent).toContain('Owes ₹30,000.00');
  expect(htmlContent).toContain('Net before settlements');
});
