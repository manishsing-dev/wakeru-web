import { expect, test, type Page } from '@playwright/test';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

async function authenticateAsVendor(page: Page, baseURL: string) {
  await page.context().addCookies([
    { name: 'wakeru_access_token', value: 'qa_vendor_token', url: baseURL },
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
            id: 'usr_vendor_qa',
            _id: 'usr_vendor_qa',
            role: 'vendor',
            roles: ['vendor'],
            name: 'Vendor QA',
            email: 'vendor@wakeru.test',
            photoURL: 'https://cdn.wakeru.test/original-avatar.png',
          },
        },
      }),
    }),
  );
  await page.route('**/api/v1/vendor/session**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          hasVendorAccount: true,
          vendor: {
            id: 'ven_qa',
            regionCode: 'IN',
            businessName: 'Coastal Retreats',
            email: 'vendor@wakeru.test',
            kycStatus: 'VERIFIED',
          },
          role: 'vendor',
          authenticated: true,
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
        data: { adsEnabled: true, marketplaceEnabled: true, vendorRegistrationEnabled: true },
      }),
    }),
  );
  await page.route('**/api/v1/vendor/businesses/summary**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [],
        pagination: { page: 1, limit: 50, total: 0, totalPages: 1 },
      }),
    }),
  );
}

test('WEB-33 & WEB-38: vendor payouts renders currency-aware scales and explicit error states instead of zero balances', async ({
  page,
  baseURL,
}) => {
  await authenticateAsVendor(page, baseURL!);
  let failAll = true;

  await page.route('**/api/v1/vendor/payouts**', (route) =>
    route.fulfill(
      failAll
        ? { status: 422, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'Payouts unavailable' }) }
        : {
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              success: true,
              data: {
                vendorAccountId:'ven_qa',regionCode:'IN',payoutAccount: { vendorAccountId:'ven_qa',regionCode:'IN',payoutCurrency: 'JPY', payoutSchedule: 'weekly' },
                summary: { currency:'JPY',walletBalanceMinor:'1500',pendingEscrowMinor:'2500',balanceEvidence:'recorded_ledger_only',completedEarningsMinor:null },
              },
            }),
          },
    ),
  );
  await page.route('**/api/v1/vendor/wallet**', (route) =>
    route.fulfill(
      failAll
        ? { status: 422, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'Wallet unavailable' }) }
        : {
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              success: true,
              data: { vendorAccountId:'ven_qa',currency: 'JPY', walletBalanceMinor: '1500', pendingEscrowMinor: '2500', balanceEvidence:'recorded_ledger_only', financialOperationsStatus:'review_required' },
            }),
          },
    ),
  );
  await page.route('**/api/v1/vendor/ledger**', (route) =>
    route.fulfill(
      failAll
        ? { status: 422, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'Ledger unavailable' }) }
        : {
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              success: true,
              data: {
                items: [
                  { id: 'ldg_kwd', vendorAccountId:'ven_qa',regionCode:'IN',entryType: 'ESCROW_CREDIT', amountMinor: '1234', currency: 'KWD', createdAt: '2026-12-19T10:00:00Z' },
                  { id: 'ldg_inr', vendorAccountId:'ven_qa',regionCode:'IN',entryType: 'ESCROW_CREDIT', amountMinor: '1234', currency: 'INR', createdAt: '2026-12-19T09:00:00Z' },
                ],
                pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
              },
            }),
          },
    ),
  );
  await page.route('**/api/v1/vendor/gst-statements**', (route) =>
    route.fulfill(
      failAll
        ? { status: 422, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'GST unavailable' }) }
        : {
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              success: true,
              data: { vendorAccountId:'ven_qa',currency: 'INR', totals: { grossVolumeMinor: '1234', taxTotalMinor: '222' }, sacSummary: [] },
            }),
          },
    ),
  );
  await page.route('**/api/v1/vendor/invoices**', (route) =>
    route.fulfill(
      failAll
        ? { status: 422, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'Invoices unavailable' }) }
        : {
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              success: true,
              data: [
                { id: 'inv_1', vendorAccountId:'ven_qa',regionCode:'IN',invoiceNumber: 'INV-KWD-1', currency: 'KWD', status: 'paid', issuedAt: '2026-12-19T10:00:00Z', grossAmountMinor: '1234', platformFeeMinor: '0', taxMinor: '0', netPayoutMinor: '1234', sacHsnCode: '998559' },
              ],
            }),
          },
    ),
  );

  await page.goto('/vendor/payouts');
  await expect(page.getByText('Could not load wallet ledger')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Could not load current wallet or payout totals')).toBeVisible();
  await expect(page.getByText('No Ledger Activity Yet')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Withdraw Balance/i })).toBeDisabled();
  expect(await page.locator('main').innerText()).not.toContain('₹0.00');

  failAll = false;
  const retries = page.getByRole('button', { name: /Try Again/i });
  const count = await retries.count();
  for (let i = 0; i < count; i += 1) {
    await retries.first().click();
  }
  await expect(page.getByText('INV-KWD-1')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button',{name:'Withdraw Balance'})).toBeDisabled();
  await expect(page.getByText(/Recorded ledger balances and statuses are not verified provider receipts/)).toBeVisible();
  await expect(page.getByText('Recorded completed reservation prices',{exact:true})).toBeVisible();
  await expect(page.getByText('Recorded: paid',{exact:true})).toBeVisible();
  const text = await page.locator('main').innerText();
  expect(text).toContain('1,500');
  expect(text).toContain('1.234');
  expect(text).toContain('12.34');
  expect(text).not.toMatch(/[¥￥]\s*15(\.00)?\b/);
});

test('WEB-37, WEB-39, WEB-45, WEB-46: booking inbox server pagination, error state, blank decline omission, and decline failure feedback', async ({
  page,
  baseURL,
}) => {
  await authenticateAsVendor(page, baseURL!);
  const rows = Array.from({ length: 31 }, (_, idx) => ({
    id: `bk_${idx}`,
    bookingReference: `WK-${String(idx).padStart(2, '0')}`,
    travelerName: `QA Guest ${idx}`,
    businessName: 'Coastal Villa',
    businessId:'biz_qa',serviceId:'svc_qa',regionCode:'IN',business:{id:'biz_qa',businessName:'Coastal Villa'},
    status: 'REQUESTED',
    guestCount: 2,
    currency: 'JPY',
    priceSnapshotMinor: 1500,
    checkInDate: '2026-12-25',
    checkOutDate: '2026-12-26',
    createdAt: '2026-12-19T10:00:00Z',
  }));
  let failList = true;
  let failPatch = true;
  const patchPayloads: Array<Record<string, unknown>> = [];

  await page.route('**/api/v1/vendor/booking-requests/bk_0', (route) => {
    if (route.request().method() === 'PATCH') {
      patchPayloads.push(route.request().postDataJSON() as Record<string, unknown>);
      if (failPatch) {
        return route.fulfill({
          status: 422,
          contentType: 'application/json',
          body: JSON.stringify({ success: false, message: 'Transition rejected by policy' }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { ...rows[0], status: 'DECLINED' } }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: {...rows[0],business:{...rows[0].business,vendorId:'ven_qa',regionCode:'IN'}} }),
    });
  });

  await page.route('**/api/v1/vendor/booking-requests?**', (route) => {
    if (failList) {
      return route.fulfill({
        status: 422,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, message: 'Bookings service error' }),
      });
    }
    const url = new URL(route.request().url());
    const p = Number(url.searchParams.get('page') || '1');
    const limit = Number(url.searchParams.get('limit') || '20');
    const q = (url.searchParams.get('search') || '').trim().toLowerCase();
    const filtered = q
      ? rows.filter(
          (r) =>
            r.travelerName.toLowerCase().includes(q) ||
            r.bookingReference.toLowerCase().includes(q),
        )
      : rows;
    const start = (p - 1) * limit;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: filtered.slice(start, start + limit),
        requests: filtered.slice(start, start + limit),
        pagination: {
          page: p,
          limit,
          total: filtered.length,
          totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
        },
        counts: { new: 31, upcoming: 0, past: 0 },
      }),
    });
  });

  await page.goto('/vendor/bookings');
  await expect(page.getByText('Could not load booking requests')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('No bookings in this view')).toHaveCount(0);

  failList = false;
  await page.getByRole('button', { name: /Try Again/i }).click();
  await expect(page.getByRole('tab', { name: /New · 31/i })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('table').getByText('QA Guest 0')).toBeVisible();
  expect(await page.getByRole('table').innerText()).toContain('1,500');
  expect(await page.getByRole('table').innerText()).not.toMatch(/[¥￥]\s*15(\.00)?\b/);

  // Page 2 reaches row 31 (QA Guest 30)
  await page.getByRole('button', { name: /^Next$/i }).click();
  await expect(page.getByRole('table').getByText('QA Guest 30')).toBeVisible();

  // Search hits server directly and finds QA Guest 0
  await page.getByPlaceholder(/Search guest, venue, or booking ref/i).fill('WK-00');
  await expect(page.getByRole('table').getByText('QA Guest 0')).toBeVisible();

  // WEB-45 & WEB-46: blank optional decline omits reason/vendorNote; 422 shows inline error; retry succeeds
  await page.getByRole('table').getByText('QA Guest 0').click();
  await page.getByRole('button', { name: /^Decline$/i }).click();
  await page.getByRole('button', { name: /Confirm Decline/i }).click();

  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(/Transition rejected by policy/i);
  expect(patchPayloads).toHaveLength(1);
  expect(patchPayloads[0]).not.toHaveProperty('reason');
  expect(patchPayloads[0]).not.toHaveProperty('vendorNote');

  failPatch = false;
  await page.getByRole('button', { name: /Confirm Decline/i }).click();
  await expect(page.getByRole('button', { name: /Confirm Decline/i })).toHaveCount(0);
  expect(patchPayloads).toHaveLength(2);
});

test('WEB-35, WEB-36, WEB-39: vendor support paginates 21 tickets, resets draft per thread, and shows errors', async ({
  page,
  baseURL,
}) => {
  await authenticateAsVendor(page, baseURL!);
  const tickets = Array.from({ length: 21 }, (_, idx) => ({
    id: `tkt_${idx}`,
    ticketNumber: `TKT-${String(idx).padStart(3, '0')}`,
    subject: `Support Case ${idx}`,
    description: `Description ${idx}`,
    category: 'payout',
    priority: 'normal',
    status: 'open',
    createdAt: '2026-12-19T10:00:00Z',
    updatedAt: '2026-12-19T10:00:00Z',
  }));
  let failTickets = true;

  await page.route('**/api/v1/vendor/support/tickets?**', (route) => {
    if (failTickets) {
      return route.fulfill({
        status: 422,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, message: 'Support queue unavailable' }),
      });
    }
    const url = new URL(route.request().url());
    const p = Number(url.searchParams.get('page') || '1');
    const limit = Number(url.searchParams.get('limit') || '20');
    const start = (p - 1) * limit;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: tickets.slice(start, start + limit),
        pagination: {
          page: p,
          limit,
          total: tickets.length,
          totalPages: Math.max(1, Math.ceil(tickets.length / limit)),
        },
      }),
    });
  });

  await page.route('**/api/v1/vendor/support/tickets/tkt_*', (route) => {
    const id = route.request().url().split('/').pop()!;
    const idx = Number(id.replace('tkt_', ''));
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: { ...tickets[idx], messages: [] },
      }),
    });
  });

  await page.goto('/vendor/support');
  await expect(page.getByText('Could not load support tickets')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('No Support Tickets')).toHaveCount(0);

  failTickets = false;
  await page.getByRole('button', { name: /Try Again/i }).click();
  await expect(page.getByText('Support Case 0')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Page 1 of 2 · 21 total')).toBeVisible();

  // WEB-36: draft on case 0 does NOT follow into case 1 after Escape
  await page.getByRole('button', { name: /Open Thread/i }).first().click();
  const composer = page.getByPlaceholder(/Write a reply to Wakeru Support/i);
  await expect(composer).toBeVisible();
  await composer.fill('Draft for first case');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Open Thread/i }).nth(1).click();
  await expect(composer).toHaveValue('');
  await page.keyboard.press('Escape');

  // WEB-35: reach ticket 21 on page 2, then filter change resets page to 1
  await page.getByRole('button', { name: /^Next$/i }).click();
  await expect(page.getByText('Support Case 20')).toBeVisible();
  await expect(page.getByText('Page 2 of 2 · 21 total')).toBeVisible();
  await page.getByRole('tab', { name: /^Open$/i }).click();
  await expect(page.getByText('Page 1 of 2 · 21 total')).toBeVisible();
});

test('WEB-42 & WEB-43: org load failure blocks editing; brand logo never posts to /users/profile-picture', async ({
  page,
  baseURL,
}) => {
  await authenticateAsVendor(page, baseURL!);
  let failOrg = true;
  let profilePicturePosts = 0;
  let orgLogoPosts = 0;
  let orgPatches = 0;

  await page.route('**/api/v1/users/profile-picture**', (route) => {
    profilePicturePosts += 1;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) });
  });
  await page.route('**/api/v1/vendor/organization/logo/upload', (route) => {
    orgLogoPosts += 1;
    return route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: { logoUrl: 'https://cdn.wakeru.test/org-brand.png' } }),
    });
  });
  await page.route('**/api/v1/vendor/organization', (route) => {
    if (route.request().method() === 'PATCH') {
      orgPatches += 1;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            displayName: 'Coastal Retreats',
            legalName: 'Coastal Pvt Ltd',
            slug: 'coastal-retreats',
            logoUrl: 'https://cdn.wakeru.test/org-brand.png',
            legalStatus: 'VERIFIED',
          },
        }),
      });
    }
    if (failOrg) {
      return route.fulfill({
        status: 422,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, message: 'Org read failed' }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          displayName: 'Coastal Retreats',
          legalName: 'Coastal Pvt Ltd',
          slug: 'coastal-retreats',
          legalStatus: 'VERIFIED',
        },
      }),
    });
  });

  await page.goto('/vendor/organization');
  await expect(page.getByText('Could not load organization profile')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: /Save Organization Profile/i })).toHaveCount(0);

  failOrg = false;
  await page.getByRole('button', { name: /Try Again/i }).click();
  await expect(page.locator('input[value="Coastal Retreats"]')).toBeVisible({ timeout: 15_000 });

  // Selecting logo previews locally without posting to /users/profile-picture or uploading early
  const fileInput = page.locator('input[type="file"]');
  await fileInput.setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: TINY_PNG });
  await expect(page.getByText(/Preview only/i)).toBeVisible();
  expect(profilePicturePosts).toBe(0);
  expect(orgLogoPosts).toBe(0);
  expect(orgPatches).toBe(0);

  // Saving uploads to dedicated org endpoint and then PATCHes organization
  await page.getByRole('button', { name: 'Save Organization Profile', exact: true }).click();
  await expect.poll(() => orgLogoPosts).toBe(1);
  await expect.poll(() => orgPatches).toBe(1);
  expect(profilePicturePosts).toBe(0);
});


test('WAK scoped vendor finance reads withhold mismatched owner region and denied historical data',async({page,context,baseURL})=>{
  test.skip(baseURL!=='http://localhost:3220','Isolated local fixtures only');
  let actor='actor-one',vendor='vendor-one',region='IN',sessionRegion='IN',denySession=false,denyWallet=false,wrongWallet=false,hasPayoutAccount=true;
  let financeReads=0,writeAttempts=0;
  await context.addCookies([{name:'wakeru_access_token',value:'qa_vendor_scoped_fixture',url:baseURL!}]);
  await context.addInitScript(()=>localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false})));
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(url.origin!==baseURL)return route.abort();
    if(!path.startsWith('/api/'))return route.continue();
    const ok=(data:unknown)=>route.fulfill({json:{success:true,data}});
    const denied=()=>route.fulfill({status:403,json:{success:false,message:'Synthetic ownership unavailable'}});
    if(req.method()!=='GET'){if(path.includes('/vendor/payouts')||path.includes('/vendor/wallet')||path.includes('/vendor/ledger'))writeAttempts++;return denied();}
    if(path.includes('/auth/me'))return ok({user:{id:actor,_id:actor,name:'Synthetic vendor',email:'fixture@example.test',role:'vendor',roles:['vendor'],activeMode:'vendor',preferences:{theme:'light',defaultCurrency:region==='IN'?'INR':'USD',language:'en',timezone:region==='IN'?'Asia/Kolkata':'America/New_York'}},vendor:{id:vendor,regionCode:region,email:'fixture@example.test'},hasVendorAccount:true,regionCode:region});
    if(path.includes('/readiness'))return route.fulfill({json:{ready:true}});
    if(path.includes('/vendor/session'))return denySession?denied():ok({hasVendorAccount:true,vendor:{id:vendor,regionCode:sessionRegion,email:'fixture@example.test',status:'ACTIVE'}});
    if(['/vendor/wallet','/vendor/payouts','/vendor/ledger','/vendor/gst-statements','/vendor/invoices'].some(endpoint=>path.endsWith(endpoint)))expect(req.headers()['x-region-code']).toBe(region);
    if(path.includes('/vendor/wallet')){financeReads++;if(denyWallet)return denied();return ok({vendorAccountId:wrongWallet?'foreign':vendor,currency:hasPayoutAccount?(region==='IN'?'JPY':'USD'):'INR',walletBalanceMinor:hasPayoutAccount&&vendor==='vendor-one'?'765432':'0',pendingEscrowMinor:'0',balanceEvidence:'recorded_ledger_only'});}
    if(path.includes('/vendor/payouts')){financeReads++;const currency=region==='IN'?'JPY':'USD';return ok({vendorAccountId:vendor,regionCode:region,payoutAccount:hasPayoutAccount?{id:'pa-'+vendor,vendorAccountId:vendor,regionCode:region,payoutCurrency:currency}:null,summary:{currency:hasPayoutAccount?currency:null,balanceEvidence:'recorded_ledger_only',walletBalanceMinor:hasPayoutAccount?(vendor==='vendor-one'?'765432':'0'):null,pendingEscrowMinor:hasPayoutAccount?'0':null,completedEarningsMinor:987654},recentSettlements:[]});}
    if(path.includes('/vendor/ledger')){financeReads++;return ok({items:[],total:0,page:1,limit:20});}
    if(path.includes('/vendor/gst-statements')){financeReads++;return ok({vendorAccountId:vendor,currency:'INR',totals:{grossVolumeMinor:'987654',taxTotalMinor:'1234'},sacSummary:[]});}
    if(path.includes('/vendor/invoices')){financeReads++;return ok([{id:'inv-'+vendor,vendorAccountId:vendor,regionCode:region,invoiceNumber:'INV-'+vendor,currency:'JPY',status:'paid',issuedAt:'2026-12-19T10:00:00Z',netPayoutMinor:'1000'}]);}
    if(path.includes('/vendor/businesses/summary'))return ok([]);
    return ok({});
  });
  await page.goto('/vendor/payouts');
  await expect(page.getByText('INV-vendor-one')).toBeVisible();
  await expect(page.getByText(/7,65,432/)).toBeVisible();
  expect(await page.locator('main').innerText()).not.toContain('9,876.54');
  await expect(page.getByRole('button',{name:'Withdraw Balance'})).toBeDisabled();
  denyWallet=true;
  await page.reload();
  await expect(page.getByText('Could not load current wallet or payout totals')).toBeVisible();
  expect(await page.locator('main').innerText()).not.toMatch(/7,65,432|765,432/);
  denyWallet=false;wrongWallet=true;
  await page.getByRole('button',{name:/Try Again/i}).first().click();
  await expect(page.getByText('Could not load current wallet or payout totals')).toBeVisible();
  expect(await page.locator('main').innerText()).not.toMatch(/7,65,432|765,432/);
  wrongWallet=false;denySession=true;const before=financeReads;
  await page.reload();await expect(page.getByText('Vendor finance access unavailable')).toBeVisible();
  expect(financeReads).toBe(before);
  expect(await page.locator('main').innerText()).not.toContain('INV-vendor-one');
  denySession=false;actor='actor-two';vendor='vendor-two';region='US';sessionRegion='IN';
  await page.reload();await expect(page.getByText('Vendor finance access unavailable')).toBeVisible();
  expect(financeReads).toBe(before);
  sessionRegion='US';await page.getByRole('button',{name:/Try Again/i}).click();
  await expect(page.getByText('INV-vendor-two')).toBeVisible();
  expect(await page.locator('main').innerText()).not.toContain('INV-vendor-one');
  expect(await page.locator('main').innerText()).not.toMatch(/7,65,432|765,432/);
  await expect(page.getByText(/\$0\.00/).first()).toBeVisible();
  await expect(page.getByRole('button',{name:'Withdraw Balance'})).toBeDisabled();
  hasPayoutAccount=false;await page.reload();
  await expect(page.getByText('INV-vendor-two')).toBeVisible();
  const walletRegion=page.getByRole('region',{name:'Wallet balances'});
  await expect(walletRegion.getByText('Unavailable',{exact:true})).toHaveCount(3);
  expect(await walletRegion.innerText()).not.toMatch(/(?:\$|₹)0\.00/);
  expect(writeAttempts).toBe(0);
});


test('WAK payout grouped recorded prices and provider review preserve masked existing destination',async({page,context,baseURL})=>{
  test.skip(baseURL!=='http://localhost:3220','Synthetic local fixture only');
  const writes:Record<string,unknown>[]=[];
  await context.addCookies([{name:'wakeru_access_token',value:'qa_grouped_payout_fixture',url:baseURL!}]);
  await context.addInitScript(()=>localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false})));
  const payoutAccount={id:'account-us',vendorAccountId:'vendor-us',regionCode:'US',accountHolderName:'Fixture US',iban:'****1234',bankName:'Fixture bank',swiftCode:'TESTUS11',payoutCurrency:'USD',payoutSchedule:'weekly',stripeConnectedAccountId:'recorded-provider',providerVerificationStatus:'review_required'};
  const groups={completed:[{currency:'JPY',currencyExponent:0,amountMinor:1500,count:1},{currency:'KWD',currencyExponent:3,amountMinor:1234,count:2},{currency:null,currencyExponent:null,amountMinor:null,count:1}],upcoming:[],month:[{currency:'USD',currencyExponent:2,amountMinor:null,count:2}]};
  const payout={vendorAccountId:'vendor-us',regionCode:'US',payoutAccount,summary:{currency:'USD',completedEarningsMinor:null,completedCount:4,upcomingConfirmedMinor:null,upcomingCount:0,monthEarningsMinor:null,reservationValuesByCurrency:groups,reservationValueBasis:'recorded_reservation_prices_not_verified_payment',balanceEvidence:'recorded_ledger_only',walletBalanceMinor:'0',pendingEscrowMinor:'0',providerVerificationStatus:'review_required',financialOperationsStatus:'review_required'},recentSettlements:[]};
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(url.origin!==baseURL)return route.abort();
    if(!path.startsWith('/api/'))return route.continue();
    const ok=(data:unknown)=>route.fulfill({json:{success:true,data}});
    if(path.includes('/auth/me'))return ok({user:{id:'actor-us',_id:'actor-us',name:'Fixture',email:'fixture@example.test',role:'vendor',roles:['vendor'],activeMode:'vendor',preferences:{theme:'light',language:'en',defaultCurrency:'USD',timezone:'America/New_York'}},vendor:{id:'vendor-us',regionCode:'US'},hasVendorAccount:true,regionCode:'US'});
    if(path.includes('/readiness'))return route.fulfill({json:{ready:true}});
    if(path.includes('/vendor/session'))return ok({hasVendorAccount:true,vendor:{id:'vendor-us',regionCode:'US',status:'ACTIVE',email:'fixture@example.test'}});
    if(path==='/api/v1/vendor/payouts'){if(req.method()!=='GET'){const body=req.postDataJSON();writes.push(body);Object.assign(payoutAccount,body);return ok(payout);}return ok(payout);}
    if(req.method()!=='GET')return route.fulfill({status:405,json:{success:false,message:'Synthetic only'}});
    if(path.includes('/vendor/wallet'))return ok({vendorAccountId:'vendor-us',currency:'USD',walletBalanceMinor:'0',pendingEscrowMinor:'0',balanceEvidence:'recorded_ledger_only'});
    if(path.includes('/vendor/ledger'))return ok({items:[],total:0,page:1,limit:20});
    if(path.includes('/vendor/gst-statements'))return ok({vendorAccountId:'vendor-us',currency:'USD',totals:{},sacSummary:[]});
    if(path.includes('/vendor/invoices'))return ok([]);
    return ok({});
  });
  await page.goto('/vendor/payouts');
  await expect(page.getByText('Recorded reservation price groups',{exact:true})).toBeVisible();
  await expect(page.getByText(/JPY:.*1,500.*1 reservation/)).toBeVisible();
  await expect(page.getByText(/KWD:.*1\.234.*2 reservations/)).toBeVisible();
  await expect(page.getByText('Unknown currency: Amount unavailable · 1 reservation')).toBeVisible();
  await expect(page.getByText('USD: Amount unavailable · 2 reservations')).toBeVisible();
  await expect(page.getByRole('button',{name:'Withdraw Balance'})).toBeDisabled();
  await expect(page.getByLabel('Stripe Connected Account ID (Optional)')).toHaveCount(0);
  await expect(page.getByLabel('Payout Currency',{exact:true})).toHaveCount(0);
  await expect(page.getByLabel('IBAN / Routing Account')).toHaveValue('');
  await expect(page.getByText(/A provider reference is recorded/)).toBeVisible();
  await page.getByLabel('Bank Name').fill('Fixture revised bank');
  await page.getByRole('button',{name:'Save Payout Account'}).click();
  await expect(page.getByText('Saved',{exact:true})).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({bankName:'Fixture revised bank',accountHolderName:'Fixture US'});
  for(const key of ['iban','stripeConnectedAccountId','razorpayLinkedAccountId','payoutCurrency','payoutsEnabled','kycStatus'])expect(writes[0]).not.toHaveProperty(key);
});

test('WAK vendor dashboard withholds legacy INR zero and renders only current recorded wallet denomination',async({page,baseURL})=>{
  test.skip(baseURL!=='http://localhost:3220','Synthetic local fixture only');
  await authenticateAsVendor(page,baseURL!);
  let state:'legacy'|'recorded'|'absent'|'denied'|'foreign'='legacy';
  await page.route('**/api/v1/vendor/wallet**',route=>{
    if(state==='denied')return route.fulfill({status:403,json:{success:false,message:'Synthetic wallet denial'}});
    if(state==='legacy')return route.fulfill({json:{success:true,data:{vendorAccountId:'ven_qa',currency:'INR',walletBalanceMinor:'0',pendingEscrowMinor:'0',balanceEvidence:'recorded_ledger_only'}}});
    if(state==='absent')return route.fulfill({json:{success:true,data:{vendorAccountId:'ven_qa',regionCode:'IN',accountStatus:'not_configured',currency:null,payoutCurrency:null,currencyExponent:null,walletBalanceMinor:null,pendingEscrowMinor:null,balanceEvidence:'unavailable'}}});
    return route.fulfill({json:{success:true,data:{vendorAccountId:state==='foreign'?'other-vendor':'ven_qa',regionCode:'IN',accountStatus:'recorded',currency:'JPY',payoutCurrency:'JPY',currencyExponent:0,walletBalanceMinor:'0',pendingEscrowMinor:'1500',balanceEvidence:'recorded_ledger_only',providerVerificationStatus:'review_required',financialOperationsStatus:'review_required'}}});
  });
  await page.route('**/api/v1/vendor/dashboard/summary**',route=>route.fulfill({json:{success:true,data:{todayNewRequests:0,pendingRequestsTotal:0,upcomingBookings:0,monthEarningsMinor:0,currency:'INR',financialSummaryAccess:'legacy_recorded_reservation_prices_unverified',averageRating:null,totalReviews:0,unreadMessages:0,businessesCount:0,verifiedCount:0,underReviewCount:0}}}));
  await page.route('**/api/v1/vendor/booking-requests?**',route=>route.fulfill({json:{success:true,data:[],requests:[],pagination:{page:1,limit:5,total:0,totalPages:1},counts:{new:0,upcoming:0,past:0}}}));
  await page.route('**/api/v1/vendor/organization**',route=>route.fulfill({json:{success:true,data:{displayName:'Fixture Vendor'}}}));
  await page.route('**/api/v1/vendor/bookings**',route=>route.fulfill({json:{success:true,data:[],pagination:{page:1,limit:5,total:0,totalPages:0}}}));
  const kpi=page.getByRole('region',{name:'Vendor performance summary'});
  const absent=async()=>{
    await expect(kpi.getByText('Recorded wallet',{exact:true})).toBeVisible();
    await expect(kpi.getByText('Unavailable',{exact:true}).first()).toBeVisible();
    expect(await kpi.innerText()).not.toMatch(/(?:₹|¥|\$)\s*0(?:\.00)?|1,500/);
    await expect(kpi.getByText('Ready to withdraw')).toHaveCount(0);
  };
  await page.goto('/vendor');await absent();
  state='recorded';await page.reload();
  await expect(kpi.getByText(/¥0/)).toBeVisible();
  await expect(kpi.getByText(/1,500/)).toBeVisible();
  await expect(kpi.getByText('Recorded only').first()).toBeVisible();
  state='denied';await page.reload();await absent();
  state='foreign';await page.reload();await absent();
  state='absent';await page.reload();await absent();
});

test('WAK global booking completion reviews exact fresh reservation, keeps past active separate, and never writes from inbox',async({page,baseURL})=>{
  await page.clock.setFixedTime(new Date('2026-12-27T12:00:00Z'));
  const writes:string[]=[];
  await page.route('**/api/v1/**',route=>{
    const req=route.request();
    if(!['GET','HEAD','OPTIONS'].includes(req.method())){
      writes.push(req.method()+' '+new URL(req.url()).pathname);
      return route.fulfill({status:405,json:{success:false,message:'Synthetic no mutation permitted'}});
    }
    return route.fallback();
  });
  await authenticateAsVendor(page,baseURL!);
  const reservation={id:'reservation-live',bookingRequestId:'booking-live',businessId:'biz_qa',serviceId:'svc_qa',regionCode:'IN',status:'confirmed',bookingReference:'REF-LIVE-RESERVATION',serviceName:'Fixture Stay',priceSnapshotMinor:1500,currency:'JPY',startAt:'2026-12-25T10:00:00Z',endAt:'2026-12-26T10:00:00Z'};
  const booking={id:'booking-live',businessId:'biz_qa',serviceId:'svc_qa',regionCode:'IN',bookingReference:'REF-LIVE-BOOKING',travelerName:'Fixture Awaiting Guest',businessName:'Fixture Venue',status:'accepted',priceSnapshotMinor:1500,currency:'JPY',bookingDate:'2026-12-25',startAt:'2026-12-25T10:00:00Z',endAt:'2026-12-26T10:00:00Z',createdAt:'2026-12-20T00:00:00Z',business:{id:'biz_qa',businessName:'Fixture Venue'},reservation};
  const completed={...booking,id:'booking-completed',travelerName:'Fixture Completed Guest',bookingReference:'REF-COMPLETED-BOOKING',status:'completed',completedAt:'2026-12-26T11:00:00Z',reservation:{...reservation,id:'reservation-completed',bookingRequestId:'booking-completed',status:'completed',completedAt:'2026-12-26T11:00:00Z'}};
  let detailMode:'denied'|'valid'|'wrong-owner'='denied';
  let reservationMode:'valid'|'mismatch'='valid';
  let detailReads=0,reservationReads=0,wrongListRegion=false;
  await page.route('**/api/v1/vendor/booking-requests?**',route=>{
    const url=new URL(route.request().url()),group=url.searchParams.get('statusGroup');
    const items=group==='past'?[booking,completed].map(row=>wrongListRegion?{...row,regionCode:'US'}:row):[];
    return route.fulfill({json:{success:true,data:items,requests:items,pagination:{page:1,limit:20,total:items.length,totalPages:1},counts:{new:0,upcoming:0,past:2}}});
  });
  await page.route('**/api/v1/vendor/booking-requests/booking-live',route=>{
    if(route.request().method()!=='GET'){writes.push(route.request().method()+' booking-live');return route.fulfill({status:405,json:{success:false}});}
    detailReads++;
    if(detailMode==='denied')return route.fulfill({status:403,json:{success:false,message:'Synthetic owner denied'}});
    return route.fulfill({json:{success:true,data:{...booking,business:{...booking.business,vendorId:detailMode==='wrong-owner'?'other-vendor':'ven_qa',regionCode:'IN'}}}});
  });
  await page.route('**/api/v1/vendor/reservations/reservation-live',route=>{
    if(route.request().method()!=='GET'){writes.push(route.request().method()+' reservation-live');return route.fulfill({status:405,json:{success:false}});}
    reservationReads++;
    return route.fulfill({json:{success:true,data:reservationMode==='mismatch'?{...reservation,bookingRequestId:'other-booking'}:reservation}});
  });
  await page.route('**/api/v1/vendor/businesses/biz_qa/reservations**',route=>route.fulfill({json:{success:true,data:{reservations:[reservation],pagination:{page:1,limit:20,total:1,totalPages:1}}}}));
  await page.goto('/vendor/bookings');
  await page.getByRole('tab',{name:/Past · 2/}).click();
  const awaiting=page.getByRole('row').filter({hasText:'Fixture Awaiting Guest'});
  const finished=page.getByRole('row').filter({hasText:'Fixture Completed Guest'});
  await expect(awaiting.getByText('Accepted Awaiting Completion',{exact:true})).toBeVisible();
  await expect(finished.getByText('Completed',{exact:true})).toBeVisible();
  await awaiting.getByText('Fixture Awaiting Guest').click();
  let drawer=page.getByRole('dialog');
  await expect(drawer.getByText('Booking details unavailable',{exact:true})).toBeVisible();
  await expect(drawer.getByText('Fixture Awaiting Guest',{exact:true})).toHaveCount(0);
  await expect(drawer.getByRole('button',{name:/Review reservation|Mark Completed/})).toHaveCount(0);
  detailMode='valid';
  await drawer.getByRole('button',{name:/Try Again/i}).click();
  await expect(drawer.getByRole('button',{name:'Review reservation',exact:true})).toBeVisible();
  await expect(drawer.getByRole('button',{name:'Mark Completed',exact:true})).toHaveCount(0);
  // Actual ownership changes after the rendered detail. A fresh GET must
  // reject before any reservation request or navigation.
  detailMode='wrong-owner';
  await drawer.getByRole('button',{name:'Review reservation',exact:true}).click();
  await expect(page.getByText('Reservation review unavailable',{exact:true})).toBeVisible();
  await expect(drawer.getByText('Booking details unavailable',{exact:true})).toBeVisible();
  expect(reservationReads).toBe(0);
  detailMode='valid';
  await drawer.getByRole('button',{name:/Try Again/i}).click();
  await expect(drawer.getByRole('button',{name:'Review reservation',exact:true})).toBeVisible();
  reservationMode='mismatch';
  await drawer.getByRole('button',{name:'Review reservation',exact:true}).click();
  await expect.poll(()=>reservationReads).toBe(1);
  await expect(drawer.getByRole('button',{name:'Review reservation',exact:true})).toBeEnabled();
  expect(new URL(page.url()).pathname).toBe('/vendor/bookings');
  reservationMode='valid';
  await drawer.getByRole('button',{name:'Review reservation',exact:true}).click();
  await expect(page).toHaveURL(/\/vendor\/businesses\/biz_qa\/reservations\?reservationId=reservation-live/);
  drawer=page.getByRole('dialog');
  await expect(drawer.getByText('REF-LIVE-RESERVATION',{exact:true})).toBeVisible();
  await expect(drawer.getByRole('button',{name:'Check-In Complete',exact:true})).toBeEnabled();
  expect(detailReads).toBeGreaterThanOrEqual(5);
  expect(reservationReads).toBeGreaterThanOrEqual(3);
  wrongListRegion=true;
  await page.goto('/vendor/bookings');
  await page.getByRole('tab',{name:/Past · 2/}).click();
  await expect(page.getByText('Could not load booking requests',{exact:true})).toBeVisible();
  await expect(page.getByText('Fixture Awaiting Guest',{exact:true})).toHaveCount(0);
  expect(writes).toEqual([]);
});

test('WAK dashboard scoped actual business counts, restricted preview withheld, and exact primary approval review',async({page,baseURL})=>{
  test.skip(baseURL!=='http://localhost:3220','Isolated fixture only');
  await page.clock.setFixedTime(new Date('2026-12-27T12:00:00Z'));
  await authenticateAsVendor(page,baseURL!);
  const raw={todayNewRequests:0,pendingRequestsTotal:0,upcomingBookings:0,monthEarningsMinor:0,currency:'INR',financialSummaryAccess:'legacy_recorded_reservation_prices_unverified',averageRating:null,totalReviews:0,unreadMessages:0,businessesCount:2,verifiedCount:1,underReviewCount:1};
  let summaryMode:'primary'|'restricted'|'denied'='primary',sessionRegion='IN',detailMode:'foreign'|'valid'='foreign';
  let fullReads=0,summaryReads=0,previewReads=0,detailReads=0,sessionReads=0;
  const previewRegions:string[]=[];
  const patches:Array<{key:string,region:string,body:Record<string,unknown>}>=[];
  const booking={id:'dashboard-booking',businessId:'biz_qa',serviceId:'svc_qa',regionCode:'IN',bookingReference:'DASHBOARD-BOOKING',travelerName:'Dashboard Fixture Guest',businessName:'Fixture Venue',status:'pending',priceSnapshotMinor:1500,currency:'JPY',bookingDate:'2026-12-28',checkInDate:'2026-12-28',checkOutDate:'2026-12-29',startAt:'2026-12-28T10:00:00Z',endAt:'2026-12-29T10:00:00Z',expiresAt:'2026-12-28T00:00:00Z',createdAt:'2026-12-26T00:00:00Z',updatedAt:'2026-12-26T12:00:00Z',business:{id:'biz_qa',businessName:'Fixture Venue'}};
  let currentStatus='pending',updatedAt=booking.updatedAt;
  await page.route('**/api/v1/vendor/session**',route=>{sessionReads++;return route.fulfill({json:{success:true,data:{hasVendorAccount:true,vendor:{id:'ven_qa',regionCode:sessionRegion,businessName:'Fixture Venue',email:'fixture@wakeru.test',kycStatus:'VERIFIED'}}}});});
  await page.route('**/api/v1/vendor/dashboard',route=>{fullReads++;return route.fulfill({status:503,json:{success:false,message:'Full dashboard must not be fetched for badge'}});});
  await page.route('**/api/v1/vendor/dashboard/summary**',route=>{
    summaryReads++;
    if(summaryMode==='denied')return route.fulfill({status:403,json:{success:false,message:'Synthetic dashboard access denied'}});
    const data=summaryMode==='restricted'?{...raw,financialSummaryAccess:'restricted',monthEarningsMinor:null,currency:null,businessesCount:1,verifiedCount:1,underReviewCount:0}:raw;
    return route.fulfill({json:{success:true,data}});
  });
  await page.route('**/api/v1/vendor/wallet**',route=>route.fulfill({json:{success:true,data:{vendorAccountId:'ven_qa',regionCode:'IN',accountStatus:'not_configured',currency:null,payoutCurrency:null,currencyExponent:null,walletBalanceMinor:null,pendingEscrowMinor:null,balanceEvidence:'unavailable'}}}));
  await page.route('**/api/v1/vendor/organization**',route=>route.fulfill({json:{success:true,data:{displayName:'Fixture Vendor'}}}));
  await page.route('**/api/v1/vendor/booking-requests?**',route=>{
    const req=route.request(),url=new URL(req.url()),limit=Number(url.searchParams.get('limit')||20),group=url.searchParams.get('statusGroup');
    if(limit===5){previewReads++;previewRegions.push(req.headers()['x-region-code']);}
    const rows=currentStatus==='pending'&&group==='new'?[{...booking,status:currentStatus,updatedAt}]:[];
    return route.fulfill({json:{success:true,data:rows,requests:rows,pagination:{page:1,limit,total:rows.length,totalPages:1},counts:{new:currentStatus==='pending'?1:0,upcoming:0,past:0}}});
  });
  await page.route('**/api/v1/vendor/booking-requests/dashboard-booking',route=>{
    const req=route.request();
    if(req.method()==='PATCH'){
      patches.push({key:req.headers()['idempotency-key'],region:req.headers()['x-region-code'],body:req.postDataJSON()});
      currentStatus='accepted';updatedAt='2026-12-27T12:00:00Z';
      return route.fulfill({json:{success:true,data:{id:booking.id,businessId:booking.businessId,serviceId:booking.serviceId,regionCode:'IN',status:currentStatus}}});
    }
    detailReads++;
    return route.fulfill({json:{success:true,data:{...booking,status:currentStatus,updatedAt,business:{...booking.business,vendorId:detailMode==='foreign'?'other-vendor':'ven_qa',regionCode:'IN'}}}});
  });
  const kpi=page.getByRole('region',{name:'Vendor performance summary'});
  const listings=()=>kpi.getByText('Listings',{exact:true}).locator('xpath=../..');
  const requests=()=>kpi.getByText('New requests',{exact:true}).locator('xpath=../..');
  await page.goto('/vendor');
  await expect(listings().getByText('2',{exact:true})).toBeVisible();
  await expect(listings().getByText('1 verified',{exact:true})).toBeVisible();
  await expect(requests().getByText('Unavailable',{exact:true}).first()).toBeVisible();
  await expect(page.getByRole('heading',{name:'Recent booking requests'})).toBeVisible();
  await expect(page.getByRole('table',{name:'Incoming booking requests'}).getByText('Dashboard Fixture Guest')).toBeVisible();
  expect(previewReads).toBeGreaterThan(0);expect(previewRegions.every(region=>region==='IN')).toBe(true);
  const beforeRestricted=previewReads;
  summaryMode='restricted';
  await page.reload();
  await expect(listings().getByText('1',{exact:true})).toBeVisible();
  await expect(page.getByText('Booking preview unavailable for this current role.')).toBeVisible();
  await expect(page.getByText('Dashboard Fixture Guest',{exact:true})).toHaveCount(0);
  expect(previewReads).toBe(beforeRestricted);
  // Restore exact primary current scope; stale detail owner must not send
  // approval from the scoped list preview.
  summaryMode='primary';
  await page.reload();
  await expect(page.getByRole('heading',{name:'Recent booking requests'})).toBeVisible();
  const row=page.getByRole('table',{name:'Incoming booking requests'}).getByRole('row').filter({hasText:'Dashboard Fixture Guest'});
  await row.getByRole('button',{name:'Approve',exact:true}).click();
  await expect(page).toHaveURL(/\/vendor\/bookings$/);
  expect(patches).toHaveLength(0);
  detailMode='valid';
  await page.goto('/vendor');
  await expect(page.getByRole('heading',{name:'Recent booking requests'})).toBeVisible();
  await page.getByRole('table',{name:'Incoming booking requests'}).getByRole('row').filter({hasText:'Dashboard Fixture Guest'}).getByRole('button',{name:'Approve',exact:true}).click();
  await expect(page.getByText('Booking request accepted.',{exact:true})).toBeVisible();
  expect(patches).toHaveLength(1);
  expect(patches[0].body).toEqual({action:'accept',status:'ACCEPTED'});
  expect(patches[0].key).toMatch(/^[0-9a-f-]{36}$/i);expect(patches[0].region).toBe('IN');
  expect(detailReads).toBeGreaterThanOrEqual(3);
  await page.waitForLoadState('networkidle');
  const beforeDenied=previewReads,summaryBeforeDenied=summaryReads;
  summaryMode='denied';await page.reload();
  await expect.poll(()=>summaryReads).toBeGreaterThan(summaryBeforeDenied);
  await expect(listings().getByText('Unavailable',{exact:true}).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByText('Dashboard Fixture Guest',{exact:true})).toHaveCount(0);
  expect(previewReads).toBe(beforeDenied);
  const beforeWrongScope=summaryReads,beforeSession=sessionReads;
  summaryMode='primary';sessionRegion='US';await page.reload();
  await expect.poll(()=>sessionReads).toBeGreaterThan(beforeSession);
  await expect(listings().getByText('Unavailable',{exact:true}).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(summaryReads).toBe(beforeWrongScope);
  expect(previewReads).toBe(beforeDenied);
  expect(fullReads).toBe(0);
  expect(patches).toHaveLength(1);
});
