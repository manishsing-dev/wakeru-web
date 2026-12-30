import { expect, test } from '@playwright/test';

for (const width of [1440, 390]) {
  test(`evergreen public landing retains real product and interactions at ${width}px`, async ({ page, context, baseURL }) => {
    if (!baseURL || !['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)) {
      throw new Error('Landing verification requires an isolated loopback server.');
    }
    const origin = new URL(baseURL).origin;
    await context.route('**/*', route => {
      const target = new URL(route.request().url());
      if (target.origin !== origin) return route.abort();
      if (target.pathname.startsWith('/api/')) return route.fulfill({ status: 503, contentType: 'application/json', body: '{"success":false,"message":"Local preview only"}' });
      return route.continue();
    });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const landing = page.locator('.landing-page[data-landing-palette="evergreen"]');
    await expect(landing).toHaveCSS('background-color', 'rgb(12, 33, 25)');
    await expect(page.locator('#hero-heading')).toHaveCSS('color', 'rgb(245, 240, 222)');
    await expect(page.locator('#top a[href="/dashboard"]').first()).toHaveCSS('background-color', 'rgb(233, 188, 116)');
    await expect(page.locator('.landing-main-nav .text-coral').first()).toHaveCSS('color', 'rgb(233, 188, 116)');
    await expect(page.locator('.landing-main-nav [data-wakeru-brand-mark]')).toHaveAttribute('src', '/brand/wakeru-mark-v1.webp');
    if (width === 1440) {
      const navCta = page.locator('.landing-main-nav a[href="/dashboard"]');
      await expect(navCta).toHaveCSS('background-color', 'rgb(233, 188, 116)');
      await expect(navCta).toHaveCSS('color', 'rgb(20, 43, 32)');
    }
    const image = page.locator('#top picture img').first();
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
    expect(await image.evaluate((element: HTMLImageElement) => element.currentSrc)).toContain('wakeru-product-hero-');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const demo = page.getByRole('region', { name: 'Illustrative interactive trip preview' });
    await expect(demo).toHaveCSS('color-scheme', 'light');
    for (const view of ['Plan', 'Expenses']) {
      const button = demo.getByRole('button', { name: view, exact: true });
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
    }
    await demo.locator('select').selectOption({ index: 1 });
    await demo.getByRole('button', { name: 'Balances', exact: true }).click();
    await expect(demo.getByRole('button', { name: 'Balances', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(demo.getByText('Fictional sample data. No booking or payment is made.')).toBeVisible();
    for (const id of ['how','features','planner','finance','vendor','pricing','faq']) {
      const section = page.locator(`#${id}`);
      await section.scrollIntoViewIfNeeded();
      await expect(section).toHaveCSS('background-color', 'rgb(12, 33, 25)');
    }
    const whatsapp = page.locator('#whatsapp-settle .bg-emerald-50');
    await expect(whatsapp.locator('pre')).toHaveCSS('color', 'rgb(36, 75, 56)');
    await expect(whatsapp.getByText('Preview ✓✓')).toHaveCSS('color', 'rgb(36, 75, 56)');
    const sectionCanvases = await page.locator('main#landing-main > section').evaluateAll(sections => sections
      .filter(section => !['top','get-started'].includes(section.id))
      .map(section => [section.id, getComputedStyle(section).backgroundColor]));
    expect(sectionCanvases.length).toBeGreaterThanOrEqual(30);
    expect(sectionCanvases.every(([,color]) => color === 'rgb(12, 33, 25)')).toBe(true);
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await skip.focus();
    await expect(skip).toHaveCSS('color', 'rgb(20, 43, 32)');
    if (width === 390) {
      await page.getByRole('button', { name: 'Open menu' }).click();
      const menu = page.getByRole('dialog', { name: 'Navigation menu' });
      await expect(menu).toBeVisible();
      await expect(menu.locator('a[href="/dashboard"]')).toHaveCSS('background-color', 'rgb(233, 188, 116)');
      await page.keyboard.press('Escape');
      await expect(menu).not.toBeVisible();
    }
  });
}
