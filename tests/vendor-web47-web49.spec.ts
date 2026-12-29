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
  // Account consent is separate from the browser's anonymous preference.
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
          vendor: { id: 'ven_qa', businessName: 'Coastal Retreats', email: 'vendor@wakeru.test' },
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

test('WEB-47: vendor offer creation rejects zero/blank discount for percentage and fixed amount and preserves valid 12%', async ({
  page,
  baseURL,
}) => {
  await authenticateAsVendor(page, baseURL!);
  const posted: Array<Record<string, unknown>> = [];

  await page.route('**/api/v1/vendor/businesses/biz_qa/offers**', (route) => {
    if (route.request().method() === 'POST') {
      posted.push(route.request().postDataJSON() as Record<string, unknown>);
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { id: 'off_1' } }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: [] }),
    });
  });

  await page.goto('/vendor/businesses/biz_qa/offers');
  await page.getByRole('button', { name: /\+ Add Special Offer|Add Special Offer/i }).click();

  const regionSelect = page.locator('select').first();
  const initialRegion = await regionSelect.inputValue();

  const headline = page.getByPlaceholder(/Early Bird Sunset Package/i);
  const typeSelect = page.getByLabel('Discount Type');
  const valueInput = page.locator('input[type="number"]').first();
  const submit = page.getByRole('button', { name: /Publish Offer/i });

  await headline.fill('Winter Promo');

  // Blank value must not POST
  await valueInput.fill('');
  await expect(submit).toBeDisabled();
  expect(posted).toHaveLength(0);

  // Zero and out-of-range percentage must not POST (never substituted to 10)
  for (const invalidPct of ['0', '-1', '101']) {
    await valueInput.fill(invalidPct);
    await expect(submit).toBeDisabled();
    expect(posted).toHaveLength(0);
  }

  // Zero and negative fixed amount must not POST (never substituted to 10)
  await typeSelect.selectOption('FIXED_AMOUNT');
  for (const invalidFixed of ['0', '-5']) {
    await valueInput.fill(invalidFixed);
    await expect(submit).toBeDisabled();
    expect(posted).toHaveLength(0);
  }

  // Valid fixed amount control posts exact discountValue 12
  await valueInput.fill('12');
  await submit.click();
  await expect.poll(() => posted.length).toBe(1);
  expect(posted[0].discountValue).toBe(12);
  expect(posted[0].discountType).toBe('FIXED_AMOUNT');

  // Re-open form and test valid 12% control
  await page.getByRole('button', { name: /\+ Add Special Offer|Add Special Offer/i }).click();
  await page.getByPlaceholder(/Early Bird Sunset Package/i).fill('Winter Pct');
  await page.getByLabel('Discount Type').selectOption('PERCENTAGE');
  await page.locator('input[type="number"]').first().fill('12');
  await page.getByRole('button', { name: /Publish Offer/i }).click();
  await expect.poll(() => posted.length).toBe(2);
  expect(posted[1].discountValue).toBe(12);
  expect(posted[1].discountType).toBe('PERCENTAGE');

  // Operating Region dropdown must remain untouched
  await expect(regionSelect).toHaveValue(initialRegion);
});

test('WEB-48: failed vendor conversation history read shows retry error instead of Start Conversation', async ({
  page,
  baseURL,
}) => {
  await authenticateAsVendor(page, baseURL!);
  let failMessages = true;

  await page.route('**/api/v1/vendor/inbox/conversations/conv_qa/messages**', (route) =>
    route.fulfill(
      failMessages
        ? { status: 422, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'Messages unavailable' }) }
        : {
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              success: true,
              data: {
                conversation: { id: 'conv_qa', travelerName: 'Meera Nair' },
                messages: [{ id: 'm1', senderType: 'customer', body: 'Earlier guest note', createdAt: '2026-12-19T10:00:00Z' }],
              },
            }),
          },
    ),
  );

  await page.goto('/vendor/inbox/conv_qa');
  await expect(page.getByText('Could not load conversation history')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Start Conversation')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Send$/i })).toHaveCount(0);

  failMessages = false;
  await page.getByRole('button', { name: /Try Again/i }).click();
  await expect(page.getByText('Earlier guest note')).toBeVisible({ timeout: 15_000 });
});

test('WEB-49: failed KYC read shows unavailable status with retry instead of MISSING docs on a verified listing', async ({
  page,
  baseURL,
}) => {
  await authenticateAsVendor(page, baseURL!);
  let failKyc = true;

  await page.route('**/api/v1/vendor/businesses/biz_qa/verification**', (route) =>
    route.fulfill(
      failKyc
        ? { status: 422, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'Verification service error' }) }
        : {
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              success: true,
              data: {
                businessId: 'biz_qa',
                status: 'verified',
                kycState: 'APPROVED_LIVE',
                requiredDocuments: [
                  { key: 'id_proof', label: 'Government Photo ID', hint: 'Passport / PAN', isRequired: true },
                  { key: 'payout_kyc', label: 'Bank / Payout KYC', hint: 'Cancelled cheque', isRequired: true },
                ],
                verificationRecord: {
                  id:'verification_qa',businessId:'biz_qa',status: 'verified',
                  documents: [
                    { id: 'd1', verificationId:'verification_qa',documentType: 'id_proof', documentUrl: 'private-kyc://biz_qa/id.pdf', status: 'verified',privateUploadProvenance:'verified_private_receipt',metadataJson:{provider:'local_private',publicId:'biz_qa/id.pdf',isPrivate:true} },
                    { id: 'd2', verificationId:'verification_qa',documentType: 'payout_kyc', documentUrl: 'private-kyc://biz_qa/bank.pdf', status: 'verified',privateUploadProvenance:'verified_private_receipt',metadataJson:{provider:'local_private',publicId:'biz_qa/bank.pdf',isPrivate:true} },
                  ],
                  history: [],
                },
              },
            }),
          },
    ),
  );

  await page.goto('/vendor/businesses/biz_qa/verification');
  await expect(page.getByText('Could not load verification documents')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('0 / 2 ready')).toHaveCount(0);
  await expect(page.getByText('MISSING', { exact: true })).toHaveCount(0);

  failKyc = false;
  await page.getByRole('button', { name: /Try Again/i }).click();
  await expect(page.getByText('2 / 2 ready')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('MISSING', { exact: true })).toHaveCount(0);
});

test('vendor KYC private preview and upload reject unverified scope, public fallback and missing receipt', async ({page,baseURL})=>{
  await authenticateAsVendor(page,baseURL!);
  await page.addInitScript(()=>{
    const fixture=window as unknown as {openedKyc:string[];open:(url?:string|URL)=>null};
    fixture.openedKyc=[];
    fixture.open=(url)=>{fixture.openedKyc.push(String(url));return null;};
  });
  const existing={id:'doc_qa',verificationId:'ver_qa',documentType:'id_proof',documentUrl:'private-kyc://biz_qa/id.pdf',
    status:'pending',privateUploadProvenance:'verified_private_receipt',metadataJson:{provider:'local_private',publicId:'biz_qa/id.pdf',isPrivate:true}};
  let mismatched=true;
  let legacy=true;
  let submitted=false;
  let uploadVerified=false;
  let previewMode:'public'|'foreign'|'private'='public';
  const submissions:unknown[]=[];
  const receipt='synthetic-one-time-upload-receipt';
  const stagedMeta={provider:'local_private',publicId:'biz_qa/proof.pdf',mimeType:'application/pdf',originalName:'proof.pdf',fileSizeBytes:12,isPrivate:true,uploadReceipt:receipt};
  await page.route('**/api/v1/vendor/businesses/biz_qa/verification',route=>{
    if(route.request().method()==='POST'){
      submissions.push(route.request().postDataJSON());
      submitted=true;
      return route.fulfill({json:{success:true,data:{businessId:'biz_qa',verificationId:'ver_qa',status:'under_review'}}});
    }
    return route.fulfill({json:{success:true,data:{
      businessId:mismatched?'another-business':'biz_qa',status:submitted?'under_review':'pending',kycState:submitted?'UNDER_REVIEW':'DRAFT',
      requiredDocuments:[{key:'id_proof',label:'Government Photo ID',hint:'Passport / PAN',isRequired:true}],
      verificationRecord:{id:'ver_qa',businessId:'biz_qa',documents:[{...existing,privateUploadProvenance:legacy?'review_required':'verified_private_receipt'}],history:[]},
      listingLaunch:{paymentMode:'DIRECT',requiresPayoutVerification:false,blocker:null},
    }}});
  });
  await page.route('**/api/v1/vendor/businesses/biz_qa/verification/documents/doc_qa/signed-url',route=>{
    const exp=Math.floor(Date.now()/1000)+600;
    const key=previewMode==='foreign'?'other-biz/id.pdf':'biz_qa/id.pdf';
    return route.fulfill({json:{success:true,data:{
      signedUrl:previewMode==='public'?'https://public.example.test/id.pdf':`/api/v1/vendor/assets/kyc/download?key=${encodeURIComponent(key)}&expires=${exp}&sig=${'a'.repeat(64)}`,
      expiresAt:new Date(exp*1000).toISOString(),isPrivate:previewMode!=='public',
    }}});
  });
  await page.route('**/api/v1/vendor/businesses/biz_qa/verification/documents/upload',route=>route.fulfill({json:{
    success:true,data:{documentType:'id_proof',documentUrl:'private-kyc://biz_qa/proof.pdf',
      ...(uploadVerified?{uploadReceipt:receipt,metadataJson:stagedMeta}:{metadataJson:{provider:'local_private',publicId:'biz_qa/proof.pdf',isPrivate:true}}),
    },
  }}));
  await page.goto('/vendor/businesses/biz_qa/verification');
  await expect(page.getByText('Could not load verification documents')).toBeVisible();
  await expect(page.getByRole('button',{name:'View Secure Copy'})).toHaveCount(0);
  mismatched=false;
  await page.getByRole('button',{name:'Try Again'}).click();
  const preview=page.getByRole('button',{name:'View Secure Copy'});
  await expect(page.getByText('Re-upload required',{exact:true})).toBeVisible();
  await expect(preview).toBeDisabled();
  await expect(page.getByRole('button',{name:'Submit for Verification'})).toBeDisabled();
  legacy=false;
  await page.reload();
  await expect(preview).toBeEnabled();
  await preview.click();
  await expect(page.getByText(/A current private access link could not be verified/)).toBeVisible();
  expect(await page.evaluate(()=> (window as unknown as {openedKyc:string[]}).openedKyc)).toEqual([]);
  previewMode='foreign';
  await preview.click();
  await expect(preview).toBeEnabled();
  expect(await page.evaluate(()=> (window as unknown as {openedKyc:string[]}).openedKyc)).toEqual([]);
  previewMode='private';
  await preview.click();
  await expect.poll(()=>page.evaluate(()=> (window as unknown as {openedKyc:string[]}).openedKyc.length)).toBe(1);
  const opened=await page.evaluate(()=> (window as unknown as {openedKyc:string[]}).openedKyc[0]);
  expect(opened).toContain('/api/v1/vendor/assets/kyc/download?key=biz_qa%2Fid.pdf');
  const file=page.getByLabel(/Upload PDF/);
  await file.setInputFiles({name:'proof.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF fixture')});
  await expect(page.getByText(/did not return a verified private receipt/).first()).toBeVisible();
  await expect(page.getByText('Staged: proof.pdf')).toHaveCount(0);
  expect(submissions).toHaveLength(0);
  uploadVerified=true;
  await file.setInputFiles([]);
  await file.setInputFiles({name:'proof.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF fixture')});
  await expect(page.getByText('Staged: proof.pdf')).toBeVisible();
  await expect(page.getByText(receipt)).toHaveCount(0);
  await page.getByRole('button',{name:'Submit for Verification'}).click();
  await expect.poll(()=>submissions).toEqual([{documents:[{documentType:'id_proof',documentUrl:'private-kyc://biz_qa/proof.pdf',metadataJson:stagedMeta}],enforceRequiredDocs:true}]);
  await expect(page.getByText(/Verification Under Review/)).toBeVisible();
  await expect(page.getByText('Staged: proof.pdf')).toHaveCount(0);
});
