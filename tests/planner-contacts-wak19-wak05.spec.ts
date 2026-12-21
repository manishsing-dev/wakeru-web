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

const PLACEHOLDER_CONTACTS = [
  { _id: 'c1', type: 'emergency', name: 'Emergency Contact', phone: 'Not provided', isPrimary: true },
  { _id: 'c2', type: 'insurance', name: 'Travel Insurance', phone: 'Not provided', isPrimary: true },
  { _id: 'c3', type: 'hotel', name: 'Hotel', phone: 'Not provided', isPrimary: true },
  { _id: 'c4', type: 'embassy', name: 'Embassy', phone: 'Not provided', isPrimary: true },
  { _id: 'c5', type: 'localEmergency', name: 'Police', phone: 'Not provided', isPrimary: true },
  { _id: 'c6', type: 'localEmergency', name: 'Ambulance', phone: 'Not provided', isPrimary: false },
  { _id: 'c7', type: 'localEmergency', name: 'Fire', phone: 'Not provided', isPrimary: false },
];

async function setupGoaPlannerMocks(
  context: BrowserContext,
  page: Page,
  contacts: Array<Record<string, unknown>>,
  chronology = false,
  regeneration = false,
) {
  await context.addCookies([
    {
      name: 'wakeru_access_token',
      value: 'qa_demo_token',
      url: 'http://localhost:3000',
    },
  ]);

  const trip = {
    _id: 'trip_goa_wak05',
    tripId: 'trip_goa_wak05',
    title: 'QA Demo: Goa Weekend',
    baseCurrency: 'INR',
    totalSpentBase: 0,
    startDate: chronology ? '2026-12-18T00:00:00.000Z' : '2026-12-14T00:00:00.000Z',
    endDate: '2026-12-19T00:00:00.000Z',
    members: [
      { userId: 'usr_manish', displayName: 'Manish', role: 'owner', isActive: true },
      { userId: 'usr_friend', displayName: 'Trip Split', role: 'member', isActive: true },
    ],
    stops: [
      {
        _id: 'stop_legacy_goa',
        title: 'QA Demo: Goa Weekend',
        name: 'QA Demo: Goa Weekend',
        currency: 'INR',
        currentExchangeRate: 1,
        totalSpentLocal: 0,
        totalSpentBase: 0,
        expenseCount: 0,
        order: 0,
      },
    ],
  };

  if (regeneration) {
    const stop = trip.stops[0];
    trip.stops = Array.from({ length: 5 }, (_, order) => ({
      ...stop, order, _id: 'stop_' + order, name: 'Destination ' + order, title: 'Destination ' + order,
    }));
  }
  const overview = {
    currency: 'USD', totalBudget: 100, totalEstimated: 100,
    totalSpent: 62.5, remaining: 37.5, utilizationPercentage: 63,
  };
  const plan = {
    budgetOverview: overview,
    _id: 'plan_goa_1',
    tripId: 'trip_goa_wak05',
    itinerary: regeneration ? ['18', '19'].map((date) => ({
      _id: 'day_' + date, date: '2026-12-' + date, destination: 'Goa',
      activities: Array.from({ length: 10 }, (_, i) => ({
        _id: date + '_' + i, time: String(10 + i) + ':00', activity: 'Visit ' + date + '-' + i,
        category: 'activity', bookingReference: 'QA-reservation', notes: 'Reserved',
      })),
    })) : chronology ? ['30', '18', '16'].map((date) => ({
      date: '2026-12-' + date, destination: 'Goa',
      activities: [{ time: '10:00', activity: 'Arrival ' + date, category: 'activity' }],
    })) : [],
    checklist: [],
    flightDetails: [],
    accommodationDetails: [],
    transportDetails: [],
    packingList: [],
    documents: [],
    importantContacts: contacts,
    planningProgress: { overall: 0 },
  };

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

    if (url.includes('/api/v1/trips/trip_goa_wak05/plan/budget')) {
      return route.fulfill({ json: { success: true, data: {
        overview, plannedCosts: { flights: 112.5, transport: 0, accommodation: 0 },
      } } });
    }
    if (url.includes('/api/v1/trips/trip_goa_wak05/plan/contacts')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: contacts }),
      });
    }

    if (
      url.includes('/api/v1/trips/trip_goa_wak05/plan/overview') ||
      url.includes('/api/v1/trips/trip_goa_wak05/plan')
    ) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { plan } }),
      });
    }

    if (url.includes('/api/v1/expenses/trip/trip_goa_wak05/analytics')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: { overall: { totalSpent: 0, expenseCount: 0 }, byCategory: [], dailyTrend: [] },
        }),
      });
    }

    if (url.includes('/api/v1/expenses/trip/trip_goa_wak05')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: { items: [], expenses: [], pagination: { page: 1, limit: 30, totalPages: 1, total: 0 } },
        }),
      });
    }

    if (url.includes('/api/v1/trips/trip_goa_wak05')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { trip } }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: {} }),
    });
  });
}

test('QA-PLAN-001 keeps twenty activities after two auto-plans and reload', async ({ context, page }) => {
  await setupGoaPlannerMocks(context, page, [], true, true);
  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00Z'));
  let writes = 0;
  page.on('request', request => {
    if (request.method() === 'POST' && request.url().endsWith('/plan/itinerary/generate')) writes++;
  });
  await page.goto('/trips/trip_goa_wak05');
  await page.getByRole('tab', { name: 'Planner' }).click();
  const verify = async () => {
    const days = page.getByRole('tablist', { name: 'Trip days' }).getByRole('tab');
    await expect(days).toHaveCount(2);
    for (const d of [0, 1]) {
      await days.nth(d).click();
      for (let i = 0; i < 10; i++) {
        await expect(page.getByText('Visit ' + (18 + d) + '-' + i, { exact: true })).toHaveCount(1);
      }
    }
  };
  await verify();
  for (let i = 1; i <= 2; i++) {
    await page.getByRole('button', { name: 'Auto-plan', exact: true }).click();
    const apply = page.getByRole('button', { name: 'Apply Auto-plan' });
    await apply.click();
    await expect(apply).toBeHidden();
    expect(writes).toBe(i);
    await verify();
  }
  await page.reload();
  await page.getByRole('tab', { name: 'Planner' }).click();
  await verify();
  expect(writes).toBe(2);
});

test('WAK-31 sorts logistics around the trip and opens Day 1, including an empty Day 2', async ({ context, page }) => {
  await setupGoaPlannerMocks(context, page, [], true);
  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00Z'));
  await page.goto('/trips/trip_goa_wak05');
  await page.getByRole('tab', { name: 'Planner' }).click();
  const tabs = page.getByRole('tablist', { name: 'Trip days' }).getByRole('tab');
  await expect(tabs).toHaveText([/16\s*Pre/, /18\s*Fri/, /19\s*Sat/, /30\s*Post/]);
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Day 1 · Fri, 18 Dec', exact: true })).toBeVisible();
  await tabs.nth(2).click();
  await expect(page.getByRole('heading', { name: 'Day 2 · Sat, 19 Dec', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Trip details & budget' }).click();
  await expect(page.getByText(/63% utilized/)).toBeVisible();
  await expect(page.getByText(/37\.50/).first()).toBeVisible();
});

test('WAK-05 & WAK-19: unlocated placeholder stops show No destination yet and placeholder contacts count as 0', async ({
  context,
  page,
}) => {
  await setupGoaPlannerMocks(context, page, PLACEHOLDER_CONTACTS);

  await page.goto('/trips/trip_goa_wak05');
  const acceptConsent = page.getByRole('button', { name: 'Accept all' });
  if (await acceptConsent.isVisible({ timeout: 2_500 }).catch(() => false)) {
    await acceptConsent.click();
  }

  // WAK-05 Overview: header says Add a destination, counts show 0 destinations, stop card does not use trip title
  await expect(page.getByText('Add a destination')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('0 destinations · 2 crew members')).toBeVisible();
  const overviewRegion = page.getByRole('region', { name: 'Trip spending overview' });
  await expect(overviewRegion.getByText('0 destinations')).toBeVisible();
  await expect(
    page.getByRole('button', { name: /No destination yet.*Tap to add destination/i }),
  ).toBeVisible();

  // WAK-05 Stops tab: heading shows 0 destinations and card uses No destination yet
  await page.getByRole('tab', { name: 'Stops' }).click();
  await expect(page.getByText('Itinerary Stops (0 destinations)')).toBeVisible();
  await expect(page.getByRole('heading', { level: 3, name: 'No destination yet' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 3, name: 'QA Demo: Goa Weekend' })).toHaveCount(0);

  // WAK-19 Planner Contacts: all 7 placeholders excluded from saved count, no tel:Not provided, no Primary badge
  await page.getByRole('tab', { name: 'Planner' }).click();
  const contactsTab = page.getByRole('tab', { name: /Contacts/i });
  await expect(contactsTab).toBeVisible({ timeout: 10_000 });
  await expect(contactsTab).toContainText('0');
  await contactsTab.click();

  await expect(page.getByText('0 saved contacts')).toBeVisible();
  await expect(page.locator('a[href^="tel:Not"]')).toHaveCount(0);
  await expect(page.getByText('Primary', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Suggested contacts (7 incomplete templates)')).toBeVisible();
});

test('WAK-19 mixed contacts: keeps empty templates suggested while surfacing 1 valid contact cleanly', async ({
  context,
  page,
}) => {
  await setupGoaPlannerMocks(context, page, [
    ...PLACEHOLDER_CONTACTS.slice(0, 6),
    {
      _id: 'c_real',
      type: 'hotel',
      name: 'Baga Bay Hotel',
      phone: '+91 98765 43210',
      address: 'Baga Road, Goa',
      isPrimary: true,
    },
  ]);

  await page.goto('/trips/trip_goa_wak05');
  const acceptConsent = page.getByRole('button', { name: 'Accept all' });
  if (await acceptConsent.isVisible({ timeout: 2_500 }).catch(() => false)) {
    await acceptConsent.click();
  }

  await page.getByRole('tab', { name: 'Planner' }).click();
  const contactsTab = page.getByRole('tab', { name: /Contacts/i });
  await expect(contactsTab).toBeVisible({ timeout: 10_000 });
  await expect(contactsTab).toContainText('1');
  await contactsTab.click();

  await expect(page.getByText('1 saved contact')).toBeVisible();
  await expect(page.getByText('Baga Bay Hotel')).toBeVisible();
  await expect(page.getByText('Primary', { exact: true })).toHaveCount(1);
  await expect(page.locator('a[href="tel:+919876543210"]')).toBeVisible();
  await expect(page.locator('a[href*="google.com/maps"]')).toBeVisible();
  await expect(page.getByText('Suggested contacts (6 incomplete templates)')).toBeVisible();
});

test('Connect QA retries one operation and clears history after removal', async ({ context, page, baseURL }) => {
  test.skip(process.env.NEXT_PUBLIC_CONNECT_QA !== 'true', 'Requires QA flag');
  await setupGoaPlannerMocks(context, page, []);
  await context.addCookies([{ name: 'wakeru_access_token', value: 'qa_demo_token', url: baseURL! }]);
  let removed = false;
  const ids: string[] = [];
  await page.route('**/api/v1/connect/**', async route => {
    if (removed) return route.fulfill({ status: 403, json: { success: false } });
    const req = route.request();
    if (req.url().endsWith('/session')) return route.fulfill({ json: { success: true, data: { uid: 'self', canSend: true } } });
    if (req.method() === 'POST') {
      ids.push(req.postDataJSON().operationId);
      if (ids.length === 1) return route.fulfill({ status: 409, json: { success: false } });
      return route.fulfill({ json: { success: true, data: { status: 'sent' } } });
    }
    const messages = ids.length ? [{ id: 'msg', authorUid: 'self', author: 'Me', createdAt: new Date().toISOString(), text: 'Meet at noon' }] : [];
    return route.fulfill({ json: { success: true, data: { messages, nextCursor: null } } });
  });
  await page.goto('/trips/trip_goa_wak05');
  await page.getByRole('tab', { name: 'Chat' }).click();
  const chat = page.getByRole('region', { name: 'Trip chat' });
  await expect(chat.getByText('No messages yet.')).toBeVisible();
  const minimize = page.getByRole('button', { name: 'Minimize privacy banner' });
  if (await minimize.isVisible()) await minimize.click();
  await chat.getByRole('textbox').fill('Meet at noon');
  await chat.getByRole('button', { name: 'Send' }).click();
  await expect(chat.getByRole('alert')).toContainText('Send unconfirmed');
  await chat.getByRole('button', { name: 'Send' }).click();
  await expect(chat.getByText('Meet at noon', { exact: true })).toBeVisible();
  expect(ids).toHaveLength(2);
  expect(ids[0]).toBe(ids[1]);
  await chat.getByRole('textbox').fill('Private unsent draft');
  removed = true;
  await chat.getByRole('button', { name: 'Refresh' }).click();
  await expect(chat.getByRole('alert')).toContainText('unavailable');
  await expect(chat.getByText('Meet at noon')).toHaveCount(0);
  await expect(chat.getByRole('textbox')).toHaveCount(0);
  removed = false;
  await chat.getByRole('button', { name: 'Refresh' }).click();
  await expect(chat.getByRole('textbox')).toHaveValue('');
});
