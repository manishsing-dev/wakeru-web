import { expect, test, type Page } from '@playwright/test';

async function authenticateAsTraveler(page: Page, baseURL: string) {
  await page.context().addCookies([
    { name: 'wakeru_access_token', value: 'qa_traveler_token', url: baseURL },
  ]);
  await page.context().addInitScript(() => {
    localStorage.setItem(
      'wakeru_consent_preferences_v1',
      JSON.stringify({
        hasRecordedDecision: true,
        source: 'banner',
        updatedAt: new Date().toISOString(),
        location: false,
        camera: false,
        contacts: false,
        marketing: false,
        analytics: false,
      }),
    );
    localStorage.setItem(
      'wakeru_region_store_v1',
      JSON.stringify({
        state: {
          regionCode: 'US',
          language: 'en-US',
          currency: 'USD',
          locale: 'en-US',
          timezone: 'America/New_York',
        },
        version: 0,
      }),
    );
  });
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          user: {
            id: 'usr_traveler_qa',
            _id: 'usr_traveler_qa',
            role: 'user',
            name: 'Traveler QA',
            displayName: 'Traveler QA',
            email: 'traveler@wakeru.test',
          },
        },
      }),
    }),
  );
  await page.route('**/api/v1/platform/flags**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: { adsEnabled: true, marketplaceEnabled: true } }),
    }),
  );
  await page.route('**/api/v1/region**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: { regionCode: 'US', currency: 'USD', locale: 'en-US', timezone: 'America/New_York' },
      }),
    }),
  );
}

test('WAK-36: Insights renders backend totalSpent trends and trip comparison currentTrip/comparisons accurately', async ({
  page,
  baseURL,
}) => {
  await authenticateAsTraveler(page, baseURL!);

  await page.route('**/api/v1/trips**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          trips: [{ _id: 'trip_qa_1', id: 'trip_qa_1', title: 'Seattle', baseCurrency: 'USD', status: 'active' }],
          pagination: { page: 1, limit: 10, totalPages: 1, totalCount: 1 },
        },
      }),
    }),
  );
  await page.route('**/api/v1/analytics/user**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          summary: { totalSpent: 1200, totalExpenses: 5, averagePerDay: 400 },
          categories: [{ category: 'food', totalAmount: 700, count: 3 }],
          dayOfWeekPattern: [{ day: 'Friday', amount: 500 }],
        },
      }),
    }),
  );
  await page.route('**/api/v1/analytics/quick-stats**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: { topCategory: { category: 'food', total: 700 }, spendingChange: 12, pendingSettlements: 0 },
      }),
    }),
  );
  await page.route('**/api/v1/analytics/compare/trends**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          trends: [
            { month: '2026-10', totalSpent: 450, count: 2 },
            { month: '2026-11', totalSpent: 900, count: 4 },
          ],
          overallTrend: 'rising',
        },
      }),
    }),
  );
  await page.route('**/api/v1/analytics/compare/trip/trip_qa_1**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          currentTrip: { title: 'Seattle', totalSpent: 1200, perDay: 400, days: 3, members: 2 },
          comparisons: [
            { tripId: 'prev_1', title: 'Portland', totalSpent: 800, perDay: 200, days: 4 },
            { tripId: 'prev_2', title: 'Denver', totalSpent: 1000, perDay: 250, days: 4 },
          ],
          insights: [],
        },
      }),
    }),
  );
  await page.route('**/api/v1/analytics/compare/group/trip_qa_1**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: { mySpending: 650, averageSpending: 600, difference: 50 },
      }),
    }),
  );

  await page.goto('/insights');
  await expect(page.getByText('Trip Historical Benchmark')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Current Trip:\s*\$1,200\.00/)).toBeVisible();
  await expect(page.getByText(/Average:\s*\$900\.00/)).toBeVisible();
  await expect(page.getByText('900', { exact: true })).toBeVisible();
  await expect(page.getByText('450', { exact: true })).toBeVisible();
});

test('WAK-36: TripStory renders backend baseCurrency instead of hardcoded rupee symbol', async ({
  page,
  baseURL,
}) => {
  await authenticateAsTraveler(page, baseURL!);

  await page.route('**/api/v1/trips/trip_usd/story**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          story: {
            title: 'Seattle — The Story',
            duration: '3 days',
            baseCurrency: 'USD',
            stats: {
              totalSpent: 1250,
              totalExpenses: 6,
              citiesVisited: 2,
              distanceTraveled: 40,
            },
            memberHighlights: [],
            playlist: [],
          },
        },
      }),
    }),
  );

  await page.goto('/trips/trip_usd/story');
  await expect(page.getByRole('button', { name: /Next Slide/i })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: /Next Slide/i }).click();
  await expect(page.getByText(/\$1,250\.00/)).toBeVisible();
  await expect(page.getByText(/₹/)).toHaveCount(0);
});
