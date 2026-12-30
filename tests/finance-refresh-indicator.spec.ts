import { test, expect, type BrowserContext } from '@playwright/test';

async function fixture(context: BrowserContext, dark: boolean, origin: string) {
  const user = { _id: 'fixture-fin-refresh', id: 'fixture-fin-refresh', name: 'Fixture Finance', displayName: 'Fixture Finance',
    email: 'fixture@example.test', role: 'user', activeMode: 'customer',
    preferences: { theme: dark ? 'dark' : 'light', defaultCurrency: 'INR', language: 'en', timezone: 'UTC' } };
  const gates: Array<() => void> = [];
  const writes: string[] = [];
  let reads = 0;
  await context.addCookies([{ name: 'wakeru_access_token', value: 'qa_fixture_fin_refresh', url: origin }]);
  await context.addInitScript(() => localStorage.setItem('wakeru_consent_preferences_v1', JSON.stringify({ hasRecordedDecision: true, source: 'banner', updatedAt: new Date().toISOString(), location: false, camera: false, contacts: false, marketing: false, analytics: false })));
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname;
    if (url.origin !== origin) return route.abort();
    if (!path.startsWith('/api/')) return route.continue();
    if (req.method() !== 'GET') {
      writes.push(req.method() + ' ' + path);
      return route.fulfill({ status: 405, json: { success: false } });
    }
    const ok = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (path.includes('/auth/me')) return ok({ user, vendor: null, hasVendorAccount: false, regionCode: 'IN' });
    if (path.includes('/readiness')) return route.fulfill({ json: { ready: true, status: 'ready' } });
    if (path.includes('/seasonal-theme')) return ok({ theme: null });
    if (path === '/api/v1/finance/dashboard') {
      reads++;
      await new Promise<void>(resolve => gates.push(resolve));
      return ok({ monthlyOverview: { currency: 'INR', totalExpense: 120, totalIncome: 300, budget: 1000 },
        categoryBreakdown: [], recentTransactions: [], stats: { transactionCount: 0 } });
    }
    if (path.includes('/finance/bills') || path.includes('/finance/goals')) return ok([]);
    return ok({});
  });
  return { get reads() { return reads; }, writes, release() { gates.shift()?.(); } };
}

for (const { width, dark, reduce } of [
  { width: 1280, dark: false, reduce: false },
  { width: 390, dark: true, reduce: true },
]) {
  test(`finance refresh is a single centered indicator at ${width}px (reduced=${reduce})`, async ({ context, page, baseURL }) => {
    test.skip(!baseURL || !['127.0.0.1','localhost'].includes(new URL(baseURL).hostname), 'Synthetic loopback only');
    const state = await fixture(context, dark, new URL(baseURL!).origin);
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: reduce ? 'reduce' : 'no-preference' });
    await page.goto('/finance');
    const refresh = page.getByRole('button', { name: 'Refresh finance data' });
    await expect(refresh).toBeVisible();
    await expect.poll(() => state.reads).toBe(1);

    async function checkBusy() {
      await expect(refresh).toHaveAttribute('aria-busy', 'true');
      await expect(refresh).toBeDisabled();
      // The refresh SVG is absent while loading, so only one visible glyph fits.
      await expect(refresh.locator('svg')).toHaveCount(0);
      const spinner = refresh.locator('[aria-hidden="true"]');
      await expect(spinner).toHaveCount(1);
      const dimensions = await refresh.evaluate(button => {
        const b = button.getBoundingClientRect();
        const spinner = button.querySelector('[aria-hidden="true"]')!;
        const s = spinner.getBoundingClientRect();
        return { width: b.width, height: b.height, spinnerWidth: s.width, spinnerHeight: s.height,
          dx: Math.abs((b.x+b.width/2)-(s.x+s.width/2)), dy: Math.abs((b.y+b.height/2)-(s.y+s.height/2)),
          animation: getComputedStyle(spinner).animationName };
      });
      expect(dimensions.width).toBeGreaterThanOrEqual(43.5);
      expect(dimensions.height).toBeCloseTo(dimensions.width, 0);
      expect(dimensions.spinnerWidth).toBeGreaterThanOrEqual(15.5);
      expect(dimensions.spinnerHeight).toBeCloseTo(dimensions.spinnerWidth, 0);
      expect(dimensions.dx).toBeLessThanOrEqual(1);
      expect(dimensions.dy).toBeLessThanOrEqual(1);
      if (reduce) expect(dimensions.animation).toBe('none');
      else expect(dimensions.animation).not.toBe('none');
      return { width: dimensions.width, height: dimensions.height };
    }

    const busySize = await checkBusy();
    state.release();
    await expect(refresh).toBeEnabled();
    await expect(refresh).not.toHaveAttribute('aria-busy', 'true');
    await expect(refresh.locator('svg')).toHaveCount(1);
    const idleSize = await refresh.boundingBox();
    expect(idleSize!.width).toBeCloseTo(busySize.width, 0);
    expect(idleSize!.height).toBeCloseTo(busySize.height, 0);

    await refresh.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => state.reads).toBe(2);
    await checkBusy();
    // aria-busy and native disabled both prevent an additional refresh.
    await refresh.evaluate((button: HTMLButtonElement) => button.click());
    expect(state.reads).toBe(2);
    state.release();
    await expect(refresh).toBeEnabled();
    await expect(refresh.locator('svg')).toHaveCount(1);
    expect(state.reads).toBe(2);
    expect(state.writes).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });
}
