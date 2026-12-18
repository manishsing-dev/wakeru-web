import { test, expect } from '@playwright/test';

test('WAK-38 preserves the traveler credential rejection if the vendor fallback is down', async ({ page }) => {
  let firebaseRejected = false;
  let vendorAttempted = false;
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'identitytoolkit.googleapis.com' && url.pathname.endsWith(':signInWithPassword')) {
      firebaseRejected = true;
      return route.fulfill({ status: 400, json: { error: { message: 'INVALID_LOGIN_CREDENTIALS' } } });
    }
    if (url.hostname !== 'localhost') return route.abort();
    if (url.pathname === '/api/v1/auth/login') {
      vendorAttempted = true;
      return route.fulfill({ status: 503, json: { success: false, message: 'Service unavailable' } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 401, json: { success: false } });
    return route.continue();
  });
  await page.goto('/login');
  await page.locator('#login-email').fill('traveler@example.test');
  await page.locator('#login-password').fill('mock-password');
  await page.locator('#login-password').press('Enter');
  await expect.poll(() => firebaseRejected && vendorAttempted).toBe(true);
  await expect(page.getByText(/email or password.*incorrect/i).first()).toBeVisible();
  await expect(page.getByText(/service unavailable/i)).toHaveCount(0);
});
