import { test, expect, type Page } from '@playwright/test';

async function setupAdminFixtures(page: Page, baseURL: string) {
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
  // Account consent is separate from the browser's anonymous preference.
  await page.route('**/api/v1/users/consent', (route) => {
    expect(route.request().method()).toBe('GET');
    return route.fulfill({ json: { success: true, data: { consent: {
      essential: true, location: false, camera: false, contacts: false,
      marketing: false, analytics: false, hasRecordedDecision: true,
      source: 'settings', updatedAt: '2026-12-28T00:00:00.000Z',
    } } } });
  });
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
  await page.route('**/api/v1/admin/overview**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          totalBusinesses: 4,
          verifiedBusinesses: 3,
          pendingBusinesses: 1,
          pendingMedia: 2,
          pendingServices: 1,
          totalVendors: 2,
          activeBusinesses: 3,
          pendingBookings: 1,
        },
      }),
    }),
  );
  await page.route('**/api/v1/admin/demand-insights**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          peakBookingWindows: 'Dec – Jan',
          averageGroupSize: 4,
          topSearchedDestinations: [{ city: 'Goa', searches: 120, growth: '+18%' }],
        },
      }),
    }),
  );
  await page.route('**/api/v1/admin/businesses**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [
          {
            id: 'biz_1',
            businessName: 'Coastal Villa',
            city: 'Goa',
            country: 'India',
            category: 'stay',
            verificationStatus: 'pending',
            kycState: 'SUBMITTED',
          },
        ],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      }),
    }),
  );
  await page.route('**/api/v1/admin/local/audit-logs**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [
          {
            id: 'log_1',
            action: 'BUSINESS_VERIFY',
            entityType: 'business',
            entityId: 'biz_1',
            actor: 'admin@wakeru.test',
            createdAt: '2026-12-18T10:00:00Z',
          },
        ],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      }),
    }),
  );
  await page.route('**/api/v1/admin/vendors**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [
          {
            id: 'ven_1',
            email: 'partner@wakeru.test',
            status: 'ACTIVE',
          },
        ],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      }),
    }),
  );
}

test.describe('Platform Operations & Admin Console', () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await setupAdminFixtures(page, baseURL!);
  });

  test('1. Admin dashboard loads operational KPIs and navigation', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.locator('aside')).toContainText('Wakeru Admin');
    await expect(page.getByRole('heading', { name: /Admin Dashboard/i })).toBeVisible();
  });

  test('2. Business verification queue loads with current heading and filters', async ({ page }) => {
    await page.goto('/admin/businesses');
    await expect(page.getByRole('heading', { name: /Businesses & KYC/i })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Businesses verification queue' }).getByText('Coastal Villa')).toBeVisible();
  });

  test('3. Regional demand intelligence loads search momentum ranking', async ({ page }) => {
    await page.goto('/admin/demand');
    await expect(page.getByRole('heading', { name: /Travel Demand Velocity/i })).toBeVisible();
    await expect(page.getByText('Peak Window')).toBeVisible();
    await expect(page.getByText('Avg Group Size')).toBeVisible();
    await expect(page.getByText('Top Searched Destinations')).toBeVisible();
  });

  test('4. System audit logs load compliance traces and event filters', async ({ page }) => {
    await page.goto('/admin/audit-logs');
    await expect(page.getByRole('heading', { name: /System Audit Logs/i })).toBeVisible();
    await expect(page.getByRole('table', { name: 'System audit trail' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'All Events' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Booking Accept' })).toBeVisible();
  });

  test('5. Partner network page loads registered vendor directory', async ({ page }) => {
    await page.goto('/admin/vendors');
    await expect(page.getByRole('heading', { name: /Vendor Partners/i })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Registered vendor partners' }).getByText('partner@wakeru.test')).toBeVisible();
  });
});

test('admin KYC inspection hides stale or foreign rows and requires an exact private preview before document verification', async ({page,baseURL})=>{
  await setupAdminFixtures(page,baseURL!);
  await page.addInitScript(()=>{
    const fixture=window as unknown as {openedKyc:string[];open:(url?:string|URL)=>null};
    fixture.openedKyc=[];
    fixture.open=(url)=>{fixture.openedKyc.push(String(url));return null;};
  });
  const businesses=[
    {id:'biz_1',businessName:'Coastal Villa',city:'Goa',country:'India',category:'stay',verificationStatus:'pending',kycState:'SUBMITTED'},
    {id:'biz_2',businessName:'Hilltop Studio',city:'Pune',country:'India',category:'photographer',verificationStatus:'pending',kycState:'SUBMITTED'},
  ];
  const doc={id:'doc_1',verificationId:'ver_1',documentType:'id_proof',status:'pending',privateUploadProvenance:'verified_private_receipt',documentUrl:'private-kyc://biz_1/id.pdf',
    metadataJson:{provider:'local_private',publicId:'biz_1/id.pdf',isPrivate:true}};
  const audit={id:'ver_1',businessId:'biz_1',status:'under_review',rejectionReason:'Synthetic current review note',documents:[doc]};
  let previewPrivate=false;
  let writes=0;
  await page.route(/\/api\/v1\/admin\/businesses(?:\?.*)?$/,route=>route.fulfill({json:{success:true,data:businesses,pagination:{page:1,limit:20,total:2,totalPages:1}}}));
  await page.route(/\/api\/v1\/admin\/businesses\/biz_[12](?:\?.*)?$/,route=>{
    const id=new URL(route.request().url()).pathname.split('/').at(-1);
    return route.fulfill({json:{success:true,data:businesses.find(b=>b.id===id)}});
  });
  await page.route(/\/api\/v1\/admin\/businesses\/biz_[12]\/verifications(?:\?.*)?$/,route=>{
    // biz_2 intentionally returns a record belonging to biz_1.
    return route.fulfill({json:{success:true,data:[audit],pagination:{page:1,limit:20,total:1,totalPages:1}}});
  });
  await page.route('**/api/v1/admin/verifications/documents/doc_1/signed-url',route=>{
    const exp=Math.floor(Date.now()/1000)+600;
    return route.fulfill({json:{success:true,data:{signedUrl:previewPrivate?`/api/v1/vendor/assets/kyc/download?key=biz_1%2Fid.pdf&expires=${exp}&sig=${'a'.repeat(64)}`:'https://public.example.test/file.pdf',
      expiresAt:new Date(exp*1000).toISOString(),isPrivate:previewPrivate}}});
  });
  await page.route('**/api/v1/admin/verifications/**/review',route=>{
    writes++;
    return route.fulfill({json:{success:false}});
  });
  let directDecisionWrites=0;
  await page.route('**/api/v1/admin/businesses/*/verify',route=>{
    directDecisionWrites++;
    return route.fulfill({json:{success:false}});
  });
  await page.goto('/admin/businesses');
  const currentRow=page.getByRole('row',{name:/Coastal Villa/});
  await expect(currentRow.getByRole('button',{name:'Approve',exact:true})).toHaveCount(0);
  await currentRow.getByRole('button',{name:'Review KYC'}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.getByText(/Synthetic current review note/)).toBeVisible();
  expect(directDecisionWrites).toBe(0);
  await expect(dialog.getByLabel('I verified the listing location evidence')).not.toBeChecked();
  const view=dialog.getByRole('button',{name:'View File'});
  const verify=dialog.getByRole('button',{name:'Verify Doc'});
  await expect(verify).toBeDisabled();
  await expect(dialog.getByRole('button',{name:'Approve Audit'})).toBeDisabled();
  await view.click();
  await expect(view).toBeEnabled();
  expect(await page.evaluate(()=> (window as unknown as {openedKyc:string[]}).openedKyc)).toEqual([]);
  await expect(verify).toBeDisabled();
  previewPrivate=true;
  await view.click();
  await expect.poll(()=>page.evaluate(()=> (window as unknown as {openedKyc:string[]}).openedKyc.length)).toBe(1);
  await expect(verify).toBeEnabled();
  await dialog.getByRole('button',{name:'Close modal'}).click();
  await page.getByRole('row',{name:/Hilltop Studio/}).getByRole('button',{name:'Inspect'}).click();
  await dialog.getByRole('tab',{name:'KYC Logs'}).click();
  await expect(dialog.getByText('Inspection data unavailable')).toBeVisible();
  await expect(dialog.getByText(/Synthetic current review note/)).toHaveCount(0);
  await expect(dialog.getByRole('button',{name:'Verify Doc'})).toHaveCount(0);
  expect(writes).toBe(0);
});

test('admin release and update notices refuse untrusted or cross-platform links before any synthetic write', async ({ page, baseURL }) => {
  await setupAdminFixtures(page, baseURL!);
  await page.route('**/api/v1/notifications/admin/check-permission', route => route.fulfill({json:{success:true,data:{canBroadcast:true,role:'admin'}}}));
  await page.route('**/api/v1/app-release/latest**', route => route.fulfill({json:{success:true,data:{platform:'web',available:false,isActive:false,version:null,downloadUrl:null}}}));
  await page.route('**/api/v1/app-release/admin/all', route => route.fulfill({json:{success:true,data:[]}}));
  let broadcasts = 0;
  let releases = 0;
  await page.route('**/api/v1/notifications/admin/broadcast-update', route => {
    broadcasts++;
    const payload = route.request().postDataJSON();
    expect(payload.link).toBe('https://wakeru.net/download');
    return route.fulfill({json:{success:true,data:{link:payload.link,version:'fixture',title:'Fixture'}}});
  });
  await page.route('**/api/v1/app-release/admin/publish', route => {
    releases++;
    const payload = route.request().postDataJSON();
    expect(payload.downloadUrl).toBe('https://wakeru.net/download');
    return route.fulfill({json:{success:true,data:{...payload,id:'fixture-release'}}});
  });
  await page.goto('/admin');
  await expect(page.getByText('Broadcast Authorized')).toBeVisible();
  const broadcast = page.getByRole('button',{name:'Send Broadcast'});
  const broadcastLink = page.getByPlaceholder('Action link (/notifications)');
  await broadcastLink.fill('https://evil.example.test/app.apk');
  await expect(broadcast).toBeDisabled();
  await expect.poll(()=>broadcasts).toBe(0);
  await broadcastLink.fill('https://wakeru.net/download');
  await expect(broadcast).toBeEnabled();
  await broadcast.click();
  await expect.poll(()=>broadcasts).toBe(1);
  const publish = page.getByRole('button',{name:'Publish Release'});
  await page.getByPlaceholder('Version (e.g. 2.2.0)', { exact: true }).fill('fixture-1');
  await page.getByLabel('Release Platform').selectOption('ios');
  const releaseLink = page.getByPlaceholder('Download / Release URL');
  await releaseLink.fill('https://github.com/wakeru-app/releases/releases/latest/download/TripSplit.apk');
  await expect(publish).toBeDisabled();
  await expect.poll(()=>releases).toBe(0);
  await releaseLink.fill('https://wakeru.net/download');
  await expect(publish).toBeEnabled();
  await publish.click();
  await expect.poll(()=>releases).toBe(1);
});
