import { test, expect } from '@playwright/test';

for (const width of [390, 1280]) {
  test(`public brand uses the founder artwork and versioned install icons at ${width}px`, async ({ page, context, baseURL }) => {
    test.skip(!baseURL || !['localhost','127.0.0.1'].includes(new URL(baseURL).hostname), 'Loopback fixture only');
    const origin = new URL(baseURL!).origin;
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await page.setViewportSize({width,height:900});
    await page.goto('/');
    const mark=page.locator('nav img[data-wakeru-brand-mark]').first();
    await expect(mark).toBeVisible();
    await expect(mark).toHaveAttribute('src','/brand/wakeru-mark-v1.webp');
    await expect.poll(() => mark.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth === 128)).toBe(true);
    const manifest = await page.request.get(origin+'/manifest.webmanifest');
    expect(manifest.ok()).toBe(true);
    const body = await manifest.json();
    expect(body.icons.map((item: { src: string }) => item.src)).toEqual([
      '/brand/wakeru-icon-v1-192.png','/brand/wakeru-icon-v1-512.png','/brand/wakeru-maskable-v1-512.png'
    ]);
    expect(body.icons[2].purpose).toBe('maskable');
    for (const item of body.icons) {
      const response = await page.request.get(origin+item.src);
      expect(response.ok()).toBe(true);
      expect(response.headers()['content-type']).toContain('image/png');
    }
    await page.goto('/login');
    const logo=page.locator('img[data-wakeru-brand-mark]:visible').first();
    await expect(logo).toBeVisible();
    await expect(logo).toHaveAttribute('src','/brand/wakeru-mark-v1.webp');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1)).toBe(true);
  });
}
