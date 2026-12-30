import { test, expect, type BrowserContext } from '@playwright/test';

async function fixture(context: BrowserContext, origin: string, initialTheme: 'light' | 'dark') {
  const appearance: Record<string, unknown> = {
    themePreset: initialTheme, fontPreset: 'system', backgroundType: 'image',
    backgroundImage: 'cover_94', backgroundBlur: 0, cardStyle: 'glass', cardSurfaceStyle: 'glass',
    backgroundPattern: { enabled: false, style: 'geometric-orbit' }, seasonalThemesEnabled: false,
  };
  const preferences = { theme: initialTheme as string, defaultCurrency: 'INR', language: 'en', timezone: 'UTC', appearance };
  const user = { _id: 'fixture_studio', id: 'fixture_studio', name: 'Studio Fixture', displayName: 'Studio Fixture',
    email: 'fixture@example.test', roles: ['user'], role: 'user', activeMode: 'customer', preferences };
  const consent = { essential: true, hasRecordedDecision: true, source: 'banner', location: false, camera: false,
    contacts: false, marketing: false, analytics: false, updatedAt: new Date().toISOString() };
  const writes: Array<Record<string, unknown>> = [];
  await context.addCookies([{ name: 'wakeru_access_token', value: 'qa_fixture_studio', url: origin }]);
  await context.addInitScript(value => localStorage.setItem('wakeru_consent_preferences_v1', JSON.stringify(value)), consent);
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname;
    if (url.origin !== origin) {
      if (request.resourceType() === 'image') return route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#607e80"/><path d="M0 0 L800 300 L0 600 Z" fill="#cde0da"/></svg>',
      });
      return route.abort();
    }
    if (!path.startsWith('/api/')) return route.continue();
    const ok = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (path.endsWith('/users/preferences') && request.method() === 'PUT') {
      const body = request.postDataJSON();
      writes.push(body);
      Object.assign(appearance, body.appearance ?? {});
      if (body.theme) preferences.theme = body.theme;
      return ok({ user });
    }
    if (request.method() !== 'GET') return route.fulfill({ status: 405, json: { success: false } });
    if (path.includes('/auth/me')) return ok({ user, vendor: null, hasVendorAccount: false, regionCode: 'IN' });
    if (path.includes('/readiness')) return route.fulfill({ json: { ready: true, status: 'ready' } });
    if (path.includes('/seasonal-theme')) return ok({ theme: null });
    if (path.endsWith('/users/consent')) return ok({consent});
    if (path.endsWith('/users/preferences')) return ok({preferences});
    if (path.endsWith('/users/profile')) return ok({ user });
    return ok({});
  });
  return { writes, appearance, preferences };
}

for (const { width, initialTheme } of [{ width: 1920, initialTheme: 'light' }, { width: 390, initialTheme: 'dark' }] as const) {
  test(`Appearance Studio previews, responsive controls and settings receipts at ${width}px`, async ({page,context,baseURL}, testInfo) => {
    test.skip(!baseURL || !['localhost','127.0.0.1'].includes(new URL(baseURL).hostname),'Isolated loopback only');
    const { writes, appearance } = await fixture(context,new URL(baseURL!).origin,initialTheme);
    await page.setViewportSize({width,height:960});
    await page.emulateMedia({reducedMotion:'reduce',colorScheme:initialTheme});
    await page.goto('/appearance', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-theme-tile]')).toHaveCount(16, { timeout: 30_000 });
    await expect(page.locator('html')).toHaveAttribute('data-theme',initialTheme, { timeout: 30_000 });
    await expect(page.locator('[data-studio-preview="preset"]')).toHaveCount(16);
    await expect(page.locator(`[data-theme-tile="${initialTheme}"]`)).toHaveAttribute('aria-pressed','true');
    const colors = await page.locator('[data-studio-preview="preset"]').evaluateAll(previews =>
      previews.map(preview => getComputedStyle(preview).backgroundColor));
    expect(new Set(colors).size).toBeGreaterThan(6);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    const main = page.locator('main').first();
    const content = main.locator('.workspace-page').first();
    await expect(content).toBeVisible();
    const space = await content.evaluate(el => {
      const parent = el.parentElement!;
      const style = getComputedStyle(parent), rect = parent.getBoundingClientRect(), box = el.getBoundingClientRect();
      return [box.left - rect.left - parseFloat(style.paddingLeft), rect.right - box.right - parseFloat(style.paddingRight)];
    });
    expect(Math.abs(space[0])).toBeLessThanOrEqual(1);
    expect(Math.abs(space[1])).toBeLessThanOrEqual(1);
    await page.screenshot({path:testInfo.outputPath('theme-studio.png')});

    for (const preset of ['retreat', 'retreat-dark']) {
      const tile = page.locator(`[data-theme-tile="${preset}"]`);
      await tile.click();
      await expect(tile).toHaveAttribute('aria-pressed','true');
      await expect(page.locator('html')).toHaveAttribute('data-theme',preset);
      await expect.poll(() => appearance.themePreset).toBe(preset);
      expect(await page.locator('html').evaluate(el => getComputedStyle(el).colorScheme)).toBe(preset === 'retreat' ? 'light' : 'dark');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(tile).toHaveAttribute('aria-pressed','true', { timeout: 30_000 });
    }

    const chosen = page.locator('[data-theme-tile="ocean"]');
    await chosen.focus();
    await page.keyboard.press('Enter');
    await expect(chosen).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('html')).toHaveAttribute('data-theme','ocean');
    await expect.poll(() => appearance.themePreset).toBe('ocean');

    const mode = page.getByRole('group',{name:'Color mode'});
    await mode.getByRole('button',{name:'Dark',exact:true}).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
    await expect(mode.getByRole('button',{name:'Dark',exact:true})).toHaveAttribute('aria-pressed','true');
    await expect.poll(() => appearance.themePreset).toBe('dark');

    await page.getByRole('tab',{name:'Cards & Typography'}).click();
    const outline = page.getByRole('button',{name:/^Outlined/});
    await outline.click();
    await expect(outline).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('html')).toHaveAttribute('data-card-style','outlined');
    await page.getByRole('button',{name:/Editorial Serif/}).click();
    await expect(page.locator('html')).toHaveAttribute('data-font-preset','serif');
    await expect.poll(() => appearance.cardSurfaceStyle).toBe('outlined');
    await expect.poll(() => appearance.fontPreset).toBe('serif');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    await page.screenshot({path:testInfo.outputPath('card-font-studio.png')});

    await page.getByRole('tab',{name:'Backdrop & Wallpaper'}).click();
    const gallery = page.getByRole('region',{name:'Wallpaper gallery'});
    await expect(gallery).toBeVisible();
    await gallery.getByRole('button',{name:'Nature',exact:true}).click();
    await gallery.getByRole('button',{name:'Preview Autumn road'}).click();
    await expect(gallery.getByText('Preview only')).toBeVisible();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('backgroundImage'))).toBe('cover_94');
    await gallery.getByRole('button',{name:'Cancel preview'}).click();
    await expect(gallery.getByText('Current wallpaper')).toBeVisible();
    await gallery.getByRole('button',{name:'Preview Autumn road'}).click();
    await gallery.getByRole('button',{name:'Apply wallpaper'}).click();
    await expect.poll(() => appearance.backgroundImage).toBe('cover_95');
    await gallery.getByRole('button',{name:'Wakeru originals',exact:true}).click();
    const branded = gallery.getByRole('button',{name:'Preview Wakeru Mountain Night'});
    await expect(branded.locator('img')).toHaveAttribute('src','/wallpapers/wakeru-mountain-night-thumb.webp');
    await branded.click();
    await expect(gallery.getByText('Preview only')).toBeVisible();
    await expect(gallery.getByRole('img',{name:'Wakeru Mountain Night'}).first()).toHaveAttribute('src','/wallpapers/wakeru-mountain-night.webp');
    await expect.poll(() => appearance.backgroundImage).toBe('cover_95');
    await gallery.getByRole('button',{name:'Cancel preview'}).click();
    await branded.click();
    await gallery.getByRole('button',{name:'Apply wallpaper'}).click();
    await expect.poll(() => appearance.backgroundImage).toBe('wakeru-mountain-night');
    await expect(page.locator('img[src="/wallpapers/wakeru-mountain-night.webp"]').first()).toBeVisible();
    await page.reload({ waitUntil:'domcontentloaded' });
    await page.getByRole('tab',{name:'Backdrop & Wallpaper'}).click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('backgroundImage'))).toBe('wakeru-mountain-night');
    await expect(gallery.getByText('Current wallpaper')).toBeVisible();
    await gallery.getByRole('button',{name:'Use solid canvas'}).click();
    await expect.poll(() => appearance.backgroundType).toBe('color');

    const seasonal=page.getByRole('switch',{name:'Seasonal Event Decorations'});
    await expect(seasonal).toHaveAttribute('aria-checked','false');
    await seasonal.click();
    await expect(seasonal).toHaveAttribute('aria-checked','true');
    await expect.poll(() => appearance.seasonalThemesEnabled).toBe(true);
    await seasonal.click();
    await expect(seasonal).toHaveAttribute('aria-checked','false');
    await expect.poll(() => appearance.seasonalThemesEnabled).toBe(false);

    await page.getByRole('tab',{name:/Custom Themes/}).click();
    await expect(page.getByText('Saved Custom Themes',{exact:true})).toBeVisible();
    await expect(page.getByLabel('Theme Name')).toBeVisible();
    await expect(page.getByRole('button',{name:'Validate Contrast'})).toBeVisible();
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
    await expect(page.locator('html')).toHaveAttribute('data-font-preset','serif');
    await expect(page.locator('html')).toHaveAttribute('data-card-style','outlined');
    expect(writes.length).toBeGreaterThanOrEqual(6);
    await page.getByRole('button',{name:'Reset Defaults'}).click();
    await expect(page.getByText('Reset Appearance?')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-card-style','outlined');
  });
}
