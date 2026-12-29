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

async function seedAuthCookieAndConsent(context: BrowserContext, page: Page, baseURL = 'http://localhost:3000') {
  await context.addCookies([
    {
      name: 'wakeru_access_token',
      value: 'qa_demo_token',
      url: baseURL,
    },
  ]);
  await page.addInitScript(() => {
    try {
      localStorage.setItem(
        'wakeru_cookie_consent_v1',
        JSON.stringify({ necessary: true, analytics: false, updatedAt: new Date().toISOString() }),
      );
      localStorage.setItem('wakeru_consent_preferences_v1', JSON.stringify({
        hasRecordedDecision: true, source: 'banner', updatedAt: new Date().toISOString(),
        location: false, camera: false, contacts: false, marketing: false, analytics: false,
      }));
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
  await page.getByTestId('compact-filter-bar').getByRole('button', {name:'Filters',exact:true}).click();
  await page
    .getByRole('tablist', { name: 'Filter by transaction type' })
    .getByRole('tab', { name: 'Trips' })
    .click();
  await page.getByRole('dialog', {name:'Filters',exact:true}).getByRole('button', {name:'Done',exact:true}).click();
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
  await page.getByTestId('compact-filter-bar').getByRole('button', {name:'Filters',exact:true}).click();
  await expect(page.getByRole('tab', { name: /Unread/i })).toContainText('4', { timeout: 10_000 });
  await page.getByRole('dialog', {name:'Filters',exact:true}).getByRole('button', {name:'Done',exact:true}).click();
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

test('WAK-06: sent invitation retains trip and traveler after reload, WAK-09 branding', async ({context, page}) => {
  await seedAuthCookieAndConsent(context, page);
  await page.route('**/api/**', route => {
    const url = route.request().url();
    const data = url.includes('/auth/me') ? {user: TEST_USER} :
      url.includes('/invitations/sent') ? {invitations: [{
        _id: 'sent1', tripId: {title:'Goa test'}, toUid:'private-id', toUser:{displayName:'Pat Guest'},
        status:'pending', createdAt:'2026-12-18T10:00:00Z',
      }]} : {};
    return route.fulfill({json:{success:true,data}});
  });
  await page.goto('/invitations');
  for (let i=0;i<2;i++) {
    if (i) await page.reload();
    await page.getByRole('tab',{name:/Sent/}).click();
    await expect(page.getByText('Goa test',{exact:true})).toBeVisible();
    await expect(page.getByText(/Pat Guest/)).toBeVisible();
    await expect(page.getByText('pending',{exact:true}).first()).toBeVisible();
    await expect(page.getByText('private-id')).toHaveCount(0);
    await expect(page).toHaveTitle(/Wakeru/i);
    const sidebar = page.getByRole('complementary');
    await expect(sidebar).toBeVisible();
    await expect(sidebar).not.toContainText('TripSplit');
  }
});
for (const method of ['cash', 'bank_transfer']) {
  test('WAK-12 cancel and explicitly confirm ' + method, async ({context, page, baseURL}) => {
    await seedAuthCookieAndConsent(context, page, baseURL);
    const claims: unknown[] = [];
    await page.route('**/api/**', route => {
      const url = route.request().url();
      const tx = {_id:'tx_1',from:'usr_manish',to:'usr_friend',fromName:'Manish',toName:'Friend',
        amountBase:100,status: claims.length ? 'initiated' : 'pending'};
      const settlement = {_id:'stl',tripId:'trip_goa',baseCurrency:'INR',transactions:[tx]};
      if (url.endsWith('/transactions/tx_1/settle') && route.request().method()==='POST') {
        claims.push(route.request().postDataJSON());
        return route.fulfill({json:{success:true,data:{transaction:{...tx,status:'initiated'},settlement}}});
      }
      const data = url.includes('/auth/me') ? {user: TEST_USER} :
        url.endsWith('/history') ? {history:[]} : url.includes('/settlements/trip/trip_goa') ? {settlement} : {};
      return route.fulfill({json:{success:true,data}});
    });
    await page.goto('/settlements/trip_goa');
    const mark = page.getByRole('button',{name:/Mark Paid/i}).first();
    await expect(mark).toBeVisible({timeout:20000});
    const consent = page.getByRole('button',{name:'Accept all'});
    if (await consent.isVisible()) await consent.click();
    for (const confirm of [false,true]) {
      await mark.click({timeout:10000});
      const modal = page.getByRole('dialog').filter({hasText:'Confirm Offline Payment Claim'});
      await expect(modal).toContainText('No money is moved inside Wakeru.');
      await expect(modal).toContainText('Friend');
      await expect(modal).toContainText('₹100.00');
      await expect(modal).toContainText('Payment Method');
      if (method==='bank_transfer') await page.getByText('Bank Transfer',{exact:true}).click({timeout:10000});
      expect(claims).toEqual([]);
      await page.getByRole('button',{name: confirm ? 'Send payment claim' : 'Cancel',exact:true}).click({timeout:10000});
      await expect(page.getByRole('button',{name:'Send payment claim'})).toHaveCount(0,{timeout:10000});
    }
    expect(claims).toEqual([{paymentMethod:method}]);
  });
}

test('WAK-36 history distinguishes a failed request from empty results and retries', async ({ context, page, baseURL }) => {
  await seedAuthCookieAndConsent(context, page, baseURL);
  let available = false;
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/history')) {
      if (!available) return route.fulfill({ status: 503, json: { success: false } });
      return route.fulfill({ json: { success: true, data: { history: [
        { action: 'partial_payment_confirmed', amount: 12.34, actorName: 'Friend' },
      ] } } });
    }
    const data = path.endsWith('/auth/me') ? { user: TEST_USER }
      : path.includes('/settlements/trip/') ? { settlement: { transactions: [], baseCurrency: 'INR' } } : {};
    return route.fulfill({ json: { success: true, data } });
  });
  await page.goto('/settlements/trip_goa');
  await page.getByRole('button', { name: 'History', exact: true }).click({ timeout: 30000 });
  const dialog = page.getByRole('dialog').filter({ hasText: 'Settlement Audit History' });
  await expect(dialog.getByText('Could not load settlement history.')).toBeVisible();
  await expect(dialog.getByText(/No settlement history/)).toHaveCount(0);
  available = true;
  await dialog.getByRole('button', { name: 'Retry' }).click();
  await expect(dialog.getByText(/PARTIAL PAYMENT CONFIRMED/)).toBeVisible();
  await expect(dialog.getByText('₹12.34')).toBeVisible();
});

test('WAK-36 submits an exact installment and displays the claim and remaining balance', async ({ context, page, baseURL }) => {
  await seedAuthCookieAndConsent(context, page, baseURL);
  const claims: unknown[] = [];
  let role: 'payer' | 'receiver' = 'payer';
  await page.route('**/api/**', route => {
    const request = route.request();
    const url = new URL(request.url());
    const confirmed = claims.length === 2;
    const transaction = {
      _id: 'tx_1', from: 'usr_manish', to: 'usr_friend', fromName: 'Manish', toName: 'Friend',
      amountBase: confirmed ? 87.66 : 100, status: claims.length === 1 ? 'initiated' : 'pending',
      claimId: claims.length === 1 ? 'claim_1' : undefined,
      claimedAmountBase: claims.length === 1 ? 12.34 : undefined,
    };
    const settlement = { _id: 'stl', tripId: 'trip_goa', baseCurrency: 'INR', transactions: [transaction] };
    if (url.pathname.endsWith('/transactions/tx_1/settle') || url.pathname.endsWith('/transactions/tx_1/confirm')) {
      claims.push(request.postDataJSON());
    }
    const data = url.pathname.endsWith('/auth/me')
      ? { user: role === 'payer' ? TEST_USER : { ...TEST_USER, _id: 'usr_friend', id: 'usr_friend', displayName: 'Friend' } }
      : url.pathname.endsWith('/history') ? { history: [] }
        : url.pathname.includes('/settlements/trip/trip_goa') ? { settlement, transaction } : {};
    return route.fulfill({ json: { success: true, data } });
  });
  await page.goto('/settlements/trip_goa');
  await page.getByRole('button', { name: 'Mark Paid' }).first().click();
  const amount = page.getByRole('textbox', { name: 'Payment amount (INR)' });
  const submit = page.getByRole('button', { name: 'Send payment claim' });
  await amount.fill('101');
  await submit.click();
  await expect(page.getByText('Invalid payment amount')).toBeVisible();
  expect(claims).toEqual([]);
  await amount.fill('12.34');
  await submit.click();
  await expect(page.getByText('Awaiting confirmation of ₹12.34')).toBeVisible();
  expect(claims).toEqual([{ paymentMethod: 'cash', partialAmount: 12.34 }]);
  await page.getByRole('button', { name: 'Timeline', exact: true }).click();
  await expect(page.getByText('Awaiting confirmation of ₹12.34')).toBeVisible();
  role = 'receiver';
  await page.reload();
  await expect(page.getByText('Awaiting confirmation of ₹12.34')).toBeVisible();
  await page.getByRole('button', { name: 'Confirm', exact: true }).first().click();
  await expect(page.getByText('₹87.66', { exact: true }).first()).toBeVisible();
  expect(claims[1]).toMatchObject({ claimId: 'claim_1' });
});

test('WAK-33 total spent shows a loading skeleton during a delayed first response',async ({context,page})=>{
  await seedAuthCookieAndConsent(context,page);
  let release!: () => void;
  const gate = new Promise<void>(resolve => {release = resolve;});
  await page.route('**/api/**',async route=>{
    const url = route.request().url();
    if (url.includes('/expenses/mine')) await gate;
    const data = url.includes('/auth/me') ? {user: TEST_USER} :
      url.includes('/expenses/mine') ? {expenses:[],pagination:{page:1,total:0,totalPages:1}} : {};
    return route.fulfill({json:{success:true,data}});
  });
  await page.goto('/expenses',{waitUntil:'domcontentloaded'});
  const skeleton = page.locator('[aria-label="Loading Total Spent"][aria-busy="true"]');
  try { await expect(skeleton).toBeVisible({timeout:15000}); }
  finally {release();}
  await expect(skeleton).toHaveCount(0);
});

test('WAK-08 Friends retries transient verification without losing the session',async ({context,page})=>{
  await seedAuthCookieAndConsent(context,page);
  let checks = 0;
  await page.route('**/api/**',route=>{
    const url = route.request().url();
    if (url.includes('/auth/me') && ++checks === 1) {
      return route.fulfill({status:500,json:{success:false,message:'Temporary failure'}});
    }
    const data = url.includes('/auth/me') ? {user:TEST_USER} :
      url.includes('/friends') ? {friends:[],requests:[],invites:[],count:0} : {};
    return route.fulfill({json:{success:true,data}});
  });
  await page.goto('/friends');
  await expect(page.getByRole('button',{name:'Add Friend'}).first()).toBeVisible({timeout:30000});
  expect(checks).toBeGreaterThan(1);
  const previous = checks;
  await page.reload();
  await expect(page.getByRole('button',{name:'Add Friend'}).first()).toBeVisible();
  expect(checks).toBeGreaterThan(previous);
  await expect(page.getByText(/sign in again/i)).toHaveCount(0);
  expect((await context.cookies()).some(c=>c.name==='wakeru_access_token')).toBe(true);
  await expect(page).toHaveURL(/\/friends$/);
});

test('WEB-09 saved wallpaper does not produce hydration errors on the admin appearance page', async ({context,page,baseURL})=>{
  await context.addCookies([{name:'wakeru_access_token',value:'qa_admin_token',url:baseURL!}]);
  await page.addInitScript(()=>localStorage.setItem('backgroundType','image'));
  const errors: string[] = [];
  page.on('console',msg=>{if (/hydration failed|tree hydrated|hydration-mismatch|did not match/i.test(msg.text())) errors.push(msg.text().slice(0,200));});
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/api/**',route=>{
    const data = route.request().url().includes('/auth/me') ?
      {user:{...TEST_USER,role:'admin',roles:['admin']}} : {themes:[],items:[]};
    return route.fulfill({json:{success:true,data}});
  });
  await page.goto('/admin/appearance');
  await expect(page.getByRole('heading',{name:'Seasonal Event Themes'})).toBeVisible({timeout:25000});
  expect(errors).toEqual([]);
});

test('WAK-01 confirmation disappears in the current tab and on another tab after refresh', async ({context,page})=>{
  await seedAuthCookieAndConsent(context,page);
  const confirmations: unknown[] = [];
  await context.route('**/api/**',route=>{
    const url = route.request().url();
    if (url.endsWith('/transactions/tx_1/confirm') && route.request().method()==='POST'){
      confirmations.push(route.request().postDataJSON());
      return route.fulfill({json:{success:true,data:{isFullySettled:true}}});
    }
    const pending = confirmations.length===0;
    const notice = {_id:'notice1',type:'SETTLEMENT_REQUEST',title:'Payment Sent',message:'Test payment',
      isRead:!pending,isActionable:pending,createdAt:'2026-12-18T10:00:00Z',
      data:{tripId:'trip_goa',transactionId:'tx_1',claimId:'claim_1',claimStatus:pending?'pending_confirmation':'confirmed'},
      actionButtons:pending?[{label:'Confirm Received',action:'confirm_payment',value:'tx_1',style:'primary'}]:[]};
    const data = url.includes('/auth/me') ? {user:TEST_USER} :
      url.includes('/notifications') ? {notifications:[notice],unreadCount:pending?1:0,pagination:{page:1,totalPages:1,total:1}} : {};
    return route.fulfill({json:{success:true,data}});
  });
  const other = await context.newPage();
  for (const tab of [page,other]){
    await tab.goto('/notifications');
    await expect(tab.getByText('Confirm Received',{exact:true}).first()).toBeVisible({timeout:20000});
    const consent = tab.getByRole('button',{name:'Accept all'});
    if (await consent.isVisible()) await consent.click();
  }
  await page.getByText('Confirm Received',{exact:true}).first().click({timeout:10000});
  await expect.poll(()=>confirmations.length,{timeout:10000}).toBe(1);
  await expect(page.getByText('Confirm Received',{exact:true})).toHaveCount(0,{timeout:10000});
  await other.getByRole('button',{name:'Refresh',exact:true}).click({timeout:10000});
  await expect(other.getByText('Confirm Received',{exact:true})).toHaveCount(0,{timeout:10000});
  expect(confirmations).toEqual([{claimId:'claim_1'}]);
});

test('WEB-06 trip expense proxy rejects conflicting trips before forwarding and retains the retry key',async ({context,page})=>{
  await seedAuthCookieAndConsent(context,page);
  await page.goto('/invitations');
  const result = await page.evaluate(async ()=>{
    const key=crypto.randomUUID();
    async function send(tripId:string) {
      const response=await fetch('/api/v1/trips/trip-a/expenses',{
        method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':key},
        body:JSON.stringify({tripId,title:'Fixture'}),
      });
      return {status:response.status,body:await response.json()};
    }
    return {key, rejected:await send('trip-b'), accepted:await send('trip-a')};
  });
  expect(result.rejected.status).toBe(400);
  expect(result.rejected.body.error.code).toBe('TRIP_ID_MISMATCH');
  expect(result.accepted.status).toBe(200);
  expect(result.accepted.body.data).toEqual({calls:1,key:result.key,tripId:'trip-a'});
});
