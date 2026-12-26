import { test, expect, type BrowserContext, type Page } from '@playwright/test';

const TEST_USER = {
  _id: 'usr_manish',
  id: 'usr_manish',
  name: 'Manish',
  displayName: 'Manish',
  email: 'manish@wakeru.test',
  role: 'user',
  activeMode: 'customer',
  preferences: {
    theme: 'light',
    defaultCurrency: 'INR',
    language: 'en',
    timezone: 'Asia/Kolkata',
  },
};

const TEST_TRIP = {
  _id: 'trip_pg_links',
  tripId: 'trip_pg_links',
  title: 'QA Demo: Postgres Expense Links',
  baseCurrency: 'INR',
  startDate: '2026-12-14T00:00:00.000Z',
  endDate: '2026-12-19T00:00:00.000Z',
  members: [
    { userId: 'usr_manish', displayName: 'Manish', role: 'owner', isActive: true },
    { userId: 'usr_friend', displayName: 'Trip Split', role: 'member', isActive: true },
  ],
  stops: [
    {
      _id: 'stop_1',
      title: 'Primary Stop',
      currency: 'INR',
      currentExchangeRate: 1,
      order: 0,
    },
  ],
};

async function setupExpensePageMocks(
  context: BrowserContext,
  page: Page,
  onCreateExpense: (payload: Record<string, unknown>) => void,
  trip = TEST_TRIP,
) {
  await context.addCookies([
    {
      name: 'wakeru_access_token',
      value: 'qa_demo_token',
      url: test.info().project.use.baseURL || 'http://localhost:3000',
    },
  ]);

  if (test.info().project.use.baseURL?.startsWith('http://localhost:')) {
    await context.route('**/*', route => new URL(route.request().url()).origin === test.info().project.use.baseURL ? route.continue() : route.abort());
  }
  await page.route('**/api/**', async (route) => {
    const url = route.request().url();
    const method = route.request().method();

    if (url.includes('/api/v1/auth/me')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            user: TEST_USER,
            vendor: null,
            hasVendorAccount: false,
            regionCode: 'IN',
          },
        }),
      });
    }

    if (url.endsWith('/api/v1/expenses') && method === 'POST') {
      const payload = route.request().postDataJSON() as Record<string, unknown>;
      onCreateExpense(payload);
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            expense: {
              _id: 'exp_new_900',
              tripId: 'trip_pg_links',
              stopId: 'stop_1',
              title: payload.title,
              category: payload.category,
              amountLocal: payload.amountLocal,
              amountBase: payload.amountLocal,
              currency: 'INR',
              baseCurrency: 'INR',
              paidBy: payload.paidBy,
              date: payload.date,
              splits: [
                { userId: 'usr_manish', amountLocal: 630, amountBase: 630, percentage: 70 },
                { userId: 'usr_friend', amountLocal: 270, amountBase: 270, percentage: 30 },
              ],
            },
          },
        }),
      });
    }

    if (url.includes('/api/v1/expenses/trip/trip_pg_links')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            expenses: [],
            pagination: { page: 1, limit: 30, totalPages: 1, totalCount: 0 },
          },
        }),
      });
    }

    if (url.includes('/api/v1/trips/trip_pg_links')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { trip: trip } }),
      });
    }

    if (url.includes('/api/v1/trips')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: { trips: [trip], pagination: { page: 1, limit: 20, totalPages: 1 } },
        }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: {} }),
    });
  });
}

test('WAK-23 reproduction: valid 70/30 Transport expense saves with geolocation blocked', async ({
  context,
  page,
}) => {
  await context.clearPermissions();
  let capturedPayload: Record<string, unknown> | null = null;
  let createCalls = 0;

  await setupExpensePageMocks(context, page, (payload) => {
    createCalls += 1;
    capturedPayload = payload;
  });

  await page.goto('/trips/trip_pg_links/expenses/add');

  await expect(page.locator('input[name="amountLocal"]')).toBeVisible({ timeout: 10_000 });
  const acceptConsent = page.getByRole('button', { name: 'Accept all' });
  if (await acceptConsent.isVisible({ timeout: 2_500 }).catch(() => false)) {
    await acceptConsent.click();
  }
  await page.locator('input[name="amountLocal"]').fill('900');
  await page.locator('input[name="title"]').fill('Airport Cab');
  await page.getByRole('button', { name: 'Transport' }).click();

  // Check Save Expense on Details step with Equal default
  const saveOnDetails = page.getByRole('button', { name: 'Save Expense' });
  await expect(saveOnDetails).toBeEnabled();

  // Open Customize Split -> Percent % -> 70 / 30 -> Continue to Review
  await page.getByRole('button', { name: 'Customize Split' }).click();
  await page.getByRole('button', { name: 'Percent %' }).click();

  const pctInputs = page.locator('input[type="number"][max="100"]');
  await expect(pctInputs).toHaveCount(2);
  await pctInputs.nth(0).fill('70');
  await pctInputs.nth(1).fill('30');

  await expect(page.getByText('100% Balanced')).toBeVisible();
  const continueBtn = page.getByRole('button', { name: 'Continue to Review' });
  await expect(continueBtn).toBeEnabled();
  await continueBtn.click();

  await expect(page.getByText('Split summary')).toBeVisible();
  await expect(page.getByText('₹630.00')).toBeVisible();
  await expect(page.getByText('₹270.00')).toBeVisible();
  expect(createCalls).toBe(0);
  const saveOnReview = page.getByRole('button', { name: 'Save Expense' });
  await expect(saveOnReview).toBeEnabled();
  await saveOnReview.click();

  await expect.poll(() => capturedPayload).not.toBeNull();
  expect(createCalls).toBe(1);
  expect(createCalls).toBe(1);
  expect(capturedPayload).toMatchObject({
    title: 'Airport Cab',
    category: 'transport',
    amountLocal: 900,
    split: {
      method: 'percentage',
      members: [
        { userId: 'usr_manish', percentage: 70 },
        { userId: 'usr_friend', percentage: 30 },
      ],
    },
  });
});

test('WAK-23 reproduction: valid 70/30 Transport expense saves with geolocation allowed', async ({
  context,
  page,
}) => {
  await context.grantPermissions(['geolocation'], { origin: test.info().project.use.baseURL });
  await context.setGeolocation({ latitude: 15.2993, longitude: 74.124 });
  let capturedPayload: Record<string, unknown> | null = null;
  let createCalls = 0;

  await setupExpensePageMocks(context, page, (payload) => {
    createCalls += 1;
    capturedPayload = payload;
  });

  await page.goto('/trips/trip_pg_links/expenses/add');

  await expect(page.locator('input[name="amountLocal"]')).toBeVisible({ timeout: 10_000 });
  const acceptConsent = page.getByRole('button', { name: 'Accept all' });
  if (await acceptConsent.isVisible({ timeout: 2_500 }).catch(() => false)) {
    await acceptConsent.click();
  }

  await page.locator('input[name="amountLocal"]').fill('900');
  await page.locator('input[name="title"]').fill('Ferry Ticket');
  await page.getByRole('button', { name: 'Transport' }).click();

  await page.getByRole('button', { name: 'Customize Split' }).click();
  await page.getByRole('button', { name: 'Percent %' }).click();

  const pctInputs = page.locator('input[type="number"][max="100"]');
  await pctInputs.nth(0).fill('70');
  await pctInputs.nth(1).fill('30');

  await page.getByRole('button', { name: 'Continue to Review' }).click();
  await expect(page.getByText('Split summary')).toBeVisible();
  await expect(page.getByText('₹630.00')).toBeVisible();
  await expect(page.getByText('₹270.00')).toBeVisible();
  const saveOnReview = page.getByRole('button', { name: 'Save Expense' });
  await expect(saveOnReview).toBeEnabled();
  await saveOnReview.click();

  await expect.poll(() => capturedPayload).not.toBeNull();
  expect(createCalls).toBe(1);
  expect(capturedPayload).toMatchObject({
    title: 'Ferry Ticket',
    category: 'transport',
    amountLocal: 900,
    location: {
      latitude: 15.2993,
      longitude: 74.124,
      source: 'gps',
    },
  });
});

test('WAK-23 blocker hint: missing expense name shows actionable banner and focuses field', async ({
  context,
  page,
}) => {
  await context.clearPermissions();
  let createCalls = 0;

  await setupExpensePageMocks(context, page, () => {
    createCalls += 1;
  });

  await page.goto('/trips/trip_pg_links/expenses/add');
  await expect(page.locator('input[name="amountLocal"]')).toBeVisible({ timeout: 10_000 });
  const acceptConsent = page.getByRole('button', { name: 'Accept all' });
  if (await acceptConsent.isVisible({ timeout: 2_500 }).catch(() => false)) {
    await acceptConsent.click();
  }

  await page.locator('input[name="amountLocal"]').fill('900');
  await page.getByRole('button', { name: 'Save Expense' }).click();

  await expect(
    page.getByText('Required before saving: Enter an expense name.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Fix now' }).click();
  await expect(page.locator('input[name="title"]')).toBeFocused();
  expect(createCalls).toBe(0);
});

test('WAK-39 solo save shows a persistent failure and keeps the draft', async ({context, page}) => {
  const solo = {...TEST_TRIP, members: TEST_TRIP.members.slice(0, 1)};
  await setupExpensePageMocks(context, page, () => {}, solo);
  let attempts = 0;
  const keys: string[] = [];
  await page.route('**/api/v1/expenses', async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    attempts++;
    keys.push(route.request().headers()['idempotency-key']);
    expect(route.request().postDataJSON()).not.toHaveProperty('requestKey');
    await route.fulfill({status: 422, json: {success: false, message: 'Check expense date'}});
  });
  await page.goto('/trips/trip_pg_links/expenses/add');
  await page.locator('input[name="amountLocal"]').fill('1');
  await page.locator('input[name="title"]').fill('Solo test');
  const consent = page.getByRole('button', {name:'Accept all'});
  if (await consent.isVisible()) await consent.click();
  await page.getByRole('button', { name: 'Save Expense' }).click();
  await expect(page.getByRole('alert').filter({hasText:'Save unconfirmed.'})).toContainText('before retrying');
  await expect(page.locator('input[name="title"]')).toHaveValue('Solo test');
  await expect(page.locator('input[name="amountLocal"]')).toHaveValue('1');
  expect(attempts).toBe(1);
  const save = page.getByRole('button', { name: 'Save Expense' });
  await save.click();
  await expect.poll(() => keys.length).toBe(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  await page.locator('input[name="title"]').fill('Edited solo');
  await save.click();
  await expect.poll(() => keys.length).toBe(3);
  expect(keys[2]).not.toBe(keys[0]);
});

for (const review of [false, true]) {
  test(`WAK-39 solo ${review ? 'review' : 'quick'} save waits for confirmation and posts once`, async ({context,page}) => {
    const solo = {...TEST_TRIP, members: TEST_TRIP.members.slice(0,1)};
    await setupExpensePageMocks(context, page, () => {}, solo);
    const posts: unknown[] = [];
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/api/v1/expenses', async route => {
      if (route.request().method() !== 'POST') return route.fallback();
      const body = route.request().postDataJSON();
      posts.push(body);
      await gate;
      await route.fulfill({status:201,json:{success:true,data:{expense:{
        ...body, _id:'solo-id',tripId:solo._id,amountBase:1,baseCurrency:'INR',
      }}}});
    });
    await page.goto('/trips/trip_pg_links/expenses/add');
    const amount = page.locator('input[name="amountLocal"]');
    await amount.fill('0');
    await page.locator('input[name="title"]').fill('Solo test');
    const consent = page.getByRole('button',{name:'Accept all'});
    if (await consent.isVisible()) await consent.click();
    const save = page.getByRole('button',{name:'Save Expense'});
    await save.click({timeout:15000});
    await expect(page.getByText(/Required before saving/)).toBeVisible();
    expect(posts).toHaveLength(0);
    await amount.fill('1');
    if (review) {
      await page.getByRole('button',{name:'Customize Split'}).click();
      await page.getByRole('button',{name:'Continue to Review'}).click();
    }
    await save.click({timeout:15000});
    try {
      await expect.poll(() => posts.length,{timeout:10000}).toBe(1);
      await expect(page.locator('button[type="submit"]').last()).toBeDisabled({timeout:5000});
      expect(posts[0]).toMatchObject({amountLocal:1,paidBy:'usr_manish',stopId:'stop_1',
        split:{method:'equal',memberIds:['usr_manish']}});
    } finally { release(); }
    await expect(page).toHaveURL(/trips\/trip_pg_links\/expenses\/?$/, {timeout:15000});
    expect(posts).toHaveLength(1);
  });
}

for (const method of ['equal', 'percentage', 'exact', 'shares', 'personal'] as const) {
  test('IMP-01 edit preserves ' + method + ' split and existing notes', async ({context,page}) => {
    let creates = 0;
    const updates: Record<string, unknown>[] = [];
    await setupExpensePageMocks(context, page, () => { creates++; });
    const expense = {
      _id: 'exp_existing', tripId: TEST_TRIP._id, stopId: 'stop_1', title: 'Taxi', category: 'transport',
      amountLocal: 900, paidBy: 'usr_manish', date: '2026-12-15T12:00:00.000Z',
      notes: 'Keep this note', tags: ['airport'], splitMethod: method,
      splits: [
        {userId: 'usr_manish', amountLocal:450, percentage:50, shares:1},
        {userId: 'usr_friend', amountLocal:450, percentage:50, shares:1},
      ],
    };
    await page.route('**/api/v1/expenses/exp_existing', route => {
      if (route.request().method() === 'PATCH') {
        const patch=route.request().postDataJSON();updates.push(patch);Object.assign(expense,patch);
      }
      return route.fulfill({json:{success:true,data:{expense}}});
    });
    await page.goto('/trips/trip_pg_links/expenses/edit?expenseId=exp_existing');
    const title = page.locator('input[name="title"]');
    await expect(title).toHaveValue('Taxi');
    const consent = page.getByRole('button', {name:'Accept all'});
    if (await consent.isVisible()) await consent.click();
    await title.fill('Taxi home');
    await page.getByRole('button', {name:'Save Changes'}).click();
    await expect.poll(() => updates.length, {timeout:15000}).toBe(1);
    expect(creates).toBe(0);
    expect(updates[0]).toMatchObject({
      title:'Taxi home', amountLocal:900, tags:['airport'], split:{method},
    });
    expect(updates[0]).not.toHaveProperty('notes');
    expect(expense.notes).toBe('Keep this note');
  });
}

for (const label of ['Equal', 'Exact', 'Shares', 'Personal']) {
  test('IMP-01 create ' + label + ' posts the reviewed split once', async ({context,page}) => {
    const posts: Record<string, unknown>[] = [];
    await setupExpensePageMocks(context, page, payload => posts.push(payload));
    await page.goto('/trips/trip_pg_links/expenses/add?title=Taxi&amount=900&stopId=stop_1');
    await expect(page.locator('input[name="title"]')).toHaveValue('Taxi');
    const consent = page.getByRole('button', {name:'Accept all'});
    if (await consent.isVisible()) await consent.click();
    await page.getByRole('button', {name:'Customize Split'}).click();
    await page.getByRole('button', {name:label, exact:true}).click();
    if (label === 'Exact') await page.getByRole('button', {name:'Split evenly'}).click();
    await page.getByRole('button', {name:'Continue to Review'}).click();
    await expect(page.getByText('Split summary')).toBeVisible();
    expect(posts).toHaveLength(0);
    await page.getByRole('button', {name:'Save Expense'}).click();
    await expect.poll(() => posts.length, {timeout:15000}).toBe(1);
    expect(posts[0]).toMatchObject({title:'Taxi', amountLocal:900, split:{method:label.toLowerCase()}});
  });
}

test('IMP-01 receipt navigation retains the selected trip without saving a draft', async ({context,page}) => {
  let creates = 0;
  await setupExpensePageMocks(context,page,() => { creates++; });
  await page.goto('/trips/trip_pg_links/expenses/add');
  const scan = page.getByRole('button',{name:'Scan Receipt'});
  await expect(scan).toBeVisible();
  const consent = page.getByRole('button', {name:'Accept all'});
  if (await consent.isVisible()) await consent.click();
  await scan.click();
  await expect(page).toHaveURL(/receipts\/upload\?tripId=trip_pg_links/);
  await expect(page.getByRole('button',{name:'Upload & Extract Receipt'})).toBeDisabled();
  expect(creates).toBe(0);
});

test('WAK-EXP-SHARES-001 fractional share creation matches preview, Review, validation and posted weights', async ({context,page}) => {
  const posts: Record<string,unknown>[] = [];
  await setupExpensePageMocks(context,page,payload=>posts.push(payload));
  await page.goto('/trips/trip_pg_links/expenses/add?title=Fixture%20fraction&amount=100.01&stopId=stop_1');
  await expect(page.locator('input[name="amountLocal"]')).toHaveValue('100.01');
  const consent=page.getByRole('button',{name:'Accept all'});
  if (await consent.isVisible()) await consent.click();
  await page.getByRole('button',{name:'Customize Split'}).click();
  await page.getByRole('button',{name:'Shares',exact:true}).click();
  const a=page.getByRole('spinbutton',{name:'Share units for Manish'});
  const b=page.getByRole('spinbutton',{name:'Share units for Trip Split'});
  const review=page.getByRole('button',{name:'Continue to Review'});
  await a.fill('1.5');
  await expect(page.getByText('2.5 total shares')).toBeVisible();
  await expect(page.getByText('₹60.01',{exact:true}).first()).toBeVisible();
  await expect(page.getByText('₹40.00',{exact:true}).first()).toBeVisible();
  await expect(review).toBeEnabled();
  await a.press('ArrowUp');
  await expect(a).toHaveValue('1.501');
  await a.press('ArrowDown');
  await expect(a).toHaveValue('1.5');
  await page.getByRole('button',{name:'Increase shares for Manish'}).click();
  await expect(a).toHaveValue('2.5');
  await page.getByRole('button',{name:'Decrease shares for Manish'}).click();
  await expect(a).toHaveValue('1.5');
  await a.fill('0.5');
  await expect(page.getByText('1.5 total shares')).toBeVisible();
  await expect(review).toBeEnabled();
  for (const invalid of ['1.0001','-1','10000000','']) {
    await a.fill(invalid);
    await expect(page.getByText('Invalid share units')).toBeVisible();
    await expect(review).toBeDisabled();
  }
  await a.fill('0');
  await b.fill('0');
  await expect(page.getByText('0 total shares')).toBeVisible();
  await expect(review).toBeDisabled();
  await a.fill('9999999.999');
  await b.fill('1');
  await expect(review).toBeEnabled();
  await expect(page.getByRole('button',{name:'Increase shares for Manish'})).toBeDisabled();
  await a.fill('1.5');
  await review.click();
  await expect(page.getByText('Split summary')).toBeVisible();
  await expect(page.getByText('₹60.01',{exact:true}).first()).toBeVisible();
  await expect(page.getByText('₹40.00',{exact:true}).first()).toBeVisible();
  expect(posts).toHaveLength(0);
  await page.getByRole('button',{name:'Save Expense'}).click();
  await expect.poll(()=>posts.length).toBe(1);
  expect(posts[0]).toMatchObject({amountLocal:100.01,split:{method:'shares',members:[
    {userId:'usr_manish',shares:1.5},{userId:'usr_friend',shares:1},
  ]}});
});

test('WAK-EXP-SHARES-001 editing fractional expense preserves excluded members and exact payload', async ({context,page}) => {
  let creates=0;
  const updates:Record<string,unknown>[]=[];
  const trip={...TEST_TRIP,members:[...TEST_TRIP.members,{userId:'usr_excluded',displayName:'Excluded Fixture',role:'member',isActive:true}]};
  await setupExpensePageMocks(context,page,()=>{creates++;},trip);
  const expense={
    _id:'exp_fraction',tripId:TEST_TRIP._id,stopId:'stop_1',title:'Fractional fixture',category:'transport',
    amountLocal:100.01,amountBase:100.01,amount:100.01,currency:'INR',baseCurrency:'INR',
    paidBy:'usr_manish',date:'2026-12-15T12:00:00.000Z',notes:'Original',splitMethod:'shares',
    splits:[{userId:'usr_manish',amountLocal:60.01,shares:1.5},{userId:'usr_friend',amountLocal:40,shares:1}],
  };
  await page.route('**/api/v1/expenses/exp_fraction',route=>{
    if(route.request().method()==='PATCH') {
      const patch=route.request().postDataJSON();updates.push(patch);Object.assign(expense,patch);
    }
    return route.fulfill({json:{success:true,data:{expense}}});
  });
  await page.goto('/trips/trip_pg_links/expenses/edit?expenseId=exp_fraction');
  await expect(page.locator('input[name="title"]')).toHaveValue('Fractional fixture');
  const consent=page.getByRole('button',{name:'Accept all'});
  if(await consent.isVisible()) await consent.click();
  await page.locator('input[name="title"]').fill('Fractional fixture revised');
  await page.getByRole('button',{name:'Customize Split'}).click();
  await expect(page.getByRole('spinbutton',{name:'Share units for Manish'})).toHaveValue('1.5');
  await expect(page.getByRole('spinbutton',{name:'Share units for Trip Split'})).toHaveValue('1');
  await expect(page.getByRole('spinbutton',{name:'Share units for Excluded Fixture'})).toHaveValue('0');
  await page.getByRole('button',{name:'Continue to Review'}).click();
  await expect(page.getByText('₹60.01',{exact:true}).first()).toBeVisible();
  await expect(page.getByText('₹40.00',{exact:true}).first()).toBeVisible();
  await page.getByRole('button',{name:'Save Changes'}).click();
  await expect.poll(()=>updates.length).toBe(1);
  expect(creates).toBe(0);
  expect(updates[0]).toMatchObject({title:'Fractional fixture revised',amountLocal:100.01,split:{method:'shares',members:[
    {userId:'usr_manish',shares:1.5},{userId:'usr_friend',shares:1},
  ]}});
  expect((updates[0].split as {members:unknown[]}).members).toHaveLength(2);
  expect(updates[0]).not.toHaveProperty('notes');
  expect(expense.notes).toBe('Original');
});

for (const review of [false,true]) {
  test(`WAK-39 solo ${review?'Review':'Quick Save'} recovers an unchanged draft with one fixture ledger row after reload`,async({context,page,baseURL})=>{
    test.skip(baseURL!=='http://localhost:3220','Use isolated loopback fixture');
    await context.addInitScript(()=>localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false})));
    const solo={...TEST_TRIP,members:TEST_TRIP.members.slice(0,1)};
    await setupExpensePageMocks(context,page,()=>{},solo);
    const titleText=review?'Fixture review recovery':'Fixture quick recovery';
    const writes: Array<{key:string,body:Record<string,unknown>}>=[];
    const committed = new Map<string,Record<string,unknown>>();
    let recover=false;
    let ledgerReads=0;
    const ledgerPath='/trips/trip_pg_links/expenses';
    const readLedger=async(route: import('@playwright/test').Route)=>{
      ledgerReads++;
      return route.fulfill({json:{success:true,data:{expenses:[...committed.values()],pagination:{page:1,limit:30,totalPages:1,totalCount:committed.size}}}});
    };
    await page.route('**/api/v1/expenses/trip/trip_pg_links*',readLedger);
    await page.route('**/api/v1/expenses',async route=>{
      if(route.request().method()!=='POST')return route.fallback();
      const body=route.request().postDataJSON();
      const key=route.request().headers()['idempotency-key'];
      writes.push({key,body});
      // Quick Save rejects the draft without committing. Review simulates an accepted
      // write whose response was lost, with an idempotent synthetic receipt service.
      if(recover||review){
        if(!committed.has(key))committed.set(key,{...body,_id:'fixture-solo-receipt',id:'fixture-solo-receipt',tripId:solo._id,
          amountBase:1.25,amountLocal:1.25,currency:'INR',baseCurrency:'INR',paidByName:'Manish',splitMethod:'equal',
          splits:[{userId:'usr_manish',amountBase:1.25,amountLocal:1.25,percentage:100}],isSettled:true});
      }
      if(!recover)return route.fulfill({status:review?504:422,json:{success:false,error:{code:'FIXTURE_UNCONFIRMED',message:review?'Fixture confirmation timed out':'Check expense date'}}});
      return route.fulfill({status:201,json:{success:true,data:{expense:committed.get(key)}}});
    });
    // Warm the local Next development route first, so compiling a new ledger route
    // in the second tab cannot force an unrelated development HMR full reload.
    await page.goto(ledgerPath);
    await expect(page.getByText('No expenses found',{exact:true})).toBeVisible();
    await page.goto(ledgerPath+'/add');
    const consent=page.getByRole('button',{name:'Accept all'});
    if(await consent.isVisible())await consent.click();
    await page.locator('input[name="title"]').fill(titleText);
    await page.locator('input[name="amountLocal"]').fill('1.25');
    if(review){
      await page.getByRole('button',{name:'Customize Split'}).click();
      await page.getByRole('button',{name:'Continue to Review'}).click();
      await expect(page.getByText('Split summary')).toBeVisible();
    }
    const save=page.getByRole('button',{name:'Save Expense'});
    await save.click();
    const alert=page.getByRole('alert').filter({hasText:'Save unconfirmed.'});
    await expect(alert).toContainText('Your draft is still here.');
    await expect(alert.getByRole('link',{name:'trip expenses'})).toHaveAttribute('href',ledgerPath);
    expect(committed.size).toBe(review?1:0);
    expect(writes[0].key).toBeTruthy();
    if(!review){
      await expect(page.locator('input[name="title"]')).toHaveValue(titleText);
      await expect(page.locator('input[name="amountLocal"]')).toHaveValue('1.25');
    }else{
      await expect(page.getByText('Split summary')).toBeVisible();
    }
    let unexpectedNavigations=0;
    page.on('framenavigated',frame=>{if(frame===page.mainFrame())unexpectedNavigations++;});
    const independentLedger=await context.newPage();
    try{
      await setupExpensePageMocks(context,independentLedger,()=>{},solo);
      await independentLedger.route('**/api/v1/expenses/trip/trip_pg_links*',readLedger);
      await independentLedger.goto(ledgerPath);
      if(review)await expect(independentLedger.getByText(titleText,{exact:true})).toHaveCount(1);
      else{
        await expect(independentLedger.getByText('No expenses found',{exact:true})).toBeVisible();
        await expect(independentLedger.getByText(titleText,{exact:true})).toHaveCount(0);
      }
    }finally{await independentLedger.close();}
    expect(unexpectedNavigations).toBe(0);
    const previousWrites=writes.length;
    recover=true;
    await save.click();
    await expect(page).toHaveURL(new RegExp(ledgerPath+'/?$'));
    await expect(page.getByText(titleText,{exact:true})).toHaveCount(1);
    await expect(page.getByText(/1 loaded item · Loaded base row sum:/)).toContainText('₹1.25');
    expect(writes.length).toBe(previousWrites+1);
    for(const write of writes){
      expect(write.key).toBe(writes[0].key);
      expect(write.body).toEqual(writes[0].body);
      expect(write.body).not.toHaveProperty('requestKey');
    }
    expect(writes[0].body).toMatchObject({title:titleText,amountLocal:1.25,paidBy:'usr_manish',stopId:'stop_1',split:{method:'equal',memberIds:['usr_manish']}});
    expect(committed.size).toBe(1);
    const reads=ledgerReads;
    await page.reload();
    await expect(page.getByText(titleText,{exact:true})).toHaveCount(1);
    await expect(page.getByText(/1 loaded item · Loaded base row sum:/)).toContainText('₹1.25');
    expect(ledgerReads).toBeGreaterThan(reads);
    expect(committed.size).toBe(1);
  });
}
