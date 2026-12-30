import { expect, test, type Page } from '@playwright/test';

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
          },
        },
      }),
    }),
  );
  // Vendor fixtures use a verified, account-scoped non-essential rejection.
  // Anonymous localStorage consent is intentionally not the account's receipt.
  await page.route('**/api/v1/users/consent', (route) => {
    expect(route.request().method()).toBe('GET');
    return route.fulfill({ json: { success: true, data: { consent: {
      essential: true, location: false, camera: false, contacts: false,
      marketing: false, analytics: false, hasRecordedDecision: true,
      source: 'settings', updatedAt: '2026-12-28T00:00:00.000Z',
    } } } });
  });
  await page.route('**/api/v1/vendor/session**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          hasVendorAccount: true,
          vendor: { id: 'ven_qa', regionCode:'IN',businessName: 'Coastal Retreats', email: 'vendor@wakeru.test' },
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
      body: JSON.stringify({ success: true, data: { adsEnabled: true, marketplaceEnabled: true } }),
    }),
  );
  await page.route(/\/api\/v1\/vendor\/businesses\/biz_qa(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          id: 'biz_qa',
          businessName: 'Coastal QA Villa',
          category: 'stays',
          city: 'Goa',
          status: 'active',
          verificationStatus: 'verified',
          kycState: 'APPROVED_LIVE',
        },
      }),
    }),
  );
}

test('WEB-55: vendor lead counters and actions normalize both casings and send lowercase status updates', async ({
  page,
  baseURL,
}) => {
  await authenticateAsVendor(page, baseURL!);
  const patches: Array<{ id: string; body: Record<string, unknown> }> = [];
  let failNext = false;
  const leads = [
    { id: 'l1', businessId: 'biz_qa', travelerName: 'Lower New', interactionType: 'enquiry', status: 'new', createdAt: '2026-12-19T08:00:00Z' },
    { id: 'l2', businessId: 'biz_qa', travelerName: 'Upper New', interactionType: 'enquiry', status: 'NEW', createdAt: '2026-12-19T08:05:00Z' },
    { id: 'l3', businessId: 'biz_qa', travelerName: 'Lower Contacted', interactionType: 'call', status: 'contacted', createdAt: '2026-12-19T08:10:00Z' },
    { id: 'l4', businessId: 'biz_qa', travelerName: 'Upper Contacted', interactionType: 'whatsapp', status: 'CONTACTED', createdAt: '2026-12-19T08:15:00Z' },
    { id: 'l5', businessId: 'biz_qa', travelerName: 'Lower Interested', interactionType: 'enquiry', status: 'interested', createdAt: '2026-12-19T08:20:00Z' },
    { id: 'l6', businessId: 'biz_qa', travelerName: 'Upper Converted', interactionType: 'enquiry', status: 'CONVERTED', createdAt: '2026-12-19T08:25:00Z' },
    { id: 'l7', businessId: 'biz_qa', travelerName: 'Lower Closed', interactionType: 'directions', status: 'closed', createdAt: '2026-12-19T08:30:00Z' },
  ];

  await page.route('**/api/v1/vendor/businesses/biz_qa/leads**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: leads,
        leads,
        pagination: { page: 1, limit: 50, total: leads.length, totalPages: 1 },
      }),
    }),
  );

  await page.route('**/api/v1/vendor/leads/*/status', (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    const match = route.request().url().match(/\/leads\/([^/]+)\/status/);
    const leadId = match?.[1] || '';
    patches.push({ id: leadId, body });
    if (failNext) {
      failNext = false;
      return route.fulfill({
        status: 422,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, message: 'Lead update rejected' }),
      });
    }
    const target = leads.find((l) => l.id === leadId);
    if (target) target.status = String(body.status);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: target }),
    });
  });

  await page.goto('/vendor/businesses/biz_qa/leads');
  await expect(page.getByText('2 new to review')).toBeVisible();
  const filtersButton = page.getByRole('button', { name: /^Filters(?: \d+)?$/i });
  const filters = page.getByRole('dialog', { name: 'Filters', exact: true });
  await filtersButton.click();
  await expect(filters.getByRole('button', { name: /new 2/i })).toBeVisible();
  await expect(filters.getByRole('button', { name: /contacted 2/i })).toBeVisible();
  await expect(filters.getByRole('button', { name: /interested 1/i })).toBeVisible();
  await expect(filters.getByRole('button', { name: /converted 1/i })).toBeVisible();
  await expect(filters.getByRole('button', { name: /closed 1/i })).toBeVisible();
  await filters.getByRole('button', { name: /new 2/i }).click();
  await filters.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByRole('table').getByText('Lower New')).toBeVisible();
  await expect(page.getByRole('table').getByText('Upper New')).toBeVisible();
  await expect(page.getByRole('table').getByText('Lower Contacted')).toHaveCount(0);
  await filtersButton.click();
  await filters.getByRole('button', { name: 'Reset', exact: true }).click();
  await filters.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByRole('table').getByText('Lower Contacted')).toBeVisible();

  // Lowercase 'new' exposes Mark contacted, sends lowercase 'contacted', handles failure then retry
  await page.getByRole('table').getByText('Lower New').click();
  const dialog = page.getByRole('dialog', { name: 'Lower New', exact: true });
  failNext = true;
  await dialog.getByRole('button', { name: 'Mark contacted', exact: true }).click();
  await expect.poll(() => patches.length).toBe(1);
  expect(patches[0]).toEqual({ id: 'l1', body: { status: 'contacted' } });
  await expect(dialog.getByRole('alert')).toContainText(/Lead update rejected/i);

  // Retry succeeds and updates counts
  await dialog.getByRole('button', { name: 'Mark contacted', exact: true }).click();
  await expect.poll(() => patches.length).toBe(2);
  expect(patches[1]).toEqual({ id: 'l1', body: { status: 'contacted' } });
  await expect(dialog.getByRole('button', { name: 'Mark converted', exact: true })).toBeEnabled();
  await dialog.getByRole('button', { name: 'Close details', exact: true }).click();
  await filtersButton.click();
  await expect(filters.getByRole('button', { name: /new 1/i })).toBeVisible();
  await expect(filters.getByRole('button', { name: /contacted 3/i })).toBeVisible();
  await filters.getByRole('button', { name: 'Done', exact: true }).click();

  // Now 'Lower New' is contacted and can be converted with lowercase 'converted'
  await page.getByRole('table').getByText('Lower New').click();
  await dialog.getByRole('button', { name: 'Mark converted', exact: true }).click();
  await expect.poll(() => patches.length).toBe(3);
  expect(patches[2]).toEqual({ id: 'l1', body: { status: 'converted' } });
  await expect(dialog.getByRole('button', { name: 'Mark converted', exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Close details', exact: true }).click();
  await filtersButton.click();
  await expect(filters.getByRole('button', { name: /converted 2/i })).toBeVisible();
  await filters.getByRole('button', { name: 'Done', exact: true }).click();
});

test('WEB-56: property lead search and totals load all 21 leads across pages and find GuestQA20', async ({
  page,
  baseURL,
}) => {
  await authenticateAsVendor(page, baseURL!);
  const allLeads = Array.from({ length: 21 }, (_, idx) => ({
    id: `lead_${idx}`,
    businessId: 'biz_qa',
    travelerName: `GuestQA${idx}`,
    interactionType: 'enquiry',
    status: idx === 20 ? 'new' : 'contacted',
    createdAt: `2026-12-19T08:${String(idx).padStart(2, '0')}:00Z`,
  }));

  await page.route('**/api/v1/vendor/businesses/biz_qa/leads**', (route) => {
    const url = new URL(route.request().url());
    const p = Number(url.searchParams.get('page') || 1);
    const slice = p === 1 ? allLeads.slice(0, 20) : allLeads.slice(20);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: slice,
        leads: slice,
        pagination: { page: p, limit: 20, total: 21, totalPages: 2 },
      }),
    });
  });

  await page.goto('/vendor/businesses/biz_qa/leads');
  await expect(page.getByText(/1–20 of 21 matching inquiries \(21 total\)/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeEnabled();

  // Navigate to page 2 reaches GuestQA20
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('table').getByText('GuestQA20')).toBeVisible();

  // Searching from page 2 resets back to page 1 and matches across all 21
  await page.getByLabel('Search customer inquiries').fill('GuestQA20');
  await expect(page.getByRole('table').getByText('GuestQA20')).toBeVisible();
  await expect(page.getByText(/1–1 of 1 matching inquiries \(21 total\)/i)).toBeVisible();
});

test('WEB-57: review inbox pages through all 11 reviews, finds unanswered review 11, and updates counts on reply', async ({
  page,
  baseURL,
}) => {
  await authenticateAsVendor(page, baseURL!);
  const allReviews = Array.from({ length: 11 }, (_, idx) => ({
    id: `rev_${idx + 1}`,
    businessId: 'biz_qa',
    rating: idx === 10 ? 1 : 5,
    title: idx === 10 ? 'Needs attention' : `Great stay ${idx + 1}`,
    comment: idx === 10 ? 'Cold water in shower' : 'Loved the stay',
    travelerHash: `hash_guest_${idx + 1}`,
    vendorReply: idx === 10 ? null : 'Thank you!',
    createdAt: `2026-12-19T07:${String(idx).padStart(2, '0')}:00Z`,
  }));

  await page.route('**/api/v1/vendor/businesses/biz_qa/reviews**', (route) => {
    const url = new URL(route.request().url());
    const p = Number(url.searchParams.get('page') || 1);
    const slice = p === 1 ? allReviews.slice(0, 10) : allReviews.slice(10);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: slice,
        reviews: slice,
        pagination: { page: p, limit: 10, total: 11, totalPages: 2 },
      }),
    });
  });

  await page.route('**/api/v1/vendor/reviews/rev_11/reply', (route) => {
    const body = route.request().postDataJSON() as { replyText?: string; reply?: string };
    allReviews[10].vendorReply = body.replyText || body.reply || 'Resolved';
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: allReviews[10] }),
    });
  });

  await page.goto('/vendor/businesses/biz_qa/reviews');
  await expect(page.getByRole('button', { name: /All reviews 11/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /Needs reply 1/i })).toBeVisible();
  await expect(page.getByText(/4\.6 \/ 5/)).toBeVisible();

  await page.getByRole('button', { name: /Needs reply 1/i }).click();
  await expect(page.getByRole('table').getByText('Needs attention')).toBeVisible();
  await page.getByRole('table').getByText('Needs attention').click();
  await page.getByLabel(/Respond to this review/i).fill('Sorry about that, plumber fixed it!');
  await page.getByRole('button', { name: 'Post reply', exact: true }).click();
  await expect(page.getByRole('button', { name: /Needs reply 0/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /Replied 11/i })).toBeVisible();
});

test('WEB-58, WEB-59, WEB-60: reservations paginate all 21 stays, restrict completion to eligible statuses, and surface rejection with retry', async ({
  page,
  baseURL,
}) => {
  await authenticateAsVendor(page, baseURL!);
  const reservations: Array<Record<string, unknown>> = [
    ...Array.from({ length: 18 }, (_, idx) => ({
      id: `res_done_${idx + 1}`,
      businessId: 'biz_qa',
      serviceName: `Past Stay ${idx + 1}`,
      status: idx === 0 ? 'COMPLETED' : 'completed',
      priceSnapshotMinor: 250000,
      currency: 'INR',
    })),
    {
      id: 'res_cancelled',
      businessId: 'biz_qa',
      serviceName: 'Cancelled Stay',
      status: 'cancelled',
      priceSnapshotMinor: 250000,
      currency: 'INR',
    },
    {
      id: 'res_confirmed_upper',
      businessId: 'biz_qa',
      serviceName: 'Upper Confirmed Stay',
      status: 'CONFIRMED',
      priceSnapshotMinor: 350000,
      currency: 'INR',
    },
    {
      id: 'res_arrival_21',
      businessId: 'biz_qa',
      serviceName: 'Current Arrival 21',
      status: 'confirmed',
      priceSnapshotMinor: 450000,
      currency: 'INR',
    },
  ];
  for(const row of reservations)Object.assign(row,{regionCode:'IN',serviceId:'svc-'+row.id,bookingRequestId:'booking-'+row.id,bookingReference:'REF-'+row.id,startAt:'2026-12-28T10:00:00Z',digitalKey:{pin:'SYNTHETIC_KEY'},fulfillmentPayload:{vaultPin:'SYNTHETIC_PIN',qrReference:'SYNTHETIC_QR',wifiSsid:'SYNTHETIC_WIFI'}});

  await page.route('**/api/v1/vendor/businesses/biz_qa/reservations**', (route) => {
    const url = new URL(route.request().url());
    const p = Number(url.searchParams.get('page') || 1);
    const slice = p === 1 ? reservations.slice(0, 20) : reservations.slice(20);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          reservations: slice,
          pagination: { page: p, limit: 20, total: 21, totalPages: 2 },
        },
      }),
    });
  });

  await page.route(/\/api\/v1\/vendor\/reservations\/([^/]+)$/, (route) => {
    const idMatch = route.request().url().match(/\/reservations\/([^/?]+)/);
    const row = reservations.find((r) => r.id === idMatch?.[1]);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: row }),
    });
  });

  let rejectComplete = true;
  let completeCalls = 0;
  await page.route(/\/api\/v1\/vendor\/reservations\/([^/]+)\/complete$/, (route) => {
    completeCalls += 1;
    const idMatch = route.request().url().match(/\/reservations\/([^/]+)\/complete/);
    const row = reservations.find((r) => r.id === idMatch?.[1]);
    if (rejectComplete) {
      rejectComplete = false;
      return route.fulfill({
        status: 422,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, message: 'Cannot complete right now' }),
      });
    }
    if (row) Object.assign(row,{status:'completed',completedAt:'2026-12-27T00:00:00Z'});
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: row }),
    });
  });

  await page.goto('/vendor/businesses/biz_qa/reservations');
  await expect(page.getByText('Showing 1–20 of 21 reservations')).toBeVisible();
  expect(await page.locator('main').innerText()).not.toMatch(/SYNTHETIC_(KEY|PIN|QR|WIFI)|Pass:/);

  // WEB-59: completed, COMPLETED, and cancelled rows must NOT expose Check-In Complete
  await expect(page.getByRole('row', { name: /res_done_1\b/ }).getByRole('button', { name: 'Check-In Complete' })).toHaveCount(0);
  await expect(page.getByRole('row', { name: /res_done_2\b/ }).getByRole('button', { name: 'Check-In Complete' })).toHaveCount(0);
  await expect(page.getByRole('row', { name: /res_cancelled\b/ }).getByRole('button', { name: 'Check-In Complete' })).toHaveCount(0);
  await expect(page.getByRole('row', { name: /res_confirmed_upper\b/ }).getByRole('button', { name: 'Check-In Complete' })).toBeVisible();

  // Cancelled detail drawer also hides Check-In Complete
  await page.getByRole('row', { name: /res_cancelled\b/ }).getByRole('button', { name: 'Details' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Check-In Complete' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Close' }).first().click();

  // WEB-58: Page 2 reaches reservation 21
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Showing 21–21 of 21 reservations')).toBeVisible();
  const arrivalRow = page.getByRole('row', { name: /res_arrival_21\b/ });
  await expect(arrivalRow).toBeVisible();

  // WEB-60: rejected completion shows alert, preserves 'confirmed', and succeeds on retry via detail drawer
  await arrivalRow.getByRole('button', { name: 'Check-In Complete' }).click();
  await expect.poll(() => completeCalls).toBe(1);
  await expect(page.getByRole('main').getByRole('alert')).toContainText(/Cannot complete right now/i);
  await expect(arrivalRow.getByText('confirmed', { exact: true })).toBeVisible();

  await arrivalRow.getByRole('button', { name: 'Details' }).click();
  await dialog.getByRole('button', { name: 'Check-In Complete' }).click();
  await expect.poll(() => completeCalls).toBe(2);
  await expect(arrivalRow.getByText('completed', { exact: true })).toBeVisible();
  await expect(arrivalRow.getByRole('button', { name: 'Check-In Complete' })).toHaveCount(0);
});

test('WAK vendor reservation access canaries withheld; malformed or uncertain completion never fabricates terminal status',async({page,baseURL})=>{
  test.skip(baseURL!=='http://localhost:3220','Synthetic loopback only');
  await authenticateAsVendor(page,baseURL!);
  const rows=[
    {id:'reservation-canary',businessId:'biz_qa',regionCode:'IN',serviceId:'svc-1',bookingRequestId:'booking-1',bookingReference:'QA-REFERENCE',serviceName:'Safe Fixture Stay',status:'confirmed',startAt:'2026-12-28T10:00:00Z',priceSnapshotMinor:0,currency:'JPY',digitalKey:{pin:'SYNTHETIC_KEY'},fulfillmentPayload:{mode:'VAULT_UNLOCK',vaultPin:'SYNTHETIC_PIN',wifiSsid:'SYNTHETIC_WIFI',qrReference:'SYNTHETIC_QR'}},
    {id:'internal-no-ref',businessId:'biz_qa',regionCode:'IN',serviceId:'svc-2',bookingRequestId:'booking-2',serviceName:'Unknown Quote Fixture',status:'confirmed',digitalKey:{pin:'SYNTHETIC_OTHER'},fulfillmentPayload:{mode:'QR_CHECKIN',qrReference:'SYNTHETIC_OTHER_QR'}},
  ];
  let denyDetail=false,wrongList=false;
  const completionCalls:string[]=[];
  await page.route('**/api/v1/vendor/businesses/biz_qa/reservations**',route=>route.fulfill({json:{success:true,data:{reservations:wrongList?rows.map(row=>({...row,regionCode:'US'})):rows,pagination:{page:1,limit:20,total:2,totalPages:1}}}}));
  await page.route(/\/api\/v1\/vendor\/reservations\/([^/]+)$/,route=>{
    const id=route.request().url().match(/\/reservations\/([^/?]+)/)?.[1];
    if(denyDetail)return route.fulfill({status:403,json:{success:false,message:'Synthetic ownership denied'}});
    return route.fulfill({json:{success:true,data:rows.find(row=>row.id===id)}});
  });
  await page.route(/\/api\/v1\/vendor\/reservations\/([^/]+)\/complete$/,route=>{
    const id=route.request().url().match(/\/reservations\/([^/]+)\/complete/)?.[1]??'unknown';
    completionCalls.push(id);
    if(id==='reservation-canary')return route.fulfill({json:{success:true,data:{...rows[0],id:'booking-1',status:'completed',completedAt:'2026-12-27T00:00:00Z'}}});
    return route.fulfill({status:503,json:{success:false,message:'Synthetic uncertain result'}});
  });
  await page.goto('/vendor/businesses/biz_qa/reservations');
  const safeRow=page.getByRole('row',{name:/Safe Fixture Stay/}),unknownRow=page.getByRole('row',{name:/Unknown Quote Fixture/});
  await expect(safeRow.getByText('Reservation ref: QA-REFERENCE')).toBeVisible();
  await expect(safeRow.getByText(/¥0/)).toBeVisible();
  await expect(unknownRow.getByText('Reference unavailable')).toBeVisible();
  await expect(unknownRow.getByText('Amount unavailable')).toBeVisible();
  expect(await page.locator('main').innerText()).not.toMatch(/SYNTHETIC_|Pass:|internal-no-ref|₹0\.00/);
  await safeRow.getByRole('button',{name:'Details'}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.getByText('QA-REFERENCE',{exact:true})).toBeVisible();
  expect(await dialog.innerText()).not.toMatch(/SYNTHETIC_|Access PIN|Pass:/);
  await dialog.getByRole('button',{name:'Close'}).first().click();
  denyDetail=true;await safeRow.getByRole('button',{name:'Details'}).click();
  await expect(dialog.getByText('Reservation details unavailable',{exact:true})).toBeVisible();
  expect(await dialog.innerText()).not.toMatch(/QA-REFERENCE|SYNTHETIC_|¥0/);
  await dialog.getByRole('button',{name:'Close'}).first().click();denyDetail=false;
  await safeRow.getByRole('button',{name:'Check-In Complete'}).click();
  await expect(safeRow.getByText('confirmed',{exact:true})).toBeVisible();
  await expect(safeRow.getByRole('button',{name:'Completion needs review'})).toBeDisabled();
  expect(completionCalls).toEqual(['reservation-canary']);
  await unknownRow.getByRole('button',{name:'Check-In Complete'}).click();
  await expect(unknownRow.getByRole('button',{name:'Completion needs review'})).toBeDisabled();
  expect(completionCalls).toEqual(['reservation-canary','internal-no-ref']);
  wrongList=true;await page.reload();await expect(page.getByText('Could not load reservations',{exact:true})).toBeVisible();
  expect(await page.locator('main').innerText()).not.toMatch(/QA-REFERENCE|SYNTHETIC_|¥0/);
  expect(completionCalls).toEqual(['reservation-canary','internal-no-ref']);
});

test('vendor inquiry proof rejects incomplete and cross-listing records and confirms only the exact status update', async ({page, baseURL}) => {
  await authenticateAsVendor(page, baseURL!);
  await page.setViewportSize({width:390,height:844});
  const row = {
    id:'lead-proof',businessId:'biz_qa',regionCode:'IN',travelerName:'Synthetic guest',
    travelerEmail:'guest-proof@example.test',travelerPhone:'+91 98765 43210',
    status:'NEW',interactionType:'availability_request',createdAt:'2026-12-27T07:00:00Z',
    travelerContext:{enquiryNote:'Is a room still available?'},vendorNotes:'Internal team note',
  };
  let mode: 'failed'|'incomplete'|'valid'|'empty' = 'failed';
  let updates = 0;
  await page.route('**/api/v1/vendor/businesses/biz_qa/leads**', route => {
    const p = Number(new URL(route.request().url()).searchParams.get('page') || 1);
    if (mode === 'failed') return route.fulfill({json:{success:false,data:[row]}});
    if (mode === 'incomplete') return route.fulfill({json:{
      success:true, data:[row], pagination:{page:p,limit:1,total:2,totalPages:2},
    }});
    const data = mode === 'empty' ? [] : [row];
    return route.fulfill({json:{success:true,data,leads:data,pagination:{page:p,limit:50,total:data.length,totalPages:data.length?1:0}}});
  });
  await page.route('**/api/v1/vendor/leads/*/status', route => {
    updates++;
    expect(route.request().postDataJSON()).toEqual({status:'contacted'});
    mode = 'failed';
    return route.fulfill({json:{success:true,data:{...row,id:'wrong-lead',status:'contacted'}}});
  });
  await page.goto('/vendor/businesses/biz_qa/leads');
  await expect(page.getByText('Inquiry counts unavailable')).toBeVisible();
  await expect(page.getByText('Could not load traveler inquiries')).toBeVisible();
  await expect(page.getByText('No inquiries yet')).toHaveCount(0);
  await expect(page.getByText('Synthetic guest')).toHaveCount(0);
  mode='incomplete';
  await page.getByRole('button',{name:'Retry inquiries'}).click();
  await expect(page.getByText('Could not load traveler inquiries')).toBeVisible();
  await expect(page.getByText('Synthetic guest')).toHaveCount(0);
  expect(updates).toBe(0);
  mode='valid';
  await page.getByRole('button',{name:'Retry inquiries'}).click();
  await expect(page.getByText('1 new to review')).toBeVisible();
  await page.getByRole('row',{name:/Synthetic guest/}).click();
  const dialog=page.getByRole('dialog',{name:'Synthetic guest',exact:true});
  await expect(dialog.getByText('Is a room still available?',{exact:true})).toBeVisible();
  await expect(dialog.getByText('Recorded notes')).toBeVisible();
  await expect(dialog.getByText('Internal team note')).toBeVisible();
  await expect(dialog.getByRole('link',{name:'WhatsApp'})).toHaveAttribute('href','https://wa.me/919876543210');
  await dialog.getByRole('button',{name:'Mark contacted'}).click();
  await expect(page.getByText('Inquiry counts unavailable')).toBeVisible();
  await expect(page.getByText('Could not load traveler inquiries')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Synthetic guest')).toHaveCount(0);
  await expect(page.getByText('guest-proof@example.test')).toHaveCount(0);
  await expect(page.getByText('1 new to review')).toHaveCount(0);
  expect(updates).toBe(1);
  mode='empty';
  await page.getByRole('button',{name:'Retry inquiries'}).click();
  await expect(page.getByText('No inquiries yet')).toBeVisible();
  await expect(page.getByText('0 new to review')).toBeVisible();
});

test('vendor inbox requires an exact listing for lead activity and hides foreign or unavailable inquiries', async ({page,baseURL})=>{
  await authenticateAsVendor(page,baseURL!);
  const directory=[
    {id:'biz_qa',businessName:'Fixture hotel',vendorId:'ven_qa',regionCode:'IN',status:'active'},
    {id:'biz_other',businessName:'Fixture studio',vendorId:'ven_qa',regionCode:'IN',status:'active'},
  ];
  const loaded: string[]=[];
  let messageMode: 'failed'|'foreign'|'empty'='failed';
  let otherFailed=true;
  const listForHotel=Array.from({length:21},(_,i)=>({
    id:'hotel-lead-'+i,businessId:'biz_qa',regionCode:'IN',travelerEmail:'hotel'+i+'@example.test',
    interactionType:'enquiry',status:'new',createdAt:'2026-12-27T07:00:00Z',
  }));
  await page.route(/\/api\/v1\/vendor\/businesses(?:\?.*)?$/, route=>route.fulfill({json:{success:true,data:directory}}));
  await page.route('**/api/v1/vendor/inbox/conversations**',route=>route.fulfill({json:{
    success:messageMode!=='failed',
    data:messageMode==='foreign'?[{id:'foreign-conv',businessId:'outside-directory',unreadByVendor:1,travelerName:'Foreign private contact',lastMessageAt:null}]:[],
  }}));
  await page.route(/\/api\/v1\/vendor\/businesses\/[^/]+\/leads(?:\?.*)?$/, route=>{
    const url=new URL(route.request().url());
    const target=url.pathname.split('/').at(-2)!;
    const p=Number(url.searchParams.get('page')||1);
    loaded.push(target+':'+p);
    const data=target==='biz_qa' ? (p===1?listForHotel.slice(0,20):listForHotel.slice(20))
      : otherFailed ? [listForHotel[0]] : [];
    const total=target==='biz_qa'?21:data.length;
    return route.fulfill({json:{success:true,data,pagination:{page:p,limit:20,total,totalPages:Math.ceil(total/20)}}});
  });
  await page.goto('/vendor/inbox');
  await expect(page.getByText('Could not load messages')).toBeVisible();
  await expect(page.getByText('No Messages Yet')).toHaveCount(0);
  messageMode='foreign';
  await page.getByRole('button',{name:'Retry messages'}).click();
  await expect(page.getByText('Could not load messages')).toBeVisible();
  await expect(page.getByText('Foreign private contact')).toHaveCount(0);
  messageMode='empty';
  await page.getByRole('button',{name:'Retry messages'}).click();
  await expect(page.getByText('No Messages Yet')).toBeVisible();
  await page.getByRole('tab',{name:'Lead Activity'}).click();
  await expect(page.getByText('Choose a listing to view leads')).toBeVisible();
  expect(loaded).toEqual([]);
  const listing=page.getByLabel('Listing for lead activity');
  await listing.selectOption('biz_qa');
  await expect(page.getByText('Showing 1–20 of 21 inquiries')).toBeVisible();
  await expect(page.getByText('hotel0@example.test')).toBeVisible();
  expect(loaded).toEqual(['biz_qa:1','biz_qa:2']);
  await page.getByRole('button',{name:'Next',exact:true}).click();
  await expect(page.getByText('hotel20@example.test')).toBeVisible();
  await listing.selectOption('biz_other');
  await expect(page.getByText('Could not load lead activity')).toBeVisible();
  await expect(page.getByText('hotel20@example.test')).toHaveCount(0);
  await expect(page.getByText('hotel0@example.test')).toHaveCount(0);
  await expect(page.getByText('No Lead Interactions Yet')).toHaveCount(0);
  otherFailed=false;
  await page.getByRole('button',{name:'Retry lead activity'}).click();
  await expect(page.getByText('No Lead Interactions Yet')).toBeVisible();
});

test('WAK-VENDOR-RES-001: server-paged status and explicit UTC arrival range, reset and fail-closed proof',async({page,baseURL})=>{
  test.skip(baseURL!=='http://localhost:3220','Synthetic loopback only');
  await authenticateAsVendor(page,baseURL!);
  const rows=Array.from({length:35},(_,i)=>({id:'reservation-'+i,businessId:'biz_qa',regionCode:'IN',serviceId:'svc-1',bookingRequestId:'booking-'+i,bookingReference:'QA-REF-'+String(i).padStart(2,'0'),serviceName:'Synthetic Stay '+i,status:i<27?'confirmed':'completed',startAt:i<25?'2026-12-28T10:00:00Z':'2026-12-29T10:00:00Z',priceSnapshotMinor:1000,currency:'INR'}));
  const requests:Array<{page:number;status:string|null;from:string|null;through:string|null}>=[];
  let omitProof=false,wrongStatus=false,writes=0;
  await page.route('**/api/v1/vendor/businesses/biz_qa/reservations**',route=>{
    const q=new URL(route.request().url()).searchParams;
    const p=Number(q.get('page')||1),limit=Number(q.get('limit')||20),status=q.get('status'),from=q.get('arrivalFromUtc'),through=q.get('arrivalThroughUtc');
    requests.push({page:p,status,from,through});
    const matched=rows.filter(r=>(!status||r.status===status)&&(!from||r.startAt.slice(0,10)>=from)&&(!through||r.startAt.slice(0,10)<=through));
    const slice=matched.slice((p-1)*limit,p*limit);
    if(wrongStatus&&slice.length)slice[0]={...slice[0],status:'completed'};
    return route.fulfill({json:{success:true,data:{reservations:slice,pagination:{page:p,limit,total:matched.length,totalPages:Math.ceil(matched.length/limit)},...(from&&through&&!omitProof?{arrivalFilter:{fromUtc:from,throughUtc:through,timezone:'UTC'}}:{})}}});
  });
  await page.route('**/api/v1/vendor/reservations/**',route=>{if(route.request().method()!=='GET')writes++;return route.fulfill({status:403,json:{success:false}})});
  await page.goto('/vendor/businesses/biz_qa/reservations');
  const toolbar=page.getByTestId('compact-filter-bar');
  const trigger=toolbar.getByRole('button',{name:/^Filters/});
  const dialog=page.getByRole('dialog',{name:'Filters',exact:true});
  const openFilters=async()=>{await trigger.click();await expect(dialog).toBeVisible();};
  const closeFilters=async()=>{await dialog.getByRole('button',{name:'Done',exact:true}).click();await expect(dialog).not.toBeVisible();await expect(trigger).toBeFocused();};
  const resetFilters=async()=>{await openFilters();await dialog.getByRole('button',{name:'Reset',exact:true}).click();await expect(dialog.getByText('No active filters')).toBeVisible();await closeFilters();};
  await expect(page.getByLabel('Reservation status')).not.toBeVisible();
  await expect(page.getByText('Showing 1–20 of 35 reservations')).toBeVisible();
  await openFilters();
  await page.getByLabel('Reservation status').selectOption('confirmed');
  await expect(dialog.getByText('1 active')).toBeVisible();
  await closeFilters();
  await expect(page.getByText('Showing 1–20 of 27 reservations')).toBeVisible();
  await page.getByRole('button',{name:'Next',exact:true}).click();
  await expect(page.getByText('Showing 21–27 of 27 reservations')).toBeVisible();
  await expect(page.getByText('Reservation ref: QA-REF-26',{exact:true})).toBeVisible();
  await openFilters();
  await page.getByLabel('Arrival from (UTC)').fill('2026-12-29');
  await page.getByLabel('Arrival through (UTC)').fill('2026-12-28');
  await dialog.getByRole('button',{name:'Apply arrival range'}).click();
  await expect(dialog.getByRole('alert')).toHaveText(/Enter a valid UTC arrival range/);
  expect(requests.every(r=>!r.from&&!r.through)).toBe(true);
  await page.getByLabel('Arrival from (UTC)').fill('2026-12-28');
  await closeFilters();
  // The shared Done button only closes; draft dates must not become applied.
  await expect(page.getByText('Showing 21–27 of 27 reservations')).toBeVisible();
  expect(requests.every(r=>!r.from&&!r.through)).toBe(true);
  await openFilters();
  await expect(page.getByLabel('Arrival from (UTC)')).toHaveValue('2026-12-28');
  await dialog.getByRole('button',{name:'Apply arrival range'}).click();
  await expect(dialog.getByText('2 active')).toBeVisible();
  await closeFilters();
  await expect(page.getByText('Showing 1–20 of 25 reservations')).toBeVisible();
  await page.getByRole('button',{name:'Next',exact:true}).click();
  await expect(page.getByText('Showing 21–25 of 25 reservations')).toBeVisible();
  expect(requests).toContainEqual({page:2,status:'confirmed',from:'2026-12-28',through:'2026-12-28'});
  await openFilters();await page.getByLabel('Reservation status').selectOption('completed');await closeFilters();
  await expect(page.getByText('No matching reservations',{exact:true})).toBeVisible();
  await resetFilters();
  await expect(page.getByText('Showing 1–20 of 35 reservations')).toBeVisible();
  omitProof=true;
  await openFilters();
  await page.getByLabel('Arrival from (UTC)').fill('2026-12-29');
  await page.getByLabel('Arrival through (UTC)').fill('2026-12-29');
  await dialog.getByRole('button',{name:'Apply arrival range'}).click();await closeFilters();
  await expect(page.getByText('Could not load reservations',{exact:true})).toBeVisible();
  await expect(page.locator('main')).not.toContainText('QA-REF-25');
  omitProof=false;await resetFilters();
  await expect(page.getByText('Showing 1–20 of 35 reservations')).toBeVisible();
  wrongStatus=true;await openFilters();await page.getByLabel('Reservation status').selectOption('confirmed');await closeFilters();
  // Wait for current status fetch; never display a nonmatching reservation.
  await expect(page.getByText('Could not load reservations',{exact:true})).toBeVisible();
  expect(writes).toBe(0);
});

test('WEB-62 next follow-up uses verified listing dates, UTC due filters and explicit save/change/clear without contact',async({page,baseURL})=>{
  test.skip(!['http://localhost:3220','http://localhost:3226'].includes(baseURL??''),'Synthetic loopback only');
  await authenticateAsVendor(page,baseURL!);
  const day=(offset:number)=>new Date(Date.now()+offset*86400000).toISOString().slice(0,10);
  const rows=[
    {id:'active',businessId:'biz_qa',regionCode:'IN',travelerName:'Active fixture',interactionType:'enquiry',status:'new',createdAt:'2026-12-27T07:00:00Z',followUpDate:null as string|null},
    {id:'due',businessId:'biz_qa',regionCode:'IN',travelerName:'Due fixture',interactionType:'enquiry',status:'contacted',createdAt:'2026-12-27T07:00:00Z',followUpDate:day(0)},
    {id:'late',businessId:'biz_qa',regionCode:'IN',travelerName:'Overdue fixture',interactionType:'enquiry',status:'interested',createdAt:'2026-12-27T07:00:00Z',followUpDate:day(-1)},
    {id:'closed',businessId:'biz_qa',regionCode:'IN',travelerName:'Closed fixture',interactionType:'enquiry',status:'closed',createdAt:'2026-12-27T07:00:00Z',followUpDate:day(0)},
    {id:'converted',businessId:'biz_qa',regionCode:'IN',travelerName:'Converted fixture',interactionType:'enquiry',status:'converted',createdAt:'2026-12-27T07:00:00Z',followUpDate:day(-1)},
  ];
  let legacy=false,wrongReceipt=false;
  const writes:unknown[]=[];const unexpected:string[]=[];
  page.on('request',request=>{if(request.method()!=='GET'&&/inbox\/|messages|notify|\/leads\//.test(request.url())&&!request.url().endsWith('/follow-up')) unexpected.push(request.url());});
  await page.route(/\/api\/v1\/vendor\/businesses\/biz_qa\/leads(?:\?.*)?$/,route=>{
    const data=legacy?rows.map(({followUpDate:ignored,...r})=>{void ignored;return r;}):rows;
    return route.fulfill({json:{success:true,data,leads:data,pagination:{page:1,limit:50,total:rows.length,totalPages:1}}});
  });
  await page.route('**/api/v1/vendor/businesses/biz_qa/leads/active/follow-up',route=>{
    const body=route.request().postDataJSON();writes.push(body);
    expect(body.expectedFollowUpDate).toBe(rows[0].followUpDate);
    if(wrongReceipt)return route.fulfill({json:{success:true,data:{...rows[0],id:'someone-else',followUpDate:body.followUpDate}}});
    rows[0].followUpDate=body.followUpDate;
    return route.fulfill({json:{success:true,data:rows[0]}});
  });
  await page.goto('/vendor/businesses/biz_qa/leads');
  const filter=page.getByLabel('Follow-up date (UTC)',{exact:true});
  await expect(page.getByRole('row',{name:/Active fixture/})).toContainText('Not scheduled');
  await page.getByTestId('compact-filter-bar').getByRole('button',{name:/^Filters/}).click();
  await filter.selectOption('today');await expect(page.getByRole('row',{name:/Due fixture/})).toBeVisible();
  await expect(page.getByRole('row',{name:/Closed fixture/})).toHaveCount(0);
  await filter.selectOption('overdue');await expect(page.getByRole('row',{name:/Overdue fixture/})).toBeVisible();
  await expect(page.getByRole('row',{name:/Converted fixture/})).toHaveCount(0);
  await filter.selectOption('all');
  await page.getByRole('dialog',{name:'Filters',exact:true}).getByRole('button',{name:'Done',exact:true}).click();
  const activeRow=page.getByRole('row',{name:/Active fixture/});
  await activeRow.click();
  const dialog=page.getByRole('dialog');
  const date=dialog.getByLabel('Next follow-up date (UTC)');
  await date.fill(day(1));await dialog.getByRole('button',{name:'Save follow-up date'}).click();
  await expect(activeRow).toContainText(day(1));
  await page.reload();await expect(activeRow).toContainText(day(1));
  await activeRow.click();await date.fill(day(2));await dialog.getByRole('button',{name:'Save follow-up date'}).click();
  await expect(activeRow).toContainText(day(2));
  await expect(dialog.getByLabel('Next follow-up date (UTC)')).toHaveValue(day(2));
  await dialog.getByRole('button',{name:'Clear follow-up date'}).click();
  await expect(activeRow).toContainText('Not scheduled');
  await expect(dialog.getByLabel('Next follow-up date (UTC)')).toHaveValue('');
  wrongReceipt=true;await date.fill(day(1));await dialog.getByRole('button',{name:'Save follow-up date'}).click();
  await expect(page.getByText('The follow-up date could not be confirmed. Refresh the inquiry before retrying.',{exact:true}).first()).toBeVisible();
  await expect(activeRow).toContainText('Not scheduled');
  await expect(dialog).toHaveCount(0);
  expect(writes).toEqual([
    {followUpDate:day(1),expectedFollowUpDate:null},
    {followUpDate:day(2),expectedFollowUpDate:day(1)},
    {followUpDate:null,expectedFollowUpDate:day(2)},
    {followUpDate:day(1),expectedFollowUpDate:null},
  ]);
  expect(unexpected).toEqual([]);
  legacy=true;await page.reload();await expect(page.getByText('Follow-up dates unavailable on this server.')).toBeVisible();
  await page.getByTestId('compact-filter-bar').getByRole('button',{name:/^Filters/}).click();
  await expect(filter).toBeDisabled();
  await page.getByRole('dialog',{name:'Filters',exact:true}).getByRole('button',{name:'Done',exact:true}).click();
  await activeRow.click();
  await expect(dialog.getByLabel('Next follow-up date (UTC)')).toHaveCount(0);
});
