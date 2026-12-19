import { expect, test } from '@playwright/test';

test('WAK-36: destination draft Back and Cancel prompt before discarding unsaved edits', async ({
  page,
  baseURL,
}) => {
  await page.context().addCookies([
    { name: 'wakeru_access_token', value: 'qa_user_token', url: baseURL! },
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
  });

  let createdStops = 0;
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          user: {
            id: 'usr_qa',
            _id: 'usr_qa',
            name: 'QA Traveler',
            role: 'user',
            email: 'qa@wakeru.test',
            activeMode: 'customer',
          },
        },
      }),
    }),
  );
  await page.route('**/api/v1/trips/trip_qa/stops', (route) => {
    if (route.request().method() === 'POST') {
      createdStops += 1;
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: [] }),
    });
  });
  await page.route('**/api/v1/trips/trip_qa**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          trip: {
            _id: 'trip_qa',
            id: 'trip_qa',
            title: 'Draft Guard QA Trip',
            name: 'Draft Guard QA Trip',
            status: 'planning',
            baseCurrency: 'INR',
            startDate: '2026-12-15T00:00:00.000Z',
            endDate: '2026-12-20T00:00:00.000Z',
            totalBudget: 50000,
            totalSpentBase: 0,
            memberCount: 1,
            stops: [],
            members: [{ userId: 'usr_qa', name: 'QA Traveler', role: 'owner', isActive: true }],
          },
        },
      }),
    }),
  );
  await page.route('**/api/v1/locations/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: [] }),
    }),
  );

  await page.goto('/trips/trip_qa');
  await expect(page.getByText('Draft Guard QA Trip').first()).toBeVisible();
  await page.goto('/trips/trip_qa/stops/add');
  await expect(page.getByRole('heading', { name: 'Add Destination Stop' })).toBeVisible();

  // Select Indonesia quick preset and enter fictional draft details
  await page.getByRole('button', { name: /Indonesia/i }).click();
  await page.getByLabel(/Destination Name/i).fill('Ubud QA Unsaved');
  await page.getByLabel(/Budget/i).fill('1500000');

  // Click Back -> discard dialog appears; Keep editing preserves draft values
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByText('Discard unsaved destination?')).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByLabel(/Destination Name/i)).toHaveValue('Ubud QA Unsaved');
  await expect(page.getByLabel(/Budget/i)).toHaveValue('1500000');
  await expect(page.getByLabel(/Country/i)).toHaveValue('Indonesia');

  // Click Back -> Discard changes returns to trip without saving
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Discard changes' }).click();
  await expect(page).toHaveURL(/\/trips\/trip_qa$/);
  expect(createdStops).toBe(0);

  // Reopen form -> clean empty state; Cancel without changes leaves immediately without prompt
  await page.goto('/trips/trip_qa/stops/add');
  await expect(page.getByLabel(/Destination Name/i)).toHaveValue('');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByText('Discard unsaved destination?')).toHaveCount(0);
  await expect(page).toHaveURL(/\/trips\/trip_qa$/);
});
