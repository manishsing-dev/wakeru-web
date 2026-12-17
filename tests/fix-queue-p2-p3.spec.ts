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

async function seedAuthCookieAndConsent(context: BrowserContext, page: Page) {
  await context.addCookies([
    {
      name: 'wakeru_access_token',
      value: 'qa_demo_token',
      url: 'http://localhost:3000',
    },
  ]);
  await page.addInitScript(() => {
    try {
      localStorage.setItem(
        'wakeru_cookie_consent_v1',
        JSON.stringify({ necessary: true, analytics: false, updatedAt: new Date().toISOString() }),
      );
    } catch {
      // ignore storage errors
    }
  });
}

test('WAK-22: Members tab and header Travelers update in-place on focus without manual page reload', async ({
  context,
  page,
}) => {
  await seedAuthCookieAndConsent(context, page);

  let accepted = false;
  await page.route('**/api/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/api/v1/auth/me')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { user: TEST_USER, regionCode: 'IN' } }),
      });
    }
    const members = accepted
      ? [
          { userId: 'usr_manish', displayName: 'Manish', role: 'owner', isActive: true },
          { userId: 'usr_friend', displayName: 'Trip Split', role: 'member', isActive: true },
        ]
      : [{ userId: 'usr_manish', displayName: 'Manish', role: 'owner', isActive: true }];

    if (url.includes('/api/v1/trips/trip_wak22/members')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { members } }),
      });
    }
    if (url.includes('/api/v1/trips/trip_wak22')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            trip: {
              _id: 'trip_wak22',
              title: 'Sync Demo',
              baseCurrency: 'INR',
              startDate: '2026-12-14T00:00:00.000Z',
              endDate: '2026-12-19T00:00:00.000Z',
              members,
              stops: [],
            },
          },
        }),
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: {} }) });
  });

  await page.clock.install();
  await page.goto('/trips/trip_wak22');
  await page.getByRole('tab', { name: 'Members' }).click();
  await expect(page.getByText('Your crew · 1')).toBeVisible({ timeout: 10_000 });

  // Simulate invited traveler accepting on another device, followed by reconnect/visibility after stale window
  accepted = true;
  await page.clock.fastForward(46_000);
  await page.evaluate(() => {
    window.dispatchEvent(new Event('online'));
    document.dispatchEvent(new Event('visibilitychange'));
  });

  await expect(page.getByText('Your crew · 2')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Trip Split', { exact: true })).toBeVisible();
});

test('WAK-04: Trip Setup wizard disables Step 1 when paused and preserves inputs on mid-flow 403', async ({
  context,
  page,
}) => {
  await seedAuthCookieAndConsent(context, page);

  let tripCreationEnabled = false;
  await page.route('**/api/**', async (route) => {
    const url = route.request().url();
    const method = route.request().method();
    if (url.includes('/api/v1/auth/me')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { user: TEST_USER, regionCode: 'IN' } }),
      });
    }
    if (url.includes('/api/v1/subscription/entitlements') || url.includes('/api/v1/subscriptions/entitlements')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            plan: { id: 'p_free', key: 'free', name: 'Free', isDefault: true, billingInterval: 'monthly', description: '' },
            features: { trip_creation: tripCreationEnabled },
            limits: { trips: { value: null, unlimited: true } },
            usage: { trips: 1 },
            remaining: { trips: null },
            isPaid: false,
            subscription: { status: 'none', cancelAtPeriodEnd: false, autoRenew: false },
          },
        }),
      });
    }
    if (url.includes('/api/v1/trips') && method === 'POST') {
      return route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          message: 'Trip creation temporarily paused for maintenance.',
        }),
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: {} }) });
  });

  await page.goto('/trips/create');
  await expect(page.getByText('Trip Creation Currently Paused')).toBeVisible({ timeout: 10_000 });
  const acceptConsent = page.getByRole('button', { name: 'Accept all' });
  if (await acceptConsent.isVisible({ timeout: 2_500 }).catch(() => false)) {
    await acceptConsent.click();
  }
  await expect(page.getByRole('button', { name: 'Start Blank' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Continue to Details' })).toBeDisabled();

  // Reopen creation and advance through wizard; simulate mid-flow pause on submit
  tripCreationEnabled = true;
  await page.getByRole('button', { name: 'Re-check availability' }).click();
  await expect(page.getByRole('button', { name: 'Continue to Details' })).toBeEnabled();
  await page.getByRole('button', { name: 'Continue to Details' }).click();

  await page.getByPlaceholder(/Goa Beach Escape/i).fill('Preserved Mid-Flow Trip');
  await page.getByRole('button', { name: 'Add Crew' }).click();
  await page.getByRole('button', { name: /Review Trip/i }).click();
  await page.getByRole('button', { name: 'Create Trip' }).click();

  await expect(page.getByRole('alert', { name: 'Trip creation status' })).toBeVisible();
  await expect(page.getByText('Preserved Mid-Flow Trip')).toBeVisible();
});

test('WAK-17 & WAK-27: Include trips labels Personal vs Trip shares cleanly and Transactions deduplicates auto-synced expenseId copies', async ({
  context,
  page,
}) => {
  await seedAuthCookieAndConsent(context, page);

  const dupRows = [
    {
      _id: 'ft_1a',
      type: 'trip_expense',
      expenseId: 'exp_1',
      isAutoGenerated: true,
      title: 'manish testing',
      category: 'transport',
      amount: 49280,
      myShare: 20000,
      currency: 'INR',
      tripName: 'QA Demo: Goa Weekend',
      date: '2026-12-14T10:00:00.000Z',
    },
    {
      _id: 'ft_1b',
      type: 'trip_expense',
      expenseId: 'exp_1',
      isAutoGenerated: true,
      title: 'manish testing',
      category: 'transport',
      amount: 49280,
      myShare: 20000,
      currency: 'INR',
      tripName: 'QA Demo: Goa Weekend',
      date: '2026-12-14T10:00:00.000Z',
    },
    {
      _id: 'ft_2',
      type: 'trip_expense',
      expenseId: 'exp_2',
      isAutoGenerated: true,
      title: 'Fictional Cab',
      category: 'transport',
      amount: 900,
      myShare: 450,
      currency: 'INR',
      tripName: 'QA Demo: Goa Weekend',
      date: '2026-12-14T12:00:00.000Z',
    },
    {
      _id: 'ft_3',
      type: 'trip_expense',
      expenseId: 'exp_3',
      isAutoGenerated: true,
      title: 'Airport Cab',
      category: 'transport',
      amount: 270,
      myShare: 270,
      currency: 'INR',
      tripName: 'QA Demo: Goa Weekend',
      date: '2026-12-14T14:00:00.000Z',
    },
  ];

  await page.route('**/api/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/api/v1/auth/me')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { user: TEST_USER, regionCode: 'IN' } }),
      });
    }
    if (url.includes('/api/v1/finance/dashboard')) {
      const includeTrips = url.includes('includeTripExpenses=true');
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            monthlyOverview: {
              totalExpense: includeTrips ? 20720 : 0,
              totalIncome: 0,
              budget: 0,
              averageDailyExpense: includeTrips ? 1381.33 : 0,
              manualExpenses: 0,
              tripExpenses: includeTrips ? 20720 : 0,
            },
            categoryBreakdown: includeTrips
              ? [{ category: 'transport', spent: 20720, percentOfTotal: 100, isOverBudget: false }]
              : [],
            recentTransactions: includeTrips ? dupRows : [],
            stats: { transactionCount: includeTrips ? 3 : 0 },
          },
        }),
      });
    }
    if (url.includes('/api/v1/finance/categories') || url.includes('/api/v1/finance/tags')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: [] }),
      });
    }
    if (url.includes('/api/v1/finance/transactions')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            transactions: dupRows,
            pagination: { page: 1, limit: 25, total: 3, totalPages: 1, hasMore: false },
          },
        }),
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: {} }) });
  });

  await page.goto('/finance');
  await page.getByRole('tab', { name: 'Include trips' }).click();
  await expect(page.getByText('Personal ₹0.00 · Trip shares ₹20,720.00')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('manish testing')).toHaveCount(1);

  await page.goto('/finance/transactions');
  await expect(page.getByText('All Transactions')).toBeVisible({ timeout: 10_000 });
  await page
    .getByRole('tablist', { name: 'Filter by transaction type' })
    .getByRole('tab', { name: 'Trips' })
    .click();
  await expect(page.getByText('manish testing')).toHaveCount(1);
  await expect(page.getByText('Fictional Cab')).toHaveCount(1);
  await expect(page.getByText('Airport Cab')).toHaveCount(1);
});

test('WAK-07, WAK-26, WAK-03 & WAK-25: Unified invites badge, synced unread bell, linked expenses and preserved settlement history', async ({
  context,
  page,
}) => {
  await seedAuthCookieAndConsent(context, page);

  await page.route('**/api/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/api/v1/auth/me')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { user: TEST_USER, regionCode: 'IN' } }),
      });
    }
    if (url.includes('/api/v1/notifications/unread-count')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { unreadCount: 3 } }),
      });
    }
    if (url.includes('/api/v1/notifications')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            notifications: [
              { _id: 'n1', type: 'SYSTEM', title: 'One', message: 'A', isRead: false, createdAt: '2026-12-15T10:00:00.000Z' },
              { _id: 'n2', type: 'SYSTEM', title: 'Two', message: 'B', isRead: false, createdAt: '2026-12-15T10:01:00.000Z' },
              { _id: 'n3', type: 'SYSTEM', title: 'Three', message: 'C', isRead: false, createdAt: '2026-12-15T10:02:00.000Z' },
              { _id: 'n4', type: 'SYSTEM', title: 'Four', message: 'D', isRead: false, createdAt: '2026-12-15T10:03:00.000Z' },
            ],
            unreadCount: 4,
            pagination: { total: 4, page: 1, limit: 50, pages: 1 },
          },
        }),
      });
    }
    if (url.includes('/api/v1/invitations/pending')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: { invitations: [{ _id: 'inv_1', tripTitle: 'Goa', status: 'pending' }] },
        }),
      });
    }
    if (url.includes('/api/v1/trips/join-requests/all')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: { requests: [{ _id: 'jr_1', tripId: 't1', tripTitle: 'Goa', userName: 'Alex' }] },
        }),
      });
    }
    if (url.includes('/api/v1/settlements/trip/trip_goa/history')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            history: [
              { _id: 'h_new', action: 'PAYMENT_CONFIRMED', fromName: 'Trip Split', toName: 'Manish', amount: 30000, timestamp: '2026-12-15T05:17:00.000Z' },
              { _id: 'h_old', action: 'PAYMENT_CONFIRMED', fromName: 'Trip Split', toName: 'Manish', amount: 450, timestamp: '2026-12-14T08:00:00.000Z', isLegacyPreserved: true },
            ],
          },
        }),
      });
    }
    if (url.includes('/api/v1/settlements/trip/trip_goa')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            settlement: {
              _id: 'stl_1',
              tripId: 'trip_goa',
              baseCurrency: 'INR',
              transactions: [
                {
                  _id: 'tx_1',
                  from: 'usr_friend',
                  fromName: 'Trip Split',
                  to: 'usr_manish',
                  toName: 'Manish',
                  amountBase: 30000,
                  status: 'pending',
                  settledExpenseIds: ['exp_50k'],
                },
              ],
            },
          },
        }),
      });
    }
    if (url.includes('/api/v1/expenses/trip/trip_goa')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            expenses: [{ _id: 'exp_50k', title: 'manish testing', category: 'transport', amountLocal: 50000, amountBase: 50000 }],
            pagination: { page: 1, limit: 30, totalPages: 1, total: 1 },
          },
        }),
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: {} }) });
  });

  // WAK-26: Notifications page syncs header bell unreadCount from 3 -> 4 cleanly
  await page.goto('/notifications');
  await expect(page.getByRole('tab', { name: /Unread/i })).toContainText('4', { timeout: 10_000 });
  await expect(page.getByRole('link', { name: /Notifications/i }).first()).toContainText('4');

  // WAK-07: Single Invitations & Requests screen switches to Join Requests inline without leaving route
  await page.goto('/invitations');
  await expect(
    page.getByRole('main').getByRole('heading', { name: 'Invitations & Requests' }),
  ).toBeVisible({ timeout: 10_000 });
  const socialToggle = page.getByRole('button', { name: 'Social' });
  if ((await socialToggle.getAttribute('aria-expanded')) === 'false') {
    await socialToggle.click();
  }
  await expect(
    page.getByRole('link', { name: /Invitations & Requests/i }).first(),
  ).toContainText('2');
  await page.getByRole('tab', { name: /Join Requests/i }).click();
  await expect(page.getByText('Alex')).toBeVisible();
  expect(page.url()).toContain('/invitations');

  // WAK-03 & WAK-25: Linked expenses count and Preserved legacy confirmations in History
  await page.goto('/settlements/trip_goa');
  await expect(page.getByText('1 linked expense')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByText('Legacy preserved')).toBeVisible();
  await expect(page.getByText('₹450.00')).toBeVisible();
});
