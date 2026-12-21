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

test('WEB-47: vendor offer creation rejects zero/blank discount for percentage and fixed amount and preserves valid 12%', async ({
  page,
  baseURL,
}) => {
  await authenticateAsVendor(page, baseURL!);
  const posted: Array<Record<string, unknown>> = [];

  await page.route('**/api/v1/vendor/businesses/biz_qa/offers**', (route) => {
    if (route.request().method() === 'POST') {
      posted.push(route.request().postDataJSON() as Record<string, unknown>);
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { id: 'off_1' } }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: [] }),
    });
  });

  await page.goto('/vendor/businesses/biz_qa/offers');
  await page.getByRole('button', { name: /\+ Add Special Offer|Add Special Offer/i }).click();

  const regionSelect = page.locator('select').first();
  const initialRegion = await regionSelect.inputValue();

  const headline = page.getByPlaceholder(/Early Bird Sunset Package/i);
  const typeSelect = page.getByLabel('Discount Type');
  const valueInput = page.locator('input[type="number"]').first();
  const submit = page.getByRole('button', { name: /Publish Offer/i });

  await headline.fill('Winter Promo');

  // Blank value must not POST
  await valueInput.fill('');
  await expect(submit).toBeDisabled();
  expect(posted).toHaveLength(0);

  // Zero and out-of-range percentage must not POST (never substituted to 10)
  for (const invalidPct of ['0', '-1', '101']) {
    await valueInput.fill(invalidPct);
    await expect(submit).toBeDisabled();
    expect(posted).toHaveLength(0);
  }

  // Zero and negative fixed amount must not POST (never substituted to 10)
  await typeSelect.selectOption('FIXED_AMOUNT');
  for (const invalidFixed of ['0', '-5']) {
    await valueInput.fill(invalidFixed);
    await expect(submit).toBeDisabled();
    expect(posted).toHaveLength(0);
  }

  // Valid fixed amount control posts exact discountValue 12
  await valueInput.fill('12');
  await submit.click();
  await expect.poll(() => posted.length).toBe(1);
  expect(posted[0].discountValue).toBe(12);
  expect(posted[0].discountType).toBe('FIXED_AMOUNT');

  // Re-open form and test valid 12% control
  await page.getByRole('button', { name: /\+ Add Special Offer|Add Special Offer/i }).click();
  await page.getByPlaceholder(/Early Bird Sunset Package/i).fill('Winter Pct');
  await page.getByLabel('Discount Type').selectOption('PERCENTAGE');
  await page.locator('input[type="number"]').first().fill('12');
  await page.getByRole('button', { name: /Publish Offer/i }).click();
  await expect.poll(() => posted.length).toBe(2);
  expect(posted[1].discountValue).toBe(12);
  expect(posted[1].discountType).toBe('PERCENTAGE');

  // Operating Region dropdown must remain untouched
  await expect(regionSelect).toHaveValue(initialRegion);
});

test('WEB-48: failed vendor conversation history read shows retry error instead of Start Conversation', async ({
  page,
  baseURL,
}) => {
  await authenticateAsVendor(page, baseURL!);
  let failMessages = true;

  await page.route('**/api/v1/vendor/inbox/conversations/conv_qa/messages**', (route) =>
    route.fulfill(
      failMessages
        ? { status: 422, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'Messages unavailable' }) }
        : {
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              success: true,
              data: {
                conversation: { id: 'conv_qa', travelerName: 'Meera Nair' },
                messages: [{ id: 'm1', senderType: 'customer', body: 'Earlier guest note', createdAt: '2026-12-19T10:00:00Z' }],
              },
            }),
          },
    ),
  );

  await page.goto('/vendor/inbox/conv_qa');
  await expect(page.getByText('Could not load conversation history')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Start Conversation')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Send$/i })).toHaveCount(0);

  failMessages = false;
  await page.getByRole('button', { name: /Try Again/i }).click();
  await expect(page.getByText('Earlier guest note')).toBeVisible({ timeout: 15_000 });
});

test('WEB-49: failed KYC read shows unavailable status with retry instead of MISSING docs on a verified listing', async ({
  page,
  baseURL,
}) => {
  await authenticateAsVendor(page, baseURL!);
  let failKyc = true;

  await page.route('**/api/v1/vendor/businesses/biz_qa/verification**', (route) =>
    route.fulfill(
      failKyc
        ? { status: 422, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'Verification service error' }) }
        : {
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              success: true,
              data: {
                status: 'verified',
                kycState: 'APPROVED_LIVE',
                requiredDocuments: [
                  { key: 'id_proof', label: 'Government Photo ID', hint: 'Passport / PAN', isRequired: true },
                  { key: 'payout_kyc', label: 'Bank / Payout KYC', hint: 'Cancelled cheque', isRequired: true },
                ],
                verificationRecord: {
                  status: 'verified',
                  documents: [
                    { id: 'd1', documentType: 'id_proof', documentUrl: 'private-kyc://id', status: 'verified' },
                    { id: 'd2', documentType: 'payout_kyc', documentUrl: 'private-kyc://bank', status: 'verified' },
                  ],
                  history: [],
                },
              },
            }),
          },
    ),
  );

  await page.goto('/vendor/businesses/biz_qa/verification');
  await expect(page.getByText('Could not load verification documents')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('0 / 2 ready')).toHaveCount(0);
  await expect(page.getByText('MISSING', { exact: true })).toHaveCount(0);

  failKyc = false;
  await page.getByRole('button', { name: /Try Again/i }).click();
  await expect(page.getByText('2 / 2 ready')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('MISSING', { exact: true })).toHaveCount(0);
});
