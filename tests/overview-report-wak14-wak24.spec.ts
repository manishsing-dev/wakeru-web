import fs from 'node:fs/promises';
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

const GOA_TRIP = {
  _id: 'trip_goa_1',
  tripId: 'trip_goa_1',
  title: 'QA Demo: Goa Weekend',
  baseCurrency: 'INR',
  totalSpentBase: 51800,
  startDate: '2026-12-14T00:00:00.000Z',
  endDate: '2026-12-19T00:00:00.000Z',
  members: [
    {
      userId: 'usr_manish',
      displayName: 'Manish',
      role: 'owner',
      totalPaidBase: 31800,
      totalOwesBase: 20720,
      isActive: true,
    },
    {
      userId: 'usr_friend',
      displayName: 'Trip Split',
      role: 'member',
      totalPaidBase: 1800,
      totalOwesBase: 31080,
      isActive: true,
    },
  ],
  stops: [
    {
      _id: 'stop_goa',
      title: 'Panjim',
      name: 'Panjim',
      currency: 'INR',
      totalSpentLocal: 51800,
      totalSpentBase: 51800,
      expenseCount: 3,
      order: 0,
    },
  ],
};

const GOA_EXPENSES = [
  {
    _id: 'exp_1',
    tripId: 'trip_goa_1',
    stopId: 'stop_goa',
    title: 'manish testing',
    category: 'transport',
    amountLocal: 50000,
    amountBase: 50000,
    currency: 'INR',
    baseCurrency: 'INR',
    paidBy: 'usr_manish',
    paidByName: 'Manish',
    date: '2026-12-14T10:00:00.000Z',
    splits: [
      { userId: 'usr_manish', amountLocal: 20000, amountBase: 20000 },
      { userId: 'usr_friend', amountLocal: 30000, amountBase: 30000 },
    ],
  },
  {
    _id: 'exp_2',
    tripId: 'trip_goa_1',
    stopId: 'stop_goa',
    title: 'Airport Cab',
    category: 'transport',
    amountLocal: 1000,
    amountBase: 1000,
    currency: 'INR',
    baseCurrency: 'INR',
    paidBy: 'usr_manish',
    paidByName: 'Manish',
    date: '2026-12-14T12:00:00.000Z',
    splits: [
      { userId: 'usr_manish', amountLocal: 500, amountBase: 500 },
      { userId: 'usr_friend', amountLocal: 500, amountBase: 500 },
    ],
  },
  {
    _id: 'exp_3',
    tripId: 'trip_goa_1',
    stopId: 'stop_goa',
    title: 'Ferry Pass',
    category: 'transport',
    amountLocal: 800,
    amountBase: 800,
    currency: 'INR',
    baseCurrency: 'INR',
    paidBy: 'usr_friend',
    paidByName: 'Trip Split',
    date: '2026-12-14T16:00:00.000Z',
    splits: [
      { userId: 'usr_manish', amountLocal: 220, amountBase: 220 },
      { userId: 'usr_friend', amountLocal: 580, amountBase: 580 },
    ],
  },
];

const GOA_SETTLEMENT = {
  _id: 'stl_goa_1',
  tripId: 'trip_goa_1',
  baseCurrency: 'INR',
  transactions: [
    {
      id: 'tx_conf_1',
      fromUserId: 'usr_friend',
      fromUserName: 'Trip Split',
      toUserId: 'usr_manish',
      toUserName: 'Manish',
      amount: 720,
      amountBase: 720,
      currency: 'INR',
      status: 'confirmed',
    },
    {
      id: 'tx_pending_1',
      fromUserId: 'usr_friend',
      fromUserName: 'Trip Split',
      toUserId: 'usr_manish',
      toUserName: 'Manish',
      amount: 30000,
      amountBase: 30000,
      currency: 'INR',
      status: 'pending',
    },
  ],
};

async function setupGoaOverviewMocks(context: BrowserContext, page: Page) {
  await context.addCookies([
    {
      name: 'wakeru_access_token',
      value: 'qa_demo_token',
      url: 'http://localhost:3000',
    },
  ]);

  await page.route('**/api/**', async (route) => {
    const url = route.request().url();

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

    if (url.includes('/api/v1/expenses/trip/trip_goa_1/analytics')) {
      await new Promise((r) => setTimeout(r, 350));
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            overall: { totalSpent: 51800, expenseCount: 3 },
            byCategory: [{ category: 'transport', totalAmount: 51800 }],
            dailyTrend: [{ date: '2026-12-14', totalAmount: 51800 }],
          },
        }),
      });
    }

    if (url.includes('/api/v1/expenses/trip/trip_goa_1')) {
      await new Promise((r) => setTimeout(r, 350));
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            items: GOA_EXPENSES,
            expenses: GOA_EXPENSES,
            pagination: { page: 1, limit: 30, totalPages: 1, total: 3 },
          },
        }),
      });
    }

    if (url.includes('/api/v1/settlements/trip/trip_goa_1')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            settlement: GOA_SETTLEMENT,
            summary: { netBalance: 30000, pendingCount: 1 },
          },
        }),
      });
    }

    if (url.includes('/api/v1/trips/trip_goa_1')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { trip: GOA_TRIP } }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: {} }),
    });
  });
}

test('WAK-14 & WAK-24: Goa Overview first load stays consistent and Trip Report matches Settle Up ₹30,000 balance', async ({
  context,
  page,
}) => {
  await setupGoaOverviewMocks(context, page);

  await page.goto('/trips/trip_goa_1');

  // Dismiss DPDP cookie consent if shown
  const acceptConsent = page.getByRole('button', { name: 'Accept all' });
  if (await acceptConsent.isVisible({ timeout: 2_500 }).catch(() => false)) {
    await acceptConsent.click();
  }

  const overview = page.getByRole('region', { name: 'Trip spending overview' });

  // Spent metric is visible immediately; delayed sub-panels must show Loading…, never "No expenses"
  await expect(overview.locator('strong', { hasText: '₹51,800.00' })).toBeVisible({
    timeout: 10_000,
  });
  await expect(
    overview.getByText('Daily spend will appear after expenses are added.'),
  ).toHaveCount(0);

  // After delayed analytics + expenses resolve, All trip -> Budget immediately populates without switching tabs
  await expect(overview.getByText('Transport')).toBeVisible({ timeout: 10_000 });
  await expect(overview.getByText('100% of spend')).toBeVisible();
  await expect(overview.getByText('Recent Expenses (3)')).toBeVisible();
  await expect(
    overview.locator('figure[aria-label="Daily trip expenses"]'),
  ).toBeVisible();

  // Switch to Categories and confirm Transport donut + breakdown render consistently
  await overview.getByRole('tab', { name: 'Categories' }).click();
  await expect(
    overview.locator('figure[aria-label="Expense categories"]'),
  ).toBeVisible();
  await expect(overview.getByRole('listitem').getByText('Transport')).toBeVisible();

  // Return to Budget, toggle Last 3 days -> All trip and confirm data stays intact
  await overview.getByRole('tab', { name: 'Budget' }).click();
  await overview.getByRole('tab', { name: 'Last 3 days' }).click();
  await overview.getByRole('tab', { name: 'All trip' }).click();
  await expect(overview.getByText('Recent Expenses (3)')).toBeVisible();

  // WAK-24: Open PDF & Text Trip Report modal and verify Settle Up ₹30,000 balance matches Settle Up tab
  await page.getByRole('button', { name: /PDF Report/i }).click();
  const preview = page.getByRole('textbox', { name: 'Text report preview' });
  await expect(preview).toBeVisible();
  const previewText = await preview.inputValue();
  expect(previewText).toContain('SETTLE UP OUTSTANDING');
  expect(previewText).toContain('Manish: Gets back ₹30,000.00');
  expect(previewText).toContain('Trip Split: Owes ₹30,000.00');
  expect(previewText).toContain('Net before settlements: -₹29,280.00');

  // Verify downloaded printable HTML report uses the exact same Settle Up ₹30,000 figures
  await page.evaluate(() => {
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw new Error('Denied');}}});
    document.execCommand = () => false;
  });
  await page.getByRole('button',{name:'Copy Text Report'}).click();
  await expect(page.getByText('Clipboard Blocked').first()).toBeVisible({timeout:5000});
  await expect(preview).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: /Download Printable Report/i }).click();
  const download = await downloadPromise;
  const downloadedPath = await download.path();
  expect(downloadedPath).toBeTruthy();
  const htmlContent = await fs.readFile(downloadedPath!, 'utf-8');
  expect(htmlContent).toContain('Gets back ₹30,000.00');
  expect(htmlContent).toContain('Owes ₹30,000.00');
  expect(htmlContent).toContain('Net before settlements');
});

const LOOPBACK = 'http://localhost:3220';
const RANGE_TRIP = 'fixture-wak14-range';
const RANGE_PATH = '/trips/' + RANGE_TRIP;

async function setupRangeFixture(context: BrowserContext, solo: boolean) {
  const today = new Date().toISOString().slice(0, 10);
  const older = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
  const idr = (amountBase?: number) => ({
    _id:'range-foreign', id:'range-foreign', tripId:RANGE_TRIP, stopId:'range-stop',
    title:'Fixture foreign expense', category:'food', date:today+'T12:00:00Z',
    amountLocal:20000, amount:20000, localCurrency:'IDR', currency:'IDR',
    ...(amountBase === undefined ? {} : {amountBase,baseCurrency:'INR'}),
    paidBy:TEST_USER.id,paidByName:TEST_USER.displayName,isSettled:false,
  });
  type Row = Record<string,unknown>;
  const row=(id:string,title:string,amount:number,category:string,date:string,personal:boolean):Row=>({
    _id:id,id,tripId:RANGE_TRIP,stopId:'range-stop',title,category,date:date+'T12:00:00Z',amountLocal:amount,
    amountBase:amount,amount,currency:'INR',localCurrency:'INR',baseCurrency:'INR',
    paidBy:TEST_USER.id,paidByName:TEST_USER.displayName,visibility:personal?'private':'shared',
    splits:personal?[]:[{userId:TEST_USER.id,amountBase:630,percentage:70},{userId:'usr_friend',amountBase:270,percentage:30}],
    isSettled:false,
  });
  let rows:Row[]=solo
    ? [row('solo-a','Fixture solo breakfast',250,'food',today,true),row('solo-b','Fixture solo transit',75.5,'transport',today,true)]
    : [row('range-older','Fixture older lunch',250,'food',older,true),
       row('range-group','Fixture group transport',900,'transport',today,false),
       row('range-personal-a','Fixture personal lunch',120,'food',today,true),
       row('range-personal-b','Fixture personal snack',80,'food',today,true)];
  let total=solo?325.5:1350;
  let initialPagination=!solo;
  const releases: (()=>void)[]=[];
  const state={hold:false,writes:[] as Row[],unexpectedWrites:[] as string[],analyticsReads:0,
    release:()=>{state.hold=false;releases.splice(0).forEach(fn=>fn());},
    addForeign:(amountBase?:number)=>{rows.push(idr(amountBase));if(amountBase!==undefined)total+=amountBase;},
    replaceForeign:()=>{rows=rows.map(r=>r._id==='range-foreign'?idr(undefined):r);},
  };
  const trip=()=>({_id:RANGE_TRIP,id:RANGE_TRIP,tripId:RANGE_TRIP,title:'Fixture WAK14 Journey',baseCurrency:'INR',
    totalSpentBase:total,totalBudget:5000,startDate:older+'T00:00:00Z',endDate:today+'T23:59:00Z',status:'active',
    members:solo?GOA_TRIP.members.slice(0,1):GOA_TRIP.members,stops:[{_id:'range-stop',title:'Fixture Stop',name:'Fixture Stop',currency:'INR',currentExchangeRate:1,totalSpentBase:total,order:0}],expenseCount:rows.length});
  await context.addCookies([{name:'wakeru_access_token',value:'qa_range_fixture_only',url:LOOPBACK}]);
  await context.addInitScript(()=>localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false})));
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();
    if(url.origin!==LOOPBACK)return route.abort();
    if(!path.startsWith('/api/'))return route.continue();
    const ok=(data:unknown)=>route.fulfill({json:{success:true,data}});
    if(path.includes('/auth/me'))return ok({user:TEST_USER,vendor:null,hasVendorAccount:false,regionCode:'IN'});
    if(path.includes('/readiness'))return route.fulfill({json:{status:'ready'}});
    if(path==='/api/v1/expenses'&&method==='POST'){
      const body=req.postDataJSON(); state.writes.push(body);
      const amount=Number(body.amountLocal);
      const saved={...row('range-new',String(body.title),amount,String(body.category||'food'),today,solo),...body,
        _id:'range-new',id:'range-new',tripId:RANGE_TRIP,amountBase:amount,amountLocal:amount,currency:'INR',baseCurrency:'INR'};
      rows.push(saved);total+=amount;initialPagination=false;state.hold=true;
      return route.fulfill({status:201,json:{success:true,data:{expense:saved}}});
    }
    if(method!=='GET'){state.unexpectedWrites.push(method+' '+path);return route.fulfill({status:405,json:{success:false,message:'Fixture only'}});}
    if(path.endsWith('/expenses/trip/'+RANGE_TRIP+'/analytics')){
      state.analyticsReads++; // old public stale aggregation excludes personal rows and has no base denomination
      return ok({overall:{totalSpent:900,expenseCount:1},byCategory:[{category:'transport',totalAmount:900}],dailyTrend:[{date:today,totalAmount:900}]});
    }
    if(path.endsWith('/expenses/trip/'+RANGE_TRIP)){
      if(state.hold)await new Promise<void>(resolve=>releases.push(resolve));
      const n=Number(url.searchParams.get('page')||1);
      const pageRows=initialPagination?(n===1?rows.slice(0,1):rows.slice(1)):rows;
      if(initialPagination&&n===2)initialPagination=false;
      return ok({expenses:pageRows,items:pageRows,pagination:{page:n,limit:30,total:rows.length,totalPages:n===2?2:initialPagination?2:1,hasMore:initialPagination&&n===1}});
    }
    if(path==='/api/v1/trips/'+RANGE_TRIP)return ok({trip:trip()});
    if(path.includes('/trips/'+RANGE_TRIP+'/members'))return ok({members:trip().members});
    if(path==='/api/v1/trips')return ok({trips:[trip()]});
    if(path.includes('/settlements/trip/'+RANGE_TRIP))return ok({settlement:{_id:'range-settlement',tripId:RANGE_TRIP,baseCurrency:'INR',transactions:[],isStale:false}});
    return ok({});
  });
  return state;
}

test('WAK14 group+personal complete range after direct entry, paginated incomplete, actual mock Save and delayed refresh, foreign denomination and reload',async({context,page,baseURL})=>{
  test.skip(baseURL!==LOOPBACK,'Synthetic loopback only');
  const state=await setupRangeFixture(context,false);
  try {
    await page.goto(RANGE_PATH);
    const overview=page.getByRole('region',{name:'Trip spending overview'});
    await expect(overview.getByText('Not all expense rows are verified as loaded.',{exact:false})).toBeVisible();
    await expect(overview.getByText('All trip visible expenses: Unavailable.',{exact:false})).toBeVisible();
    await overview.getByRole('tab',{name:'Last 3 days'}).click();
    await overview.getByRole('tab',{name:'Categories'}).click();
    await expect(overview.getByText('No expenses in this date range',{exact:true})).toHaveCount(0);
    await overview.getByRole('button',{name:'Load more expense rows'}).click();
    await expect(overview.getByText('Last 3 days spent: ₹1,100.00.',{exact:false})).toBeVisible();
    await expect(overview.getByRole('listitem').filter({hasText:'Food'}).getByText('₹200.00')).toBeVisible();
    await expect(overview.getByRole('listitem').filter({hasText:'Transport'}).getByText('₹900.00')).toBeVisible();
    await overview.getByRole('tab',{name:'Budget'}).click();
    await expect(overview.locator('figure[aria-label="Daily trip expenses"]').locator('[aria-label*="1.1K"]')).toBeVisible();
    await expect(overview.getByText('Recent Expenses (3)',{exact:true})).toBeVisible();
    await overview.getByRole('tab',{name:'Activity'}).click();
    await expect(overview.getByRole('button',{name:/Fixture personal lunch/})).toBeVisible();
    await expect(overview.getByRole('button',{name:/Fixture personal snack/})).toBeVisible();
    await expect(overview.getByRole('button',{name:/Fixture older lunch/})).toHaveCount(0);
    await overview.getByRole('tab',{name:'All trip'}).click();
    await expect(overview.getByText('All trip visible expenses: ₹1,350.00.',{exact:false})).toBeVisible();
    await expect(overview.getByRole('button',{name:/Fixture older lunch/})).toBeVisible();

    await overview.getByRole('button',{name:'Add expense',exact:true}).click();
    await page.locator('input[name="title"]').fill('Fixture saved lunch');
    await page.locator('input[name="amountLocal"]').fill('100');
    await page.getByRole('button',{name:'Save Expense'}).click();
    await expect.poll(()=>state.writes.length).toBe(1);
    expect(state.writes[0].amountLocal).toBe(100);
    await page.getByRole('button',{name:'Back to Trip'}).click({timeout:45_000});
    await expect(overview.getByText('Loading current expense rows…',{exact:false})).toBeVisible();
    await expect(overview.locator('figure[aria-label="Daily trip expenses"]')).toHaveCount(0);
    state.release();
    await expect(overview.getByText('All trip visible expenses: ₹1,450.00.',{exact:false})).toBeVisible();
    await overview.getByRole('tab',{name:'Last 3 days'}).click();
    await expect(overview.getByText('Last 3 days spent: ₹1,200.00.',{exact:false})).toBeVisible();
    await expect(overview.locator('figure[aria-label="Daily trip expenses"]').locator('[aria-label*="1.2K"]')).toBeVisible();
    await expect(overview.getByText('Recent Expenses (4)',{exact:true})).toBeVisible();
    await overview.getByRole('tab',{name:'Activity'}).click();
    await expect(overview.getByRole('button',{name:/Fixture saved lunch/})).toBeVisible();

    state.addForeign(100);
    await page.reload();
    await expect(overview.getByText('All trip visible expenses: ₹1,550.00.',{exact:false})).toBeVisible();
    await overview.getByRole('tab',{name:'Last 3 days'}).click();
    await expect(overview.getByText('Last 3 days spent: ₹1,300.00.',{exact:false})).toBeVisible();
    await overview.getByRole('tab',{name:'Activity'}).click();
    await expect(overview.getByRole('button',{name:/Fixture foreign expense.*Base: ₹100.00/})).toBeVisible();
    state.replaceForeign();
    await page.reload();
    await expect(overview.getByText('Expense totals unavailable.',{exact:false})).toBeVisible();
    await expect(overview.getByText('All trip visible expenses: Unavailable.',{exact:false})).toBeVisible();
    await expect(overview.locator('figure[aria-label="Daily trip expenses"]')).toHaveCount(0);
    await overview.getByRole('tab',{name:'Activity'}).click();
    await expect(overview.getByRole('button',{name:/Fixture foreign expense.*Base amount unavailable/})).toBeVisible();
    expect(state.unexpectedWrites).toEqual([]);
    expect(state.analyticsReads).toBe(0);
  } finally {state.release();}
});

test('WAK14 solo post-save visible overview agrees with current ledger after delayed refresh and hard reload',async({context,page,baseURL})=>{
  test.skip(baseURL!==LOOPBACK,'Synthetic loopback only');
  const state=await setupRangeFixture(context,true);
  try {
    await page.goto(RANGE_PATH);
    const overview=page.getByRole('region',{name:'Trip spending overview'});
    await expect(overview.getByText('All trip visible expenses: ₹325.50.',{exact:false})).toBeVisible();
    await overview.getByRole('button',{name:'Add expense',exact:true}).click();
    await page.locator('input[name="title"]').fill('Fixture solo saved expense');
    await page.locator('input[name="amountLocal"]').fill('100');
    await page.getByRole('button',{name:'Save Expense'}).click();
    await expect.poll(()=>state.writes.length).toBe(1);
    await page.getByRole('button',{name:'Back to Trip'}).click({timeout:45_000});
    await expect(overview.getByText('Loading current expense rows…',{exact:false})).toBeVisible();
    state.release();
    await expect(overview.getByText('All trip visible expenses: ₹425.50.',{exact:false})).toBeVisible();
    await expect(overview.getByText('Recent Expenses (3)',{exact:true})).toBeVisible();
    await overview.getByRole('tab',{name:'Last 3 days'}).click();
    await expect(overview.getByText('Last 3 days spent: ₹425.50.',{exact:false})).toBeVisible();
    await overview.getByRole('tab',{name:'Activity'}).click();
    await expect(overview.getByRole('button',{name:/Fixture solo saved expense/})).toBeVisible();
    await page.reload();
    await expect(overview.getByText('All trip visible expenses: ₹425.50.',{exact:false})).toBeVisible();
    expect(state.unexpectedWrites).toEqual([]);
  } finally {state.release();}
});
