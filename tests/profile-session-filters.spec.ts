import { expect, test } from '@playwright/test';

for (const width of [1280, 390]) {
  test(`signed-in device search and compact filter remain independent at ${width}px`, async ({ page, context, baseURL }) => {
    if (!baseURL || !['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)) {
      throw new Error('Session filter regression requires isolated loopback');
    }
    const origin = new URL(baseURL).origin;
    const preferences = { theme: width === 390 ? 'dark' : 'light', defaultCurrency: 'INR', language: 'en', timezone: 'UTC' };
    const sessions = [
      { token: 'fixture-desktop', device: 'Windows Chrome', ip: '192.0.2.10', lastActive: '2026-12-29T09:00:00Z', isCurrent: true },
      { token: 'fixture-mobile', device: 'Android Chrome', ip: '192.0.2.11', lastActive: '2026-12-29T08:00:00Z' },
    ];
    const writes: string[] = [];
    await context.addCookies([{ name: 'wakeru_access_token', value: 'qa-session-filter-token', url: origin }]);
    await context.addInitScript(() => {
      localStorage.setItem('wakeru_consent_preferences_v1', JSON.stringify({ hasRecordedDecision: true, source: 'banner', updatedAt: new Date().toISOString(), location: false, camera: false, contacts: false, marketing: false, analytics: false }));
    });
    await context.route('**/*', async route => {
      const target = new URL(route.request().url());
      if (target.origin !== origin) return route.abort();
      if (!target.pathname.startsWith('/api/')) return route.continue();
      const path = target.pathname;
      if (path === '/api/v1/auth/me') return route.fulfill({ json: { success: true, data: { user: { id: 'qa-session-user', _id: 'qa-session-user', role: 'user', roles: ['user'], name: 'QA Session User', email: 'session@example.test', activeMode: 'customer', preferences }, regionCode: 'IN', hasVendorAccount: false, vendor: null } } });
      if (path.includes('/readiness')) return route.fulfill({ json: { ready: true, status: 'ready' } });
      if (path.includes('/seasonal-theme')) return route.fulfill({ json: { success: true, data: { theme: null } } });
      if (path.includes('/users/preferences')) return route.fulfill({ json: { success: true, data: { preferences } } });
      if (path === '/api/v1/auth/sessions' && route.request().method() === 'GET') return route.fulfill({ json: { success: true, data: { sessions } } });
      if (path === '/api/v1/users/consent' && route.request().method() === 'GET') return route.fulfill({ json: { success: true, data: { consent: { essential: true, hasRecordedDecision: true, location: false, camera: false, contacts: false, marketing: false, analytics: false, source: 'settings', updatedAt: '2026-12-28T00:00:00Z' } } } });
      if (route.request().method() !== 'GET') { writes.push(path); return route.fulfill({ status: 403, json: { success: false } }); }
      return route.fulfill({ json: { success: true, data: {} } });
    });
    await page.setViewportSize({ width, height: 880 });
    await page.goto('/profile/sessions');
    const table = page.getByRole('region', { name: 'Signed-in devices table' });
    await expect(table).toBeVisible();
    await expect(table.getByText('Windows', { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(table.getByText('Android', { exact: true }).filter({ visible: true })).toBeVisible();
    const toolbar = table.getByTestId('compact-filter-bar');
    const search = toolbar.getByRole('searchbox', { name: 'Filter OS, browser, or IP' });
    const trigger = toolbar.getByRole('button', { name: /^Filters/ });
    const dialog = page.getByRole('dialog', { name: 'Filters', exact: true });
    await expect(dialog).not.toBeVisible();
    await search.fill('Chrome');
    await trigger.click();
    await dialog.getByRole('tab', { name: 'Mobile', exact: true }).click();
    await expect(dialog.getByText('1 active')).toBeVisible();
    await dialog.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(trigger).toBeFocused();
    await expect(search).toHaveValue('Chrome');
    await expect(table.getByText('Android', { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(table.getByText('Windows', { exact: true })).toHaveCount(0);
    await trigger.click();
    await dialog.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(dialog.getByText('No active filters')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(trigger).toBeFocused();
    await expect(search).toHaveValue('Chrome');
    await expect(table.getByText('Windows', { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(table.getByText('Android', { exact: true }).filter({ visible: true })).toBeVisible();
    await search.fill('192.0.2.11');
    await expect(table.getByText('Windows', { exact: true })).toHaveCount(0);
    await expect(table.getByText('Android', { exact: true }).filter({ visible: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    expect(writes).toEqual([]);
  });
}
