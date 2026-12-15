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

const TEST_TRIP = {
  _id: 'trip_pg_links',
  tripId: 'trip_pg_links',
  title: 'QA Demo: Postgres Expense Links',
  baseCurrency: 'INR',
  startDate: '2026-12-14T00:00:00.000Z',
  endDate: '2026-12-19T00:00:00.000Z',
  members: [
    { userId: 'usr_manish', displayName: 'Manish', role: 'owner', isActive: true },
    { userId: 'usr_friend', displayName: 'Trip Split', role: 'member', isActive: true },
  ],
  stops: [
    {
      _id: 'stop_1',
      title: 'Primary Stop',
      currency: 'INR',
      currentExchangeRate: 1,
      order: 0,
    },
  ],
};

async function setupExpensePageMocks(
  context: BrowserContext,
  page: Page,
  onCreateExpense: (payload: Record<string, unknown>) => void,
) {
  await context.addCookies([
    {
      name: 'wakeru_access_token',
      value: 'qa_demo_token',
      url: 'http://localhost:3000',
    },
  ]);

  await page.route('**/api/**', async (route) => {
    const url = route.request().url();
    const method = route.request().method();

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

    if (url.endsWith('/api/v1/expenses') && method === 'POST') {
      const payload = route.request().postDataJSON() as Record<string, unknown>;
      onCreateExpense(payload);
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            expense: {
              _id: 'exp_new_900',
              tripId: 'trip_pg_links',
              stopId: 'stop_1',
              title: payload.title,
              category: payload.category,
              amountLocal: payload.amountLocal,
              amountBase: payload.amountLocal,
              currency: 'INR',
              baseCurrency: 'INR',
              paidBy: payload.paidBy,
              date: payload.date,
              splits: [
                { userId: 'usr_manish', amountLocal: 630, amountBase: 630, percentage: 70 },
                { userId: 'usr_friend', amountLocal: 270, amountBase: 270, percentage: 30 },
              ],
            },
          },
        }),
      });
    }

    if (url.includes('/api/v1/trips/trip_pg_links/expenses')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            expenses: [],
            pagination: { page: 1, limit: 30, totalPages: 1, totalCount: 0 },
          },
        }),
      });
    }

    if (url.includes('/api/v1/trips/trip_pg_links')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { trip: TEST_TRIP } }),
      });
    }

    if (url.includes('/api/v1/trips')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: { trips: [TEST_TRIP], pagination: { page: 1, limit: 20, totalPages: 1 } },
        }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: {} }),
    });
  });
}

test('WAK-23 reproduction: valid 70/30 Transport expense saves with geolocation blocked', async ({
  context,
  page,
}) => {
  await context.clearPermissions();
  let capturedPayload: Record<string, unknown> | null = null;
  let createCalls = 0;

  await setupExpensePageMocks(context, page, (payload) => {
    createCalls += 1;
    capturedPayload = payload;
  });

  await page.goto('/trips/trip_pg_links/expenses/add');

  await expect(page.locator('input[name="amountLocal"]')).toBeVisible({ timeout: 10_000 });
  const acceptConsent = page.getByRole('button', { name: 'Accept all' });
  if (await acceptConsent.isVisible({ timeout: 2_500 }).catch(() => false)) {
    await acceptConsent.click();
  }
  await page.locator('input[name="amountLocal"]').fill('900');
  await page.locator('input[name="title"]').fill('Airport Cab');
  await page.getByRole('button', { name: 'Transport' }).click();

  // Check Save Expense on Details step with Equal default
  const saveOnDetails = page.getByRole('button', { name: 'Save Expense' });
  await expect(saveOnDetails).toBeEnabled();

  // Open Customize Split -> Percent % -> 70 / 30 -> Continue to Review
  await page.getByRole('button', { name: 'Customize Split' }).click();
  await page.getByRole('button', { name: 'Percent %' }).click();

  const pctInputs = page.locator('input[type="number"][max="100"]');
  await expect(pctInputs).toHaveCount(2);
  await pctInputs.nth(0).fill('70');
  await pctInputs.nth(1).fill('30');

  await expect(page.getByText('100% Balanced')).toBeVisible();
  const continueBtn = page.getByRole('button', { name: 'Continue to Review' });
  await expect(continueBtn).toBeEnabled();
  await continueBtn.click();

  await expect(page.getByText('Split summary')).toBeVisible();
  await expect(page.getByText('₹630.00')).toBeVisible();
  await expect(page.getByText('₹270.00')).toBeVisible();
  expect(createCalls).toBe(0);
  const saveOnReview = page.getByRole('button', { name: 'Save Expense' });
  await expect(saveOnReview).toBeEnabled();
  await saveOnReview.click();

  await expect.poll(() => capturedPayload).not.toBeNull();
  expect(createCalls).toBe(1);
  expect(createCalls).toBe(1);
  expect(capturedPayload).toMatchObject({
    title: 'Airport Cab',
    category: 'transport',
    amountLocal: 900,
    split: {
      method: 'percentage',
      members: [
        { userId: 'usr_manish', percentage: 70 },
        { userId: 'usr_friend', percentage: 30 },
      ],
    },
  });
});

test('WAK-23 reproduction: valid 70/30 Transport expense saves with geolocation allowed', async ({
  context,
  page,
}) => {
  await context.grantPermissions(['geolocation'], { origin: 'http://localhost:3000' });
  await context.setGeolocation({ latitude: 15.2993, longitude: 74.124 });
  let capturedPayload: Record<string, unknown> | null = null;
  let createCalls = 0;

  await setupExpensePageMocks(context, page, (payload) => {
    createCalls += 1;
    capturedPayload = payload;
  });

  await page.goto('/trips/trip_pg_links/expenses/add');

  await expect(page.locator('input[name="amountLocal"]')).toBeVisible({ timeout: 10_000 });
  const acceptConsent = page.getByRole('button', { name: 'Accept all' });
  if (await acceptConsent.isVisible({ timeout: 2_500 }).catch(() => false)) {
    await acceptConsent.click();
  }

  await page.locator('input[name="amountLocal"]').fill('900');
  await page.locator('input[name="title"]').fill('Ferry Ticket');
  await page.getByRole('button', { name: 'Transport' }).click();

  await page.getByRole('button', { name: 'Customize Split' }).click();
  await page.getByRole('button', { name: 'Percent %' }).click();

  const pctInputs = page.locator('input[type="number"][max="100"]');
  await pctInputs.nth(0).fill('70');
  await pctInputs.nth(1).fill('30');

  await page.getByRole('button', { name: 'Continue to Review' }).click();
  await expect(page.getByText('Split summary')).toBeVisible();
  await expect(page.getByText('₹630.00')).toBeVisible();
  await expect(page.getByText('₹270.00')).toBeVisible();
  const saveOnReview = page.getByRole('button', { name: 'Save Expense' });
  await expect(saveOnReview).toBeEnabled();
  await saveOnReview.click();

  await expect.poll(() => capturedPayload).not.toBeNull();
  expect(createCalls).toBe(1);
  expect(capturedPayload).toMatchObject({
    title: 'Ferry Ticket',
    category: 'transport',
    amountLocal: 900,
    location: {
      latitude: 15.2993,
      longitude: 74.124,
      source: 'gps',
    },
  });
});

test('WAK-23 blocker hint: missing expense name shows actionable banner and focuses field', async ({
  context,
  page,
}) => {
  await context.clearPermissions();
  let createCalls = 0;

  await setupExpensePageMocks(context, page, () => {
    createCalls += 1;
  });

  await page.goto('/trips/trip_pg_links/expenses/add');
  await expect(page.locator('input[name="amountLocal"]')).toBeVisible({ timeout: 10_000 });
  const acceptConsent = page.getByRole('button', { name: 'Accept all' });
  if (await acceptConsent.isVisible({ timeout: 2_500 }).catch(() => false)) {
    await acceptConsent.click();
  }

  await page.locator('input[name="amountLocal"]').fill('900');
  await page.getByRole('button', { name: 'Save Expense' }).click();

  await expect(
    page.getByText('Required before saving: Enter an expense name.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Fix now' }).click();
  await expect(page.locator('input[name="title"]')).toBeFocused();
  expect(createCalls).toBe(0);
});
