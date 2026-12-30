import { test, expect, type BrowserContext } from '@playwright/test';

const TRIP = 'fixture_select_trip';
const OWNER = 'fixture_select_owner';
const FRIEND = 'fixture_select_traveler';

async function fixture(context: BrowserContext, origin: string, theme: 'light' | 'dark') {
  const user = { _id: OWNER, id: OWNER, name: 'Fixture Owner', displayName: 'Fixture Owner',
    email: 'fixture@example.test', role: 'user', activeMode: 'customer',
    preferences: { theme, appearance: { themePreset: theme, cardSurfaceStyle: theme === 'dark' ? 'glass' : 'solid', backgroundType: theme === 'dark' ? 'image' : 'color', backgroundImage: 'cover_1' }, defaultCurrency: 'INR', language: 'en', timezone: 'UTC' } };
  const trip = { _id: TRIP, tripId: TRIP, title: 'Fixture select trip', baseCurrency: 'INR',
    totalSpentBase: 0, startDate: '2026-12-14T00:00:00.000Z', endDate: '2026-12-19T00:00:00.000Z',
    members: [
      { userId: OWNER, displayName: 'Fixture Owner', role: 'owner', isActive: true },
      { userId: FRIEND, displayName: 'Fixture Traveler', role: 'member', isActive: true },
    ], stops: [] };
  const plan = { _id: 'fixture_plan', tripId: TRIP, itinerary: [], checklist: [] as Array<Record<string, unknown>>, packingList: [], documents: [],
    importantContacts: [], flightDetails: [], accommodationDetails: [], transportDetails: [], planningProgress: { overall: 0 } };
  const writes: Array<{ method: string; path: string; payload: unknown }> = [];
  await context.addCookies([{ name: 'wakeru_access_token', value: 'qa_fixture_select', url: origin }]);
  await context.addInitScript(mode => {
    localStorage.setItem('themeMode', mode);
    localStorage.setItem('themePreset', mode);
    localStorage.setItem('wakeru_consent_preferences_v1', JSON.stringify({
    hasRecordedDecision: true, source: 'banner', updatedAt: new Date().toISOString(),
    location: false, camera: false, contacts: false, marketing: false, analytics: false,
    }));
  }, theme);
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname;
    if (url.origin !== origin) return route.abort();
    if (!path.startsWith('/api/')) return route.continue();
    const ok = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (req.method() !== 'GET') {
      writes.push({ method: req.method(), path, payload: req.postDataJSON() });
      if (req.method() === 'POST' && path.endsWith('/plan/checklist')) {
        plan.checklist.push({ _id: 'fixture_checklist_item', checked: false, ...req.postDataJSON() });
        return ok({ plan });
      }
      return route.fulfill({ status: 405, json: { success: false } });
    }
    if (path.includes('/users/consent')) return ok({ consent: { essential: true, location: false, camera: false, contacts: false, marketing: false, analytics: false, hasRecordedDecision: true, source: 'banner', updatedAt: '2026-12-20T00:00:00.000Z' } });
    if (path.includes('/users/preferences')) return ok({ preferences: user.preferences });
    if (path.includes('/auth/me')) return ok({ user, vendor: null, hasVendorAccount: false, regionCode: 'IN' });
    if (path.includes('/readiness')) return route.fulfill({ json: { ready: true, status: 'ready' } });
    if (path.includes('/seasonal-theme')) return ok({ theme: null });
    if (path.endsWith('/plan/checklist/urgent')) return ok([]);
    if (path.includes(`/trips/${TRIP}/plan`)) return ok({ plan });
    if (path.includes(`/trips/${TRIP}`)) return ok({ trip });
    if (path.includes('/expenses/')) return ok({ items: [], expenses: [], pagination: { total: 0, limit: 30, page: 1, totalPages: 1 } });
    return ok({});
  });
  return writes;
}

for (const { width, theme } of [{ width: 1280, theme: 'light' }, { width: 390, theme: 'dark' }] as const) {
  test(`checklist picker respects theme and native choice at ${width}px`, async ({ context, page, baseURL }) => {
    test.skip(!baseURL || !['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname), 'Synthetic loopback only');
    const writes = await fixture(context, new URL(baseURL!).origin, theme);
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/trips/${TRIP}`);
    await page.getByRole('tab', { name: 'Planner' }).click();
    await page.getByText('Optional details (assignee, due date, priority, phase)').click();
    const assigned = page.getByRole('combobox', { name: 'Assigned to', exact: true });
    const priority = page.getByRole('combobox', { name: 'Priority', exact: true });
    const phase = page.getByRole('combobox', { name: 'Phase', exact: true });
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    if (theme === 'dark') await expect(page.locator('html')).toHaveAttribute('data-card-style', 'glass');
    await expect(assigned).toHaveValue('');
    await expect(priority).toHaveValue('medium');
    await expect(phase).toHaveValue('before-trip');
    await expect(assigned).toHaveClass(/wakeru-select/);
    const style = await assigned.evaluate((element: HTMLSelectElement) => {
      const computed = getComputedStyle(element);
      const surface = document.createElement('span');
      surface.style.backgroundColor = 'var(--token-component-colors-input-background)';
      surface.style.color = 'var(--token-semantic-colors-text-primary)';
      element.parentElement!.append(surface);
      const tokenStyle = getComputedStyle(surface);
      const expectedBackground = tokenStyle.backgroundColor;
      const expectedText = tokenStyle.color;
      surface.style.backgroundColor = 'var(--token-semantic-colors-surface-raised)';
      const expectedPickerBackground = getComputedStyle(surface).backgroundColor;
      surface.remove();
      const support = CSS.supports('appearance', 'base-select') && CSS.supports('selector(::picker(select))');
      const picker = support ? getComputedStyle(element, '::picker(select)') : null;
      return {
        supported: support, appearance: computed.appearance, background: computed.backgroundColor,
        expectedBackground, expectedText, expectedPickerBackground, color: computed.color, height: element.getBoundingClientRect().height,
        pickerBackground: picker?.backgroundColor, pickerRadius: picker?.borderRadius,
        pickerShadow: picker?.boxShadow, pickerColor: picker?.color,
      };
    });
    expect(style.height).toBeGreaterThanOrEqual(43.5);
    expect(style.background).toBe(style.expectedBackground);
    if (style.supported) {
      expect(style.appearance).toBe('base-select');
      expect(style.pickerRadius).not.toBe('0px');
      expect(style.pickerShadow).not.toBe('none');
      expect(style.pickerColor).toBe(style.expectedText);
      expect(style.pickerBackground).toBe(style.expectedPickerBackground);
      await assigned.click();
      await expect.poll(() => assigned.evaluate(element => element.matches(':open'))).toBe(true);
      await page.screenshot({ path: test.info().outputPath('themed-picker.png') });
      // Actual pointer selection, not selectOption's synthetic event.
      await assigned.locator('option').filter({ hasText: 'Fixture Traveler' }).click();
      await expect(assigned).toHaveValue(FRIEND);
      await expect.poll(() => assigned.evaluate(element => element.matches(':open'))).toBe(false);
      await priority.focus();
      await page.keyboard.press('Space');
      await expect.poll(() => priority.evaluate(element => element.matches(':open'))).toBe(true);
      await page.keyboard.press('Escape');
      await expect(priority).toHaveValue('medium');
      await expect.poll(() => priority.evaluate(element => element.matches(':open'))).toBe(false);
      await expect(priority).toBeFocused();
    } else {
      await assigned.selectOption(FRIEND);
    }
    // Native selection and form event continue to work on all browsers.
    await priority.selectOption('high');
    await phase.selectOption('during-trip');
    await page.getByPlaceholder('Add checklist item...').fill('Test select');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect.poll(() => writes.filter(write => write.path.endsWith('/plan/checklist')).length).toBe(1);
    expect(writes.find(write => write.path.endsWith('/plan/checklist'))?.payload).toMatchObject({
      item: 'Test select', assignedTo: FRIEND, priority: 'high', category: 'during-trip',
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.getByRole('button', { name: 'Edit Test select', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit checklist item' });
    await expect(dialog).toBeVisible();
    const editor = dialog.getByRole('combobox', { name: 'Assigned to' });
    await expect(editor).toHaveValue(FRIEND);
    if (style.supported) {
      await editor.click();
      await expect.poll(() => editor.evaluate(element => element.matches(':open'))).toBe(true);
      await page.keyboard.press('Escape');
      await expect.poll(() => editor.evaluate(element => element.matches(':open'))).toBe(false);
      await expect(dialog).toBeVisible();
    }
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(dialog).not.toBeVisible();
    expect(writes.filter(write => write.path.endsWith('/plan/checklist'))).toHaveLength(1);
  });
}
