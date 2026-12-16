import { test, expect, type BrowserContext, type Page, type Route } from '@playwright/test';

const TEST_USER = {
  _id: 'usr_qa_demo',
  id: 'usr_qa_demo',
  name: 'QA Demo Organizer',
  displayName: 'QA Organizer',
  email: 'qa-organizer@wakeru.test',
  role: 'user',
  activeMode: 'customer',
  preferences: {
    theme: 'light',
    defaultCurrency: 'INR',
    language: 'en',
    timezone: 'Asia/Kolkata',
  },
};

async function fulfillDashboardSupportingRoutes(route: Route) {
  const url = route.request().url();
  if (url.includes('/dashboard')) {
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          stats: { totalTripsCount: 1, netBalance: 3000 },
          balances: {
            totalOwed: 0,
            totalLent: 3000,
            netBalance: 3000,
            baseCurrency: 'INR',
          },
          activeTrips: [
            {
              _id: 'trip_goa_demo',
              tripId: 'trip_goa_demo',
              title: 'QA Demo: Goa Weekend',
              destination: 'Goa, India',
              startDate: '2026-12-14T00:00:00.000Z',
              endDate: '2026-12-19T00:00:00.000Z',
              daysLeft: 4,
              totalSpent: 51800,
              baseCurrency: 'INR',
              memberCount: 2,
              status: 'active',
            },
          ],
          recentExpenses: [],
          monthlyTrend: [],
          categories: [],
          quickStats: { totalTrips: 1, totalExpenses: 0 },
        },
      }),
    });
  }

  return route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, data: {} }),
  });
}

async function attachApiMock(
  context: BrowserContext,
  page: Page,
  handlers: {
    onMe: (route: Route) => Promise<void>;
    onReadiness: (route: Route) => Promise<void>;
  },
) {
  await context.addCookies([
    {
      name: 'wakeru_access_token',
      value: 'qa_demo_access_token',
      url: 'http://localhost:3000',
    },
  ]);
  await page.route('**/api/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/api/readiness')) {
      return handlers.onReadiness(route);
    }
    if (url.includes('/api/v1/auth/me')) {
      return handlers.onMe(route);
    }
    return fulfillDashboardSupportingRoutes(route);
  });
}

test('WAK-21 warm start: dashboard opens automatically with zero readiness polling', async ({
  context,
  page,
}) => {
  let readinessCalls = 0;

  await attachApiMock(context, page, {
    onReadiness: async (route) => {
      readinessCalls += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'ready' }),
      });
    },
    onMe: async (route) => {
      await route.fulfill({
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
    },
  });

  await page.goto('/dashboard');
  await expect(page.getByText('QA Demo: Goa Weekend').first()).toBeVisible({
    timeout: 15_000,
  });
  expect(readinessCalls).toBe(0);
});

test('WAK-21 cold start: recovers automatically from waking server without manual reload', async ({
  context,
  page,
}) => {
  let meCalls = 0;
  let readinessCalls = 0;

  await attachApiMock(context, page, {
    onReadiness: async (route) => {
      readinessCalls += 1;
      if (readinessCalls < 3) {
        return route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ status: 'not_ready' }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'ready' }),
      });
    },
    onMe: async (route) => {
      meCalls += 1;
      if (meCalls === 1) {
        return route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            error: { code: 'SERVICE_UNAVAILABLE', message: 'Waking up' },
          }),
        });
      }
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
    },
  });

  await page.goto('/dashboard');
  await expect(page.getByText('Waking up Wakeru server')).toBeVisible({
    timeout: 10_000,
  });

  await expect(page.getByText('QA Demo: Goa Weekend').first()).toBeVisible({
    timeout: 20_000,
  });
  expect(readinessCalls).toBeGreaterThanOrEqual(3);
  expect(meCalls).toBe(2);
});

test('WAK-21 extended wait: Check again button is clickable (no stuck spinner) and recovers on click', async ({
  context,
  page,
}) => {
  let allowReady = false;
  let meCalls = 0;

  await attachApiMock(context, page, {
    onReadiness: async (route) => {
      if (!allowReady) {
        return route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ status: 'not_ready' }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'ready' }),
      });
    },
    onMe: async (route) => {
      meCalls += 1;
      if (!allowReady) {
        return route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            error: { code: 'SERVICE_UNAVAILABLE', message: 'Still waking' },
          }),
        });
      }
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
    },
  });

  await page.goto('/dashboard');

  const checkAgainBtn = page.getByRole('button', { name: 'Check again' });
  await expect(checkAgainBtn).toBeVisible({ timeout: 12_000 });
  await expect(checkAgainBtn).toBeEnabled();

  allowReady = true;
  await checkAgainBtn.click();

  await expect(page.getByText('QA Demo: Goa Weekend').first()).toBeVisible({
    timeout: 15_000,
  });
  expect(meCalls).toBeGreaterThanOrEqual(2);
});


test('WEB-02 authenticated traveler shell polls unread notifications without reload', async ({ context, page }) => {
  let unreadCalls = 0;
  await attachApiMock(context, page, {
    onReadiness: route => route.fulfill({ json: { status: 'ready' } }),
    onMe: route => route.fulfill({ json: {
      success: true,
      data: { user: TEST_USER, vendor: null, hasVendorAccount: false, regionCode: 'IN' },
    } }),
  });
  await page.route('**/notifications/unread-count*', route => {
    unreadCalls++;
    return route.fulfill({ json: { success: true, data: { unreadCount: unreadCalls } } });
  });
  await page.clock.install();
  await page.goto('/dashboard');
  await expect(page.getByText('QA Demo: Goa Weekend').first()).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => unreadCalls).toBeGreaterThan(0);
  const initialCalls = unreadCalls;
  await page.clock.fastForward(21_000);
  await expect.poll(() => unreadCalls).toBeGreaterThan(initialCalls);
});
