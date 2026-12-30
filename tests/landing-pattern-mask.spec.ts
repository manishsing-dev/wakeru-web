import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

for (const width of [1440, 390]) {
  test(`public landing keeps token-based vector decoration with no repeated SVG DOM at ${width}px`, async ({ page, context, baseURL }) => {
    if (!baseURL || !['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)) {
      throw new Error('Pattern regression requires a loopback test server');
    }
    const origin = new URL(baseURL).origin;
    await context.route('**/*', route => {
      const target = new URL(route.request().url());
      if (target.origin !== origin) return route.abort();
      if (target.pathname.startsWith('/api/')) return route.fulfill({ status: 503, contentType: 'application/json', body: '{"success":false,"message":"Local pattern test only"}' });
      return route.continue();
    });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const landing = page.locator('.landing-page[data-landing-palette="evergreen"]');
    await expect(landing).toBeVisible();
    const masks = landing.locator('.landing-pattern-mask');
    await expect(masks).toHaveCount(94);
    await expect(masks.locator('svg')).toHaveCount(0);
    const stats = await masks.evaluateAll(elements => {
      const kinds: Record<string, number> = {};
      for (const element of elements) {
        const kind = element.getAttribute('data-landing-pattern') || '';
        kinds[kind] = (kinds[kind] || 0) + 1;
        const style = getComputedStyle(element);
        const paint = getComputedStyle(element, "::before");
        if (element.getAttribute('aria-hidden') !== 'true' || element.childElementCount !== 0 || style.pointerEvents !== 'none' || style.backgroundColor !== "rgba(0, 0, 0, 0)" || !paint.maskImage.startsWith('url("data:image/svg+xml')) {
          throw new Error(`Pattern lost its static alpha-mask contract: ${kind}`);
        }
      }
      return kinds;
    });
    expect(stats).toEqual({ waves: 22, sun: 26, dunes: 23, rings: 21, 'section-waves': 2 });
    const how = page.locator('#how');
    await how.scrollIntoViewIfNeeded();
    const visibleMask = how.locator('[data-landing-pattern="sun"]');
    await expect(visibleMask).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect.poll(() => visibleMask.evaluate(element => getComputedStyle(element, '::before').backgroundColor)).toBe('rgb(233, 188, 116)');
    await expect(visibleMask).toHaveCSS('opacity', '0.35');
    const footerFlip = landing.locator('footer [data-landing-pattern="section-waves"][data-pattern-flip="true"]');
    await footerFlip.scrollIntoViewIfNeeded();
    await expect(footerFlip).toHaveCSS('transform', 'matrix(-1, 0, 0, 1, 0, 0)');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(page.locator('#top h1')).toHaveText(/Travel together/);
    const demo = page.getByRole('region', { name: 'Illustrative interactive trip preview' });
    await demo.getByRole('button', { name: 'Plan', exact: true }).click();
    await expect(demo.getByRole('button', { name: 'Plan', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await demo.getByRole('button', { name: 'Balances', exact: true }).click();
    await expect(demo.getByRole('button', { name: 'Balances', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });
}

test('legacy profile decoration stays on the shared SVG implementation', () => {
  const profile = readFileSync('src/app/(traveler)/profile/ProfileClient.tsx', 'utf8');
  const shared = readFileSync('src/landing/lib/ui.tsx', 'utf8');
  expect(profile).toContain("import { CardPattern } from '@/landing/lib/ui'");
  expect(profile).not.toContain('LandingPatterns');
  expect(shared).toContain('export function CardPattern(');
  expect(shared).toContain('<svg');
  expect(shared).not.toContain('landing-pattern-mask');
});
