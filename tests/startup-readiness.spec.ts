import { test, expect, type BrowserContext, type Page, type Route } from '@playwright/test';

const TEST_USER = {
  _id: 'usr_qa_demo',
  id: 'usr_qa_demo',
  name: 'QA Demo Organizer',
  displayName: 'QA Organizer',
  email: 'qa-organizer@wakeru.test',
  role: 'user',
  activeMode: 'customer',
  preferences: {
    theme: 'light',
    defaultCurrency: 'INR',
    language: 'en',
    timezone: 'Asia/Kolkata',
  },
};

async function fulfillDashboardSupportingRoutes(route: Route) {
  const url = route.request().url();
  if (url.includes('/dashboard')) {
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          stats: { totalTripsCount: 1, netBalance: 3000 },
          balances: {
            totalOwed: 0,
            totalLent: 3000,
            netBalance: 3000,
            baseCurrency: 'INR',
          },
          activeTrips: [
            {
              _id: 'trip_goa_demo',
              tripId: 'trip_goa_demo',
              title: 'QA Demo: Goa Weekend',
              destination: 'Goa, India',
              startDate: '2026-12-14T00:00:00.000Z',
              endDate: '2026-12-19T00:00:00.000Z',
              daysLeft: 4,
              totalSpent: 51800,
              baseCurrency: 'INR',
              memberCount: 2,
              status: 'active',
            },
          ],
          recentExpenses: [],
          monthlyTrend: [],
          categories: [],
          quickStats: { totalTrips: 1, totalExpenses: 0 },
        },
      }),
    });
  }

  return route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, data: {} }),
  });
}

async function attachApiMock(
  context: BrowserContext,
  page: Page,
  handlers: {
    onMe: (route: Route) => Promise<void>;
    onReadiness: (route: Route) => Promise<void>;
  },
) {
  await context.addInitScript(()=>localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false})));
  await context.addCookies([
    {
      name: 'wakeru_access_token',
      value: 'qa_demo_access_token',
      url: test.info().project.use.baseURL || 'http://localhost:3000',
    },
  ]);
  if (test.info().project.use.baseURL?.startsWith('http://localhost:')) {
    await context.route('**/*', route => new URL(route.request().url()).origin === test.info().project.use.baseURL ? route.continue() : route.abort());
  }
  await page.route('**/api/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/api/readiness')) {
      return handlers.onReadiness(route);
    }
    if (url.includes('/api/v1/auth/me')) {
      return handlers.onMe(route);
    }
    return fulfillDashboardSupportingRoutes(route);
  });
}

test('WAK-21 warm start: dashboard opens automatically with zero readiness polling', async ({
  context,
  page,
}) => {
  let readinessCalls = 0;

  await attachApiMock(context, page, {
    onReadiness: async (route) => {
      readinessCalls += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'ready' }),
      });
    },
    onMe: async (route) => {
      await route.fulfill({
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
    },
  });

  await page.goto('/dashboard');
  await expect(page.getByText('QA Demo: Goa Weekend').first()).toBeVisible({
    timeout: 15_000,
  });
  expect(readinessCalls).toBe(0);
});

test('WAK-21 cold start: recovers automatically from waking server without manual reload', async ({
  context,
  page,
}) => {
  let meCalls = 0;
  let readinessCalls = 0;
  let allowReady = false;
  let documentRequests = 0;
  page.on('request', request=>{if(request.isNavigationRequest()&&request.resourceType()==='document')documentRequests++;});

  await attachApiMock(context, page, {
    onReadiness: async (route) => {
      readinessCalls += 1;
      if (!allowReady || readinessCalls < 3) {
        return route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ status: 'not_ready' }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'ready' }),
      });
    },
    onMe: async (route) => {
      meCalls += 1;
      // Cold backend remains unavailable until the readiness fixture wakes.
      // React StrictMode can abort and reissue the very first request.
      if (!allowReady || readinessCalls < 3) {
        return route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            error: { code: 'SERVICE_UNAVAILABLE', message: 'Waking up' },
          }),
        });
      }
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
    },
  });

  await page.goto('/dashboard', {waitUntil:'domcontentloaded'});
  await expect(page.getByText('Waking up Wakeru server')).toBeVisible({
    timeout: 30_000,
  });
  allowReady = true;

  await expect(page.getByText('QA Demo: Goa Weekend').first()).toBeVisible({
    timeout: 20_000,
  });
  expect(readinessCalls).toBeGreaterThanOrEqual(3);
  expect(meCalls).toBeGreaterThanOrEqual(2);
  expect(documentRequests).toBe(1);
});

test('WAK-21 extended wait: Check again button is clickable (no stuck spinner) and recovers on click', async ({
  context,
  page,
}) => {
  let allowReady = false;
  let meCalls = 0;

  await attachApiMock(context, page, {
    // Leave readiness unavailable until the manual action retries the session;
    // otherwise an automatic poll could remove the button before the click.
    onReadiness: route => route.fulfill({
      status:503,
      json:{status:'not_ready'},
    }),
    onMe: async (route) => {
      meCalls += 1;
      if (!allowReady) {
        return route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            error: { code: 'SERVICE_UNAVAILABLE', message: 'Still waking' },
          }),
        });
      }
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
    },
  });

  await page.goto('/dashboard');

  const checkAgainBtn = page.getByRole('button', { name: 'Check again' });
  await expect(checkAgainBtn).toBeVisible({ timeout: 12_000 });
  await expect(checkAgainBtn).toBeEnabled();

  allowReady = true;
  await checkAgainBtn.click({timeout:10_000});

  await expect(page.getByText('QA Demo: Goa Weekend').first()).toBeVisible({
    timeout: 15_000,
  });
  expect(meCalls).toBeGreaterThanOrEqual(2);
});


test('WEB-02 authenticated traveler shell polls unread notifications without reload', async ({ context, page }) => {
  let unreadCalls = 0;
  await attachApiMock(context, page, {
    onReadiness: route => route.fulfill({ json: { status: 'ready' } }),
    onMe: route => route.fulfill({ json: {
      success: true,
      data: { user: TEST_USER, vendor: null, hasVendorAccount: false, regionCode: 'IN' },
    } }),
  });
  await page.route('**/notifications/unread-count*', route => {
    unreadCalls++;
    return route.fulfill({ json: { success: true, data: { unreadCount: unreadCalls } } });
  });
  await page.clock.install();
  await page.goto('/dashboard');
  await expect(page.getByText('QA Demo: Goa Weekend').first()).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => unreadCalls).toBeGreaterThan(0);
  const initialCalls = unreadCalls;
  await page.clock.fastForward(61_000);
  await expect.poll(() => unreadCalls).toBeGreaterThan(initialCalls);
});


for (const failingStep of ['readiness', 'session'] as const) {
  test(`WAK-21 bounded ${failingStep} failure clears loading and retry recovers without reload`, async ({context,page}) => {
    let recover = false;
    let profiles = 0;
    let verificationAttempts = 0;
    let readiness = 0;
    let navigationCount = 0;
    page.on('request', request => {
      if (request.isNavigationRequest() && request.resourceType() === 'document') navigationCount += 1;
    });
    await attachApiMock(context, page, {
      onReadiness: async route => {
        readiness++;
        if (failingStep === 'session' && !recover) await new Promise(resolve=>setTimeout(resolve,750));
        return route.fulfill({status: recover || failingStep === 'session' ? 200 : 503,
          json: {status: recover || failingStep === 'session' ? 'ready' : 'not_ready'}});
      },
      onMe: async route => {
        profiles++;
        if (recover) return route.fulfill({json:{success:true,data:{user:TEST_USER, vendor:null, hasVendorAccount:false, regionCode:'IN'}}});
        if (failingStep === 'session' && readiness > 0) {
          verificationAttempts++;
          // Let the actual browser fetch AbortSignal expire during verification.
          await new Promise(resolve => setTimeout(resolve, 9_000));
          await route.fulfill({status:504,json:{success:false,message:'Fixture upstream timeout'}}).catch(() => {});
          return;
        }
        return route.fulfill({status:503,json:{success:false,message:'Fixture backend unavailable'}});
      },
    });
    await page.goto('/dashboard',{waitUntil:'domcontentloaded'});
    await expect(page.getByText('Waking up Wakeru server',{exact:true})).toBeVisible();
    if (failingStep === 'session') {
      await expect(page.getByText('Server is ready',{exact:true})).toBeVisible();
    }
    await expect(page.getByRole('heading',{name:failingStep === 'readiness' ? 'Wakeru server did not respond in time' : "We couldn't verify your session"})).toBeVisible({timeout:45_000});
    await expect(page.getByText('QA Demo: Goa Weekend',{exact:true})).toHaveCount(0);
    const button=page.getByRole('button',{name:'Check again'});
    await expect(button).toBeEnabled();
    expect((await context.cookies()).some(cookie=>cookie.name==='wakeru_access_token')).toBe(true);
    if (failingStep === 'session') expect(verificationAttempts).toBe(2);
    else expect(readiness).toBeGreaterThan(1);
    const before=profiles;
    recover=true;
    await button.click({timeout:10_000});
    await expect(page.getByText('QA Demo: Goa Weekend').first()).toBeVisible({timeout:20_000});
    expect(profiles).toBe(before+1);
    expect(navigationCount).toBe(1);
  });
}


test('session refresh configuration failure opens the login form rather than trapping the traveler', async ({context,page}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let readiness = 0;
  await attachApiMock(context, page, {
    onReadiness: async route => {
      readiness++;
      await route.fulfill({json:{status:'ready'}});
    },
    onMe: route => route.fulfill({status:503,json:{success:false,error:{
      code:'REFRESH_COORDINATION_NOT_CONFIGURED',message:'Session refresh is temporarily unavailable.',
    }}}),
  });
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login\?force=1&reason=refresh-unavailable/);
  await expect(page.getByRole('heading',{name:'Welcome back'})).toBeVisible();
  await expect(page.getByText('Your session could not be refreshed. Sign in again to continue to your Wakeru workspace.')).toBeVisible();
  await expect(page.getByLabel('Email Address')).toBeVisible();
  expect(readiness).toBe(0);
  expect((await context.cookies()).some(cookie=>cookie.name==='wakeru_access_token')).toBe(true);
  await expect(page.getByText('QA Demo: Goa Weekend',{exact:true})).toHaveCount(0);
});

test('ordinary session outage keeps retry available and offers explicit sign-in escape', async ({context,page}) => {
  await attachApiMock(context, page, {
    onReadiness: route => route.fulfill({json:{status:'ready'}}),
    onMe: route => route.fulfill({status:503,json:{success:false,error:{
      code:'SERVICE_UNAVAILABLE',message:'Temporary backend outage',
    }}}),
  });
  await page.goto('/dashboard');
  await expect(page.getByRole('heading',{name:"We couldn't verify your session"})).toBeVisible();
  await expect(page.getByRole('button',{name:'Check again'})).toBeEnabled();
  await expect(page.getByRole('link',{name:'Back to home'})).toHaveAttribute('href','/');
  await page.getByRole('button',{name:'Sign in again'}).click();
  await expect(page).toHaveURL(/\/login\?force=1/);
  await expect(page.getByRole('heading',{name:'Welcome back'})).toBeVisible();
  expect((await context.cookies()).some(cookie=>cookie.name==='wakeru_access_token')).toBe(true);
});
