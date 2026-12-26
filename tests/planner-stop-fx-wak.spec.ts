import { test, expect, type BrowserContext, type Page } from '@playwright/test';
const LOCAL='http://localhost:3220';
const ID='fixture-planner-fx';
const JOURNEY='/trips/'+ID;
const API='/api/v1/trips/'+ID;
const OWNER={_id:'fixture-fx-owner',id:'fixture-fx-owner',userId:'fixture-fx-owner',name:'Fixture FX Owner',displayName:'Fixture FX Owner',email:'fixture@example.test',role:'user',activeMode:'customer',preferences:{theme:'light',defaultCurrency:'INR',language:'en',timezone:'UTC'}};
const tile='<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#d0e6ce"/></svg>';
const expenseRoute=JOURNEY+'/expenses/add';
type Stop={_id:string;name:string;city:string;currency:string;currentExchangeRate?:number;order:number;budget?:number;totalSpentBase?:number;totalSpentLocal?:number;expenseCount?:number;rateLastUpdated?:string};
const oldExpense={
  _id:'fixture-old-expense',id:'fixture-old-expense',tripId:ID,stopId:'legacy-idr',title:'Fixture historical meal',category:'food',
  amount:20000,amountLocal:20000,amountBase:100,currency:'IDR',localCurrency:'IDR',baseCurrency:'INR',exchangeRateUsed:0.005,
  date:'2026-12-23T12:00:00Z',paidBy:OWNER.id,paidByName:OWNER.displayName,addedBy:OWNER.id,
  splitMethod:'equal',splits:[{userId:OWNER.id,amountLocal:20000,amountBase:100,percentage:100}],isSettled:false,tags:[],
};
type Expense=typeof oldExpense;
async function fixture(context:BrowserContext,mode:'stops'|'booking'|'links'='stops'){
  const stops:Stop[]=[
    {_id:'primary',name:'Fixture Primary',city:'Fixture Primary',currency:'INR',order:0,currentExchangeRate:1},
    {_id:'legacy-idr',name:'Fixture IDR Stop',city:'Fixture IDR City',currency:'IDR',order:1,currentExchangeRate:mode==='stops'?undefined:0.005,budget:100000,totalSpentBase:100,totalSpentLocal:20000,expenseCount:1},
  ];
  const expenses:Expense[]=[oldExpense];
  const flights=[{_id:'fixture-flight',type:'departure',airline:'Fixture Air',flightNo:'FX100',from:'Fixture City',to:'Fixture Coast',date:'2026-12-28',time:'10:00',status:'confirmed',cost:500,currency:'INR'}];
  const stay=(id:string,name:string,cost:number,currency?:string,stopId?:string)=>({_id:id,hotelName:name,address:'Fixture Avenue',checkIn:'2026-12-28',checkOut:'2026-12-29',confirmationNo:'',contact:'',notes:'',status:'confirmed',cost,currency,stopId});
  const accommodations=mode==='links'?[
    stay('match','Fixture matching IDR hotel',50000,'IDR','legacy-idr'),
    stay('mismatch','Fixture mismatched IDR hotel',50000,'IDR','primary'),
    stay('unknown','Fixture unknown currency hotel',777,undefined,'legacy-idr'),
  ]:[] as ReturnType<typeof stay>[];
  const plan={_id:'fixture-fx-plan',tripId:ID,version:1,groupSize:1,itinerary:[],flightDetails:flights,accommodationDetails:accommodations,transportDetails:[],checklist:[],packingList:[],documents:[],importantContacts:[],
    budgetOverview:{total:10000,currency:'INR',spent:1320,flights:500,accommodation:0,transport:0,food:0,activities:0,shopping:0,miscellaneous:0},
  };
  let releaseLookup=()=>{};
  let lookupGate=Promise.resolve();
  const state={stops,expenses,plan,stopWrites:[] as Record<string,unknown>[],rateWrites:[] as Record<string,unknown>[],expenseWrites:[] as Record<string,unknown>[],bookingWrites:[] as Record<string,unknown>[],unexpectedWrites:[] as string[],
    budgetReads:0,budgetUnavailableReads:0,budgetUnavailable:mode==='links',lookupRequests:0,lookupResponse:'unavailable' as 'unavailable'|'delayed',waitLookup:()=>{lookupGate=new Promise(resolve=>releaseLookup=resolve);},releaseLookup:()=>releaseLookup()};
  const trip=()=>({_id:ID,id:ID,title:'Fixture FX Journey',ownerId:OWNER.id,createdBy:OWNER.id,baseCurrency:'INR',status:'active',startDate:'2026-12-20',endDate:'2026-12-29',totalSpentBase:mode==='stops'?expenses.reduce((sum,e)=>sum+e.amountBase,0):1320,totalBudget:10000,stopCount:stops.length,members:[{...OWNER,role:'owner',isActive:true}],stops});
  const ledger=(rows:Expense[])=>({expenses:rows,pagination:{page:1,limit:30,total:rows.length,totalCount:rows.length,totalPages:1}});
  await context.addCookies([{name:'wakeru_access_token',value:'qa_fixture_planner_fx',url:LOCAL}]);
  await context.addInitScript(()=>localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false})));
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();
    if(url.origin!==LOCAL){
      if(url.hostname==='server.arcgisonline.com'||url.hostname==='tile.openstreetmap.org')return route.fulfill({contentType:'image/svg+xml',body:tile});
      return route.abort();
    }
    if(!path.startsWith('/api/'))return route.continue();
    const ok=(data:unknown)=>route.fulfill({json:{success:true,data}});
    if(path.includes('/auth/me'))return ok({user:OWNER,vendor:null,hasVendorAccount:false,regionCode:'IN'});
    if(path.includes('/readiness'))return route.fulfill({json:{status:'ready'}});
    if(path.includes('/subscription/entitlements'))return ok({limits:{stopsPerTrip:{value:25,unlimited:false}},usage:{stopsPerTrip:stops.length},remaining:{stopsPerTrip:25-stops.length}});
    if(path.includes('/location/currency/BD')){
      state.lookupRequests++;
      if(state.lookupResponse==='delayed'){await lookupGate;return ok({currency:'USD'});}
      return route.fulfill({status:400,json:{success:false,message:'Fixture currency lookup unavailable'}});
    }
    if(path.includes('/location/'))return ok(path.endsWith('/countries')?[]:{});
    if(path===API+'/stops'&&method==='POST'){
      const payload=req.postDataJSON();state.stopWrites.push(payload);
      stops.push({_id:'fixture-created',order:stops.length,...payload});
      return ok({stop:stops.at(-1)});
    }
    if(path===API+'/stops/legacy-idr/rate'&&method==='PATCH'){
      const payload=req.postDataJSON();state.rateWrites.push(payload);
      stops[1].currentExchangeRate=payload.currentExchangeRate;
      stops[1].rateLastUpdated='2026-12-26T00:00:00Z';
      return ok({stop:stops[1]});
    }
    if(path==='/api/v1/expenses'&&method==='POST'){
      const payload=req.postDataJSON();state.expenseWrites.push(payload);
      const e={...oldExpense,_id:'fixture-new-expense',id:'fixture-new-expense',title:payload.title,amount:payload.amountLocal,amountLocal:payload.amountLocal,
        amountBase:60,exchangeRateUsed:0.006,date:payload.date,splits:[{userId:OWNER.id,amountLocal:payload.amountLocal,amountBase:60,percentage:100}]};
      expenses.push(e);stops[1].totalSpentLocal=30000;stops[1].totalSpentBase=160;stops[1].expenseCount=2;
      return route.fulfill({status:201,json:{success:true,data:{expense:e}}});
    }
    if(path===API+'/plan/accommodations'&&method==='POST'){
      const payload=req.postDataJSON();state.bookingWrites.push(payload);accommodations.push(stay('created-stay',payload.hotelName,payload.cost,payload.currency));plan.version++;state.budgetUnavailable=true;
      return ok(plan);
    }
    if(path===API+'/plan/flights/fixture-flight'&&method==='PATCH'){
      const payload=req.postDataJSON();state.bookingWrites.push(payload);Object.assign(flights[0],payload);plan.version++;
      return ok(plan);
    }
    if(method!=='GET'){state.unexpectedWrites.push(method+' '+path);return route.fulfill({status:405,json:{success:false,message:'Synthetic fixture only'}});}
    if(path===API)return ok({trip:trip()});
    if(path==='/api/v1/trips')return ok({trips:[trip()],pagination:{page:1,totalPages:1,total:1}});
    if(path===API+'/plan/budget'){
      state.budgetReads++;
      if(state.budgetUnavailable){state.budgetUnavailableReads++;return route.fulfill({status:503,json:{success:false,error:{code:'BUDGET_FX_UNAVAILABLE',message:'Fixture verified FX unavailable'}}});}
      const totalEstimated=accommodations.length?(flights[0].status==='cancelled'?251.94:751.94):500;
      return ok({overview:{totalBudget:10000,totalEstimated,totalSpent:1320,remaining:8680,utilizationPercentage:13,currency:'INR'},categories:{},plannedCosts:{flights:flights[0].status==='cancelled'?0:500,accommodation:accommodations.length?251.94:0,transport:0},stopBreakdown:[],alerts:[]});
    }
    if(path.startsWith(API+'/plan'))return ok(plan);
    if(path===API+'/members')return ok({members:trip().members});
    if(path==='/api/v1/expenses/fixture-old-expense')return ok({expense:oldExpense});
    if(path.startsWith('/api/v1/expenses/stop/'))return ok(path.endsWith('/summary')?{categoryBreakdown:[]}:ledger(expenses));
    if(path.startsWith('/api/v1/expenses/trip/'))return ok(ledger(expenses));
    return ok({});
  });
  return state;
}

async function openBookings(page:Page){
  await page.goto(JOURNEY);
  await page.getByRole('tab',{name:'Planner',exact:true}).click({timeout:30_000});
  await page.getByRole('tab',{name:/^Bookings/}).click({timeout:30_000});
  await expect(page.getByRole('heading',{name:'Bookings & Tickets'})).toBeVisible();
}

test('WAK-FX-STOP-001 explicit manual IDR rate, exact precision and stale country lookup, save and reload',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Use isolated fixture');
  const state=await fixture(context);
  await page.goto(JOURNEY+'/stops/add');
  await page.getByLabel('Destination Name').fill('Fixture Created Stop');
  await page.getByLabel('City',{exact:true}).fill('Fixture City');
  await page.getByRole('button',{name:/Indonesia/i}).click();
  const rate=page.getByLabel('1 IDR → INR');
  const save=page.getByRole('button',{name:'Add Stop to Trip'});
  await expect(rate).toHaveValue('');
  await page.getByLabel('Budget (IDR)').fill('100000');
  await expect(save).toBeDisabled();
  for(const invalid of ['0','-1','0.000000001','1.123456789','1e-3','10000000000']){
    await rate.fill(invalid);await expect(save).toBeDisabled();expect(state.stopWrites).toHaveLength(0);
  }
  await rate.fill('0.005');
  await expect(page.getByText('Estimated budget equivalent at entered rate: INR ₹500.00')).toBeVisible();
  await expect(page.getByText(/Manual local-to-base rate/)).toBeVisible();
  await page.getByRole('button',{name:/United States/}).click();
  await expect(page.getByLabel('1 USD → INR')).toHaveValue('');
  await page.getByRole('button',{name:/Indonesia/i}).click();
  await expect(rate).toHaveValue('');
  await rate.fill('0.005');
  await page.getByLabel('Country',{exact:true}).fill('Bangladesh');
  await expect(page.getByText(/Destination currency could not be confirmed/)).toBeVisible();
  await expect(rate).toHaveValue('0.005');
  await expect(save).toBeDisabled();
  state.lookupResponse='delayed';state.waitLookup();
  await page.getByRole('button',{name:/Indonesia/i}).click();
  await page.getByLabel('Country',{exact:true}).fill('Bangladesh');
  await expect(page.getByText('Checking destination currency…')).toBeVisible();
  await expect.poll(()=>state.lookupRequests).toBeGreaterThanOrEqual(2);
  await page.getByRole('button',{name:/Japan/i}).click();
  const jpy=page.getByLabel('1 JPY → INR');
  await expect(jpy).toHaveValue('');
  await jpy.fill('0.55');
  const lateResponse=page.waitForResponse(response=>response.url().includes('/location/currency/BD')&&response.status()===200);
  state.releaseLookup();
  await lateResponse;
  await expect(jpy).toHaveValue('0.55');
  await page.getByRole('button',{name:/India/i}).click();
  await expect(page.getByLabel('1 INR → INR')).toHaveValue('1');
  await expect(page.getByLabel('1 INR → INR')).toBeDisabled();
  await page.getByRole('button',{name:/Indonesia/i}).click();
  await rate.fill('0.005');
  await expect(page.getByText('Estimated budget equivalent at entered rate: INR ₹500.00')).toBeVisible();
  await save.click({timeout:15_000});
  await expect.poll(()=>state.stopWrites.length).toBe(1);
  expect(state.stopWrites[0]).toMatchObject({name:'Fixture Created Stop',currency:'IDR',currentExchangeRate:0.005,budget:100000,country:'ID'});
  await expect(page).toHaveURL(new RegExp(JOURNEY+'/?$'));
  await page.goto(JOURNEY+'/stops/edit?stopId=fixture-created');
  await expect(page.getByLabel('1 IDR → INR')).toHaveValue('0.005');
  await expect(page.getByLabel('Budget (IDR)')).toHaveValue('100000');
  await expect(page.getByText('Estimated budget equivalent at entered rate: INR ₹500.00')).toBeVisible();
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-FX-STOP-001 invalid active FX blocks new expense and manual rate update preserves historical base amounts',async({context,page,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Use isolated fixture');
  const state=await fixture(context);
  // Prewarm the ledger route before opening the form, to avoid development
  // route compilation forcing a reload or memory spike immediately after save.
  await page.goto(JOURNEY+'/expenses');
  await expect(page.getByText('Fixture historical meal',{exact:true})).toBeVisible();
  await page.goto(expenseRoute+'?stopId=legacy-idr');
  await page.locator('input[name="amountLocal"]').fill('10000');
  await page.locator('input[name="title"]').fill('Fixture blocked lunch');
  await expect(page.getByText(/Destination exchange rate unavailable/)).toBeVisible();
  await expect(page.getByText('Base equivalent unavailable')).toBeVisible();
  await expect(page.getByRole('button',{name:'Save Expense'})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Customize Split'})).toBeDisabled();
  expect(state.expenseWrites).toHaveLength(0);
  await page.goto(JOURNEY+'/stops/legacy-idr');
  await expect(page.getByText(/Active FX rate unavailable/)).toBeVisible();
  await expect(page.getByText('₹100.00',{exact:true}).first()).toBeVisible();
  const rate=page.getByLabel('New manual rate: 1 IDR → INR');
  const update=page.getByRole('button',{name:'Update Rate'});
  await rate.fill('0.000000001');
  await expect(update).toBeDisabled();
  await rate.fill('0.006');
  await update.click({timeout:15_000});
  await expect(page.getByText('Active FX rate: 1 IDR = 0.006 INR')).toBeVisible();
  expect(state.rateWrites).toEqual([{currentExchangeRate:0.006}]);
  await page.reload();
  await expect(page.getByText('Active FX rate: 1 IDR = 0.006 INR')).toBeVisible();
  await expect(page.getByText('₹100.00',{exact:true}).first()).toBeVisible();
  await page.goto(JOURNEY+'/expenses/edit?expenseId=fixture-old-expense');
  await expect(page.locator('input[name="amountLocal"]')).toHaveValue('20000');
  await expect(page.getByText(/≈ ₹100\.00/)).toBeVisible();
  await expect(page.getByText(/≈ ₹120\.00/)).toHaveCount(0);
  await page.goto(expenseRoute+'?stopId=legacy-idr');
  await page.locator('input[name="amountLocal"]').fill('10000');
  await page.locator('input[name="title"]').fill('Fixture new-rate meal');
  await expect(page.getByText(/≈ ₹60\.00/)).toBeVisible();
  await page.getByRole('button',{name:'Customize Split'}).click();
  await page.getByRole('button',{name:'Continue to Review'}).click();
  await expect(page.getByText(/≈ ₹60\.00/)).toBeVisible();
  await page.getByRole('button',{name:'Save Expense'}).click({timeout:15_000});
  await expect(page).toHaveURL(new RegExp(JOURNEY+'/expenses/?$'));
  expect(state.expenseWrites).toHaveLength(1);
  expect(state.expenseWrites[0]).toMatchObject({stopId:'legacy-idr',amountLocal:10000});
  await expect(page.getByText('Fixture historical meal',{exact:true})).toBeVisible();
  await expect(page.getByText('Fixture new-rate meal',{exact:true})).toBeVisible();
  await expect(page.getByText(/2 loaded items · Loaded base row sum: ₹160\.00/)).toBeVisible();
  // A separately mounted ledger and then a document reload verify this
  // synthetic server receipt, rather than treating the success toast as proof.
  await page.close();
  const reopened=await context.newPage();
  await reopened.goto(JOURNEY+'/expenses',{waitUntil:'domcontentloaded'});
  await expect(reopened.getByText('Fixture historical meal',{exact:true})).toBeVisible();
  await expect(reopened.getByText('Fixture new-rate meal',{exact:true})).toBeVisible();
  await expect(reopened.getByText(/2 loaded items · Loaded base row sum: ₹160\.00/)).toBeVisible();
  await reopened.reload({waitUntil:'domcontentloaded'});
  await expect(reopened.getByText('Fixture historical meal',{exact:true})).toBeVisible();
  await expect(reopened.getByText('Fixture new-rate meal',{exact:true})).toBeVisible();
  await expect(reopened.getByText(/2 loaded items · Loaded base row sum: ₹160\.00/)).toBeVisible();
  await reopened.close();
  expect(state.expenses[0]).toMatchObject({amountLocal:20000,amountBase:100,exchangeRateUsed:0.005});
  expect(state.expenses[1]).toMatchObject({amountLocal:10000,amountBase:60,exchangeRateUsed:0.006});
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-PLAN-BOOK-FX-001 mixed manual stay and cancelled flight remain grouped; unavailable budget never displays nominal INR',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Use isolated fixture');
  const state=await fixture(context,'booking');
  await openBookings(page);
  await expect(page.getByText(/Active: INR ₹500\.00/)).toBeVisible();
  await page.getByRole('button',{name:'Trip details & budget'}).click({timeout:15_000});
  await expect(page.getByText('Plan Budget',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Add booking',exact:true}).click({timeout:15_000});
  await page.getByRole('dialog',{name:'Add a booking or ticket'}).getByRole('button',{name:/Hotel \/ Stay/}).click({timeout:15_000});
  const dialog=page.getByRole('dialog',{name:'Add stay'});
  await dialog.getByLabel('Property name').fill('Fixture fictional hotel');
  await dialog.getByLabel('Check-in').fill('2026-12-28');
  await dialog.getByLabel('Check-out').fill('2026-12-29');
  await dialog.getByLabel('Cost').fill('50000');
  await dialog.getByLabel('Currency').fill('IDR');
  const before=state.budgetReads;
  await dialog.getByRole('button',{name:'Save stay'}).click({timeout:15_000});
  await expect(dialog).toBeHidden();
  expect(state.bookingWrites).toHaveLength(1);
  expect(state.bookingWrites[0]).toMatchObject({hotelName:'Fixture fictional hotel',cost:50000,currency:'IDR'});
  await expect(page.getByText(/Active: IDR .*50[,.]000/)).toBeVisible();
  await expect(page.getByText(/Active: INR ₹500\.00/)).toBeVisible();
  await expect.poll(()=>state.budgetReads).toBeGreaterThan(before);
  await expect(page.getByText(/Budget totals unavailable/).first()).toBeVisible();
  await expect(page.getByText(/₹50,?500\.00|₹50,?000\.00/)).toHaveCount(0);
  expect(state.expenseWrites).toHaveLength(0);
  state.budgetUnavailable=false;
  await openBookings(page);
  await page.getByRole('button',{name:'Trip details & budget'}).click({timeout:15_000});
  await expect(page.getByText('₹751.94',{exact:true})).toBeVisible();
  await expect(page.getByText('₹1,320.00',{exact:true}).first()).toBeVisible();
  await expect(page.getByText(/Active: IDR .*50[,.]000/)).toBeVisible();
  await expect(page.getByText(/Active: INR ₹500\.00/)).toBeVisible();
  const flight=page.getByRole('article').filter({hasText:'FX100'});
  await flight.getByRole('button',{name:'Edit',exact:true}).click({timeout:15_000});
  const edit=page.getByRole('dialog',{name:'Edit flight'});
  await edit.getByLabel('Status').selectOption('cancelled');
  await edit.getByRole('button',{name:'Save flight'}).click({timeout:15_000});
  await expect(edit).toBeHidden();
  await expect(page.getByText(/Cancelled record: INR ₹500\.00/)).toBeVisible();
  await expect(page.getByText(/Active: INR ₹500\.00/)).toHaveCount(0);
  await expect(page.getByText(/Active: IDR .*50[,.]000/)).toBeVisible();
  expect(state.bookingWrites[1]).toMatchObject({status:'cancelled',cost:500,currency:'INR'});
  await openBookings(page);
  await expect(page.getByText(/Cancelled record: INR ₹500\.00/)).toBeVisible();
  await expect(page.getByText(/Active: IDR .*50[,.]000/)).toBeVisible();
  await expect(page.getByText(/Cancellation does not confirm a refund or change actual spend/)).toBeVisible();
  expect(state.expenseWrites).toHaveLength(0);
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-PLAN-BOOK-FX-001 unknown booking currency remains unavailable, matching and mismatched linked expense drafts never relabel nominal amounts',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Use isolated fixture');
  const state=await fixture(context,'links');
  await openBookings(page);
  await expect(page.getByText('Active cost currency unavailable (1)',{exact:true})).toBeVisible();
  const unknown=page.getByRole('article').filter({hasText:'Fixture unknown currency hotel'});
  await expect(unknown.getByText('Cost currency unavailable')).toBeVisible();
  await expect(page.getByText(/₹777\.00/)).toHaveCount(0);
  await unknown.getByRole('button',{name:'Edit',exact:true}).click({timeout:15_000});
  const edit=page.getByRole('dialog',{name:'Edit stay'});
  await expect(edit.getByLabel('Currency')).toHaveValue('');
  await expect(edit.getByLabel('Cost')).toHaveValue('777');
  await edit.getByRole('button',{name:'Save stay'}).click({timeout:15_000});
  await expect(edit.getByRole('alert')).toContainText('explicitly confirm its original currency');
  expect(state.bookingWrites).toHaveLength(0);
  await edit.getByRole('button',{name:'Cancel',exact:true}).click();
  await unknown.getByRole('button',{name:'Link expense'}).click({timeout:15_000});
  await expect(page.locator('input[name="title"]')).toHaveValue('Fixture unknown currency hotel');
  await expect(page.locator('input[name="amountLocal"]')).toHaveValue('');
  await expect(page.getByText(/Booking currency unavailable/)).toBeVisible();

  await openBookings(page);
  await page.getByRole('article').filter({hasText:'Fixture mismatched IDR hotel'}).getByRole('button',{name:'Link expense'}).click({timeout:15_000});
  await expect(page.locator('input[name="title"]')).toHaveValue('Fixture mismatched IDR hotel');
  await expect(page.locator('input[name="amountLocal"]')).toHaveValue('');
  await expect(page.getByText(/Booking currency: IDR/)).toBeVisible();
  await openBookings(page);
  await page.getByRole('article').filter({hasText:'Fixture matching IDR hotel'}).getByRole('button',{name:'Link expense'}).click({timeout:15_000});
  await expect(page.locator('input[name="title"]')).toHaveValue('Fixture matching IDR hotel');
  await expect(page.locator('input[name="amountLocal"]')).toHaveValue('50000');
  await expect(page.getByText(/≈ ₹250\.00/)).toBeVisible();
  await page.getByLabel('Stop & currency').selectOption('primary');
  await expect(page.locator('input[name="amountLocal"]')).toHaveValue('');
  await expect(page.getByText(/Booking currency: IDR/)).toBeVisible();
  expect(state.expenseWrites).toHaveLength(0);
  expect(state.bookingWrites).toHaveLength(0);
  expect(state.unexpectedWrites).toEqual([]);
});
