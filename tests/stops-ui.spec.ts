import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE = 'http://localhost:3116';
const SCREENSHOTS_DIR = path.join(process.cwd(), 'test-results', 'stops-screenshots');

const members = [
  { userId: 'usr_qa', name: 'QA Traveler', role: 'owner', isActive: true },
  { userId: 'usr_2', name: 'Aarav', role: 'member', isActive: true },
];

const baseTrip = {
  _id: 'goa',
  id: 'goa',
  title: 'Goa Weekend',
  name: 'Goa Weekend',
  destination: 'Goa, India',
  startDate: '2026-12-15T00:00:00.000Z',
  endDate: '2026-12-20T00:00:00.000Z',
  status: 'active',
  baseCurrency: 'INR',
  totalBudget: 50000,
  totalSpentBase: 1100,
  memberCount: 2,
  members,
};

test('stops UI: unpinned single stop + multi-stop route in light/dark & desktop/390px mobile', async ({
  context,
  page,
  baseURL,
}) => {
  test.skip(baseURL !== BASE, 'Run against the isolated localhost:3116 dev server');
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });

  let theme: 'light' | 'dark' = 'light';
  let currentStops: Array<Record<string, unknown>> = [
    {
      _id: 'stop_unpinned',
      id: 'stop_unpinned',
      name: 'No destination yet',
      currency: 'INR',
      startDate: '2026-12-15T00:00:00.000Z',
      endDate: '2026-12-20T00:00:00.000Z',
      totalSpentLocal: 1100,
      totalSpentBase: 1100,
      expenseCount: 2,
      budget: 0,
    },
  ];

  await context.addCookies([{ name: 'wakeru_access_token', value: 'qa_user_token', url: BASE }]);
  await context.addInitScript(() => {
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
  });

  await page.route('**/api/**', async (route) => {
    const url = route.request().url();
    const okay = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (url.includes('/api/readiness')) return route.fulfill({ json: { ready: true } });
    if (url.includes('/auth/me')) {
      return okay({
        user: {
          id: 'usr_qa',
          _id: 'usr_qa',
          name: 'QA Traveler',
          role: 'user',
          email: 'qa@example.test',
          activeMode: 'customer',
          preferences: {
            theme,
            defaultCurrency: 'INR',
            appearance: {
              themePreset: theme,
              backgroundType: 'color',
              seasonalThemesEnabled: false,
            },
          },
        },
        vendor: null,
        hasVendorAccount: false,
        regionCode: 'IN',
      });
    }
    if (url.includes('/expenses/')) {
      return okay({ items: [], expenses: [], pagination: { page: 1, totalPages: 1, total: 0 } });
    }
    if (url.includes('/trips/goa')) {
      return okay({ trip: { ...baseTrip, stops: currentStops } });
    }
    if (url.includes('/config/seasonal-theme')) return okay({ theme: null });
    return okay({});
  });

  // 1. Single unpinned stop (Light Desktop)
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/trips/goa');
  await page.getByRole('tab', { name: 'Stops' }).click({ timeout: 60_000 });
  const cards = page.locator('[data-stop-card]');
  await expect(cards).toHaveCount(1);
  await expect(page.getByText('Itinerary Stops (0 destinations)')).toBeVisible();
  await expect(page.getByRole('heading', { level: 3, name: 'No destination yet' })).toBeVisible();
  await expect(page.getByText('Add another destination')).toBeVisible();
  await page.locator('[aria-label="Itinerary stops workspace"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'stops-single-light-desktop.png') });

  // 2. Multi-stop mixed currency + budgeted stops (Light Desktop)
  currentStops = [
    {
      _id: 'stop_0',
      id: 'stop_0',
      name: 'Panaji',
      city: 'Panaji',
      emoji: '🌴',
      country: 'India',
      countryCode: 'IN',
      currency: 'INR',
      startDate: '2026-12-15T00:00:00.000Z',
      endDate: '2026-12-17T00:00:00.000Z',
      totalSpentLocal: 8400,
      totalSpentBase: 8400,
      expenseCount: 4,
      budget: 12000,
    },
    {
      _id: 'stop_1',
      id: 'stop_1',
      name: 'Old Goa',
      city: 'Old Goa',
      emoji: '🏛️',
      country: 'India',
      countryCode: 'IN',
      currency: 'INR',
      startDate: '2026-12-17T00:00:00.000Z',
      endDate: '2026-12-18T00:00:00.000Z',
      totalSpentLocal: 1200,
      totalSpentBase: 1200,
      expenseCount: 1,
      budget: 1000,
    },
    {
      _id: 'stop_2',
      id: 'stop_2',
      name: 'Tokyo Stopover',
      city: 'Tokyo',
      emoji: '🗼',
      country: 'Japan',
      countryCode: 'JP',
      currency: 'JPY',
      startDate: '2026-12-19T00:00:00.000Z',
      endDate: '2026-12-20T00:00:00.000Z',
      totalSpentLocal: 18500,
      totalSpentBase: 10200,
      expenseCount: 3,
      budget: 0,
    },
  ];
  await page.reload();
  await page.getByRole('tab', { name: 'Stops' }).click({ timeout: 60_000 });
  await expect(cards).toHaveCount(3);
  const desktopRects = await cards.evaluateAll((els) =>
    els.map((el) => ({
      top: el.getBoundingClientRect().top,
      height: el.getBoundingClientRect().height,
    })),
  );
  expect(desktopRects[0].height).toBeLessThan(210);
  expect(desktopRects[2].top).toBe(desktopRects[0].top);
  await page.locator('[aria-label="Itinerary stops workspace"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'stops-multi-light-desktop.png') });

  // 3. Multi-stop Dark Desktop + 390px Dark Mobile
  theme = 'dark';
  await page.evaluate(() => {
    localStorage.setItem('themeMode', 'dark');
    localStorage.setItem('themePreset', 'dark');
  });
  await page.reload();
  await page.getByRole('tab', { name: 'Stops' }).click({ timeout: 60_000 });
  await expect(cards).toHaveCount(3);
  await page.locator('[aria-label="Itinerary stops workspace"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'stops-multi-dark-desktop.png') });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => {
    const first = await cards.first().boundingBox();
    return first?.width ?? 0;
  }).toBeGreaterThan(300);
  await page.locator('[aria-label="Itinerary stops workspace"]').scrollIntoViewIfNeeded();
  const mobileRects = await cards.evaluateAll((els) =>
    els.map((el) => ({
      top: el.getBoundingClientRect().top,
      left: el.getBoundingClientRect().left,
      right: el.getBoundingClientRect().right,
      width: el.getBoundingClientRect().width,
    })),
  );
  expect(mobileRects[1].top).toBeGreaterThan(mobileRects[0].top);
  expect(mobileRects.every((r) => r.left >= 0 && r.right <= 390 && r.width > 300)).toBeTruthy();
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'stops-multi-dark-mobile.png') });
});
