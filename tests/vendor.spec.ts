import { test, expect, type Page } from '@playwright/test';

const FIXTURE_BUSINESS = {
  id: 'biz_anjuna_villa',
  businessName: 'Anjuna Beachfront Sunset Villa',
  name: 'Anjuna Beachfront Sunset Villa',
  category: 'stays',
  city: 'Goa',
  status: 'published',
  verificationStatus: 'VERIFIED',
  address: 'Anjuna Beach Road, Goa',
  rating: 4.8,
  reviewCount: 12,
  latitude: 15.5736,
  longitude: 73.7407,
  completenessScore: 92,
};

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
            name: 'Vikram Joshi',
            email: 'vikram.goa.villas@wakeru.test',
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
          vendor: {
            id: 'ven_anjuna_host',
            businessName: 'Coastal Retreats',
            email: 'vikram.goa.villas@wakeru.test',
            kycStatus: 'VERIFIED',
          },
          role: 'vendor',
          authenticated: true,
        },
      }),
    }),
  );
  await page.route('**/api/v1/vendor/me**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          id: 'ven_anjuna_host',
          businessName: 'Coastal Retreats',
          email: 'vikram.goa.villas@wakeru.test',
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
        data: { adsEnabled: true, marketplaceEnabled: true, vendorRegistrationEnabled: true },
      }),
    }),
  );
  await page.route('**/api/v1/vendor/dashboard/summary**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          totalBusinesses: 1,
          publishedBusinesses: 1,
          pendingRequests: 1,
          totalReviews: 12,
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
        data: {
          currency: 'INR',
          walletBalanceMinor: '125000',
          pendingEscrowMinor: '25000',
        },
      }),
    }),
  );
  await page.route('**/api/v1/vendor/businesses/summary**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [FIXTURE_BUSINESS],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      }),
    }),
  );
  await page.route(/\/api\/v1\/vendor\/businesses(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [FIXTURE_BUSINESS],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      }),
    }),
  );
  await page.route(/\/api\/v1\/vendor\/businesses\/biz_anjuna_villa(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: FIXTURE_BUSINESS }),
    }),
  );
  await page.route('**/api/v1/vendor/businesses/biz_anjuna_villa/completeness**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: { score: 92, missingFields: [] } }),
    }),
  );
  await page.route('**/api/v1/vendor/businesses/biz_anjuna_villa/setup-checklist**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          lifecycle: { isLiveOrApproved: true },
          steps: [],
        },
      }),
    }),
  );
  await page.route('**/api/v1/vendor/businesses/biz_anjuna_villa/booking-requests**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [
          {
            id: 'req_anjuna_1',
            businessId: FIXTURE_BUSINESS.id,
            serviceName: 'Seafront Villa Night',
            travelerName: 'Aarav Sharma',
            bookingReference: 'WK-1001',
            status: 'REQUESTED',
            guestCount: 2,
            unitsCount: 1,
            currency: 'INR',
            priceSnapshotMinor: 1234,
            checkInDate: '2026-12-25',
            checkOutDate: '2026-12-27',
            createdAt: '2026-12-19T10:00:00.000Z',
          },
        ],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      }),
    }),
  );
  await page.route('**/api/v1/vendor/booking-requests**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [],
        requests: [],
        pagination: { page: 1, limit: 20, total: 0, totalPages: 1 },
        counts: { new: 0, upcoming: 0, past: 0 },
      }),
    }),
  );
  await page.route('**/api/v1/vendor/businesses/biz_anjuna_villa/leads**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [
          {
            id: 'lead_1',
            businessId: FIXTURE_BUSINESS.id,
            interactionType: 'whatsapp',
            travelerPhone: '+919876543210',
            travelerEmail: 'guest@wakeru.test',
            status: 'new',
            createdAt: '2026-12-19T09:00:00.000Z',
          },
        ],
      }),
    }),
  );
  await page.route('**/api/v1/vendor/businesses/biz_anjuna_villa/analytics**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          views: 420,
          uniqueVisitors: 260,
          inquiries: 18,
          confirmedBookings: 6,
          currency: 'INR',
          revenueMinor: 123400,
          totalSpentMinor: 5000,
          ctr: 4.3,
          dailyTrend: [],
          feederCities: [],
        },
      }),
    }),
  );
}

test.describe('Host & Vendor Management Flow', () => {
  test('0. Signed-out visitor is redirected to sign-in', async ({ page }) => {
    await page.route('**/api/v1/auth/me', (route) =>
      route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, message: 'Unauthorized' }),
      }),
    );
    await page.goto('/vendor');
    await expect(page).toHaveURL(/\/login/, { timeout: 10_000 });
  });

  test('1. Vendor dashboard loads property portfolio', async ({ page, baseURL }) => {
    await authenticateAsVendor(page, baseURL!);
    await page.goto('/vendor');

    await expect(page.getByRole('heading', { name: /Vendor hub/i })).toBeVisible();
    await expect(
      page.getByRole('table').getByText('Anjuna Beachfront Sunset Villa'),
    ).toBeVisible();
  });

  test('2. Business detail loads property workspace and navigation tabs', async ({ page, baseURL }) => {
    await authenticateAsVendor(page, baseURL!);
    await page.goto('/vendor/businesses/biz_anjuna_villa');

    await expect(page.getByText('Anjuna Beachfront Sunset Villa').first()).toBeVisible();
    await expect(page.getByRole('link', { name: /Analytics/i }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /Bookings/i }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /Leads/i }).first()).toBeVisible();
  });

  test('3. Booking inquiries page supports status filters and decline modal with presets', async ({
    page,
    baseURL,
  }) => {
    await authenticateAsVendor(page, baseURL!);
    await page.goto('/vendor/businesses/biz_anjuna_villa/bookings');

    await expect(page.getByRole('heading', { name: /Booking Requests/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /All requests/i })).toBeVisible();
    await expect(page.getByText('Aarav Sharma')).toBeVisible();

    await page.getByText('Aarav Sharma').click();
    const declineBtn = page.getByRole('button', { name: /^Decline$/i });
    await expect(declineBtn).toBeVisible();
    await declineBtn.click();

    await expect(page.getByText(/Decline booking request/i)).toBeVisible();
    await expect(page.getByText('Fully booked for this date/time')).toBeVisible();
    await page.getByRole('button', { name: /^Cancel$/i }).click();
  });

  test('4. CRM leads page displays traveler inquiries', async ({ page, baseURL }) => {
    await authenticateAsVendor(page, baseURL!);
    await page.goto('/vendor/businesses/biz_anjuna_villa/leads');

    await expect(page.getByRole('heading', { name: /Traveler Leads/i })).toBeVisible();
    await expect(page.getByText(/9876543210|guest@wakeru\.test/).first()).toBeVisible();
  });

  test('5. Vendor analytics dashboard renders metrics and timeframe switcher', async ({
    page,
    baseURL,
  }) => {
    await authenticateAsVendor(page, baseURL!);
    await page.goto('/vendor/businesses/biz_anjuna_villa/analytics');

    await expect(page.getByRole('heading', { name: /Performance & Analytics/i })).toBeVisible();
    await expect(page.getByText(/Total Views|Views/i).first()).toBeVisible();
    await expect(page.getByText(/Confirmed Bookings/i).first()).toBeVisible();
  });
});
