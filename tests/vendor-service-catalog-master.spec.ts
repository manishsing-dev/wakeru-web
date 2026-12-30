import { test, expect, type Route } from '@playwright/test';

const ok = (route: Route, data: unknown) =>
  route.fulfill({ json: { success: true, data } });

const HOTEL_ROOM_BP = {
  id: 'bp_global_hotel',
  masterItemId: 'hotel',
  masterItemSlug: 'hotel',
  schedulingMode: 'DATE_RANGE',
  pricingModel: 'PER_DURATION',
  fulfillmentMode: 'QR_CHECKIN',
  bookingFlowMode: 'INSTANT_BOOK',
  requiredKycDocs: [],
  vendorFormSchema: {
    fields: [
      { key: 'totalUnits', label: 'Total Rooms / Units', type: 'number', min: 1, max: 500 },
      { key: 'checkInTime', label: 'Standard Check-in Time', type: 'string' },
    ],
  },
  travelerFormSchema: { fields: [] },
  cancellationDefault: 'moderate_72h',
  version: 1,
  isActive: true,
};

const ACTIVITY_BP = {
  id: 'bp_global_tour_guide',
  masterItemId: 'tour_guide',
  masterItemSlug: 'tour_guide',
  schedulingMode: 'TIME_SLOT',
  pricingModel: 'PER_PERSON_OR_UNIT',
  fulfillmentMode: 'QR_CHECKIN',
  bookingFlowMode: 'INSTANT_BOOK',
  requiredKycDocs: [],
  vendorFormSchema: {
    fields: [
      { key: 'durationHours', label: 'Duration (Hours)', type: 'number', min: 0.5, max: 72 },
      { key: 'languages', label: 'Spoken Languages', type: 'string' },
    ],
  },
  travelerFormSchema: { fields: [] },
  cancellationDefault: 'flexible_24h',
  version: 1,
  isActive: true,
};

const PHOTO_BP = {
  id: 'bp_global_photographer',
  masterItemId: 'photographer',
  masterItemSlug: 'photographer',
  schedulingMode: 'QUOTE_MILESTONE',
  pricingModel: 'VENDOR_QUOTE',
  fulfillmentMode: 'DELIVERY_PROOF',
  bookingFlowMode: 'QUOTE_FIRST',
  requiredKycDocs: [],
  vendorFormSchema: {
    fields: [
      { key: 'turnaroundDays', label: 'Editing Turnaround (Days)', type: 'number', min: 1, max: 60 },
      { key: 'deliverableCount', label: 'Edited Photos Included', type: 'number', min: 1, max: 2000 },
    ],
  },
  travelerFormSchema: { fields: [] },
  cancellationDefault: 'moderate_72h',
  version: 1,
  isActive: true,
};

const ROOM_CAPS = {
  schedulingMode: 'DATE_RANGE',
  pricingModel: 'PER_DURATION',
  fulfillmentMode: 'QR_CHECKIN',
  bookingFlowMode: 'INSTANT_BOOK',
  supportsUnitInventory: true,
  supportsTimeSlots: false,
  supportsCapacity: true,
  usesDateRange: true,
  isQuoteOnly: false,
  usesRouteDispatch: false,
  usesQuantityOrder: false,
};

const ACTIVITY_CAPS = {
  schedulingMode: 'TIME_SLOT',
  pricingModel: 'PER_PERSON_OR_UNIT',
  fulfillmentMode: 'QR_CHECKIN',
  bookingFlowMode: 'INSTANT_BOOK',
  supportsUnitInventory: false,
  supportsTimeSlots: true,
  supportsCapacity: true,
  usesDateRange: false,
  isQuoteOnly: false,
  usesRouteDispatch: false,
  usesQuantityOrder: false,
};

const PHOTO_CAPS = {
  schedulingMode: 'QUOTE_MILESTONE',
  pricingModel: 'VENDOR_QUOTE',
  fulfillmentMode: 'DELIVERY_PROOF',
  bookingFlowMode: 'QUOTE_FIRST',
  supportsUnitInventory: false,
  supportsTimeSlots: false,
  supportsCapacity: false,
  usesDateRange: false,
  isQuoteOnly: true,
  usesRouteDispatch: false,
  usesQuantityOrder: false,
};

test.beforeEach(async ({ page, baseURL }) => {
  await page.context().addCookies([
    { name: 'wakeru_access_token', value: 'qa_vendor_token', url: baseURL! },
  ]);
  await page.addInitScript(() =>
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
    ),
  );
});

test('hotel offers Room and Activity with separate controls, accepts ₹1,375.50, and strips stale fields on switch', async ({
  page,
}) => {
  const createdPayloads: Array<Record<string, unknown>> = [];
  const savedServices: Array<Record<string, unknown>> = [];

  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path.endsWith('/auth/me')) {
      return ok(route, {
        user: { id: 'u1', _id: 'u1', role: 'vendor', roles: ['vendor'], name: 'QA', email: 'qa@wakeru.test' },
      });
    }
    if (path.includes('/vendor/session')) {
      return ok(route, { hasVendorAccount: true, vendor: { id: 'ven_1' }, role: 'vendor', authenticated: true });
    }
    if (path.includes('/platform/flags')) {
      return ok(route, { adsEnabled: true, marketplaceEnabled: true });
    }
    if (path.endsWith('/master/geo/countries')) {
      return ok(route, [{ currency: 'INR' }]);
    }
    if (path.endsWith('/vendor/businesses/biz_hotel')) {
      return ok(route, {
        id: 'biz_hotel',
        businessName: 'Synthetic Bay Hotel',
        category: 'hotel',
        regionCode: 'IN',
        city: 'Goa',
        status: 'active',
        kycState: 'APPROVED_LIVE',
        verificationStatus: 'verified',
        isOpen: true,
      });
    }
    if (path.endsWith('/services/catalog')) {
      const svc = url.searchParams.get('serviceType') || '';
      const serviceTypes = [
        { slug: 'room', label: 'Room / Stay', defaultUnit: 'per night', isActive: true, blueprintSlug: 'hotel', capabilities: ROOM_CAPS },
        { slug: 'activity', label: 'Scheduled Activity', defaultUnit: 'per person', isActive: true, blueprintSlug: 'tour_guide', capabilities: ACTIVITY_CAPS },
      ];
      if (svc === 'activity') {
        return ok(route, {
          regionCode: 'IN',
          version: 'v1hotel',
          source: 'database',
          businessCategory: { slug: 'hotel', mappingStatus: 'mapped' },
          serviceTypes,
          priceUnits: [{ slug: 'per_person', value: 'per person', label: 'Per Guest', isActive: true, serviceTypes: ['activity'] }],
          facilities: [{ slug: 'safety_gear', label: 'Safety Gear', categorySlug: 'amenities', isActive: true }],
          selectedService: {
            serviceType: 'activity',
            canonicalServiceType: 'activity',
            isLegacyAlias: false,
            isKnown: true,
            isActive: true,
            isAllowedForCategory: true,
            mappingStatus: 'active',
            blueprint: ACTIVITY_BP,
            capabilities: ACTIVITY_CAPS,
          },
        });
      }
      return ok(route, {
        regionCode: 'IN',
        version: 'v1hotel',
        source: 'database',
        businessCategory: { slug: 'hotel', mappingStatus: 'mapped' },
        serviceTypes,
        priceUnits: [{ slug: 'per_night', value: 'per night', label: 'Per Night', isActive: true, serviceTypes: ['room'] }],
        facilities: [{ slug: 'wifi', label: 'Fiber Wi-Fi', categorySlug: 'amenities', isActive: true }],
        ...(svc === 'room'
          ? {
              selectedService: {
                serviceType: 'room',
                canonicalServiceType: 'room',
                isLegacyAlias: false,
                isKnown: true,
                isActive: true,
                isAllowedForCategory: true,
                mappingStatus: 'active',
                blueprint: HOTEL_ROOM_BP,
                capabilities: ROOM_CAPS,
              },
            }
          : {}),
      });
    }
    if (path.endsWith('/vendor/businesses/biz_hotel/services')) {
      if (route.request().method() === 'POST') {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        createdPayloads.push(body);
        const created = { ...body, id: `svc_${savedServices.length + 1}`, businessId: 'biz_hotel', status: 'published', currency: 'INR' };
        savedServices.push(created);
        return ok(route, created);
      }
      return ok(route, savedServices);
    }
    if (path.endsWith('/services/businesses/biz_hotel/manage')) {
      return ok(route, savedServices);
    }
    return ok(route, []);
  });

  await page.goto('/vendor/businesses/biz_hotel/services?create=1');

  // Room mode shows room inventory & check-in time
  await expect(page.getByLabel('Sellable rooms / units')).toBeVisible();
  await expect(page.getByLabel('Standard Check-in Time')).toBeVisible();
  await page.getByLabel('Sellable rooms / units').fill('5');
  await page.getByLabel('Standard Check-in Time').fill('14:00');
  await page.getByRole('button', { name: 'Fiber Wi-Fi' }).click();

  // Switch to Activity -> room fields disappear, time-slot guidance & activity unit appear
  await page.locator('#create-service-type').selectOption('activity');
  await expect(page.getByLabel('Sellable rooms / units')).toHaveCount(0);
  await expect(page.getByLabel('Standard Check-in Time')).toHaveCount(0);
  await expect(page.getByText('Scheduled time slots:')).toBeVisible();
  await page.getByLabel('Service Name').fill('Sunset Kayak');
  await page.getByRole('spinbutton', { name: 'Price (INR)' }).fill('1375.50');
  await page.locator('#create-price-unit').selectOption('per person');
  await page.getByRole('button', { name: 'Safety Gear' }).click();
  await page.getByRole('button', { name: 'Publish Service', exact: true }).click();

  await expect.poll(() => createdPayloads).toHaveLength(1);
  expect(createdPayloads[0]).toMatchObject({
    serviceName: 'Sunset Kayak',
    serviceType: 'activity',
    basePriceMinor: 137550,
    priceUnit: 'per person',
    totalInventory: 1,
  });
  expect((createdPayloads[0].attributes as Record<string, unknown>).totalUnits).toBeUndefined();
  expect((createdPayloads[0].attributes as Record<string, unknown>).checkInTime).toBeUndefined();
  expect((createdPayloads[0].attributes as Record<string, unknown>).facilities).toEqual(['Safety Gear']);

  // Reload and check private preview agrees on ₹1,375.50 and label
  await page.goto('/vendor/businesses/biz_hotel/preview');
  await expect(page.getByText('Sunset Kayak')).toBeVisible();
  await expect(page.getByText('Scheduled Activity')).toBeVisible();
  await expect(page.getByText('1,375.50')).toBeVisible();
});

test('photographer quote-only hides stay dates, room inventory, and capacity; displays Quote on request', async ({
  page,
}) => {
  const savedServices: Array<Record<string, unknown>> = [
    {
      id: 'svc_photo_1',
      businessId: 'biz_photo',
      serviceName: 'Portrait Shoot',
      serviceType: 'package',
      basePriceMinor: 0,
      currency: 'INR',
      priceUnit: 'per session',
      status: 'draft',
      isAvailable: false,
      totalInventory: 1,
      attributes: { turnaroundDays: 5, deliverableCount: 40 },
    },
  ];

  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path.endsWith('/auth/me')) {
      return ok(route, { user: { id: 'u1', _id: 'u1', role: 'vendor', roles: ['vendor'], name: 'QA', email: 'qa@wakeru.test' } });
    }
    if (path.includes('/vendor/session')) {
      return ok(route, { hasVendorAccount: true, vendor: { id: 'ven_1' }, role: 'vendor', authenticated: true });
    }
    if (path.includes('/platform/flags')) return ok(route, { adsEnabled: true, marketplaceEnabled: true });
    if (path.endsWith('/master/geo/countries')) return ok(route, [{ currency: 'INR' }]);
    if (path.endsWith('/vendor/businesses/biz_photo')) {
      return ok(route, { id: 'biz_photo', businessName: 'Synthetic Studio', category: 'photographer', regionCode: 'IN', city: 'Goa', status: 'draft' });
    }
    if (path.endsWith('/services/catalog')) {
      const svc = url.searchParams.get('serviceType') || '';
      return ok(route, {
        regionCode: 'IN',
        version: 'v1photo',
        source: 'database',
        businessCategory: { slug: 'photographer', mappingStatus: 'mapped' },
        serviceTypes: [
          { slug: 'package', label: 'Photography Package', defaultUnit: 'per session', isActive: true, blueprintSlug: 'photographer', capabilities: PHOTO_CAPS },
        ],
        priceUnits: [{ slug: 'per_session', value: 'per session', label: 'Per Session', isActive: true, serviceTypes: ['package'] }],
        facilities: [],
        ...(svc === 'package'
          ? {
              selectedService: {
                serviceType: 'package',
                canonicalServiceType: 'package',
                isLegacyAlias: false,
                isKnown: true,
                isActive: true,
                isAllowedForCategory: true,
                mappingStatus: 'active',
                blueprint: PHOTO_BP,
                capabilities: PHOTO_CAPS,
              },
            }
          : {}),
      });
    }
    if (path.endsWith('/services/businesses/biz_photo/manage')) return ok(route, savedServices);
    return ok(route, []);
  });

  await page.goto('/vendor/businesses/biz_photo/services?create=1');
  await expect(page.getByText('Quote-only workflow:')).toBeVisible();
  await expect(page.getByLabel('Sellable rooms / units')).toHaveCount(0);
  await expect(page.getByLabel('Max Guests / Capacity')).toHaveCount(0);
  await expect(page.getByLabel('Editing Turnaround (Days)')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Quote on request' })).toBeVisible();

  await page.goto('/vendor/businesses/biz_photo/preview');
  await expect(page.getByText('Quote on request').first()).toBeVisible();
  await expect(page.getByText('Preview only · Booking unavailable')).toBeVisible();
});

test('rename/disable refresh, catalog error retry, unknown warning, and legacy alias stay consistent', async ({
  page,
}) => {
  let failCatalog = true;
  let renamed = false;

  const services = [
    {
      id: 'svc_room_old',
      businessId: 'biz_edge',
      serviceName: 'Legacy Suite',
      serviceType: 'room',
      basePriceMinor: 250000,
      currency: 'INR',
      priceUnit: 'per night',
      status: 'published',
      isAvailable: true,
      totalInventory: 3,
      attributes: { totalUnits: 3 },
    },
    {
      id: 'svc_legacy_alias',
      businessId: 'biz_edge',
      serviceName: 'Airport Transfer',
      serviceType: 'transfer',
      basePriceMinor: 120000,
      currency: 'INR',
      priceUnit: 'per trip',
      status: 'draft',
      isAvailable: false,
    },
  ];

  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path.endsWith('/auth/me')) {
      return ok(route, { user: { id: 'u1', _id: 'u1', role: 'vendor', roles: ['vendor'], name: 'QA', email: 'qa@wakeru.test' } });
    }
    if (path.includes('/vendor/session')) {
      return ok(route, { hasVendorAccount: true, vendor: { id: 'ven_1' }, role: 'vendor', authenticated: true });
    }
    if (path.includes('/platform/flags')) return ok(route, { adsEnabled: true, marketplaceEnabled: true });
    if (path.endsWith('/master/geo/countries')) return ok(route, [{ currency: 'INR' }]);
    if (path.endsWith('/vendor/businesses/biz_edge')) {
      return ok(route, { id: 'biz_edge', businessName: 'Edge Hotel', category: 'hotel', regionCode: 'IN', city: 'Goa', status: 'active', kycState: 'APPROVED_LIVE' });
    }
    if (path.endsWith('/services/catalog')) {
      if (failCatalog) {
        return route.fulfill({ status: 503, json: { success: false, message: 'Catalog temporarily unavailable' } });
      }
      const svc = url.searchParams.get('serviceType') || '';
      const activeTypes = renamed
        ? [{ slug: 'room', label: 'Boutique Suite', defaultUnit: 'per night', isActive: true, blueprintSlug: 'hotel', capabilities: ROOM_CAPS }]
        : [
            { slug: 'room', label: 'Room / Stay', defaultUnit: 'per night', isActive: true, blueprintSlug: 'hotel', capabilities: ROOM_CAPS },
            { slug: 'activity', label: 'Activity', defaultUnit: 'per person', isActive: true, blueprintSlug: 'tour_guide', capabilities: ACTIVITY_CAPS },
          ];
      const priceUnits = [
        { slug: 'per_night', value: 'per night', label: renamed ? 'Per Nightly Stay' : 'Per Night', isActive: true, serviceTypes: ['room'] },
      ];
      return ok(route, {
        regionCode: 'IN',
        version: renamed ? 'v2renamed' : 'v1init',
        source: 'database',
        businessCategory: { slug: 'hotel', mappingStatus: 'mapped' },
        serviceTypes: activeTypes,
        priceUnits,
        facilities: [],
        ...(svc === 'transfer'
          ? {
              selectedService: {
                serviceType: 'transfer',
                canonicalServiceType: 'rental_unit',
                isLegacyAlias: true,
                isKnown: true,
                isActive: true,
                isAllowedForCategory: true,
                mappingStatus: 'legacy_alias',
                warning: "Legacy service type 'transfer' is mapped to 'rental_unit' behavior.",
                blueprint: { ...ACTIVITY_BP, masterItemSlug: 'taxi' },
                capabilities: { ...ACTIVITY_CAPS, supportsTimeSlots: false },
              },
            }
          : svc === 'room'
            ? {
                selectedService: {
                  serviceType: 'room',
                  canonicalServiceType: 'room',
                  isLegacyAlias: false,
                  isKnown: true,
                  isActive: true,
                  isAllowedForCategory: true,
                  mappingStatus: 'active',
                  blueprint: HOTEL_ROOM_BP,
                  capabilities: ROOM_CAPS,
                },
              }
            : {}),
      });
    }
    if (path.endsWith('/services/businesses/biz_edge/manage')) return ok(route, services);
    return ok(route, []);
  });

  await page.goto('/vendor/businesses/biz_edge/services?create=1');
  // A legacy KYC flag without matching verification must never enable publish.
  await expect(page.getByText('Approval unconfirmed', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish Service', exact: true })).toHaveCount(0);
  // Error state shows retry button and does NOT substitute hardcoded options
  await expect(page.getByRole('button', { name: 'Retry catalog' })).toBeVisible();
  await expect(page.locator('#create-service-type')).toBeDisabled();

  // Retry succeeds with renamed label and disabled activity
  failCatalog = false;
  renamed = true;
  await page.getByRole('button', { name: 'Retry catalog' }).click();
  await expect(page.locator('#create-service-type')).toBeEnabled();
  await expect(page.locator('#create-service-type option')).toHaveCount(1);
  await expect(page.locator('#create-service-type option').first()).toHaveText('Boutique Suite');
  await expect(page.locator('#create-price-unit option[value="per night"]')).toHaveText('Per Nightly Stay');

  // Edit Service shares the exact renamed options & keeps saved key 'per night'
  await page.getByRole('row', { name: /Legacy Suite/ }).click();
  await page.getByRole('button', { name: 'Edit Service', exact: true }).click();
  await expect(page.locator('#edit-price-unit option[value="per night"]')).toHaveText('Per Nightly Stay');
  await expect(page.locator('#edit-price-unit')).toHaveValue('per night');

  // Legacy alias remains readable with compatibility warning
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('row', { name: /Airport Transfer/ }).click();
  await expect(page.getByText(/Legacy service type 'transfer'/)).toBeVisible();
});

test('service setup distinguishes delayed, unavailable and verified empty directories; retry is read-only', async ({ page }) => {
  const writes: string[] = [];
  let allowManage = false;
  let failManage = true;
  let manageReads = 0;
  let releaseManage!: () => void;
  const manageGate = new Promise<void>(resolve => { releaseManage = resolve; });
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (!['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) writes.push(path);
    if (path.endsWith('/auth/me')) return ok(route, { user: { id: 'u1', _id: 'u1', role: 'vendor', roles: ['vendor'], name: 'QA', email: 'qa@wakeru.test' } });
    if (path.includes('/vendor/session')) return ok(route, { hasVendorAccount: true, vendor: { id: 'ven_1' }, role: 'vendor', authenticated: true });
    if (path.includes('/platform/flags')) return ok(route, { adsEnabled: true, marketplaceEnabled: true });
    if (path.endsWith('/master/geo/countries')) return ok(route, [{ currency: 'INR' }]);
    if (path.endsWith('/vendor/businesses/biz_setup')) return ok(route, { id: 'biz_setup', businessName: 'Fixture Setup Hotel', category: 'hotel', regionCode: 'IN', city: 'Goa', status: 'draft', verificationStatus: 'pending' });
    if (path.endsWith('/vendor/businesses/biz_setup/services')) return ok(route, []);
    if (path.endsWith('/services/businesses/biz_setup/manage')) {
      manageReads++;
      if (!allowManage) await manageGate;
      if (failManage) return route.fulfill({ json: { success: true, data: null } });
      return ok(route, []);
    }
    if (path.endsWith('/services/catalog')) return ok(route, { regionCode: 'IN', version: 'fixture', source: 'database', businessCategory: { slug: 'hotel', mappingStatus: 'mapped' }, serviceTypes: [{ slug: 'room', label: 'Room / Stay', defaultUnit: 'per night', isActive: true, blueprintSlug: 'hotel', capabilities: ROOM_CAPS }], priceUnits: [], facilities: [] });
    return ok(route, []);
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/vendor/businesses/biz_setup/services');
  await expect(page.getByText('Checking your services…')).toBeVisible();
  await expect.poll(() => manageReads).toBeGreaterThan(0);
  await expect(page.getByRole('heading', { name: 'No services yet' })).toHaveCount(0);
  allowManage = true;
  releaseManage();
  await expect(page.getByRole('heading', { name: 'Services could not be verified' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No services yet' })).toHaveCount(0);
  failManage = false;
  await page.getByRole('button', { name: 'Retry services' }).click();
  await expect(page.getByRole('heading', { name: 'No services yet' })).toBeVisible();
  await expect(page.getByText('Saving a service does not make it publicly bookable.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'View setup checklist' })).toBeVisible();
  await page.getByRole('button', { name: 'Add first service' }).click();
  await expect(page.getByRole('heading', { name: 'Add New Service or Offering' })).toBeVisible();
  expect(writes.filter(path => /\/services(?:\/|$)/.test(path))).toEqual([]);
});
