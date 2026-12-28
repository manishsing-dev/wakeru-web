import { expect, test, type Page } from '@playwright/test';

async function seedConsentAndRegion(page: Page, regionCode: 'IN' | 'US' = 'IN') {
  await page.context().addInitScript((region) => {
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
    localStorage.setItem('wakeru_active_region_code_v1', region);
    localStorage.setItem('wakeru_active_language_v1', 'en');
    localStorage.setItem('wakeru_active_currency_v1', region === 'IN' ? 'INR' : 'USD');
    localStorage.setItem(
      'wakeru_active_timezone_v1',
      region === 'IN' ? 'Asia/Kolkata' : 'America/New_York',
    );
  }, regionCode);
}

async function mockAuthUser(
  page: Page,
  baseURL: string,
  role: 'user' | 'vendor' = 'vendor',
) {
  await page.context().addCookies([
    { name: 'wakeru_access_token', value: 'qa_access_token', url: baseURL },
  ]);
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          user: {
            id: 'mongo_user_linked_1',
            _id: 'mongo_user_linked_1',
            role,
            roles: role === 'vendor' ? ['user', 'vendor'] : ['user'],
            name: 'Coastal Owner',
            email: 'owner@wakeru.test',
          },
        },
      }),
    }),
  );
  await page.route('**/api/v1/platform/flags**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          adsEnabled: true,
          marketplaceEnabled: true,
          vendorRegistrationEnabled: true,
          vendorContactVerificationChannel: 'email',
        },
      }),
    }),
  );
  await page.route('**/api/v1/region**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: { regionCode: 'IN', currency: 'INR', locale: 'en-IN', timezone: 'Asia/Kolkata' },
      }),
    }),
  );
}

test('Payout step-up for linked Wakeru account defaults to Wakeru Password, avoids /vendor/login on email confirmation, surfaces inline errors, and preserves payload', async ({
  page,
  baseURL,
}) => {
  await seedConsentAndRegion(page, 'IN');
  await mockAuthUser(page, baseURL!, 'vendor');

  const vendorLoginCalls: string[] = [];
  const stepUpCalls: Array<Record<string, unknown>> = [];
  const payoutPutBodies: Array<Record<string, unknown>> = [];
  let stepUpCookieGranted = false;
  let storedPayoutAccount:Record<string,unknown>|null=null;

  await page.route('**/api/v1/vendor/login**', (route) => {
    vendorLoginCalls.push(route.request().url());
    return route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ success: false, message: 'Invalid email or password' }),
    });
  });
  await page.route('**/api/v1/vendor/session**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          hasVendorAccount: true,
          authenticated: true,
          role: 'vendor',
          vendor: {
            id: 'ven_linked_1',
            regionCode: 'IN',
            mongoUserId: 'mongo_user_linked_1',
            email: 'owner@wakeru.test',
            phone: '+919876543210',
            status: 'active',
          },
        },
      }),
    }),
  );
  await page.route('**/api/v1/vendor/me', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          id: 'ven_linked_1',
          mongoUserId: 'mongo_user_linked_1',
          email: 'owner@wakeru.test',
          phone: '+919876543210',
          status: 'active',
        },
      }),
    }),
  );
  await page.route('**/api/v1/vendor/wallet**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: { vendorAccountId:'ven_linked_1',currency: 'INR', walletBalanceMinor: '0', pendingEscrowMinor: '0' },
      }),
    }),
  );
  await page.route('**/api/v1/vendor/ledger**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: { items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 } },
      }),
    }),
  );
  await page.route('**/api/v1/vendor/gst-statements**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: { vendorAccountId:'ven_linked_1',currency: 'INR', totals: { grossVolumeMinor: '0', taxTotalMinor: '0' }, sacSummary: [] },
      }),
    }),
  );
  await page.route('**/api/v1/vendor/invoices**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: [] }),
    }),
  );
  await page.route('**/api/v1/vendor/payouts/step-up', async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    stepUpCalls.push(body);
    if (body.password) {
      return route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          error: {
            code: 'STEP_UP_FAILED',
            message:
              'This partner account is linked to your Wakeru traveler/Google login and does not use a separate partner password.',
          },
        }),
      });
    }
    if (body.confirmEmail === 'owner@wakeru.test' && body.confirmPhrase === 'CONFIRM') {
      stepUpCookieGranted = true;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { verified: true, expiresInSeconds: 300 } }),
      });
    }
    return route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({
        success: false,
        error: { code: 'STEP_UP_FAILED', message: 'Verification failed.' },
      }),
    });
  });
  await page.route('**/api/v1/vendor/payouts', async (route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {vendorAccountId:'ven_linked_1',regionCode:'IN',payoutAccount:storedPayoutAccount,summary:{completedEarningsMinor:'0'}},
        }),
      });
    }
    const body = route.request().postDataJSON() as Record<string, unknown>;
    payoutPutBodies.push(body);
    if (!stepUpCookieGranted) {
      return route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          error: { code: 'STEP_UP_REQUIRED', message: 'Step-up verification required.' },
        }),
      });
    }
    storedPayoutAccount={...body,id:'payout-account-linked',vendorAccountId:'ven_linked_1',regionCode:'IN',providerVerificationStatus:'review_required',payoutsEnabled:false};
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({success:true,data:{vendorAccountId:'ven_linked_1',regionCode:'IN',payoutAccount:storedPayoutAccount}}),
    });
  });

  await page.goto('/vendor/payouts');
  await page.getByLabel('UPI VPA (Optional)').fill('coastal@okaxis');
  await page.getByLabel('Account Holder').fill('Coastal Retreats');
  await page.getByRole('button', { name: 'Save Payout Account' }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Verify Identity Before Updating Payouts')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Wakeru Password' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Verify with Google Instead' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Email Confirmation' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Partner Password' })).toBeVisible();

  // Partner Password failure surfaces inline alert and keeps pendingPayload intact
  await dialog.getByRole('button', { name: 'Partner Password' }).click();
  await dialog.getByLabel('Standalone Partner Password').fill('wrong-pass');
  await dialog.getByRole('button', { name: 'Verify & Save Payouts' }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    'linked to your Wakeru traveler/Google login',
  );

  // Switch to Email Confirmation -> succeeds without touching /vendor/login, sends preserved payload
  await dialog.getByRole('button', { name: 'Email Confirmation' }).click();
  await dialog.getByLabel('Type CONFIRM').fill('CONFIRM');
  await dialog.getByRole('button', { name: 'Verify & Save Payouts' }).click();

  await expect(dialog).toBeHidden();
  expect(vendorLoginCalls).toHaveLength(0);
  expect(stepUpCalls).toHaveLength(2);
  expect(stepUpCalls[1]).toEqual({
    confirmEmail: 'owner@wakeru.test',
    confirmPhrase: 'CONFIRM',
  });
  expect(payoutPutBodies).toHaveLength(2);
  expect(payoutPutBodies[1]).toMatchObject({
    upiId: 'coastal@okaxis',
    accountHolderName: 'Coastal Retreats',
  });
});

test('Vendor onboarding wizard guides partner from account activation through brand, email OTP, draft listing, 3-tier KYC, and launch summary', async ({
  page,
  baseURL,
}) => {
  await seedConsentAndRegion(page, 'IN');
  await mockAuthUser(page, baseURL!, 'user');

  let hasVendor = false;
  let orgDisplayName = '';
  let contactEmailVerified: string | null = null;
  let businesses: Array<Record<string, unknown>> = [];

  await page.route('**/api/v1/master/bootstrap**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          businessCategories: [{ slug: 'hotel', name: 'Hotel / Boutique Stay', isActive: true }],
        },
      }),
    }),
  );
  await page.route('**/api/v1/master/countries**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [{ iso2: 'IN', name: 'India' }],
      }),
    }),
  );
  await page.route('**/api/v1/master/states**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [{ stateCode: 'GA', name: 'Goa', countryIso2: 'IN' }],
      }),
    }),
  );
  await page.route('**/api/v1/master/cities**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [{ name: 'Panaji', lat: 15.4909, lng: 73.8278 }],
      }),
    }),
  );
  await page.route('**/api/v1/vendor/session**', async (route) => {
    if (route.request().method() === 'POST') {
      hasVendor = true;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            isNew: true,
            vendor: {
              id: 'ven_onboard_1',
              regionCode: 'IN',
              mongoUserId: 'mongo_user_linked_1',
              email: 'owner@wakeru.test',
              phone: '+919876543210',
              status: 'active',
            },
          },
        }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          hasVendorAccount: hasVendor,
          authenticated: hasVendor,
          vendorRegistrationEnabled: true,
          vendor: hasVendor
            ? {
                id: 'ven_onboard_1',
              regionCode: 'IN',
                mongoUserId: 'mongo_user_linked_1',
                email: 'owner@wakeru.test',
                phone: '+919876543210',
                contactEmailVerified,
                status: 'active',
              }
            : null,
        },
      }),
    });
  });
  await page.route('**/api/v1/vendor/me', async (route) => {
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          id: 'ven_onboard_1',
              regionCode: 'IN',
          mongoUserId: 'mongo_user_linked_1',
          email: 'owner@wakeru.test',
          phone: '+919876543210',
          contactEmailVerified,
          status: 'active',
        },
      }),
    });
  });
  await page.route('**/api/v1/vendor/organization**', async (route) => {
    if (route.request().method() === 'PATCH') {
      const body = route.request().postDataJSON() as { displayName: string; legalName?: string; bio?: string };
      orgDisplayName = body.displayName;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: { displayName: orgDisplayName, legalName: body.legalName, bio: body.bio },
        }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: { displayName: orgDisplayName },
      }),
    });
  });
  await page.route('**/api/v1/vendor/phone/otp/send', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: { channel: 'email', maskedPhone: 'o***@wakeru.test', devOtp: '654321' },
      }),
    }),
  );
  await page.route('**/api/v1/vendor/phone/otp/verify', (route) => {
    contactEmailVerified = 'owner@wakeru.test';
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: { verified: true } }),
    });
  });
  await page.route('**/api/v1/vendor/businesses/biz_onboard_1/verification**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          businessId: 'biz_onboard_1',
          status: 'pending',
          kycState: 'DRAFT',
          requiredDocuments: [
            { key: 'id_proof', label: 'Government Photo ID', hint: 'Passport / Masked Aadhaar', isRequired: true },
          ],
          verificationRecord: { id:'verification_onboard',businessId:'biz_onboard_1',documents: [] },
        },
      }),
    }),
  );
  await page.route(/\/api\/v1\/vendor\/businesses(\?.*)?$/, async (route) => {
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      const created = {
        id: 'biz_onboard_1', vendorId:'ven_onboard_1',regionCode:'IN',
        businessName: String(body.businessName || 'Coastal QA'),
        category: String(body.category || 'hotel'),
        city: String(body.city || 'Panaji'),
        status: 'draft',
        verificationStatus: 'pending',
      };
      businesses = [created];
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: created }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: businesses,
        pagination: { page: 1, limit: 20, total: businesses.length, totalPages: 1 },
      }),
    });
  });
  await page.route('**/api/v1/vendor/payouts', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: { payoutAccount: null } }),
    }),
  );

  // Entry CTA from /vendor for non-vendor
  await page.goto('/vendor');
  await page.getByRole('button', { name: 'Create your first listing' }).click();
  await expect(page).toHaveURL(/\/vendor\/onboarding/);

  // 6-step stepper rendered
  const stepper = page.getByRole('navigation', { name: 'Vendor registration steps' });
  await expect(stepper.getByRole('button', { name: /Account/ })).toBeVisible();
  await expect(stepper.getByRole('button', { name: /Launch/ })).toBeVisible();

  // Step 1 -> Activate with Wakeru account
  await page.getByRole('button', { name: 'Activate with My Wakeru Account' }).click();
  await expect(page.getByRole('heading', { name: 'Brand & Organization Profile' })).toBeVisible();

  // Step 2 -> Save brand profile
  await page.getByLabel('Brand / Display Name').fill('Coastal Retreats Goa');
  await page.getByRole('button', { name: 'Save & Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Verify Contact Details' })).toBeVisible();

  // Step 3 -> Email OTP target clarity + send & verify
  await expect(page.getByText('owner@wakeru.test')).toBeVisible();
  await page.getByRole('button', { name: 'Send Verification Code' }).click();
  await page.getByLabel('6-Digit Verification Code').fill('654321');
  await page.getByRole('button', { name: 'Verify Code' }).click();
  await expect(page.getByRole('heading', { name: 'Create Your First Business Listing' })).toBeVisible();

  // Step 4 -> Create draft listing
  await page.getByLabel('Business / Listing Name').fill('Anjuna Sunset Villa');
  const cityInput = page.getByPlaceholder(/^City$/);
  if (await cityInput.isVisible()) {
    await cityInput.fill('Panaji');
  } else {
    const stateSelect = page.locator('select').filter({ hasText: 'Select state...' });
    if (await stateSelect.isVisible()) {
      await stateSelect.selectOption('GA');
    }
    const citySelect = page.locator('select').filter({ hasText: 'Select city...' });
    await expect(citySelect).toBeVisible();
    await citySelect.selectOption('Panaji');
  }
  await page.locator('#onboarding-category').selectOption('hotel');
  await page.getByLabel('Street Address').fill('12 Beach Road');
  await page.getByRole('button', { name: 'Create Draft & Continue' }).click();
  await expect(page).toHaveURL(/\/vendor\/businesses\/biz_onboard_1\/services\?create=1/);
  await page.goto('/vendor/onboarding?step=5&businessId=biz_onboard_1');
  await expect(page.getByRole('heading', { name: 'Identity & Verification (KYC)' })).toBeVisible();

  // Step 5 -> Tiered KYC copy + Skip
  await expect(page.getByText('1. Free Draft Listing')).toBeVisible();
  await expect(page.getByText(/Masked Aadhaar/i)).toBeVisible();
  await page.getByRole('button', { name: 'Review launch requirements' }).click();

  // Step 6 -> Launch summary
  await expect(page.getByRole('heading', { name: 'Review launch requirements' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review listing payment policy' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Return to Vendor Hub' })).toBeVisible();
});
