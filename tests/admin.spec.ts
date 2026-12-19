import { test, expect, type Page } from '@playwright/test';

async function setupAdminFixtures(page: Page, baseURL: string) {
  await page.context().addCookies([
    { name: 'wakeru_access_token', value: 'qa_admin_token', url: baseURL },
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
            id: 'usr_admin',
            _id: 'usr_admin',
            role: 'admin',
            roles: ['admin'],
            name: 'QA Admin',
            email: 'admin@wakeru.test',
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
        data: { adsEnabled: true, marketplaceEnabled: true, vendorRegistrationEnabled: true },
      }),
    }),
  );
  await page.route('**/api/v1/admin/overview**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          totalBusinesses: 4,
          verifiedBusinesses: 3,
          pendingBusinesses: 1,
          pendingMedia: 2,
          pendingServices: 1,
          totalVendors: 2,
          activeBusinesses: 3,
          pendingBookings: 1,
        },
      }),
    }),
  );
  await page.route('**/api/v1/admin/demand-insights**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          peakBookingWindows: 'Dec – Jan',
          averageGroupSize: 4,
          topSearchedDestinations: [{ city: 'Goa', searches: 120, growth: '+18%' }],
        },
      }),
    }),
  );
  await page.route('**/api/v1/admin/businesses**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [
          {
            id: 'biz_1',
            businessName: 'Coastal Villa',
            city: 'Goa',
            country: 'India',
            category: 'stay',
            verificationStatus: 'pending',
            kycState: 'SUBMITTED',
          },
        ],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      }),
    }),
  );
  await page.route('**/api/v1/admin/local/audit-logs**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [
          {
            id: 'log_1',
            action: 'BUSINESS_VERIFY',
            entityType: 'business',
            entityId: 'biz_1',
            actor: 'admin@wakeru.test',
            createdAt: '2026-12-18T10:00:00Z',
          },
        ],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      }),
    }),
  );
  await page.route('**/api/v1/admin/vendors**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [
          {
            id: 'ven_1',
            email: 'partner@wakeru.test',
            status: 'ACTIVE',
          },
        ],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      }),
    }),
  );
}

test.describe('Platform Operations & Admin Console', () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await setupAdminFixtures(page, baseURL!);
  });

  test('1. Admin dashboard loads operational KPIs and navigation', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.locator('aside')).toContainText('Wakeru Admin');
    await expect(page.getByRole('heading', { name: /Admin Dashboard/i })).toBeVisible();
  });

  test('2. Business verification queue loads with current heading and filters', async ({ page }) => {
    await page.goto('/admin/businesses');
    await expect(page.getByRole('heading', { name: /Businesses & KYC/i })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Businesses verification queue' }).getByText('Coastal Villa')).toBeVisible();
  });

  test('3. Regional demand intelligence loads search momentum ranking', async ({ page }) => {
    await page.goto('/admin/demand');
    await expect(page.getByRole('heading', { name: /Travel Demand Velocity/i })).toBeVisible();
    await expect(page.getByText('Peak Window')).toBeVisible();
    await expect(page.getByText('Avg Group Size')).toBeVisible();
    await expect(page.getByText('Top Searched Destinations')).toBeVisible();
  });

  test('4. System audit logs load compliance traces and event filters', async ({ page }) => {
    await page.goto('/admin/audit-logs');
    await expect(page.getByRole('heading', { name: /System Audit Logs/i })).toBeVisible();
    await expect(page.getByRole('table', { name: 'System audit trail' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'All Events' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Booking Accept' })).toBeVisible();
  });

  test('5. Partner network page loads registered vendor directory', async ({ page }) => {
    await page.goto('/admin/vendors');
    await expect(page.getByRole('heading', { name: /Vendor Partners/i })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Registered vendor partners' }).getByText('partner@wakeru.test')).toBeVisible();
  });
});
