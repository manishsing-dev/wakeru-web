import { expect, test, type Page } from '@playwright/test';

async function authenticateAsVendor(page: Page, baseURL: string) {
  await page.context().addCookies([
    { name: 'wakeru_access_token', value: 'qa_vendor_token', url: baseURL },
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
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          user: {
            id: 'usr_vendor_qa',
            _id: 'usr_vendor_qa',
            role: 'vendor',
            roles: ['vendor'],
            name: 'Vendor QA',
            email: 'vendor@wakeru.test',
          },
        },
      }),
    }),
  );
  await page.route('**/api/v1/vendor/session**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          hasVendorAccount: true,
          vendor: { id: 'ven_qa', businessName: 'Coastal Retreats', email: 'vendor@wakeru.test' },
          role: 'vendor',
          authenticated: true,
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
  await page.route(/\/api\/v1\/vendor\/businesses\/biz_qa(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          id: 'biz_qa',
          businessName: 'Coastal QA Villa',
          category: 'stays',
          city: 'Goa',
          status: 'active',
          verificationStatus: 'verified',
          kycState: 'APPROVED_LIVE',
        },
      }),
    }),
  );
}

test('WEB-50: campaign creation validates dates/caps, sends documented payload, and renders draft status honestly', async ({
  page,
  baseURL,
}) => {
  await authenticateAsVendor(page, baseURL!);
  const posted: Array<Record<string, unknown>> = [];
  const campaigns: Array<Record<string, unknown>> = [];

  await page.route('**/api/v1/vendor/businesses/biz_qa/campaigns**', (route) => {
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      posted.push(body);
      const created = {
        id: 'cmp_draft_1',
        name: body.name,
        status: 'draft',
        dailyBudgetMinor: body.dailyBudgetMinor,
        totalBudgetMinor: body.totalBudgetMinor,
        currency: 'INR',
        impressions: 0,
        clicks: 0,
        conversions: 0,
      };
      campaigns.push(created);
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: created }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: campaigns }),
    });
  });

  await page.goto('/vendor/businesses/biz_qa/campaigns');
  await page.getByRole('button', { name: /\+ New Ad Campaign/i }).click();

  await page.getByLabel(/Campaign Name/i).fill('QA weekend');
  await page.getByLabel(/Daily Budget/i).fill('75');
  await page.getByLabel(/Total Budget Cap/i).fill('50');
  await page.getByLabel(/Start Date/i).fill('2026-12-20');
  await page.getByLabel(/End Date/i).fill('2026-12-22');

  const submit = page.getByRole('button', { name: /Create Draft Campaign/i });
  await submit.click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(/cannot be less than the daily budget/i);
  expect(posted).toHaveLength(0);

  // Inverted dates must be rejected
  await page.getByLabel(/Total Budget Cap/i).fill('200');
  await page.getByLabel(/End Date/i).fill('2026-12-19');
  await submit.click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(/after the start date/i);
  expect(posted).toHaveLength(0);

  // Daily budget below 100 minor units (₹0.50 = 50 paise) must be rejected
  await page.getByLabel(/End Date/i).fill('2026-12-22');
  await page.getByLabel(/Daily Budget/i).fill('0.50');
  await submit.click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(/100 minor units/i);
  expect(posted).toHaveLength(0);

  // Valid request passes contract and shows draft status (never active)
  await page.getByLabel(/Daily Budget/i).fill('75');
  await submit.click();
  await expect.poll(() => posted.length).toBe(1);
  expect(posted[0]).toEqual({
    name: 'QA weekend',
    startAt: '2026-12-20T00:00:00.000Z',
    endAt: '2026-12-22T00:00:00.000Z',
    dailyBudgetMinor: 7500,
    totalBudgetMinor: 20000,
  });
  expect(posted[0]).not.toHaveProperty('title');
  expect(posted[0]).not.toHaveProperty('budgetMinor');
  expect(posted[0]).not.toHaveProperty('status');

  const table = page.getByRole('table');
  await expect(table.getByText('QA weekend')).toBeVisible();
  await expect(table.getByText('draft', { exact: true })).toBeVisible();
  await expect(table.getByText(/Cap: ₹200\.00/)).toBeVisible();
  await expect(page.getByText(/now active/i)).toHaveCount(0);
});

test('WEB-51: campaign pause/resume sends lowercase statuses, refreshes on success, and retains state on rejection', async ({
  page,
  baseURL,
}) => {
  await authenticateAsVendor(page, baseURL!);
  const patches: Array<{ url: string; body: Record<string, unknown> }> = [];
  let rejectNext = false;
  const rows: Array<Record<string, unknown>> = [
    {
      id: 'cmp_active',
      name: 'Active Promo',
      status: 'active',
      dailyBudgetMinor: 10000,
      totalBudgetMinor: 50000,
      currency: 'INR',
    },
    {
      id: 'cmp_paused',
      name: 'Paused Promo',
      status: 'paused',
      dailyBudgetMinor: 10000,
      totalBudgetMinor: 50000,
      currency: 'INR',
    },
    {
      id: 'cmp_draft',
      name: 'Draft Promo',
      status: 'draft',
      dailyBudgetMinor: 10000,
      totalBudgetMinor: 50000,
      currency: 'INR',
    },
  ];

  await page.route('**/api/v1/vendor/businesses/biz_qa/campaigns**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: rows }),
    }),
  );

  await page.route('**/api/v1/vendor/campaigns/*/status', (route) => {
    const url = route.request().url();
    const body = route.request().postDataJSON() as Record<string, unknown>;
    patches.push({ url, body });
    if (rejectNext) {
      rejectNext = false;
      return route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, message: 'Transition denied' }),
      });
    }
    const idMatch = url.match(/\/campaigns\/([^/]+)\/status/);
    const row = rows.find((r) => r.id === idMatch?.[1]);
    if (row) row.status = body.status;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: row }),
    });
  });

  await page.goto('/vendor/businesses/biz_qa/campaigns');
  const activeRow = page.getByRole('row', { name: /Active Promo/ });
  const pausedRow = page.getByRole('row', { name: /Paused Promo/ });
  const draftRow = page.getByRole('row', { name: /Draft Promo/ });

  // Pause active -> sends lowercase 'paused'
  await activeRow.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect.poll(() => patches.length).toBe(1);
  expect(patches[0].body).toEqual({ status: 'paused' });
  await expect(activeRow.getByText('paused', { exact: true })).toBeVisible();

  // Resume paused -> sends lowercase 'active'
  await pausedRow.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect.poll(() => patches.length).toBe(2);
  expect(patches[1].body).toEqual({ status: 'active' });
  await expect(pausedRow.getByText('active', { exact: true })).toBeVisible();

  // Draft offers Submit for Review -> sends 'pending_review'
  await draftRow.getByRole('button', { name: 'Submit for Review', exact: true }).click();
  await expect.poll(() => patches.length).toBe(3);
  expect(patches[2].body).toEqual({ status: 'pending_review' });
  await expect(draftRow.getByText('pending_review', { exact: true })).toBeVisible();

  // Rejected transition retains original state and displays error alert
  rejectNext = true;
  await pausedRow.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect.poll(() => patches.length).toBe(4);
  await expect(page.getByRole('main').getByRole('alert')).toContainText(/Transition denied/i);
  await expect(pausedRow.getByText('active', { exact: true })).toBeVisible();
});

test('WEB-52: editing an offer rejects invalid discounts, retains original offer on error, and saves valid edit', async ({
  page,
  baseURL,
}) => {
  await authenticateAsVendor(page, baseURL!);
  const puts: Array<Record<string, unknown>> = [];
  let failNextPut = false;
  let storedOffer = {
    id: 'off_qa_1',
    businessId: 'biz_qa',
    title: 'Weekend Saver',
    description: 'Save on weekend stays',
    discountType: 'PERCENTAGE',
    discountValue: 12,
    currency: 'INR',
    status: 'active',
  };

  await page.route('**/api/v1/vendor/businesses/biz_qa/offers**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: [storedOffer] }),
    }),
  );

  await page.route('**/api/v1/vendor/offers/off_qa_1', (route) => {
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      puts.push(body);
      if (failNextPut) {
        failNextPut = false;
        return route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ success: false, message: 'Server rejected discount' }),
        });
      }
      storedOffer = { ...storedOffer, ...body };
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: storedOffer }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: storedOffer }),
    });
  });

  await page.goto('/vendor/businesses/biz_qa/offers');
  await page.getByRole('table').getByText('Weekend Saver').click();
  await page.getByRole('button', { name: 'Edit Offer', exact: true }).click();

  const dialog = page.getByRole('dialog');
  const valueInput = dialog.locator('input[type="number"]');
  const saveButton = dialog.getByRole('button', { name: 'Save Offer', exact: true });

  for (const invalidVal of ['0', '-1', '101', '']) {
    await valueInput.fill(invalidVal);
    await saveButton.click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    expect(puts).toHaveLength(0);
  }

  // Server failure retains original offer in table and stays in edit mode
  failNextPut = true;
  await valueInput.fill('20');
  await saveButton.click();
  await expect.poll(() => puts.length).toBe(1);
  await expect(dialog.getByRole('alert')).toContainText(/Server rejected discount/i);
  await expect(page.getByRole('table').getByText('12% off')).toBeVisible();

  // Valid edit succeeds and updates table
  await valueInput.fill('15');
  await saveButton.click();
  await expect.poll(() => puts.length).toBe(2);
  expect(puts[1].discountValue).toBe(15);
  expect(puts[1].discountType).toBe('PERCENTAGE');
  await expect(page.getByRole('table').getByText('15% off')).toBeVisible();
});
