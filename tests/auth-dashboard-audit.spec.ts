import { test, expect } from '@playwright/test';

function makeAuthRoutes(config: {
  getState: () => {
    loggedIn: boolean;
    activeUser: 'A' | 'B';
    accessExpired: boolean;
    refreshFails: boolean;
  };
  setState: (patch: Partial<{
    loggedIn: boolean;
    activeUser: 'A' | 'B';
    accessExpired: boolean;
    refreshFails: boolean;
  }>) => void;
  tripsCount?: number;
}) {
  return async (route: import('@playwright/test').Route) => {
    const url = route.request().url();
    const state = config.getState();

    if (url.includes('/auth/logout')) {
      config.setState({ loggedIn: false });
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: {
          'Set-Cookie': 'wakeru_access_token=; Path=/; Max-Age=0',
        },
        body: JSON.stringify({ success: true, data: { loggedOut: true } }),
      });
    }

    if (url.includes('/auth/refresh-token')) {
      if (!state.loggedIn || state.refreshFails) {
        config.setState({ loggedIn: false });
        return route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            error: { code: 'UNAUTHORIZED', message: 'Refresh token expired' },
          }),
        });
      }
      config.setState({ accessExpired: false });
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { refreshed: true } }),
      });
    }

    if (url.includes('/auth/me')) {
      if (!state.loggedIn) {
        return route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            error: { code: 'UNAUTHORIZED', message: 'Not authenticated' },
          }),
        });
      }
      const userObj =
        state.activeUser === 'A'
          ? {
              _id: 'usr_alpha',
              id: 'usr_alpha',
              name: 'Alice Alpha',
              displayName: 'Alice',
              email: 'alice@wakeru.test',
              role: 'user',
              activeMode: 'customer',
              stats: { totalExpenses: 3 },
            }
          : {
              _id: 'usr_beta',
              id: 'usr_beta',
              name: 'Bob Beta',
              displayName: 'Bob',
              email: 'bob@wakeru.test',
              role: 'user',
              activeMode: 'customer',
              stats: { totalExpenses: 1 },
            };
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: { user: userObj, vendor: null, hasVendorAccount: false, regionCode: 'IN' },
        }),
      });
    }

    if (url.includes('/dashboard')) {
      if (!state.loggedIn || state.accessExpired) {
        return route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            error: { code: 'UNAUTHORIZED', message: 'Access expired' },
          }),
        });
      }
      const isA = state.activeUser === 'A';
      const tripsPool = [
        {
          _id: isA ? 'trip_a1' : 'trip_b1',
          tripId: isA ? 'trip_a1' : 'trip_b1',
          title: isA ? 'Alice Goa Retreat' : 'Bob Kyoto Trek',
          destination: isA ? 'Goa, India' : 'Kyoto, Japan',
          startDate: '2026-12-10T00:00:00.000Z',
          endDate: '2026-12-16T00:00:00.000Z',
          daysLeft: 6,
          totalSpent: isA ? 9500 : 1200,
          baseCurrency: 'INR',
          memberCount: 3,
          status: 'active',
        },
        {
          _id: isA ? 'trip_a2' : 'trip_b2',
          tripId: isA ? 'trip_a2' : 'trip_b2',
          title: isA ? 'Alice Manali Weekend' : 'Bob Coorg Escape',
          destination: isA ? 'Manali, India' : 'Coorg, India',
          startDate: '2026-12-22T00:00:00.000Z',
          endDate: '2026-12-26T00:00:00.000Z',
          daysLeft: 18,
          totalSpent: isA ? 4100 : 2300,
          baseCurrency: 'INR',
          memberCount: 2,
          status: 'active',
        },
        {
          _id: isA ? 'trip_a3' : 'trip_b3',
          tripId: isA ? 'trip_a3' : 'trip_b3',
          title: isA ? 'Alice Jaipur Heritage' : 'Bob Hampi Trails',
          destination: isA ? 'Jaipur, India' : 'Hampi, India',
          startDate: '2027-01-05T00:00:00.000Z',
          endDate: '2027-01-09T00:00:00.000Z',
          daysLeft: 30,
          totalSpent: 3000,
          baseCurrency: 'INR',
          memberCount: 4,
          status: 'active',
        },
      ];
      const tripsSlice =
        typeof config.tripsCount === 'number'
          ? tripsPool.slice(0, config.tripsCount)
          : tripsPool.slice(0, 2);

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            stats: { totalTripsCount: tripsSlice.length, netBalance: isA ? 5000 : -400 },
            balances: {
              totalOwed: isA ? 0 : 400,
              totalLent: isA ? 5000 : 0,
              netBalance: isA ? 5000 : -400,
              baseCurrency: 'INR',
            },
            activeTrips: tripsSlice,
            recentExpenses: [
              {
                _id: isA ? 'exp_a1' : 'exp_b1',
                title: isA ? 'Alice Villa Booking' : 'Bob Rail Pass',
                date: '2026-12-06T10:00:00.000Z',
                amountBase: isA ? 5000 : 400,
                baseCurrency: 'INR',
                category: 'stay',
                tripTitle: isA ? 'Alice Goa Retreat' : 'Bob Kyoto Trek',
                direction: isA ? 'you_paid' : 'you_owe',
              },
            ],
            monthlyTrend: [{ month: '2026-12', monthName: 'Dec', total: isA ? 5000 : 400 }],
            categories: [{ category: 'stay', totalAmount: isA ? 5000 : 400, percentage: 100 }],
            quickStats: { totalTrips: tripsSlice.length, totalExpenses: 1 },
          },
        }),
      });
    }

    if (url.includes('/trips')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: { trips: [], pagination: { page: 1, limit: 10, totalPages: 1 } },
        }),
      });
    }

    if (url.includes('/finance/overview')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: { currency: 'INR', monthLabel: 'December 2026', netBalance: 0, totalTransactions: 0 },
        }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: {} }),
    });
  };
}

test.describe('Auth, Hero Visibility, Header & Trip Carousel Audit', () => {
  test('1. Landing Hero badge & headline sit cleanly below fixed navbar without clipping', async ({ page }) => {
    for (const vp of [
      { width: 1280, height: 720 },
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      const nav = page.locator('header nav').first();
      const boardingBadge = page.getByText('Boarding · Group travel, sorted');
      await expect(nav).toBeVisible();
      await expect(boardingBadge).toBeVisible();

      const navBox = await nav.boundingBox();
      const badgeBox = await boardingBadge.boundingBox();
      expect(navBox).not.toBeNull();
      expect(badgeBox).not.toBeNull();
      expect(badgeBox!.y).toBeGreaterThanOrEqual(navBox!.y + navBox!.height);

      const preview = page.getByRole('region', { name: 'Illustrative interactive trip preview' });
      await expect(preview).toBeVisible();
      await preview.getByLabel('Sample trip').selectOption('highlands');
      await preview.getByRole('button', { name: 'Expenses' }).click();
      await expect(preview.getByText('Hostel', {exact:true})).toBeVisible();
      await expect(preview.getByText('£240', {exact:true})).toBeVisible();
      await preview.getByRole('button', { name: 'Balances' }).click();
      await expect(preview.getByText('Receives £160', {exact:true})).toBeVisible();
      await preview.getByRole('button', { name: 'Plan' }).click();
      await expect(preview.getByText('Highland day trip', {exact:true})).toBeVisible();
      expect(await page.locator('#top').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
      if(vp.width===390) {
        await page.getByRole('button',{name:'Open menu'}).click();
        await expect(page.getByRole('dialog',{name:'Navigation menu'})).toBeVisible();
        await expect(page.getByRole('button',{name:'Close menu'})).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog',{name:'Navigation menu'})).toHaveCount(0);
        await expect(page.getByRole('button',{name:'Open menu'})).toBeFocused();
      }
    }
  });

  test('2. Multi-user logout clears data, prevents back-navigation leak, and isolates User B from User A', async ({
    page,
    context,
  }) => {
    let state = {
      loggedIn: true,
      activeUser: 'A' as 'A' | 'B',
      accessExpired: false,
      refreshFails: false,
    };

    await context.addCookies([
      { name: 'wakeru_access_token', value: 'token_user_a', url: 'http://localhost:3000' },
    ]);

    await page.route(
      '**/api/v1/**',
      makeAuthRoutes({
        getState: () => state,
        setState: (patch) => {
          state = { ...state, ...patch };
        },
      }),
    );

    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1, name: /Alice/i })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('Alice Goa Retreat')).toBeVisible();

    // Seed User A localStorage cache to verify teardown
    await page.evaluate(() => {
      localStorage.setItem('wakeru_saved_venues_v1', '["venue_user_a"]');
      localStorage.setItem('wakeru:vouchers_v1', '{"vA":{}}');
    });

    // Sign out from sidebar
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login/, { timeout: 10000 });

    // Confirm client storage wiped
    const leaked = await page.evaluate(() => ({
      venues: localStorage.getItem('wakeru_saved_venues_v1'),
      vouchers: localStorage.getItem('wakeru:vouchers_v1'),
    }));
    expect(leaked.venues).toBeNull();
    expect(leaked.vouchers).toBeNull();

    // Clear cookie & simulate back button / direct protected access
    await context.clearCookies();
    await page.goBack().catch(() => {});
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/, { timeout: 10000 });

    // Log in as User B
    state = { loggedIn: true, activeUser: 'B', accessExpired: false, refreshFails: false };
    await context.addCookies([
      { name: 'wakeru_access_token', value: 'token_user_b', url: 'http://localhost:3000' },
    ]);
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1, name: /Bob/i })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('Bob Kyoto Trek')).toBeVisible();
    await expect(page.getByText('Alice Goa Retreat')).toHaveCount(0);
  });

  test('3. Expired access token + failed refresh forces session expiry redirect to /login', async ({
    page,
    context,
  }) => {
    let state = {
      loggedIn: true,
      activeUser: 'A' as 'A' | 'B',
      accessExpired: false,
      refreshFails: false,
    };

    await context.addCookies([
      { name: 'wakeru_access_token', value: 'token_user_a', url: 'http://localhost:3000' },
    ]);

    await page.route(
      '**/api/v1/**',
      makeAuthRoutes({
        getState: () => state,
        setState: (patch) => {
          state = { ...state, ...patch };
        },
      }),
    );

    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1, name: /Alice/i })).toBeVisible({ timeout: 10000 });

    // Simulate expired access & failing refresh on Refresh click
    state.accessExpired = true;
    state.refreshFails = true;
    await page.getByRole('button', { name: 'Refresh dashboard' }).click();
    await expect(page).toHaveURL(/\/login/, { timeout: 10000 });
  });

  test('4. Header cleanup & horizontal TripCarousel renders 0, 1, 2, and 3 trips cleanly with zero overflow', async ({
    page,
    context,
  }) => {
    let tripsCount = 0;
    let state = {
      loggedIn: true,
      activeUser: 'A' as 'A' | 'B',
      accessExpired: false,
      refreshFails: false,
    };

    await context.addCookies([
      { name: 'wakeru_access_token', value: 'token_user_a', url: 'http://localhost:3000' },
    ]);

    await page.route('**/api/v1/**', (route) =>
      makeAuthRoutes({
        getState: () => state,
        setState: (patch) => {
          state = { ...state, ...patch };
        },
        tripsCount,
      })(route),
    );

    // 0 trips: empty CTA, no carousel
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/dashboard');
    await expect(page.getByText('No active trips yet')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('header').getByText('Install')).toHaveCount(0);

    // 1 trip: single card, no carousel dots/arrows
    tripsCount = 1;
    await page.reload();
    await expect(page.getByText('Alice Goa Retreat')).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('region', { name: 'Trips carousel' })).toHaveCount(0);

    // 2 trips: horizontal carousel with peek & dot controls, zero document overflow
    tripsCount = 2;
    await page.reload();
    await expect(page.getByRole('region', { name: 'Trips carousel' })).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('tablist', { name: 'Trip slides' })).toBeVisible();
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(mobileOverflow).toBe(false);

    // 3 trips on desktop
    tripsCount = 3;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('button', { name: 'Next trip', exact: true })).toBeVisible({ timeout: 10000 });
    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(desktopOverflow).toBe(false);
  });

  test('5. Redesigned Trips page renders hero, compact quick strip, spotlight, and trip grid cleanly on mobile and desktop', async ({
    page,
    context,
  }) => {
    let state = {
      loggedIn: true,
      activeUser: 'A' as 'A' | 'B',
      accessExpired: false,
      refreshFails: false,
    };

    await context.addCookies([
      { name: 'wakeru_access_token', value: 'token_user_a', url: 'http://localhost:3000' },
    ]);

    await page.route('**/api/v1/**', async (route) => {
      const url = route.request().url();
      if (url.includes('/trips')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: {
              trips: [
                {
                  _id: 'trip_manali',
                  title: 'Manali Adventure',
                  startDate: '2026-12-12T00:00:00.000Z',
                  endDate: '2026-12-16T00:00:00.000Z',
                  status: 'planning',
                  baseCurrency: 'INR',
                  totalBudget: 20000,
                  totalSpent: 12500,
                  members: [{ userId: 'u1', displayName: 'Alice' }],
                },
                {
                  _id: 'trip_coorg',
                  title: 'Coorg Getaway',
                  startDate: '2026-11-20T00:00:00.000Z',
                  endDate: '2026-11-24T00:00:00.000Z',
                  status: 'completed',
                  baseCurrency: 'INR',
                  totalBudget: 15000,
                  totalSpent: 8000,
                  members: [{ userId: 'u1', displayName: 'Alice' }],
                },
              ],
              pagination: { page: 1, limit: 10, totalPages: 1, totalCount: 2 },
              stats: { activeTripsCount: 1, totalSpentBase: 20500, totalCountries: 1, totalTravelers: 4 },
            },
          }),
        });
      }
      return makeAuthRoutes({
        getState: () => state,
        setState: (patch) => {
          state = { ...state, ...patch };
        },
      })(route);
    });

    for (const vp of [
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/trips');
      await expect(page.getByRole('heading', { name: /Your Journeys/i })).toBeVisible({ timeout: 10000 });
      await expect(page.getByText('Continue your journey')).toBeVisible();
      await page.getByTestId('compact-filter-bar').getByRole('button', { name: /^Filters/ }).click();
      await expect(page.getByRole('tab', { name: 'All Trips' })).toBeVisible();
      await page.getByRole('dialog', { name: 'Filters', exact: true }).getByRole('button', { name: 'Done' }).click();
      await expect(page.getByText('Manali Adventure').first()).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow).toBe(false);
    }
  });

  test('6. Redesigned Expenses & Expense Details pages render cleanly on mobile and desktop', async ({
    page,
    context,
  }) => {
    let state = {
      loggedIn: true,
      activeUser: 'A' as 'A' | 'B',
      accessExpired: false,
      refreshFails: false,
    };

    await context.addCookies([
      { name: 'wakeru_access_token', value: 'token_user_a', url: 'http://localhost:3000' },
    ]);

    const sampleExpense = {
      _id: 'exp_dinner_1',
      title: 'Dinner',
      amount: 2500,
      amountLocal: 2500,
      amountBase: 2500,
      currency: 'INR',
      localCurrency: 'INR',
      baseCurrency: 'INR',
      category: 'food',
      date: '2026-12-07T18:30:00.000Z',
      paidBy: 'usr_alpha',
      paidByName: 'Alice',
      isSettled: false,
      splitMethod: 'equal',
      tripId: { _id: 'trip_a1', title: 'Goa Trip' },
      splits: [
        { userId: 'usr_alpha', displayName: 'Alice', amount: 1250, amountLocal: 1250, isPaid: true },
        { userId: 'usr_bhavesh', displayName: 'Bhavesh', amount: 1250, amountLocal: 1250, isPaid: false },
      ],
      comments: [
        { _id: 'c1', userId: 'usr_bhavesh', authorName: 'Bhavesh', text: "Let's split this equally 👍" },
      ],
    };

    await page.route('**/api/v1/**', async (route) => {
      const url = route.request().url();
      if (url.includes('/expenses/exp_dinner_1')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, data: { expense: sampleExpense } }),
        });
      }
      if (url.includes('/expenses')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: {
              expenses: [sampleExpense],
              totalAmount: 2500,
              pagination: { page: 1, limit: 20, totalPages: 1 },
            },
          }),
        });
      }
      return makeAuthRoutes({
        getState: () => state,
        setState: (patch) => {
          state = { ...state, ...patch };
        },
      })(route);
    });

    for (const vp of [
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/expenses', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { name: 'Expenses' })).toBeVisible({ timeout: 10000 });
      await expect(page.getByText('Dinner')).toBeVisible();
      await expect(page.getByText('Unsettled').first()).toBeVisible();
      const expOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(expOverflow).toBe(false);

      await page.goto('/expenses/exp_dinner_1', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { name: 'Expense Details' })).toBeVisible({ timeout: 10000 });
      await expect(page.getByText('Split Breakdown (2)')).toBeVisible();
      await expect(page.getByText('Comments (1)')).toBeVisible();
      const detOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(detOverflow).toBe(false);
    }
  });

  test('7. Redesigned Explore Local (/discover) renders hero, category chips, venue cards, and empty state', async ({
    page,
    context,
  }) => {
    let state = {
      loggedIn: true,
      activeUser: 'A' as 'A' | 'B',
      accessExpired: false,
      refreshFails: false,
    };

    await context.addCookies([
      { name: 'wakeru_access_token', value: 'token_user_a', url: 'http://localhost:3000' },
    ]);

    const sampleVenues = [
      {
        id: 'biz_beach_1',
        vendorId: 'vnd_1',
        businessName: 'Beachside Resort',
        category: 'RESORT',
        city: 'Goa',
        country: 'India',
        address: 'Calangute Beach Road',
        status: 'active',
        verificationStatus: 'VERIFIED',
        rating: 4.8,
        reviewCount: 1200,
        priceMinor: 350000,
        currency: 'INR',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'biz_alpine_2',
        vendorId: 'vnd_2',
        businessName: 'Alpine Stays',
        category: 'HOTEL',
        city: 'Manali',
        country: 'India',
        address: 'Old Manali',
        status: 'active',
        verificationStatus: 'PENDING',
        rating: 4.7,
        reviewCount: 856,
        priceMinor: 320000,
        currency: 'INR',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    await page.route('**/api/v1/**', async (route) => {
      const url = route.request().url();
      if (url.includes('/discover/businesses/nearby') || url.includes('/discover/businesses/destination')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, data: sampleVenues }),
        });
      }
      if (url.includes('/master/bootstrap') || url.includes('/master/destinations')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, data: {} }),
        });
      }
      return makeAuthRoutes({
        getState: () => state,
        setState: (patch) => {
          state = { ...state, ...patch };
        },
      })(route);
    });

    for (const vp of [
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/discover');
      await expect(page.getByRole('heading', { name: /Explore Local Venues & Stays/i })).toBeVisible({
        timeout: 10000,
      });
      await expect(page.getByText('Beachside Resort')).toBeVisible();
      await expect(page.getByText('Alpine Stays')).toBeVisible();

      // Search non-existent venue -> empty state + Clear Filters restores list
      const searchInput = page.getByPlaceholder(/Search stays, restaurants/i);
      await searchInput.fill('NoSuchVenueXYZ');
      await expect(page.getByText('No Matching Venues')).toBeVisible();
      await page.getByRole('button', { name: /Clear Filters/i }).click();
      await expect(page.getByText('Beachside Resort')).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow).toBe(false);
    }
  });
});
