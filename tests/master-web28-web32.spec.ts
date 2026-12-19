import { expect, test, type Page } from '@playwright/test';

const CATEGORIES = [
  {
    id: 'cat_biz',
    slug: 'business_categories',
    name: 'Business Categories',
    sortOrder: 1,
    isActive: true,
  },
  {
    id: 'cat_amen',
    slug: 'amenities',
    name: 'Amenities',
    sortOrder: 2,
    isActive: true,
  },
];

const MASTER_ITEMS = Array.from({ length: 21 }, (_, idx) => ({
  id: idx === 0 ? 'item_biz_0' : `item_qa_${idx}`,
  masterCategoryId: idx === 0 ? 'cat_biz' : 'cat_amen',
  categorySlug: idx === 0 ? 'business_categories' : 'amenities',
  masterCategorySlug: idx === 0 ? 'business_categories' : 'amenities',
  slug: idx === 0 ? 'stays' : `qa-item-${idx}`,
  name: idx === 0 ? 'Stays' : `QA ${idx}`,
  description: `Fixture item ${idx}`,
  sortOrder: idx,
  isActive: true,
}));

async function authenticateAsAdmin(page: Page, baseURL: string) {
  await page.context().addCookies([
    { name: 'wakeru_access_token', value: 'qa_admin_token', url: baseURL },
  ]);
  await page.context().addInitScript(() => {
    localStorage.setItem(
      'wakeru_consent_preferences_v1',
      JSON.stringify({
        hasRecordedDecision: true,
        source: 'banner',
        updatedAt: new Date().toISOString(),
        location: false,
        camera: false,
        contacts: false,
        marketing: false,
        analytics: false,
      }),
    );
  });
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          user: {
            id: 'usr_admin',
            _id: 'usr_admin',
            role: 'admin',
            roles: ['admin'],
            name: 'QA Admin',
            email: 'admin@wakeru.test',
          },
        },
      }),
    }),
  );
  await page.route('**/api/v1/platform/flags**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: { adsEnabled: true, marketplaceEnabled: true },
      }),
    }),
  );
  await page.route('**/api/v1/master/bootstrap**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        version: 'v1',
        data: {
          categories: CATEGORIES,
          businessCategories: [MASTER_ITEMS[0]],
          amenities: MASTER_ITEMS.slice(1),
          priceUnits: [],
          destinations: [],
          blueprints: [],
          cancellationPolicies: [],
        },
      }),
    }),
  );
  await page.route('**/api/v1/master/categories**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: CATEGORIES }),
    }),
  );
  await page.route('**/api/v1/master/admin/stats**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          totalCategories: CATEGORIES.length,
          totalItems: MASTER_ITEMS.length,
          activeItems: MASTER_ITEMS.length,
          totalBlueprints: 0,
        },
      }),
    }),
  );
  await page.route('**/api/v1/master/business-categories/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: { mappings: [] } }),
    }),
  );
  await page.route('**/api/v1/master/admin/items?**', (route) => {
    const url = new URL(route.request().url());
    const pageNum = Number(url.searchParams.get('page') || '1');
    const limit = Number(url.searchParams.get('limit') || '20');
    const search = (url.searchParams.get('search') || '').trim().toLowerCase();
    const filtered = search
      ? MASTER_ITEMS.filter(
          (item) =>
            item.name.toLowerCase().includes(search) ||
            item.slug.toLowerCase().includes(search),
        )
      : MASTER_ITEMS;
    const start = (pageNum - 1) * limit;
    const slice = filtered.slice(start, start + limit);
    const totalPages = Math.max(1, Math.ceil(filtered.length / limit));
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: slice,
        pagination: {
          page: pageNum,
          limit,
          total: filtered.length,
          totalPages,
          hasMore: pageNum < totalPages,
        },
      }),
    });
  });
}

test('WEB-28 & WEB-29: mapping picker loads all pages independently and CSV export states current page scope', async ({
  page,
  baseURL,
}) => {
  await authenticateAsAdmin(page, baseURL!);
  await page.goto('/admin/master');

  // WEB-29: Button clarifies visible page scope (20 of 21 rows)
  const exportBtn = page.getByRole('button', { name: /Export current page \(20 of 21/i });
  await expect(exportBtn).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    exportBtn.click(),
  ]);
  const stream = await download.createReadStream();
  let csvContent = '';
  for await (const chunk of stream!) {
    csvContent += chunk.toString('utf8');
  }
  const csvLines = csvContent.trim().split(/\r?\n/);
  expect(csvLines).toHaveLength(21); // 1 header + 20 visible rows

  // Verify page 2 transition keeps all 21 options available in Category Mappings
  const nextPageBtn = page.getByRole('button', { name: /^Next$/i });
  if (await nextPageBtn.isVisible()) {
    await nextPageBtn.click();
    await expect(
      page.getByRole('table', { name: 'Master items table' }).getByText('QA 20'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /Export current page \(1 of 21/i })).toBeVisible();
    await page.getByRole('tab', { name: /Category Mappings/i }).click();
    await expect(page.getByText(/Showing all 21 master items across pages/i)).toBeVisible();
    const page2Options = await page.locator('main select').nth(1).locator('option').allTextContents();
    expect(page2Options.some((t) => t.includes('QA 1'))).toBe(true);
    expect(page2Options.some((t) => t.includes('QA 20'))).toBe(true);
    await page.getByRole('tab', { name: /Master Lists/i }).click();
  }

  // Narrow Master Lists search to a single item, then switch to Category Mappings
  const searchInput = page.getByPlaceholder(/search/i).first();
  await searchInput.fill('QA 20');
  await expect(
    page.getByRole('table', { name: 'Master items table' }).getByText('QA 20'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Export current page \(1 row\) as CSV/i })).toBeVisible();

  await page.getByRole('tab', { name: /Category Mappings/i }).click();
  await expect(page.getByText(/Showing all 21 master items across pages/i)).toBeVisible();

  const itemSelect = page.locator('main select').nth(1);
  const optionTexts = await itemSelect.locator('option').allTextContents();
  expect(optionTexts.some((t) => t.includes('QA 1'))).toBe(true);
  expect(optionTexts.some((t) => t.includes('QA 19'))).toBe(true);
  expect(optionTexts.some((t) => t.includes('QA 20'))).toBe(true);
});

test('WEB-31: geography read failures show retry error without offline editable defaults and recover on retry', async ({
  page,
  baseURL,
}) => {
  await authenticateAsAdmin(page, baseURL!);
  let failGeo = true;

  await page.route('**/api/v1/master/geo/countries**', (route) => {
    const url = route.request().url();
    if (url.includes('/cities')) {
      return route.fulfill(
        failGeo
          ? {
              status: 422,
              contentType: 'application/json',
              body: JSON.stringify({ success: false, message: 'Cities read failed (422)' }),
            }
          : {
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({
                success: true,
                data: [
                  {
                    id: 'city_panaji',
                    slug: 'geo_city_in_ga_panaji',
                    countryIso2: 'IN',
                    stateCode: 'GA',
                    name: 'Panaji Override',
                    lat: 15.4909,
                    lng: 73.8278,
                    isActive: true,
                  },
                ],
              }),
            },
      );
    }
    if (url.includes('/states')) {
      return route.fulfill(
        failGeo
          ? {
              status: 422,
              contentType: 'application/json',
              body: JSON.stringify({ success: false, message: 'States read failed (422)' }),
            }
          : {
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({
                success: true,
                data: [
                  {
                    id: 'state_ga',
                    slug: 'geo_state_in_ga',
                    countryIso2: 'IN',
                    stateCode: 'GA',
                    name: 'Goa Override',
                    isActive: true,
                  },
                ],
              }),
            },
      );
    }
    return route.fulfill(
      failGeo
        ? {
            status: 422,
            contentType: 'application/json',
            body: JSON.stringify({ success: false, message: 'Countries read failed (422)' }),
          }
        : {
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              success: true,
              data: [
                {
                  id: 'country_in',
                  slug: 'geo_country_in',
                  iso2: 'IN',
                  name: 'India Override',
                  phoneCode: '+91',
                  currency: 'INR',
                  marketplaceRegion: 'IN',
                  isActive: true,
                },
              ],
            }),
          },
    );
  });

  await page.goto('/admin/master');
  await page.getByRole('tab', { name: /Geography/i }).click();

  await expect(page.getByText('Could not load countries')).toBeVisible();
  await expect(page.getByText('Could not load states')).toBeVisible();

  // Zero offline fallback rows or Edit/Disable buttons while errored
  await expect(page.getByRole('button', { name: /^Edit$/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Disable$/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Add$/i }).first()).toBeDisabled();

  // Retry succeeds and restores real overrides
  failGeo = false;
  const retryButtons = page.getByRole('button', { name: /Try Again/i });
  await retryButtons.first().click();
  await expect(page.getByText('India Override')).toBeVisible();

  const remainingRetry = page.getByRole('button', { name: /Try Again/i });
  if ((await remainingRetry.count()) > 0) {
    await remainingRetry.first().click();
  }
  await expect(page.getByText('Goa Override')).toBeVisible();

  const cityRetry = page.getByRole('button', { name: /Try Again/i });
  if ((await cityRetry.count()) > 0) {
    await cityRetry.first().click();
  }
  await expect(page.getByText('Panaji Override')).toBeVisible();
});

test('WEB-32: interrupted CSV import keeps modal open with counts and removes created rows for safe retry', async ({
  page,
  baseURL,
}) => {
  await authenticateAsAdmin(page, baseURL!);
  const postedSlugs: string[] = [];
  let failOnSecondCall = true;

  await page.route('**/api/v1/master/admin/items', (route) => {
    if (route.request().method() !== 'POST') {
      return route.continue();
    }
    const payload = route.request().postDataJSON() as { slug?: string; name?: string };
    postedSlugs.push(payload.slug || '');
    if (failOnSecondCall && postedSlugs.length === 2) {
      return route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, message: 'Forbidden: role revoked mid-import' }),
      });
    }
    return route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          id: `created_${payload.slug}`,
          masterCategoryId: 'cat_amen',
          slug: payload.slug,
          name: payload.name,
          sortOrder: 0,
          isActive: true,
        },
      }),
    });
  });

  await page.goto('/admin/master');
  await page.getByRole('button', { name: /^Import$/i }).click();

  const csv = [
    'slug,name,description,sortOrder,isActive',
    'valid-one,Valid One,First row,1,true',
    'valid-two,Valid Two,Triggers 403,2,true',
    'valid-three,Valid Three,Unprocessed row,3,true',
    'BAD SLUG!,Invalid Row,Bad slug format,4,true',
  ].join('\n');

  const textarea = page.getByPlaceholder('slug,name,description,sortOrder,isActive');
  await expect(textarea).toBeVisible();
  await textarea.fill(csv);
  await expect(page.getByRole('button', { name: /Import 3 Valid/i })).toBeVisible();

  await page.getByRole('button', { name: /Import 3 Valid/i }).click();

  // Exactly 2 POSTs: row 1 (201) and row 2 (403); stops before row 3
  await expect(page.getByText('Created: 1')).toBeVisible();
  await expect(page.getByText('Failed: 1')).toBeVisible();
  await expect(page.getByText('Skipped (unprocessed): 1')).toBeVisible();
  await expect(page.getByText('Invalid: 1')).toBeVisible();
  await expect(page.getByText(/Import stopped early/i)).toBeVisible();
  expect(postedSlugs).toEqual(['valid-one', 'valid-two']);

  // Modal remains open with remaining CSV excluding already-created row 1
  const remainingText = await textarea.inputValue();
  expect(remainingText).not.toContain('valid-one');
  expect(remainingText).toContain('valid-two');
  expect(remainingText).toContain('valid-three');
  expect(remainingText).toContain('BAD SLUG!');

  // Retrying submits only valid-two and valid-three (never resubmits valid-one)
  postedSlugs.length = 0;
  failOnSecondCall = false;
  await page.getByRole('button', { name: /Import 2 Valid/i }).click();
  await expect(page.getByText('Created: 2')).toBeVisible();
  expect(postedSlugs).toEqual(['valid-two', 'valid-three']);
});
