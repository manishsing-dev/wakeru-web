import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const sections = [
  { id: 'how', heading: 'Four steps between you', body: 'Create your trip' },
  { id: 'security', heading: 'Your trips are yours.', body: 'Secure authentication' },
  { id: 'compare', heading: 'Not just an', body: 'The whole journey' },
];

async function isolateLanding(context: BrowserContext, page: Page) {
  const baseURL = test.info().project.use.baseURL;
  if (!baseURL || !['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)) {
    throw new Error('Landing regression requires an isolated loopback server');
  }
  const origin = new URL(baseURL).origin;
  await context.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue()
    : route.abort());
  await page.route('**/api/**', route => route.fulfill({
    contentType: 'application/json', status: 200,
    body: JSON.stringify({ success: true, data: { theme: null } }),
  }));
  await context.addInitScript(() => localStorage.setItem('wakeru_consent_preferences_v1', JSON.stringify({
    hasRecordedDecision: true, source: 'banner', updatedAt: new Date().toISOString(),
    location: false, camera: false, contacts: false, marketing: false, analytics: false,
  })));
}

test('landing sections retain their reveal content and phone tabs work on desktop', async ({ page, context }) => {
  await isolateLanding(context, page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  for (const { id, heading, body } of sections) {
    const section = page.locator(`#${id}`);
    const title = section.getByRole('heading', { name: new RegExp(heading.replace('.', '\\.')) }).first();
    await title.scrollIntoViewIfNeeded();
    await expect(title).toBeVisible();
    await expect(section.locator('.mask-on .mask-line').first()).toBeVisible();
    const item = section.getByText(body, { exact: true }).first();
    await item.scrollIntoViewIfNeeded();
    await expect(item).toBeVisible();
    await expect(item.locator('xpath=ancestor::div[contains(@class,"landing-reveal")][1]')).toHaveCSS('opacity', '1');
  }
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await skip.focus();
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#landing-main$/);
  const phone = page.locator('#mobile');
  await phone.getByRole('tab', { name: 'Alerts' }).focus();
  await page.keyboard.press('Enter');
  await expect(phone.getByRole('tab', { name: 'Alerts' })).toHaveAttribute('aria-selected', 'true');
  await expect(phone.getByText('Pack beach towels', { exact: true })).toBeVisible();
  await phone.getByRole('tab', { name: 'Dashboard' }).click();
  await expect(phone.getByText('Bali Escape 🌴', { exact: true })).toBeVisible();
});

test('mobile with reduced motion keeps static sections visible and interactive tabs intact', async ({ page, context }) => {
  await isolateLanding(context, page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#how');
  for (const { id, body } of sections) {
    const section = page.locator(`#${id}`);
    const text = section.getByText(body, { exact: true }).first();
    await text.scrollIntoViewIfNeeded();
    await expect(text).toBeVisible();
    await expect(section.locator('.landing-reveal').first()).toHaveCSS('opacity', '1');
    await expect(section.locator('.mask-line > span').first()).toHaveCSS('transform', 'none');
  }
  const mobile = page.locator('#mobile');
  await mobile.getByRole('tab', { name: 'Expense' }).click();
  await expect(mobile.getByRole('tab', { name: 'Expense' })).toHaveAttribute('aria-selected', 'true');
  await expect(mobile.getByText('Split 4 ways →', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('no-script visitor can read the server-rendered marketing headings and cards', async ({ browser }) => {
  const baseURL = test.info().project.use.baseURL;
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false, viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference' });
  try {
    const page = await context.newPage();
    await isolateLanding(context, page);
    // The assertions need the parsed HTML and applied CSS, not every deferred image.
    await page.goto('/#how', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#top h1')).toBeVisible();
    await expect(page.getByRole('status', { name: 'Loading Wakeru...' })).not.toBeVisible();
    for (const { id, heading, body } of sections) {
      const section = page.locator(`#${id}`);
      const title = section.getByRole('heading', { name: new RegExp(heading.replace('.', '\\.')) }).first();
      await title.scrollIntoViewIfNeeded();
      await expect(title).toBeVisible();
      await expect(section.locator('.mask-line > span').first()).toHaveCSS('transform', 'none');
      const item = section.getByText(body, { exact: true }).first();
      await item.scrollIntoViewIfNeeded();
      await expect(item).toBeVisible();
      await expect(item.locator('xpath=ancestor::div[contains(@class,"landing-reveal")][1]')).toHaveCSS('opacity', '1');
    }
  } finally {
    await context.close();
  }
});

test('public auth and nested action routes still resolve their own pages', async ({ page, context }) => {
  await isolateLanding(context, page);
  // Signed-out synthetic response: never enter credentials or submit a request.
  await page.route('**/api/v1/auth/**', route => route.fulfill({
    status: 401,
    json: { success: false, error: { code: 'UNAUTHORIZED', message: 'Not authenticated' } },
  }));
  await page.goto('/login?force=1');
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect(page.getByLabel('Email Address')).toBeVisible();
  await page.goto('/verify-email?email=qa%40example.test');
  await expect(page.getByText('Verify Your Email', { exact: true })).toBeVisible();
  await expect(page.getByText('qa@example.test', { exact: true })).toBeVisible();
  await page.goto('/auth/action');
  await expect(page.getByText('Invalid Security Link', { exact: true })).toBeVisible();
});

test('hero and marketing sections share the warm theme on desktop and mobile', async ({ page, context }) => {
  await isolateLanding(context, page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [1920, 390]) {
    await page.setViewportSize({ width, height: 940 });
    await page.goto('/#how');
    const hero = page.locator('#top');
    const how = page.locator('#how');
    await expect(hero).toHaveCSS('background-color', 'rgb(251, 250, 246)');
    await expect(how).toHaveCSS('background-color', 'rgb(251, 250, 246)');
    await expect(hero.locator('h1')).toHaveCSS('color', 'rgb(16, 41, 37)');
    await expect(how.locator('h2')).toHaveCSS('color', 'rgb(16, 41, 37)');
    await expect(how.locator('ol > li')).toHaveCount(4);
    expect(await how.evaluate(el => getComputedStyle(el).backgroundImage)).not.toContain('186, 230, 253');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
  // The caller-selected accent remains independent from the neutral marketing palette.
  await page.evaluate(() => localStorage.setItem('landingAccent', 'blue'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-landing-accent', 'blue');
  const chosen = await page.locator('#how').evaluate(el => getComputedStyle(el).getPropertyValue('--landing-primary').trim());
  expect(chosen).toBe('#2563eb');
  await expect(page.locator('#how h2')).toHaveCSS('color', 'rgb(16, 41, 37)');
});

test('marketing theme tokens do not leak into authentication', async ({ page, context }) => {
  await isolateLanding(context, page);
  await page.route('**/api/v1/auth/**', route => route.fulfill({
    status: 401,
    json: { success: false, error: { code: 'UNAUTHORIZED', message: 'Not authenticated' } },
  }));
  await page.goto('/login?force=1');
  const auth = page.locator('.landing-auth-shell');
  await expect(auth).toBeVisible();
  const palette = await auth.evaluate(el => ({
    ink: getComputedStyle(el).getPropertyValue('--color-ink').trim(),
    canvas: getComputedStyle(el).getPropertyValue('--landing-canvas').trim(),
  }));
  expect(palette).toEqual({ ink: '#0f172a', canvas: '' });
});

for (const width of [390, 1440]) {
  test(`marketing text is readable while client JavaScript is stalled at ${width}px`, async ({ page, context }) => {
    await isolateLanding(context, page);
    await page.setViewportSize({ width, height: 844 });
    let release!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    let heldScripts = 0;
    await page.route('**/_next/static/**/*.js*', async route => {
      heldScripts++;
      await waiting;
      await route.continue().catch(() => {});
    });
    try {
      await page.goto('/#how', { waitUntil: 'commit' });
      await expect.poll(() => heldScripts).toBeGreaterThan(0);
      const how = page.locator('#how');
      await expect(page.locator('#top h1')).toBeVisible();
      await expect(how.getByRole('heading').first()).toBeVisible();
      await expect(how.getByText('Create your trip', { exact: true })).toBeVisible();
      await expect(how.locator('[data-reveal-animate]')).toHaveCount(0);
      await expect(how.locator('.landing-reveal').first()).toHaveCSS('opacity', '1', { timeout: 3000 });
      await expect(how.locator('.mask-line > span').first()).toHaveCSS('transform', 'none', { timeout: 3000 });
      // Anchor navigation and the real copy remain available before hydration.
      const heading = how.getByRole('heading', {name:/Four steps between you/}).first();
      await how.locator('.mask-line').first().scrollIntoViewIfNeeded();
      expect(await heading.evaluate(el => {
        const line = el.querySelector('.mask-line > span');
        return line && getComputedStyle(line).transform === 'none';
      })).toBe(true);
    } finally {
      release();
    }
  });
}
