import { expect, test } from '@playwright/test';

test('a denied public seasonal lookup does not refresh or sign out the current synthetic account', async ({ page, context, baseURL }) => {
  if (!baseURL || !['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)) throw new Error('Synthetic loopback only');
  const origin = new URL(baseURL).origin;
  await context.addCookies([
    { name: 'wakeru_access_token', value: 'synthetic-seasonal-access', url: origin, httpOnly: true },
    { name: 'wakeru_refresh_token', value: 'synthetic-seasonal-refresh', url: origin, httpOnly: true },
  ]);
  const authActions: string[] = [];
  let publicRequests = 0;
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const send = (data: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ success: status < 400, data }) });
    if (url.pathname.endsWith('/config/seasonal-theme')) {
      publicRequests++;
      return route.fulfill({ status: 401, contentType: 'application/json', body: '{"success":false,"error":{"code":"UNAUTHORIZED","message":"Synthetic public config failure"}}' });
    }
    if (url.pathname.endsWith('/auth/refresh-token') || url.pathname.endsWith('/auth/logout')) {
      authActions.push(url.pathname);
      return send(null, 401);
    }
    if (url.pathname.endsWith('/auth/me')) return send({ user: { _id: 'synthetic-seasonal-user', id: 'synthetic-seasonal-user', email: 'seasonal@example.test', displayName: 'Synthetic traveller', role: 'user', activeMode: 'customer', isActive: true, preferences: { regionCode: 'US' } }, hasVendorAccount: false, regionCode: 'US' });
    if (url.pathname.endsWith('/users/consent')) return send({ hasRecordedDecision: true });
    return send({});
  });
  const response = page.waitForResponse(r => r.url().endsWith('/config/seasonal-theme'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  expect((await response).status()).toBe(401);
  await page.waitForLoadState('networkidle');
  await expect(page.locator('#hero-heading')).toBeVisible();
  await expect(page.locator('#top picture img').first()).toBeVisible();
  expect(publicRequests).toBe(1);
  expect(authActions).toEqual([]);
  const cookies = await context.cookies(origin);
  expect(cookies.find(c => c.name === 'wakeru_access_token')?.value).toBe('synthetic-seasonal-access');
  expect(cookies.find(c => c.name === 'wakeru_refresh_token')?.value).toBe('synthetic-seasonal-refresh');
  expect(new URL(page.url()).pathname).toBe('/');
});
