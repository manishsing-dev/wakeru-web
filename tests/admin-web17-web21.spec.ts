import { expect, test, type Page } from '@playwright/test';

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
      body: JSON.stringify({ success: true, data: { adsEnabled: true, marketplaceEnabled: true } }),
    }),
  );
  await page.route('**/api/v1/admin/overview**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          totalBusinesses: 0,
          verifiedBusinesses: 0,
          pendingBusinesses: 0,
          pendingMedia: 0,
          pendingServices: 0,
          totalVendors: 0,
          activeBusinesses: 0,
          pendingBookings: 0,
        },
      }),
    }),
  );
}

test('WEB-17: admin payouts, bookings & reservations render JPY, KWD and INR using currency exponents', async ({
  page,
  baseURL,
}) => {
  await authenticateAsAdmin(page, baseURL!);

  await page.route('**/api/v1/admin/payouts/accounts**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [
          { id: 'acc_jpy', regionCode:'IN', vendorAccountId: 'ven_jpy', accountHolderName: 'Tokyo Stay', kycStatus: 'VERIFIED', payoutsEnabled: true, payoutCurrency: 'JPY', walletBalanceMinor: '1500' },
          { id: 'acc_kwd', regionCode:'IN', vendorAccountId: 'ven_kwd', accountHolderName: 'Kuwait Camp', kycStatus: 'VERIFIED', payoutsEnabled: true, payoutCurrency: 'KWD', walletBalanceMinor: '1234' },
          { id: 'acc_inr', regionCode:'IN', vendorAccountId: 'ven_inr', accountHolderName: 'Goa Villa', kycStatus: 'VERIFIED', payoutsEnabled: true, payoutCurrency: 'INR', walletBalanceMinor: '1234' },
        ],
        pagination: { page: 1, limit: 20, total: 3, totalPages: 1 },
      }),
    }),
  );
  await page.route('**/api/v1/admin/payouts/batches**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [
          { id: 'pout_jpy', regionCode:'IN', vendorAccountId: 'ven_jpy', status: 'PAID_OUT', currency: 'JPY', totalAmountMinor: '1500', createdAt: '2026-12-18T10:00:00Z', invoices: [] },
          { id: 'pout_kwd', regionCode:'IN', vendorAccountId: 'ven_kwd', status: 'PAID_OUT', currency: 'KWD', totalAmountMinor: '1234', createdAt: '2026-12-18T10:00:00Z', invoices: [] },
          { id: 'pout_inr', regionCode:'IN', vendorAccountId: 'ven_inr', status: 'PAID_OUT', currency: 'INR', totalAmountMinor: '1234', createdAt: '2026-12-18T10:00:00Z', invoices: [] },
        ],
        pagination: { page: 1, limit: 20, total: 3, totalPages: 1 },
      }),
    }),
  );

  await page.goto('/admin/payouts');
  await expect(page.getByText('Tokyo Stay')).toBeVisible();
  const accountsText = await page.locator('main').innerText();
  expect(accountsText).toContain('1,500');
  expect(accountsText).toContain('1.234');
  expect(accountsText).toContain('12.34');
  expect(accountsText).not.toMatch(/¥\s*15(\.00)?\b/);

  await page.getByRole('tab', { name: /Settlement Batches/i }).click();
  await expect(page.getByText('pout_jpy')).toBeVisible();
  const batchesText = await page.locator('main').innerText();
  expect(batchesText).toContain('1,500');
  expect(batchesText).toContain('1.234');
  expect(batchesText).toContain('12.34');

  await page.route('**/api/v1/admin/booking-requests**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [
          { id: 'bk_jpy', bookingReference: 'REF-JPY', status: 'confirmed', currency: 'JPY', priceSnapshotMinor: 1500, createdAt: '2026-12-18T10:00:00Z', business: { businessName: 'Kyoto Inn' } },
          { id: 'bk_kwd', bookingReference: 'REF-KWD', status: 'confirmed', currency: 'KWD', priceSnapshotMinor: 1234, createdAt: '2026-12-18T10:00:00Z', business: { businessName: 'Kuwait Tour' } },
          { id: 'bk_inr', bookingReference: 'REF-INR', status: 'confirmed', currency: 'INR', priceSnapshotMinor: 1234, createdAt: '2026-12-18T10:00:00Z', business: { businessName: 'Goa Stay' } },
        ],
        pagination: { page: 1, limit: 20, total: 3, totalPages: 1 },
      }),
    }),
  );
  await page.goto('/admin/bookings');
  await expect(page.getByRole('table', { name: 'Admin booking inquiries' }).getByText('Kyoto Inn')).toBeVisible();
  const bookingsText = await page.locator('main').innerText();
  expect(bookingsText).toContain('1,500');
  expect(bookingsText).toContain('1.234');
  expect(bookingsText).toContain('12.34');

  await page.route('**/api/v1/admin/reservations**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [
          { id: 'res_jpy', status: 'CONFIRMED', currency: 'JPY', priceMinor: 1500, businessName: 'Osaka Ryokan' },
          { id: 'res_kwd', status: 'CONFIRMED', currency: 'KWD', priceMinor: 1234, businessName: 'Kuwait Lodge' },
          { id: 'res_inr', status: 'CONFIRMED', currency: 'INR', priceMinor: 1234, businessName: 'Manali Cabin' },
        ],
        pagination: { page: 1, limit: 20, total: 3, totalPages: 1 },
      }),
    }),
  );
  await page.goto('/admin/reservations');
  await expect(page.getByRole('table', { name: 'Confirmed platform reservations' }).getByText('Osaka Ryokan')).toBeVisible();
  const resText = await page.locator('main').innerText();
  expect(resText).toContain('1,500');
  expect(resText).toContain('1.234');
  expect(resText).toContain('12.34');
});

test('WEB-21 & WEB-22: failed admin reads show retry state, avoid nested retries, and recover on retry', async ({
  page,
  baseURL,
}) => {
  await authenticateAsAdmin(page, baseURL!);

  // 1) Support: 503 -> Retry error (NOT Queue Clear) -> Retry returns 200 empty -> Queue Clear
  // In next dev (StrictMode), React cancels mount #1 (1 call) and runs mount #2 (<=3 calls);
  // production mode (next start) enforces exact <=3 calls and 1 call on 422.
  let supportCalls = 0;
  let supportShouldFail = true;
  await page.route('**/api/v1/admin/support/tickets**', (route) => {
    if (supportShouldFail) {
      supportCalls += 1;
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, message: 'Support DB unavailable' }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 } }),
    });
  });

  await page.goto('/admin/support');
  await expect(page.getByText('Could not load support tickets')).toBeVisible();
  await expect(page.getByText('Queue Clear')).toHaveCount(0);
  expect(supportCalls).toBeLessThanOrEqual(process.env.WAKERU_PROD_QA === '1' ? 3 : 4);
  supportShouldFail = false;
  await page.getByRole('button', { name: /try again/i }).click();
  await expect(page.getByText('Queue Clear')).toBeVisible();

  // 2) Audit logs: permanent 422 -> no retries per mount (1 in prod, <=2 in dev StrictMode) -> Retry error
  let auditCalls = 0;
  await page.route('**/api/v1/admin/local/audit-logs**', (route) => {
    auditCalls += 1;
    return route.fulfill({
      status: 422,
      contentType: 'application/json',
      body: JSON.stringify({ success: false, message: 'Validation failed on audit logs' }),
    });
  });
  await page.goto('/admin/audit-logs');
  await expect(page.getByText('Could not load records')).toBeVisible();
  await expect(page.getByText('No Audit Records')).toHaveCount(0);
  expect(auditCalls).toBeLessThanOrEqual(process.env.WAKERU_PROD_QA === '1' ? 1 : 2);

  // 3) Plans: 422 -> Retry error (NOT No Plans Configured / No plan audit records)
  await page.route('**/api/v1/admin/plans/audit-logs**', (route) =>
    route.fulfill({
      status: 422,
      contentType: 'application/json',
      body: JSON.stringify({ success: false, message: 'Plan audit error' }),
    }),
  );
  await page.route('**/api/v1/admin/plans', (route) =>
    route.fulfill({
      status: 422,
      contentType: 'application/json',
      body: JSON.stringify({ success: false, message: 'Plans fetch error' }),
    }),
  );
  await page.goto('/admin/plans');
  await expect(page.getByText('Could not load subscription plans')).toBeVisible();
  await expect(page.getByText('No Plans Configured')).toHaveCount(0);
  await expect(page.getByText('Could not load plan audit trail')).toBeVisible();

  // 4) WEB-20: Plan edit 422 never mounts blank editor or Save Plan Changes
  await page.route('**/api/v1/admin/plans/qa', (route) =>
    route.fulfill({
      status: 422,
      contentType: 'application/json',
      body: JSON.stringify({ success: false, message: 'Cannot read plan qa' }),
    }),
  );
  await page.goto('/admin/plans/qa');
  await expect(page.getByText('Could not load subscription plan')).toBeVisible();
  await expect(page.getByRole('button', { name: /Save Plan Changes/i })).toHaveCount(0);

  // 5) Payouts: 422 -> Retry error (NOT No Payout Accounts)
  await page.route('**/api/v1/admin/payouts/accounts**', (route) =>
    route.fulfill({
      status: 422,
      contentType: 'application/json',
      body: JSON.stringify({ success: false, message: 'Payout accounts read error' }),
    }),
  );
  await page.goto('/admin/payouts');
  await expect(page.getByText('Could not load payout accounts')).toBeVisible();
  await expect(page.getByText('No Payout Accounts')).toHaveCount(0);
});

test('WEB-10, WEB-11, WEB-12, WEB-18, WEB-26, WEB-27: pagination, draft isolation, reply toast, mobile header & dark theme', async ({
  page,
  baseURL,
}) => {
  await authenticateAsAdmin(page, baseURL!);

  const allTickets = Array.from({ length: 21 }, (_, idx) => ({
    id: `tkt_${idx}`,
    ticketNumber: `TKT-${100 + idx}`,
    subject: `Ticket Subject ${idx}`,
    reporterType: 'vendor',
    reporterEmail: `vendor${idx}@wakeru.test`,
    category: 'payout',
    priority: 'normal',
    status: 'open',
    createdAt: '2026-12-18T10:00:00Z',
    updatedAt: '2026-12-18T10:00:00Z',
  }));

  await page.route('**/api/v1/admin/support/tickets/*/messages', (route) =>
    route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: { id: 'msg_1', senderType: 'admin', senderName: 'Wakeru Support', body: 'Public reply test', isInternal: false, createdAt: '2026-12-18T11:00:00Z' },
      }),
    }),
  );
  await page.route(/\/api\/v1\/admin\/support\/tickets\/tkt_\d+$/, (route) => {
    const id = route.request().url().split('/').pop()!;
    const ticket = allTickets.find((t) => t.id === id) || allTickets[0];
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: { ...ticket, messages: [] } }),
    });
  });
  await page.route('**/api/v1/admin/support/tickets**', (route) => {
    const url = new URL(route.request().url());
    const pg = Number(url.searchParams.get('page') || '1');
    const slice = pg === 2 ? allTickets.slice(20) : allTickets.slice(0, 20);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: slice,
        pagination: { page: pg, limit: 20, total: 21, totalPages: 2 },
      }),
    });
  });

  await page.goto('/admin/support');
  await expect(page.getByText('Ticket Subject 0')).toBeVisible();
  await expect(page.getByText('Ticket Subject 20')).toHaveCount(0);

  // WEB-12: draft on ticket 0 does not leak to ticket 1; internal flag resets
  await page.getByRole('button', { name: 'Inspect' }).first().click();
  await expect(page.getByPlaceholder('Write a response or internal ops note...')).toBeVisible();
  await page.getByPlaceholder('Write a response or internal ops note...').fill('Unsent QA draft');
  await page.getByLabel(/Internal ops note/i).check();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Inspect' }).nth(1).click();
  await expect(page.getByPlaceholder('Write a response or internal ops note...')).toHaveValue('');
  await expect(page.getByLabel(/Internal ops note/i)).not.toBeChecked();

  // WEB-11: reply toast acknowledges persistence without claiming confirmed email delivery
  await page.getByPlaceholder('Write a response or internal ops note...').fill('Public reply test');
  await page.getByRole('button', { name: 'Post Message' }).click();
  await expect(page.getByText(/Reply saved to ticket/i)).toBeVisible();
  await expect(page.getByText(/Reply emailed to reporter/i)).toHaveCount(0);
  await page.keyboard.press('Escape');

  // WEB-10: reach ticket 21 on page 2
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Ticket Subject 20')).toBeVisible();

  // WEB-27: dark theme switches admin shell surface to dark & persists on reload
  const lightBg = await page.locator('[data-shell="admin-command-center"]').evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.getByRole('button', { name: /Switch to dark theme/i }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const darkBg = await page.locator('[data-shell="admin-command-center"]').evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(darkBg).not.toBe(lightBg);
  const parseRgbLuminance = (color: string) => {
    const nums = color.match(/\d+(\.\d+)?/g)?.slice(0, 3).map(Number) || [255, 255, 255];
    return (nums[0] * 299 + nums[1] * 587 + nums[2] * 114) / 1000;
  };
  expect(parseRgbLuminance(darkBg)).toBeLessThan(80);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const reloadedDarkBg = await page.locator('[data-shell="admin-command-center"]').evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(parseRgbLuminance(reloadedDarkBg)).toBeLessThan(80);

  // WEB-18 & WEB-26: payouts pagination on both tabs + mobile header wrapping at 390px
  const allAccounts = Array.from({ length: 21 }, (_, idx) => ({
    id: `acc_${idx}`,
    regionCode:'IN',
    vendorAccountId: `ven_${idx}`,
    accountHolderName: `Partner Holder ${idx}`,
    kycStatus: 'VERIFIED',
    payoutsEnabled: true,
    payoutCurrency: 'INR',
    walletBalanceMinor: '1234',
  }));
  const allBatches = Array.from({ length: 21 }, (_, idx) => ({
    id: `pout_batch_${idx}`,
    regionCode:'IN',
    vendorAccountId: `ven_${idx}`,
    status: 'PAID_OUT',
    currency: 'INR',
    totalAmountMinor: '1234',
    createdAt: '2026-12-18T10:00:00Z',
    invoices: [],
  }));
  await page.route('**/api/v1/admin/payouts/accounts**', (route) => {
    const url = new URL(route.request().url());
    const pg = Number(url.searchParams.get('page') || '1');
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: pg === 2 ? allAccounts.slice(20) : allAccounts.slice(0, 20),
        pagination: { page: pg, limit: 20, total: 21, totalPages: 2 },
      }),
    });
  });
  await page.route('**/api/v1/admin/payouts/batches**', (route) => {
    const url = new URL(route.request().url());
    const pg = Number(url.searchParams.get('page') || '1');
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: pg === 2 ? allBatches.slice(20) : allBatches.slice(0, 20),
        pagination: { page: pg, limit: 20, total: 21, totalPages: 2 },
      }),
    });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/admin/payouts');
  await expect(page.getByText('Partner Holder 0')).toBeVisible();
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    const h1Metrics = await page
      .getByRole('heading', { name: 'Payouts, Bank KYC & GST Invoices' })
      .evaluate((el) => ({
        textOverflow: getComputedStyle(el).textOverflow,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      }));
    expect(h1Metrics.textOverflow).not.toBe('ellipsis');
    expect(h1Metrics.scrollWidth).toBeLessThanOrEqual(h1Metrics.clientWidth + 2);
  }
  await page.setViewportSize({ width: 390, height: 844 });

  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Partner Holder 20')).toBeVisible();

  await page.getByRole('tab', { name: /Settlement Batches/i }).click();
  await expect(page.getByText('pout_batch_0')).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('pout_batch_20')).toBeVisible();
});


test('WAK admin payout review cannot enable provider or mark paid; exact issued invoice only',async({page,baseURL})=>{
  test.skip(baseURL!=='http://localhost:3220','Synthetic local fixture only');
  await authenticateAsAdmin(page,baseURL!);
  const kycBodies:unknown[]=[];const invoiceCalls:string[]=[];let forbiddenWrites=0;
  const accounts=[
    {id:'account-one',regionCode:'IN',vendorAccountId:'vendor-one',accountHolderName:'Fixture One',kycStatus:'SUBMITTED',payoutsEnabled:true,payoutCurrency:'JPY',walletBalanceMinor:'1500',providerVerificationStatus:'review_required'},
    {id:'account-two',regionCode:'IN',vendorAccountId:'vendor-two',accountHolderName:'Fixture Two',kycStatus:'PENDING',payoutsEnabled:false,payoutCurrency:'INR',walletBalanceMinor:null,providerVerificationStatus:'review_required'},
  ];
  const batches=[
    {id:'batch-good',regionCode:'IN',vendorAccountId:'vendor-one',status:'PENDING',currency:'JPY',totalAmountMinor:'1500',createdAt:'2026-12-18T10:00:00Z',receiptStatus:'review_required',invoices:[] as Array<Record<string,unknown>>},
    {id:'batch-unknown',regionCode:'IN',vendorAccountId:'vendor-two',status:'PAID_OUT',currency:'XXX',totalAmountMinor:'1234',createdAt:'2026-12-18T10:00:00Z',receiptStatus:'review_required',invoices:[]},
    {id:'batch-historical',regionCode:'IN',vendorAccountId:'vendor-one',status:'PAID_OUT',currency:'KWD',totalAmountMinor:'1234',createdAt:'2026-12-18T10:00:00Z',receiptStatus:'review_required',invoices:[{id:'old-inv',invoiceNumber:'OLD-RECORDED',status:'paid',paymentReceiptStatus:'review_required'}]},
  ];
  await page.route('**/api/v1/admin/payouts/**',async route=>{
    const req=route.request(),path=new URL(req.url()).pathname;
    expect(req.headers()['x-region-code']).toBe('IN');
    if(path.endsWith('/accounts')&&req.method()==='GET')return route.fulfill({json:{success:true,data:accounts,pagination:{page:1,limit:20,total:accounts.length,totalPages:1}}});
    if(path.endsWith('/batches')&&req.method()==='GET')return route.fulfill({json:{success:true,data:batches,pagination:{page:1,limit:20,total:batches.length,totalPages:1}}});
    if(path.endsWith('/kyc')&&req.method()==='PATCH'){
      const body=req.postDataJSON();kycBodies.push(body);
      if(path.includes('account-two'))return route.fulfill({json:{success:true,data:{...accounts[1],id:'wrong',kycStatus:'VERIFIED',payoutsEnabled:true}}});
      accounts[0]={...accounts[0],kycStatus:'VERIFIED',payoutsEnabled:false};
      return route.fulfill({json:{success:true,data:accounts[0]}});
    }
    if(path.endsWith('/invoice')&&req.method()==='POST'){
      invoiceCalls.push(path);
      const invoice={id:'invoice-new',invoiceNumber:'QA-ISSUED',payoutBatchId:'batch-good',vendorAccountId:'vendor-one',regionCode:'IN',status:'issued',paymentReceiptStatus:'review_required'};
      batches[0].invoices=[invoice];
      return route.fulfill({json:{success:true,data:invoice}});
    }
    forbiddenWrites++;
    return route.fulfill({status:409,json:{success:false,message:'Synthetic forbidden operation'}});
  });
  await page.goto('/admin/payouts');
  await expect(page.getByText('Fixture One')).toBeVisible();
  await expect(page.getByText('Payouts Enabled',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Record KYC document review'}).first().click();
  await page.getByRole('dialog').getByRole('button',{name:'Record review'}).click();
  await expect(page.getByText('Document review recorded',{exact:true})).toBeVisible();
  expect(kycBodies).toEqual([{status:'VERIFIED'}]);
  await expect(page.getByText('Fixture Two')).toBeVisible();
  await page.getByRole('button',{name:'Record KYC document review'}).first().click();
  await page.getByRole('dialog').getByRole('button',{name:'Record review'}).click();
  await expect(page.getByText('Review acknowledgement unavailable',{exact:true})).toBeVisible();
  expect(kycBodies).toEqual([{status:'VERIFIED'},{status:'VERIFIED'}]);
  await page.getByRole('tab',{name:'Settlement Batches'}).click();
  await expect(page.getByText('batch-good')).toBeVisible();
  await expect(page.getByRole('button',{name:'Mark Paid Out'})).toHaveCount(0);
  await expect(page.getByText('Recorded: PAID_OUT',{exact:true}).first()).toBeVisible();
  await expect(page.getByText('Recorded invoice: OLD-RECORDED')).toBeVisible();
  await expect(page.getByRole('button',{name:'Review & issue GST invoice'})).toHaveCount(1);
  await page.getByRole('button',{name:'Review & issue GST invoice'}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Review and issue'}).click();
  await expect(page.getByText('GST invoice issued',{exact:true})).toBeVisible();
  await expect(page.getByText('Recorded invoice: QA-ISSUED')).toBeVisible();
  expect(invoiceCalls).toEqual(['/api/v1/admin/payouts/batches/batch-good/invoice']);
  expect(forbiddenWrites).toBe(0);
});
