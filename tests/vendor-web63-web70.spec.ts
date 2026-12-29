import { test, expect, type Page, type Route } from '@playwright/test';
import { workspaceChecklist } from './fixtures/vendorWorkspace';
import { readFile } from 'node:fs/promises';

const base = '/vendor/businesses/biz_qa';
const ok = (route: Route, data: unknown) => route.fulfill({ json: { success: true, data } });
const fail = (route: Route) => route.fulfill({ status: 503, json: { success: false, message: 'Unavailable' } });

test.beforeEach(async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: 'wakeru_access_token', value: 'qa_vendor_token', url: baseURL! }]);
  await page.addInitScript(() => localStorage.setItem('wakeru_consent_preferences_v1', JSON.stringify({
    hasRecordedDecision: true, source: 'banner', updatedAt: new Date().toISOString(),
    location: false, camera: false, contacts: false, marketing: false, analytics: false,
  })));
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/me')) return ok(route, { user: {
      id: 'usr_vendor_qa', _id: 'usr_vendor_qa', role: 'vendor', roles: ['vendor'], name: 'QA', email: 'vendor@wakeru.test',
    } });
    if (path.endsWith('/users/consent')) {
      expect(route.request().method()).toBe('GET');
      return ok(route, { consent: {
        essential: true, location: false, camera: false, contacts: false,
        marketing: false, analytics: false, hasRecordedDecision: true,
        source: 'settings', updatedAt: '2026-12-28T00:00:00.000Z',
      } });
    }
    if (path.includes('/vendor/session')) return ok(route, {
      hasVendorAccount: true, vendor: { id: 'ven_qa', regionCode:'IN', businessName: 'Villa QA' }, role: 'vendor', authenticated: true,
    });
    if (path.includes('/platform/flags')) return ok(route, { adsEnabled: true, marketplaceEnabled: true });
    if (path.endsWith(base)) return ok(route, { id: 'biz_qa', businessName: 'Villa QA', city: 'Goa', status: 'active' });
    if (path.endsWith('/services')) return ok(route, [{ id: 'svc1', name: 'Tour' }]);
    if (path.endsWith('/setup-checklist')) return ok(route, null);
    if (path.endsWith('/overview')) return ok(route, { id: 'biz_qa', businessName: 'Villa QA', status: 'active', kycState: 'APPROVED_LIVE' });
    return ok(route, []);
  });
});

for (const { currency, initial, edited, createdMinor, editedMinor } of [
  { currency: 'INR', initial: '1250.50', edited: '1375.51', createdMinor: 125050, editedMinor: 137551 },
  { currency: 'USD', initial: '125.25', edited: '126.31', createdMinor: 12525, editedMinor: 12631 },
  { currency: 'VND', initial: '1250', edited: '1375', createdMinor: 1250, editedMinor: 1375 },
]) {
  test(`vendor service pricing round-trips exact ${currency} minor units`, async ({ page }) => {
    let service: Record<string, unknown> | undefined;
    const creates: unknown[] = [];
    const edits: unknown[] = [];
    let rejectSave = currency === 'INR';
    await page.route('**/api/v1/master/geo/countries', route => ok(route, [
      { currency: 'INR' }, { currency: 'USD' }, { currency: 'VND' },
    ]));
    await page.route('**/api/v1/vendor/businesses/biz_qa/services', route => {
      if (route.request().method() !== 'POST') return ok(route, service ? [service] : []);
      if (rejectSave) {
        rejectSave = false;
        return route.fulfill({ status: 400, json: { success: false, message: 'Fixture rejected the save.' } });
      }
      const payload = route.request().postDataJSON();
      creates.push(payload);
      service = { ...payload, id: 'svc_price', businessId:'biz_qa' };
      return ok(route, service);
    });
    await page.route('**/api/v1/services/businesses/biz_qa/manage', route => ok(route, service ? [service] : []));
    await page.route('**/api/v1/vendor/services/svc_price', route => {
      const payload = route.request().postDataJSON();
      edits.push(payload);
      service = { ...service, ...payload, status: 'draft' };
      return ok(route, service);
    });
    await page.goto(base + '/services?create=1');
    await page.getByLabel('Selling currency').selectOption(currency);
    await page.getByLabel('Service Name').fill('Fixture service');
    await page.locator('#create-price-unit').selectOption({ index: 1 });
    const price = page.getByRole('spinbutton', { name: `Price (${currency})` });
    await price.fill(currency === 'VND' ? initial + '.1' : initial + '1');
    await page.getByRole('button', { name: 'Save Draft', exact: true }).click();
    await expect(page.getByText(currency === 'VND' ? /a whole amount/ : /up to 2 decimal places/).last()).toBeVisible();
    expect(creates).toHaveLength(0);
    await price.fill(initial);
    if (currency === 'INR') {
      const failed = page.waitForResponse(response => response.url().includes('/api/v1/vendor/businesses/biz_qa/services') &&
        response.request().method() === 'POST' && response.status() === 400);
      await page.getByRole('button', { name: 'Save Draft', exact: true }).click();
      await failed;
      await expect(page.getByRole('row', { name: /Fixture service/ })).toHaveCount(0);
    }
    await page.getByRole('button', { name: 'Save Draft', exact: true }).click();
    await expect.poll(() => creates).toEqual([
      expect.objectContaining({ currency, basePriceMinor: createdMinor, status: 'draft' }),
    ]);
    await expect(page.getByRole('row', { name: /Fixture service/ })).toHaveCount(1);
    await page.goto(base + '/services');
    await page.getByRole('row', { name: /Fixture service/ }).click();
    await page.getByRole('button', { name: 'Edit Service', exact: true }).click();
    await expect(price).toHaveValue(String(Number(initial)));
    await price.fill(edited);
    await page.getByRole('button', { name: 'Save Service', exact: true }).click();
    await expect.poll(() => edits).toEqual([expect.objectContaining({ basePriceMinor: editedMinor })]);
    expect(edits[0]).not.toHaveProperty('currency');
    await page.goto(base + '/preview');
    await page.reload();
    const displayed = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency', currency,
    }).format(Number(edited));
    await expect(page.getByText(displayed, { exact: false })).toBeVisible();
  });
}

test('vendor booking filters preserve server totals and separate terminal statuses', async ({ page }) => {
  await page.route('**/api/v1/vendor/businesses/biz_qa/booking-requests**', route => {
    const query = new URL(route.request().url()).searchParams;
    const status = query.get('status');
    const current = Number(query.get('page'));
    const row = (state: string, index: number) => ({
      id: state + index, status: state, bookingReference: state + '-' + index,
      createdAt: '2026-12-21T08:00:00Z', currency: 'INR',
    });
    const data = status === 'CANCELLED'
      ? Array.from({ length: current === 1 ? 20 : 1 }, (_, i) => row(status, i + (current - 1) * 20))
      : status ? [row(status, 0)] : ['DECLINED', 'CANCELLED', 'EXPIRED'].map(state => row(state, 0));
    return route.fulfill({ json: {
      success: true, data, pagination: status === 'CANCELLED'
        ? { page: current, limit: 20, total: 21, totalPages: 2 } : { page: current, limit: 20, total: data.length, totalPages: 1 },
    } });
  });
  await page.goto(base + '/bookings');
  for (const status of ['declined', 'expired', 'cancelled']) {
    await page.getByRole('button', { name: new RegExp('^' + status, 'i') }).click();
    await expect(page.getByRole('row', { name: new RegExp(status + '-0', 'i') })).toBeVisible();
    await expect(page.getByRole('button', { name: new RegExp('^' + status, 'i'), pressed: true }))
      .toContainText(status === 'cancelled' ? '21' : '1');
  }
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Showing 1 of 21 requests (page 2 of 2)')).toBeVisible();
  await expect(page.getByRole('row', { name: /cancelled-20/i })).toBeVisible();
});

test('availability shows the last included date and prevents an overlapping rate', async ({ page }) => {
  const rules = [{
    id: 'rate-20', serviceId: 'svc1', startDate: '2027-01-20', endDate: '2027-01-21',
    isBlocked: false, priceOverrideMinor: 289000,
  }];
  const writes: unknown[] = [];
  await page.route('**/api/v1/vendor/businesses/biz_qa/availability-overrides', route => {
    if (route.request().method() === 'GET') return ok(route, rules);
    const body = route.request().postDataJSON();
    writes.push(body);
    rules.push({ ...body, id: 'rate-19', endDate: '2027-01-20' });
    return ok(route, rules.at(-1));
  });
  await page.goto(base + '/availability');
  await expect(page.getByText('2027-01-20 → 2027-01-20')).toBeVisible();
  await page.getByLabel(/Block Dates/).uncheck();
  await page.locator('#ov-start').fill('2027-01-19');
  await page.locator('#ov-end').fill('2027-01-20');
  await page.locator('#ov-price').fill('3090');
  await page.getByRole('button', { name: 'Save Availability Rule' }).click();
  await expect(page.getByText(/Rate conflict on 2027-01-20/)).toBeVisible();
  expect(writes).toHaveLength(0);
  await page.locator('#ov-end').fill('2027-01-19');
  await page.getByRole('button', { name: 'Save Availability Rule' }).click();
  await expect.poll(() => writes).toEqual([expect.objectContaining({
    endDate: '2027-01-19', inclusiveEnd: true, priceOverrideMinor: 309000,
  })]);
  await page.reload();
  await expect(page.getByText('2027-01-19 → 2027-01-19')).toBeVisible();
});

test('vendor service drawer manages keyboard focus', async ({ page }) => {
  await page.goto(base + '/services');
  const row = page.getByRole('row', { name: /Tour/ });
  const dialog = page.getByRole('dialog');
  const close = dialog.getByRole('button', { name: 'Close details' });
  await row.press('Enter');
  await expect(close).toBeFocused();
  for (const key of ['Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
    await page.keyboard.press(key);
    await expect.poll(() => dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(row).toBeFocused();
  await row.press('Space');
  await close.click();
  await expect(row).toBeFocused();
});

test('listing fields have names and dirty Cancel preserves input until discard', async ({ page }) => {
  await page.goto(base + '/services');
  await page.goto('/vendor/businesses/create');
  await expect(page.getByLabel('Category', { exact: false })).toBeVisible();
  await expect(page.getByLabel('Description', { exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: /Country(?! dial)/ })).toBeVisible();
  const name = page.getByLabel('Business / Property Name');
  await name.fill('Synthetic draft');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await expect(name).toHaveValue('Synthetic draft');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect(page).toHaveURL(/biz_qa\/services/);
});

for (const views of [0, 20]) {
  test(`analytics rates agree with CSV with ${views} impressions`, async ({ page }) => {
    await page.route('**/api/v1/vendor/businesses/biz_qa/analytics**', route => ok(route, {
      views, impressions: views, bookings: 0, ctr: 0, revenueMinor: 0, totalSpentMinor: 0, currency: 'INR',
    }));
    await page.goto(base + '/analytics');
    await expect(page.getByText(views ? '0.0% conversion' : 'No conversion data')).toBeVisible();
    const [file] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click(),
    ]);
    const csv = await readFile(await file.path(), 'utf8');
    expect(csv).toContain(`"Conversion Rate (%)","${views ? '0.0' : ''}"`);
    expect(csv).toContain(`"CTR (%)","${views ? '0.00' : ''}"`);
  });
}

test('hotel service switches activity fields and persists sellable room inventory', async ({ page }) => {
  let saved: Record<string, unknown> | undefined;
  await page.route(/\/api\/v1\/vendor\/businesses\/biz_qa(?:\?.*)?$/, route => ok(route, {
    id: 'biz_qa', businessName: 'Fixture Hotel', category: 'hotel', status: 'draft',
  }));
  await page.route('**/api/v1/master/blueprints', route => ok(route, [
    {
      id: 'hotel-bp', masterItemSlug: 'hotel', vendorFormSchema: {
        fields: [{ key: 'totalUnits', label: 'Total Rooms / Units', type: 'number', min: 1, max: 500 }],
      },
    },
    {
      id: 'activity-bp', masterItemSlug: 'tour_guide', vendorFormSchema: {
        fields: [{ key: 'durationMins', label: 'Duration Minutes', type: 'number' }],
      },
    },
  ]));
  await page.route('**/api/v1/vendor/businesses/biz_qa/services', route => {
    if (route.request().method() === 'GET') return ok(route, saved ? [saved] : []);
    saved = { id: 'fixture-room', ...route.request().postDataJSON() };
    return ok(route, saved);
  });
  await page.goto(base + '/services?create=1');
  const type = page.locator('#create-service-type');
  const units = page.getByRole('spinbutton', { name: 'Total Rooms / Units' });
  await expect(units).toBeVisible();
  await type.selectOption('activity');
  await expect(page.getByLabel('Duration Minutes')).toBeVisible();
  await expect(units).toHaveCount(0);
  await type.selectOption('room');
  await units.fill('4');
  await page.getByLabel('Service Name').fill('Fixture Twin Room');
  await page.getByRole('spinbutton', { name: 'Price (INR)' }).fill('2400');
  await page.locator('#create-price-unit').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Save Draft', exact: true }).click();
  await expect.poll(() => saved).toMatchObject({ totalInventory: 4, attributes: { totalUnits: 4 } });
  await page.goto(base + '/services');
  await page.getByRole('row', { name: /Fixture Twin Room/ }).click();
  await expect(page.getByText('Sellable inventory', { exact: true }).locator('..')).toContainText('4');
});

test('launch checklist routes map and photo requirements to their own editors', async ({ page }) => {
  let coordinates: { latitude?: number; longitude?: number } = {};
  await page.route(/\/api\/v1\/vendor\/businesses\/biz_qa(?:\?.*)?$/, route => {
    if (route.request().method() === 'PATCH') coordinates = route.request().postDataJSON();
    return ok(route, { id: 'biz_qa', businessName: 'Fixture Hotel', status: 'draft', regionCode: 'IN', ...coordinates });
  });
  await page.route('**/api/v1/vendor/businesses/biz_qa/setup-checklist', route => {
    return ok(route, workspaceChecklist('biz_qa', 'Fixture Hotel', {
      missingProfile: coordinates.latitude ? ['At least 1 venue photo'] : ['Map pin coordinates', 'At least 1 venue photo'],
    }));
  });
  await page.route('**/api/v1/vendor/businesses/biz_qa/media', route => ok(route, []));
  await page.goto(base + '/overview');
  const requirements = page.getByRole('group', { name: 'Business profile requirements' });
  await requirements.getByRole('button', { name: 'Set map pin' }).click();
  await expect(page).toHaveURL(/#map-pin$/);
  await page.getByLabel('Latitude').fill('15.4');
  await page.getByLabel('Longitude').fill('73.8');
  await page.getByRole('button', { name: 'Save map pin' }).click();
  await expect(page).toHaveURL(/\/overview$/);
  expect(coordinates).toEqual({ latitude: 15.4, longitude: 73.8 });
  await expect(requirements.getByRole('button', { name: 'Set map pin' })).toHaveCount(0);
  await requirements.getByRole('button', { name: 'Upload venue photo' }).click();
  await expect(page).toHaveURL(/\/media$/);
  await expect(page.getByText('No photos uploaded yet')).toBeVisible();
});

for (const width of [390, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`draft category keyboard validation ${width} ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(mode => {
        localStorage.setItem('themeMode', mode);
        localStorage.setItem('themePreset', mode);
      }, theme);
      await page.goto('/vendor/onboarding?step=4');
      await page.getByLabel('Business / Listing Name').fill('Private fixture');
      await page.getByRole('button', { name: 'Save draft & exit' }).press('Enter');
      const category = page.locator('#onboarding-category');
      await expect(category).toBeFocused();
      await expect(category).toHaveAccessibleDescription('Select a listing category.');
      await expect(category).toHaveValue('');
    });
  }
}

async function mockPackageCatalog(page: Page) {
  await page.route('**/api/v1/services/catalog**', route => {
    const params = new URL(route.request().url()).searchParams;
    const category = params.get('category');
    const type = params.get('serviceType');
    const photo = category === 'photographer';
    const facility = photo
      ? { slug: 'edited_gallery', label: 'Edited gallery' }
      : { slug: 'inclusive_stay', label: 'All-Inclusive Stays' };
    return ok(route, {
      regionCode: 'IN', version: 'fixture', source: 'database',
      businessCategory: { slug: category, mappingStatus: 'mapped' },
      serviceTypes: [
        { slug: 'package', label: 'Package', isActive: true },
        { slug: 'activity', label: 'Activity', isActive: true },
      ],
      priceUnits: [],
      facilities: type === 'package' && (photo || category === 'hotel')
        ? [{ ...facility, categorySlug: 'amenities', isActive: true }] : [],
    });
  });
}

for (const width of [390, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`photo inclusions ${width} ${theme}`, async ({ page }) => {
      await mockPackageCatalog(page);
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(mode => {
        localStorage.setItem('themeMode', mode);
        localStorage.setItem('themePreset', mode);
      }, theme);
      await page.route(/\/api\/v1\/vendor\/businesses\/biz_qa(?:\?.*)?$/, route => ok(route, {
        id: 'biz_qa', businessName: 'Hotel Studio', category: 'photographer', status: 'draft',
      }));
      await page.route('**/master/business-categories/photographer/config', route => ok(route, {
        category: { slug: 'photographer' },
        masterGroups: [
          { type: 'amenities', items: [{ slug: 'edited_gallery', name: 'Edited gallery' }] },
          { type: 'cuisines', items: [{ name: 'Daily Meals' }] },
        ],
      }));
      await page.goto(base + '/services?create=1');
      const type = page.locator('#create-service-type');
      await expect(type).toHaveValue('package');
      const gallery = page.getByRole('button', { name: /Edited gallery/ });
      await gallery.press('Space', { timeout: 20000 });
      await expect(gallery).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByText(/All-Inclusive Stays|Daily Meals/)).toHaveCount(0);
      const custom = page.getByLabel('Custom amenity');
      await custom.fill('Signed prints');
      await custom.press('Enter');
      await type.selectOption('activity');
      const prints = page.getByRole('button', { name: /Signed prints/ });
      await expect(prints).toHaveAttribute('aria-pressed', 'true');
      await prints.press('Enter');
      await expect(prints).toHaveCount(0);
    });
  }
}

test('lodging package retains stay suggestions', async ({ page }) => {
  await mockPackageCatalog(page);
  await page.route(/\/api\/v1\/vendor\/businesses\/biz_qa(?:\?.*)?$/, route => ok(route, {
    id: 'biz_qa', businessName: 'Fixture', category: 'hotel', status: 'draft',
  }));
  await page.goto(base + '/services?create=1');
  await page.locator('#create-service-type').selectOption('package');
  await expect(page.getByRole('button', { name: /All-Inclusive Stays/ })).toBeVisible();
});


for (const width of [390, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`offer bounds ${width} ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(mode => {
        localStorage.setItem('themeMode', mode);
        localStorage.setItem('themePreset', mode);
      }, theme);
      await page.route(/\/api\/v1\/vendor\/businesses\/biz_qa(?:\?.*)?$/, route => ok(route, {
        id: 'biz_qa', businessName: 'Fixture', category: 'hotel', status: 'draft',
      }));
      await page.goto(base + '/offers');
      await page.getByRole('button', { name: /Add Special Offer/ }).press('Enter');
      const input = page.getByRole('spinbutton', { name: /Value/ });
      const submit = page.getByRole('button', { name: 'Publish Offer' });
      await expect(input).toHaveAccessibleDescription('0.01% to 100%');
      for (const value of ['150', '-10', '0.001', '100.01']) {
        await input.fill(value);
        await input.press('Tab');
        await expect(input).toHaveAttribute('aria-invalid', 'true');
        await expect(input).toHaveAccessibleDescription(/0.01%.*100%/);
        await expect(submit).toBeDisabled();
      }
      for (const value of ['0.01', '100']) {
        await input.fill(value);
        await expect(submit).toBeEnabled();
      }
      await page.getByLabel('Discount Type').selectOption('FIXED_AMOUNT');
      await input.fill('150.99');
      await expect(submit).toBeEnabled();
      await input.fill('1.001');
      await expect(submit).toBeDisabled();
      await page.getByRole('button', { name: 'Cancel', exact: true }).press('Enter');
      await expect(submit).toHaveCount(0);
    });
  }
}

test('offer bounds apply when editing an existing discount', async ({ page }) => {
  const offer = { id: 'offer_qa', businessId: 'biz_qa', title: 'Synthetic offer', status: 'inactive', discountType: 'PERCENTAGE', discountValue: 10 };
  await page.route('**/api/v1/vendor/businesses/biz_qa/offers**', route => ok(route, [offer]));
  await page.route('**/api/v1/vendor/offers/offer_qa', route => ok(route, offer));
  await page.goto(base + '/offers');
  await page.getByRole('row', { name: /Synthetic offer/ }).press('Enter');
  await page.getByRole('button', { name: 'Edit Offer' }).click();
  const input = page.getByRole('spinbutton', { name: /Discount Value/ });
  await input.fill('150');
  await expect(input).toHaveAccessibleDescription(/100%/);
  const save = page.getByRole('button', { name: 'Save Offer' });
  await expect(save).toBeDisabled();
  await input.fill('99.99');
  await expect(save).toBeEnabled();
});


test('private draft preview explains unavailable booking', async ({ page }) => {
  await page.route(/\/api\/v1\/vendor\/businesses\/biz_qa(?:\?.*)?$/, route => ok(route, {
    id: 'biz_qa', businessName: 'QA Studio', category: 'photographer', status: 'draft', city: 'Goa',
  }));
  await page.route('**/api/v1/services/businesses/biz_qa/manage', route => ok(route, [
    { id: 'photo', businessId:'biz_qa', name: 'Private session', status: 'draft', serviceType: 'package', basePriceMinor: 1234, currency: 'INR' },
  ]));
  await page.goto(base + '/preview');
  await expect(page.getByText('Draft · Not visible to travelers')).toBeVisible();
  await expect(page.getByText('Preview only · Booking unavailable')).toBeVisible();
});

test('guided draft requires Business Phone and focuses the inline error', async ({ page }) => {
  await page.route('**/api/v1/master/bootstrap**', route => ok(route, {
    regionCode: 'IN', categories: [], amenities: [], destinations: [], blueprints: [], priceUnits: [],
    businessCategories: [{ slug: 'photographer', name: 'Event photography', isActive: true }],
  }));
  let writes = 0;
  await page.route(/\/api\/v1\/vendor\/businesses(?:\?.*)?$/, route => {
    if (route.request().method() === 'POST') {
      writes++;
      expect(route.request().postDataJSON()).toMatchObject({ category: 'photographer', address: '' });
      if (writes === 1) return route.fulfill({ status: 400, json: { success: false, message: 'Draft rejected' } });
      return ok(route, { id: 'draft_qa', vendorId:'ven_qa',regionCode:'IN',businessName:'Fixture first listing',category:'photographer',status:'draft',verificationStatus:'pending' });
    }
    return route.fulfill({json:{success:true,data:[],pagination:{page:1,limit:20,total:0,totalPages:0}}});
  });
  await page.goto('/vendor/onboarding?step=4');
  await page.getByLabel('Business / Listing Name').fill('Fixture first listing');
  const category = page.locator('#onboarding-category');
  await expect(category).toHaveValue('');
  await page.getByRole('button', { name: 'Save draft & exit' }).click();
  await expect(category).toBeFocused();
  await category.selectOption('photographer', { timeout: 10000 });
  await expect(page.getByLabel('Street Address')).not.toHaveAttribute('required', '');
  const cityInput = page.getByPlaceholder(/^City$/);
  if (await cityInput.isVisible()) {
    await cityInput.fill('Panaji');
  } else {
    await page.getByRole('combobox', { name: 'State / Region' }).selectOption('GA');
    await page.getByRole('combobox', { name: /City/ }).selectOption({ label: 'Panaji' });
  }
  const phone = page.getByRole('textbox', { name: /Business Phone/ });
  await expect(phone).toHaveAttribute('required', '');
  await phone.fill('');
  await page.getByRole('button', { name: 'Create Draft & Continue' }).click();
  await expect(phone).toBeFocused();
  await expect(phone).toHaveAccessibleDescription('Enter a business phone number.');
  await expect(page.getByLabel('Business / Listing Name')).toHaveValue('Fixture first listing');
  expect(writes).toBe(0);
  await phone.fill('9876543210');
  const exit = page.getByRole('button', { name: 'Save draft & exit' });
  await exit.press('Enter');
  await expect.poll(() => writes).toBe(1);
  await expect(exit).toBeEnabled();
  await expect(category).toHaveValue('photographer');
  await exit.click();
  await expect(page).toHaveURL(/\/vendor$/);
  expect(writes).toBe(2);
});

test('guided listing recovery does not create from a failed directory or silently select another draft', async ({ page }) => {
  let unavailable = true;
  let writes = 0;
  const rows = [
    { id: 'hotel_draft', businessName: 'Fixture Hotel', category: 'stay', city: 'Panaji', regionCode: 'IN', status: 'draft' },
    { id: 'photo_draft', businessName: 'Fixture Photographer', category: 'photographer', city: 'Panaji', regionCode: 'IN', status: 'draft' },
  ];
  await page.route(/\/api\/v1\/vendor\/businesses(?:\?.*)?$/, route => {
    if (route.request().method() === 'POST') {
      writes++;
      return route.fulfill({ status: 409, json: { success: false, message: 'Unexpected fixture write' } });
    }
    return unavailable ? fail(route) : route.fulfill({ json: { success: true, data: rows, pagination: { page: 1, limit: 20, total: 2, totalPages: 1 } } });
  });
  await page.route(/\/api\/v1\/vendor\/businesses\/photo_draft(?:\?.*)?$/, route =>
    ok(route, { ...rows[1], verificationStatus: 'pending', kycState: 'DRAFT' }));
  await page.route('**/api/v1/vendor/businesses/photo_draft/setup-checklist', route =>
    ok(route, workspaceChecklist('photo_draft', 'Fixture Photographer', { missingDocs: true, missingServices: true })));
  await page.goto('/vendor/onboarding?step=4');
  await expect(page.getByText('Could not verify saved listings')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create Draft & Continue' })).toHaveCount(0);
  unavailable = false;
  await page.getByRole('button', { name: 'Try Again' }).click();
  const next = page.getByRole('button', { name: 'Resume listing setup' });
  const hotel = page.getByRole('button', { name: /Fixture Hotel/ });
  const photo = page.getByRole('button', { name: /Fixture Photographer/ });
  await expect(hotel).toHaveAttribute('aria-pressed', 'false');
  await expect(photo).toHaveAttribute('aria-pressed', 'false');
  await expect(next).toBeDisabled();
  await photo.click();
  await expect(photo).toHaveAttribute('aria-pressed', 'true');
  await expect(hotel).toHaveAttribute('aria-pressed', 'false');
  await next.click();
  await expect(page).toHaveURL(/\/vendor\/businesses\/photo_draft\/overview$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Fixture Photographer', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Listing setup checklist' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add Service', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'View Public Page' })).toHaveCount(0);
  expect(writes).toBe(0);
});

test('ambiguous guided draft receipt blocks both submit buttons and points to saved listings', async ({ page }) => {
  let writes = 0;
  await page.route('**/api/v1/master/bootstrap**', route => ok(route, {
    regionCode: 'IN', categories: [], amenities: [], destinations: [], blueprints: [], priceUnits: [],
    businessCategories: [{ slug: 'photographer', name: 'Event photography', isActive: true }],
  }));
  await page.route(/\/api\/v1\/vendor\/businesses(?:\?.*)?$/, route => {
    if (route.request().method() === 'POST') { writes++; return fail(route); }
    return route.fulfill({ json: { success: true, data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } } });
  });
  await page.goto('/vendor/onboarding?step=4');
  await page.getByLabel('Business / Listing Name').fill('Fixture uncertain draft');
  await page.locator('#onboarding-category').selectOption('photographer');
  const city = page.getByPlaceholder(/^City$/);
  if (await city.isVisible()) await city.fill('Panaji');
  else {
    await page.getByRole('combobox', { name: 'State / Region' }).selectOption('GA');
    await page.getByRole('combobox', { name: /City/ }).selectOption({ label: 'Panaji' });
  }
  await page.getByRole('textbox', { name: /Business Phone/ }).fill('9000000001');
  await page.getByRole('button', { name: 'Save draft & exit' }).click();
  await expect(page.getByText('The creation response was not confirmed. Check your saved listings first.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save draft & exit' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Create Draft & Continue' })).toBeDisabled();
  expect(writes).toBe(1);
  await expect(page.getByLabel('Business / Listing Name')).toHaveValue('Fixture uncertain draft');
  await page.getByRole('button', { name: 'Check saved listings' }).click();
  await expect(page).toHaveURL(/\/vendor\/businesses$/);
  expect(writes).toBe(1);
});

test('guided draft receipt survives reload; changed payload is blocked and exact key is replayed', async ({page}) => {
  const keys:string[]=[];
  let committed=0;
  await page.route('**/api/v1/vendor/session',route=>ok(route,{
    hasVendorAccount:true,vendor:{id:'ven_qa',regionCode:'IN',businessName:'Fixture Vendor'},role:'vendor',authenticated:true,draftReceiptsVersion:1,
  }));
  await page.route('**/api/v1/master/bootstrap**', route => ok(route, {
    regionCode:'IN',categories:[],amenities:[],destinations:[],blueprints:[],priceUnits:[],
    businessCategories:[{slug:'photographer',name:'Event photography',isActive:true}],
  }));
  await page.route(/\/api\/v1\/vendor\/businesses(?:\?.*)?$/,route=>{
    if(route.request().method()==='POST'){
      const key=route.request().headers()['idempotency-key'];
      keys.push(key);
      expect(key).toMatch(/^[0-9a-f-]{36}$/i);
      if(keys.length===1){committed++;return fail(route);}
      expect(key).toBe(keys[0]);
      expect(route.request().postDataJSON()).toMatchObject({businessName:'Fixture recoverable draft',category:'photographer'});
      return route.fulfill({json:{success:true,data:{id:'receipt_draft',vendorId:'ven_qa',regionCode:'IN',businessName:'Fixture recoverable draft',category:'photographer',status:'draft',verificationStatus:'pending'},draftRequestKey:key,replayed:true}});
    }
    return route.fulfill({json:{success:true,data:[],pagination:{page:1,limit:20,total:0,totalPages:0}}});
  });
  const fill=async(name:string)=>{
    await page.getByLabel('Business / Listing Name').fill(name);
    await page.locator('#onboarding-category').selectOption('photographer');
    const city=page.getByPlaceholder(/^City$/);
    if(await city.isVisible())await city.fill('Panaji');
    else{
      await page.getByRole('combobox',{name:'State / Region'}).selectOption('GA');
      await page.getByRole('combobox',{name:/City/}).selectOption({label:'Panaji'});
    }
    await page.getByRole('textbox',{name:/Business Phone/}).fill('9000000001');
    await page.getByRole('button',{name:'Save draft & exit'}).click();
  };
  await page.goto('/vendor/onboarding?step=4');
  await fill('Fixture recoverable draft');
  await expect(page.getByText('The creation response was not confirmed. Check your saved listings first.')).toBeVisible();
  expect(keys).toHaveLength(1);
  await page.reload();
  await fill('Fixture different draft');
  await expect(page.getByText('The creation response was not confirmed. Check your saved listings first.')).toBeVisible();
  expect(keys).toHaveLength(1);
  await page.reload();
  await fill('Fixture recoverable draft');
  await expect(page).toHaveURL(/\/vendor$/);
  expect(keys).toEqual([keys[0],keys[0]]);
  expect(committed).toBe(1);
});

test('community wallpaper stays visible behind both template tabs and preview labels render once', async ({ page }) => {
  const blueprint = {
    id: 'template_fixture', slug: 'goa-fixture', title: 'Goa Fixture', creatorUserId: 'usr_vendor_qa',
    visibility: 'PUBLIC_COMMUNITY', destinationCity: 'Goa', destinationCountry: 'India',
    durationDays: 3, currency: 'INR', recommendedGroupSize: 2,
    days: [
      { dayNumber: 1, title: 'Day 1: Day 1: Goa', stops: [] },
      { dayNumber: 2, title: '', stops: [] },
      { dayNumber: 3, title: 'Beach walk', stops: [] },
    ],
  };
  await page.route('**/api/v1/community/blueprints**', route => ok(route, { blueprints: [blueprint], pagination: { total: 1 } }));
  await page.route('**/api/v1/community/blueprints/mine', route => ok(route, { blueprints: [blueprint] }));
  await page.route('**/api/v1/community/blueprints/goa-fixture', route => ok(route, { blueprint }));
  await page.route('https://i.pinimg.com/**', route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#376975"/></svg>',
  }));
  await page.goto('/community');
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ['light', 'dark']) {
      for (const wallpaper of [false, true]) {
        await page.evaluate(({ theme, wallpaper }) => {
          localStorage.setItem('themeMode', theme);
          localStorage.setItem('themePreset', theme);
          localStorage.setItem('backgroundType', wallpaper ? 'image' : 'default');
          localStorage.setItem('backgroundImage', 'cover_1');
        }, { theme, wallpaper });
        await page.reload();
        await expect(page.getByText('1 template', { exact: true })).toBeVisible();
        await expect(page.getByRole('link', { name: 'Preview Goa Fixture' })).toBeVisible();
        await expect(page.getByRole('link', { name: 'Use template Goa Fixture' })).toBeVisible();
        const wrapper = page.getByRole('heading', { name: 'Explore trip templates' }).locator(
          'xpath=ancestor::div[contains(@class, "max-w-6xl")][1]',
        );
        await expect(wrapper).toHaveCSS('background-color', /\/ 0\.72|, 0\.72\)/);
        await expect(page.locator('img[src*="9ef55f04aeae4fedfb720cc428659782"]')).toHaveCount(wallpaper ? 1 : 0);
        await page.getByText(/^My Templates/).click();
        await expect(page.getByText('Goa Fixture', { exact: true })).toBeVisible();
        await page.getByText('Explore Templates', { exact: true }).click();
      }
    }
  }
  await page.getByRole('link', { name: 'Preview Goa Fixture' }).click();
  await expect(page.getByText('Day 1: Goa', { exact: true })).toBeVisible();
  await expect(page.getByText('Day 2', { exact: true })).toBeVisible();
  await expect(page.getByText('Day 3: Beach walk', { exact: true })).toBeVisible();
});

test('vendor listing launch shows server blockers and requires an explicit mode', async ({ page }) => {
  let mode: 'DIRECT' | 'WAKERU_COLLECTED' | null = null;
  let payoutVerified = false;
  let payoutDocumentVerified = false;
  await page.route(/\/api\/v1\/vendor\/businesses\/biz_qa(?:\?.*)?$/, route => {
    if (route.request().method() === 'PATCH') mode = route.request().postDataJSON().listingPaymentMode;
    return ok(route, { id: 'biz_qa', businessName: 'Fixture listing', status: 'draft', kycState: 'DRAFT' });
  });
  await page.route('**/api/v1/vendor/businesses/biz_qa/verification', route => ok(route, {
    businessId:'biz_qa',status:'pending',
    listingLaunch: {
      paymentMode: mode,
      requiresPayoutVerification: mode === null ? null : mode === 'WAKERU_COLLECTED',
      blocker: mode === null ? 'Select a listing payment mode before submitting for review.'
        : mode === 'WAKERU_COLLECTED' && !payoutVerified ? 'Complete payout account verification.' : null,
    },
    requiredDocuments: [
      { key: 'id_proof', label: 'Government Photo ID', isRequired: true },
      ...(mode !== 'DIRECT' ? [{ key: 'payout_kyc', label: 'Bank / Payout KYC', isRequired: true }] : []),
    ],
    verificationRecord: { id:'verification_mode',businessId:'biz_qa',documents: [
      { id: 'identity', verificationId:'verification_mode',documentType: 'id_proof', status: 'verified',documentUrl:'private-kyc://biz_qa/id.pdf',privateUploadProvenance:'verified_private_receipt',metadataJson:{provider:'local_private',publicId:'biz_qa/id.pdf',isPrivate:true} },
      ...(payoutDocumentVerified ? [{ id: 'payout', verificationId:'verification_mode',documentType: 'payout_kyc', status: 'verified',documentUrl:'private-kyc://biz_qa/bank.pdf',privateUploadProvenance:'verified_private_receipt',metadataJson:{provider:'local_private',publicId:'biz_qa/bank.pdf',isPrivate:true} }] : []),
    ] },
  }));
  await page.goto(base + '/verification');
  const select = page.getByLabel('Listing payment mode');
  const submit = page.getByRole('button', { name: 'Submit for Verification' });
  await expect(select).toHaveValue('');
  await expect(submit).toBeDisabled();
  await select.selectOption('DIRECT');
  await expect(select).toHaveValue('DIRECT');
  const payoutDocument = page.getByRole('heading', { name: /Bank \/ Payout KYC/ });
  await expect(payoutDocument).toHaveCount(0);
  await expect(submit).toBeEnabled();
  await select.selectOption('WAKERU_COLLECTED');
  await expect(page.getByText('Complete payout account verification.', { exact: true })).toBeVisible();
  await expect(submit).toBeDisabled();
  payoutVerified = true;
  await page.reload();
  await expect(payoutDocument).toBeVisible();
  await expect(submit).toBeDisabled();
  payoutDocumentVerified = true;
  await page.reload();
  await expect(submit).toBeEnabled();
});

test('WEB-67 protects amenities on failed read and saves explicit removal', async ({ page }) => {
  const pool = { id: '3b70b368-11fc-4d46-8c78-25f8144348f5', name: 'Pool' };
  let items = [pool];
  let broken = true;
  const writes: string[][] = [];
  await page.route('**/master/amenities**', route => ok(route, [pool]));
  await page.route('**/master/businesses/biz_qa/items**', route => broken ? fail(route) : ok(route, items));
  await page.route('**/biz_qa/master-items', route => {
    const ids = route.request().postDataJSON().masterItemIds;
    writes.push(ids);
    items = [pool].filter(item => ids.includes(item.id));
    return ok(route, items);
  });
  await page.goto(base + '/overview');
  const save = page.getByRole('button', { name: 'Save Amenities' });
  await expect(save).toBeDisabled();
  const retry = page.getByRole('button', { name: 'Retry amenities' });
  await expect(retry).toBeVisible();
  expect(writes).toEqual([]);
  broken = false;
  await retry.click();
  const toggle = page.getByRole('button', { name: /Pool/ });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await save.click();
  await expect.poll(() => writes).toEqual([[]]);
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
});

test('WAK-VENDOR-A11Y-003 exposes the active analytics date range for mouse and keyboard', async ({ page }) => {
  await page.route('**/api/v1/vendor/businesses/biz_qa/analytics**', route =>
    ok(route, { views: 0, revenueMinor: 0, totalSpentMinor: 0, currency: 'INR' }));
  await page.goto(base + '/analytics');

  const ranges = page.getByRole('group', { name: 'Analytics date range' });
  const selected = ranges.getByRole('button', { pressed: true });
  const sevenDays = ranges.getByRole('button', { name: '7 Days', exact: true });
  const oneYear = ranges.getByRole('button', { name: '1 Year', exact: true });

  await expect(selected).toHaveCount(1);
  await expect(selected).toHaveText('30 Days');
  await oneYear.click();
  await expect(selected).toHaveCount(1);
  await expect(selected).toHaveText('1 Year');

  await sevenDays.press('Enter');
  await expect(selected).toHaveCount(1);
  await expect(selected).toHaveText('7 Days');
  await expect(sevenDays).toBeFocused();
  await expect(oneYear).toHaveAttribute('aria-pressed', 'false');
});

test('WEB-63 export requires a successful current timeframe, including genuine zeros', async ({ page }) => {
  let broken = true;
  await page.route('**/api/v1/vendor/businesses/biz_qa/analytics**', route =>
    broken ? fail(route) : ok(route, { views: 0, revenueMinor: 0, totalSpentMinor: 0, currency: 'INR' }));
  await page.goto(base + '/analytics');
  const button = page.getByRole('button', { name: 'Export CSV' });
  await expect(button).toBeDisabled();
  const retry = page.getByRole('button', { name: 'Retry analytics' });
  await expect(retry).toBeVisible();
  broken = false;
  await retry.click();
  await expect(button).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
  expect(await readFile(await file.path(), 'utf8')).toContain('"Views","0"');
  broken = true;
  await page.getByRole('button', { name: '7 Days', exact: true }).click();
  await expect(button).toBeDisabled();
  await expect(retry).toBeVisible();
});

for (const [currency, revenue, spend] of [['KWD','1.234','0.123'], ['JPY','1234','123'], ['INR','12.34','1.23']]) {
  test('WEB-64 CSV matches dashboard for ' + currency, async ({ page }) => {
    await page.route('**/api/v1/vendor/businesses/biz_qa/analytics**', route => ok(route, {
      views: 20, revenueMinor: 1234, totalSpentMinor: 123, currency,
    }));
    await page.goto(base + '/analytics');
    const displayed = page.getByText('Generated Revenue', { exact: true }).locator('..');
    await expect(displayed).toBeVisible();
    expect((await displayed.innerText()).replaceAll(',', '')).toContain(revenue);
    expect((await page.getByText(/Ad Spend:/).first().innerText()).replaceAll(',', '')).toContain(spend);
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
    const csv = await readFile(await file.path(), 'utf8');
    expect(csv).toContain('"Revenue (' + currency + ')","' + revenue + '"');
    expect(csv).toContain('"Ad Spend (' + currency + ')","' + spend + '"');
  });
}

test('WEB-65 upload validation preserves the empty gallery', async ({ page }) => {
  await page.goto(base + '/media');
  const empty = page.getByText('No photos uploaded yet');
  await expect(empty).toBeVisible();
  await page.getByRole('button', { name: /Add Photo \/ Media/ }).click();
  await page.getByRole('button', { name: 'External HTTPS URL' }).click();
  await page.locator('input[type=url]').fill('http://example.test/photo.jpg');
  await page.getByRole('button', { name: 'Upload & Submit for Review' }).click();
  await expect(page.getByText(/External media URLs must/)).toBeVisible();
  await expect(empty).toBeVisible();
  await expect(page.getByText(/Media could not be loaded/)).toHaveCount(0);
});

test('WEB-68 clear and replace description survive refresh, cancel sends nothing', async ({ page }) => {
  const listing = { id: 'biz_qa', businessName: 'Villa QA', city: 'Goa', address: '10 Road', description: 'Old text', category: 'stays', status: 'active' };
  const writes: string[] = [];
  await page.route(/\/api\/v1\/vendor\/businesses\/biz_qa(\?.*)?$/, route => {
    if (route.request().method() === 'PATCH') {
      const body = route.request().postDataJSON();
      writes.push(body.description);
      Object.assign(listing, body);
    }
    return ok(route, listing);
  });
  await page.goto(base);
  const open = page.getByRole('button', { name: 'Edit Location & Info' });
  const desc = page.getByLabel('Description', { exact: true });
  await open.click();
  await desc.fill('Discard');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(writes).toEqual([]);
  for (const value of ['', 'New text']) {
    await open.click();
    await desc.fill(value);
    await page.getByRole('button', { name: 'Save Details' }).click();
    await expect.poll(() => writes.at(-1)).toBe(value);
    await page.reload();
    await open.click();
    await expect(desc).toHaveValue(value);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  }
});

test('WEB-70 failed slot reads retry without publishing twice', async ({ page }) => {
  let broken = true;
  let posts = 0;
  const slots = [{ id: 'a', slotDate: '2031-06-10', startTime: '09:00', availableSeats: 5, totalSeats: 8 }];
  await page.route('**/services/svc1/time-slots**', route => {
    if (route.request().method() === 'POST') { posts++; broken = true; return ok(route, slots); }
    return broken ? fail(route) : ok(route, slots);
  });
  await page.goto(base + '/availability');
  const retry = page.getByRole('button', { name: 'Retry time slots' });
  await expect(retry).toBeVisible();
  broken = false;
  await retry.click();
  await expect(page.getByText('5 / 8 open')).toBeVisible();
  await page.locator('#slot-date').fill('2031-06-10');
  await page.getByRole('button', { name: 'Publish Time Slot' }).click();
  await expect(retry).toBeVisible();
  await expect(page.getByText(/may be outdated/)).toBeVisible();
  await expect(page.getByText('5 / 8 open')).toBeVisible();
  broken = false;
  slots.length = 0;
  await retry.click();
  await expect(page.getByText('No time slots scheduled.')).toBeVisible();
  expect(posts).toBe(1);
});


test('vendor directory separates verified empty and unavailable, and retries the same listing', async ({page})=>{
  let mode:'unavailable'|'drafts'|'empty'='unavailable';
  const draft={id:'biz_qa',businessName:'Synthetic private hotel',vendorId:'ven_qa',regionCode:'IN',status:'draft',verificationStatus:'pending',category:'hotel',city:'Panaji'};
  await page.route(/\/api\/v1\/vendor\/businesses(?:\?.*)?$/,route=>{
    if(mode==='unavailable')return fail(route);
    const data=mode==='drafts'?[draft]:[];
    return route.fulfill({json:{success:true,data,pagination:{page:1,limit:20,total:data.length,totalPages:data.length?1:0}}});
  });
  let detailUnavailable=true;
  await page.route(/\/api\/v1\/vendor\/businesses\/biz_qa(?:\?.*)?$/,route=>detailUnavailable?fail(route):ok(route,draft));
  await page.goto('/vendor/businesses');
  await expect(page.getByText('Listings unavailable',{exact:true})).toBeVisible({timeout:30000});
  await expect(page.getByText('No Listings Yet',{exact:true})).toHaveCount(0);
  mode='drafts';
  await page.getByRole('button',{name:'Retry listings'}).click();
  await expect(page.getByText('Synthetic private hotel')).toBeVisible();
  await page.getByRole('button',{name:'Continue setup'}).click();
  await expect(page.getByText('Listing unavailable',{exact:true})).toBeVisible({timeout:30000});
  detailUnavailable=false;
  await page.getByRole('button',{name:'Retry listing'}).click();
  await expect(page.getByText('Synthetic private hotel').first()).toBeVisible();
  mode='empty';
  await page.goto('/vendor/businesses');
  await expect(page.getByText('No Listings Yet',{exact:true})).toBeVisible();
});

test('availability verifies current scope before writes and rejects invalid slot drafts on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let scheduleBroken = true;
  let slotsBroken = true;
  const writes: unknown[] = [];
  const slots: Record<string, unknown>[] = [];
  const services = [
    { id: 'svc1', businessId: 'biz_qa', name: 'Guided walk', currency: 'INR' },
    { id: 'svc2', businessId: 'biz_qa', name: 'Dinner', currency: 'INR' },
  ];
  await page.route('**/api/v1/vendor/businesses/biz_qa/services', route => ok(route, services));
  await page.route('**/api/v1/vendor/businesses/biz_qa/availability-overrides', route => {
    if (route.request().method() !== 'GET') {
      writes.push(route.request().postDataJSON());
      return ok(route, null);
    }
    return scheduleBroken
      ? route.fulfill({ json: { success: false, data: [] } })
      : ok(route, [{ id: 'rate1', businessId: 'biz_qa', serviceId: 'svc2', startDate: '2027-01-20', endDate: '2027-01-21', isBlocked: true }]);
  });
  await page.route('**/api/v1/vendor/services/svc1/time-slots**', route => {
    if (route.request().method() === 'POST') {
      const payload = route.request().postDataJSON();
      writes.push(payload);
      slots.push({ ...payload.slots[0], id: 'slot1', serviceId: 'svc1', availableSeats: payload.slots[0].totalSeats, heldSeats: 0, bookedSeats: 0 });
      return ok(route, slots);
    }
    return slotsBroken ? route.fulfill({ json: { success: false, data: [] } }) : ok(route, slots);
  });
  await page.goto(base + '/availability');
  await expect(page.getByText(/Availability schedule unavailable/)).toBeVisible();
  await expect(page.getByText('No availability rules saved.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save Availability Rule' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Publish Time Slot' })).toBeDisabled();
  expect(writes).toEqual([]);
  scheduleBroken = false;
  await page.getByRole('button', { name: 'Retry availability' }).click();
  await expect(page.getByRole('row', { name: /Dinner.*Blocked/ })).toBeVisible();
  await expect(page.getByText('Selected service: Guided walk')).toBeVisible();
  await expect(page.getByText('No time slots scheduled.')).toHaveCount(0);
  const retry = page.getByRole('button', { name: 'Retry time slots' });
  await expect(retry).toBeVisible();
  slotsBroken = false;
  await retry.click();
  await expect(page.getByText('No time slots scheduled.')).toBeVisible();
  const publish = page.getByRole('button', { name: 'Publish Time Slot' });
  await page.getByLabel(/Slot Date/).fill('2027-01-20');
  await page.getByLabel('End Time', { exact: true }).fill('08:00');
  await publish.click();
  await expect(page.getByText('End time must be later than start time on the same date.')).toBeVisible();
  expect(writes).toHaveLength(0);
  await page.getByLabel('End Time', { exact: true }).fill('11:00');
  await page.getByLabel(/Total Seats/).fill('1001');
  await publish.click();
  await expect(page.getByText('Total seats must be a whole number from 1 to 1000.')).toBeVisible();
  expect(writes).toHaveLength(0);
  await page.getByLabel(/Total Seats/).fill('8');
  await publish.click();
  await expect(page.getByText('8 / 8 open')).toBeVisible();
  expect(writes).toEqual([{ slots: [{ slotDate: '2027-01-20', startTime: '09:00', endTime: '11:00', totalSeats: 8, isBlocked: false }] }]);
  await page.getByLabel(/Block Dates/).uncheck();
  await page.locator('#ov-start').fill('2027-01-21');
  await page.locator('#ov-price').fill('125');
  scheduleBroken = true;
  await page.getByRole('button', { name: 'Save Availability Rule' }).click();
  await expect(page.getByText(/Availability schedule unavailable/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save Availability Rule' })).toBeDisabled();
  expect(writes).toHaveLength(1);
  scheduleBroken = false;
  await page.getByRole('button', { name: 'Retry availability' }).click();
  await page.locator('#ov-svc').selectOption('');
  await expect(publish).toBeDisabled();
  await expect(page.getByText('Select a specific service above to manage time slots.')).toBeVisible();
});

test('launch preview requires exact approval, current scoped vendor proof and precise booking price', async ({page})=>{
  let mode:'normal'|'inconsistent'|'foreign'|'invalid-price'|'quote'|'unavailable-checklist'='normal';
  const requests:string[]=[];
  await page.route('**/api/v1/**', route => {
    const path=new URL(route.request().url()).pathname;
    if (route.request().method()!=='GET') requests.push(route.request().method()+' '+path);
    if(path.endsWith('/auth/me'))return ok(route,{user:{id:'usr_vendor_qa',_id:'usr_vendor_qa',role:'vendor',roles:['vendor'],name:'QA',email:'vendor@wakeru.test'}});
    if(path.includes('/vendor/session'))return ok(route,{hasVendorAccount:true,vendor:{id:'ven_qa',regionCode:'IN',businessName:'Synthetic property'},role:'vendor',authenticated:true});
    if(path.includes('/platform/flags'))return ok(route,{adsEnabled:true,marketplaceEnabled:true});
    if(path.endsWith(base))return ok(route,{id:'biz_qa',vendorId:'ven_qa',regionCode:'IN',category:'hotel',businessName:'Synthetic property',status:'active',verificationStatus:'verified',kycState:mode==='inconsistent'?'DRAFT':'APPROVED_LIVE',isOpen:true,listingPaymentMode:'DIRECT'});
    if(path.endsWith('/setup-checklist'))return mode==='unavailable-checklist'?fail(route):ok(route,{businessId:'biz_qa',completedCount:6,totalCount:6,lifecycle:{stage:'live',isPubliclyVisible:true,isLiveOrApproved:true}});
    if(path.endsWith('/manage'))return ok(route,[{id:'svc_qa',businessId:mode==='foreign'?'wrong_listing':'biz_qa',serviceName:'Synthetic service',serviceType:'room',status:'published',isAvailable:true,basePriceMinor:mode==='invalid-price'||mode==='quote'?0:1250,currency:'JPY',priceUnit:'per night'}]);
    if(path.endsWith('/services/catalog'))return ok(route,{regionCode:'IN',source:'database',version:'v1',businessCategory:{slug:'hotel',mappingStatus:'mapped'},
      serviceTypes:[{slug:'room',label:'Room',isActive:true,blueprintSlug:'stay',capabilities:{isQuoteOnly:mode==='quote',supportsTimeSlots:false}}],priceUnits:[],facilities:[]});
    return ok(route,[]);
  });
  await page.goto(base+'/preview');
  await expect(page.getByRole('button',{name:'Open Public URL'})).toBeVisible();
  await expect(page.getByText('Booking request · availability required')).toBeVisible();
  mode='invalid-price';
  await page.reload();
  await expect(page.getByText('Preview only · Booking unavailable')).toBeVisible();
  mode='quote';
  await page.reload();
  await expect(page.getByText('Quote on request').first()).toBeVisible();
  mode='unavailable-checklist';
  await page.reload();
  await expect(page.getByText('Private preview · Public visibility not confirmed')).toBeVisible();
  await expect(page.getByRole('button',{name:'Open Public URL'})).toHaveCount(0);
  await expect(page.getByText('Booking mode unverified')).toBeVisible();
  mode='inconsistent';
  await page.reload();
  await expect(page.getByText('Approval unconfirmed')).toBeVisible();
  await expect(page.getByRole('button',{name:'Open Public URL'})).toHaveCount(0);
  mode='foreign';
  await page.reload();
  await expect(page.getByText('Services unavailable',{exact:true})).toBeVisible();
  await expect(page.getByText('Synthetic service')).toHaveCount(0);
  expect(requests.filter(request=>/\/vendor\/businesses\/biz_qa|\/services\/businesses\/biz_qa/.test(request))).toHaveLength(0);
});
