import { expect, test } from '@playwright/test';

test('public route map pins expose their visible number and name, and support keyboard selection', async ({ page, context, baseURL }) => {
  if (!baseURL || !['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)) throw new Error('Loopback-only map test');
  const origin = new URL(baseURL).origin;
  await context.route('**/*', route => {
    const target = new URL(route.request().url());
    if (target.origin !== origin) return route.abort();
    if (target.pathname.startsWith('/api/')) return route.fulfill({ status: 503, contentType: 'application/json', body: '{"success":false,"message":"Local map test"}' });
    return route.continue();
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const problem = page.locator('#problem');
  for (const label of ['Arjun??', 'who took it?', 'screenshot lost']) {
    const value = problem.getByText(label, { exact: true });
    await expect(value).toHaveCSS('opacity', '1');
    await expect(value).toHaveCSS('color', 'rgb(233, 188, 116)');
  }
  const explore = page.locator('#explore');
  const map = explore.getByRole('group', { name: 'Stylized map of the Goa trip route' });
  await map.scrollIntoViewIfNeeded();
  const panjim = map.getByRole('button', { name: 'Select stop 2 Panjim', exact: true });
  const airport = map.getByRole('button', { name: 'Select stop 1 Goa Airport', exact: true });
  await expect(map.getByRole('button')).toHaveCount(5);
  await expect(panjim).toHaveAttribute('tabindex', '0');
  await expect(panjim).toHaveAttribute('aria-pressed', 'false');
  await panjim.focus();
  await expect(panjim).toBeFocused();
  await panjim.press('Enter');
  await expect(panjim).toHaveAttribute('aria-pressed', 'true');
  await expect(explore.getByRole('button', { name: /2\s*Panjim\s*Aug/ })).toHaveAttribute('aria-pressed', 'true');
  await airport.focus();
  await airport.press('Space');
  await expect(airport).toHaveAttribute('aria-pressed', 'true');
  await expect(panjim).toHaveAttribute('aria-pressed', 'false');
  await expect(explore.getByRole('button', { name: /1\s*Goa Airport\s*Aug/ })).toHaveAttribute('aria-pressed', 'true');
});
