import { test, expect, type BrowserContext, type Page } from '@playwright/test';
const LOCAL=process.env.WAKERU_PLAYWRIGHT_LOCAL_URL??'http://localhost:3220';
const ID='fixture-planner-fx';
const JOURNEY='/trips/'+ID;
const API='/api/v1/trips/'+ID;
const OWNER={_id:'fixture-fx-owner',id:'fixture-fx-owner',userId:'fixture-fx-owner',name:'Fixture FX Owner',displayName:'Fixture FX Owner',email:'fixture@example.test',role:'user',activeMode:'customer',preferences:{theme:'light',defaultCurrency:'INR',language:'en',timezone:'UTC'}};
const tile='<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#d0e6ce"/></svg>';
const expenseRoute=JOURNEY+'/expenses/add';
type Stop={country?:string;startDate?:string;endDate?:string;_id:string;name:string;city:string;currency:string;currentExchangeRate?:number;order:number;budget?:number;totalSpentBase?:number;totalSpentLocal?:number;expenseCount?:number;rateLastUpdated?:string};
const oldExpense={
  _id:'fixture-old-expense',id:'fixture-old-expense',tripId:ID,stopId:'legacy-idr',title:'Fixture historical meal',category:'food',
  amount:20000,amountLocal:20000,amountBase:100,currency:'IDR',localCurrency:'IDR',baseCurrency:'INR',exchangeRateUsed:0.005,
  date:'2026-12-23T12:00:00Z',paidBy:OWNER.id,paidByName:OWNER.displayName,addedBy:OWNER.id,
  splitMethod:'equal',splits:[{userId:OWNER.id,amountLocal:20000,amountBase:100,percentage:100}],isSettled:false,tags:[],
};
type Expense=typeof oldExpense;
async function fixture(context:BrowserContext,mode:'stops'|'booking'|'links'|'lifecycle'='stops'){
  const stops:Stop[]=[
    {_id:'primary',name:'Fixture Primary',city:'Fixture Primary',currency:'INR',order:0,currentExchangeRate:1},
    {_id:'legacy-idr',name:'Fixture IDR Stop',city:'Fixture IDR City',currency:'IDR',order:1,currentExchangeRate:mode==='stops'?undefined:0.005,budget:100000,totalSpentBase:100,totalSpentLocal:20000,expenseCount:1},
  ];
  if(mode==='lifecycle')stops.splice(0,2,
    {_id:'placeholder',name:'Primary Stop',city:'',currency:'INR',order:0,currentExchangeRate:1},
    {_id:'first-panaji',name:'Panaji',city:'Panaji',country:'IN',startDate:'2026-12-24',currency:'INR',order:1,currentExchangeRate:1},
    {_id:'second-panaji',name:'Panaji',city:'Panaji',country:'IN',startDate:'2026-12-25',currency:'INR',order:2,currentExchangeRate:1});
  const expenses:Expense[]=[{...oldExpense,splits:oldExpense.splits.map(split=>({...split}))}];
  const flights=[{_id:'fixture-flight',type:'departure',airline:'Fixture Air',flightNo:'FX100',from:'Fixture City',to:'Fixture Coast',date:'2026-12-28',time:'10:00',status:'confirmed',cost:500,currency:'INR'}];
  const stay=(id:string,name:string,cost:number,currency?:string,stopId?:string)=>({_id:id,hotelName:name,address:'Fixture Avenue',checkIn:'2026-12-28',checkOut:'2026-12-29',confirmationNo:'',contact:'',notes:'',status:'confirmed',cost,currency,stopId});
  const accommodations=mode==='links'?[
    stay('match','Fixture matching IDR hotel',50000,'IDR','legacy-idr'),
    stay('mismatch','Fixture mismatched IDR hotel',50000,'IDR','primary'),
    stay('unknown','Fixture unknown currency hotel',777,undefined,'legacy-idr'),
  ]:mode==='lifecycle'?[{...stay('lifecycle-stay','Fixture pre-trip hotel',1500,'INR'),checkIn:'2026-12-19',checkOut:'2026-12-20'}]:[] as ReturnType<typeof stay>[];
  const plan={_id:'fixture-fx-plan',tripId:ID,version:1,groupSize:1,itinerary:[] as { _id:string;date:string;stopId?:string|null;destination?:string;theme?:string;dayNumber?:number;activities:{_id:string;activity:string;linkedBookingId?:string;linkedBookingType?:string;linkedBookingStatus?:string;time:string}[]}[],flightDetails:flights,accommodationDetails:accommodations,transportDetails:mode==='lifecycle'?[{_id:'fixture-post-rail',type:'train',from:'Fixture Coast',to:'Fixture Terminal',date:'2026-12-30',time:'09:30',cost:350,currency:'INR',status:'confirmed'}]:[],checklist:[],packingList:[],documents:[],importantContacts:[],
    budgetOverview:{total:10000,currency:'INR',spent:1320,flights:500,accommodation:0,transport:0,food:0,activities:0,shopping:0,miscellaneous:0},
  };
  if(mode==='lifecycle')plan.itinerary.push({_id:'fixture-day-24',date:'2026-12-24',stopId:'placeholder',activities:[]});
  let releaseLookup=()=>{};
  let lookupGate=Promise.resolve();
  const state={stops,expenses,plan,linkAttempts:[] as unknown[],linkKeys:[] as string[],linkFlags:[] as string[],ignoreNextLink:false,ackOnlyNextLink:false,failFullPlan:false,stopWrites:[] as Record<string,unknown>[],rateWrites:[] as Record<string,unknown>[],expenseWrites:[] as Record<string,unknown>[],bookingWrites:[] as Record<string,unknown>[],unexpectedWrites:[] as string[],
    rateProofGuard:false,tripReadsFail:false,expenseAttempts:[] as {body:Record<string,unknown>;key:string}[],historicalEdits:[] as Record<string,unknown>[],
    budgetReads:0,budgetUnavailableReads:0,paceProofMode:'none' as 'none'|'verified'|'stale',timelineUnavailable:false,timelineReads:0,budgetUnavailable:mode==='links',lookupRequests:0,lookupResponse:'unavailable' as 'unavailable'|'delayed',waitLookup:()=>{lookupGate=new Promise(resolve=>releaseLookup=resolve);},releaseLookup:()=>releaseLookup()};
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
    const planOk=(data:unknown)=>route.fulfill({json:{status:'success',data}});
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
      const payload=req.postDataJSON();
      state.expenseAttempts.push({body:payload,key:req.headers()['idempotency-key']});
      const actual=stops.find(stop=>stop._id===payload.stopId);
      const rate=actual?.currentExchangeRate;
      if(state.rateProofGuard){
        if(!actual||typeof rate!=='number'||!Number.isFinite(rate)||rate<=0){
          return route.fulfill({status:409,json:{success:false,error:{code:'INVALID_STOP_EXCHANGE_RATE',message:'Synthetic current rate unavailable'}}});
        }
        const proof=payload.expectedStopRate;
        if(!proof||proof.localCurrency!==actual.currency||proof.baseCurrency!=='INR'||proof.exchangeRate!==rate){
          return route.fulfill({status:409,json:{success:false,error:{code:'EXPENSE_RATE_REVIEW_REQUIRED',message:'Synthetic destination rate changed'}}});
        }
      }
      state.expenseWrites.push(payload);
      const appliedRate=state.rateProofGuard?rate!:0.006,baseAmount=Number((payload.amountLocal*appliedRate).toFixed(2));
      const id='fixture-new-expense-'+state.expenseWrites.length;
      const e={...oldExpense,_id:id,id,title:payload.title,amount:payload.amountLocal,amountLocal:payload.amountLocal,
        amountBase:baseAmount,exchangeRateUsed:appliedRate,date:payload.date,splits:[{userId:OWNER.id,amountLocal:payload.amountLocal,amountBase:baseAmount,percentage:100}]};
      expenses.push(e);if(stops[1]){stops[1].totalSpentLocal=expenses.reduce((sum,row)=>sum+row.amountLocal,0);stops[1].totalSpentBase=expenses.reduce((sum,row)=>sum+row.amountBase,0);stops[1].expenseCount=expenses.length;}
      return route.fulfill({status:201,json:{success:true,data:{expense:e}}});
    }
    if(path==='/api/v1/expenses/fixture-old-expense'&&method==='PATCH'){
      const body=req.postDataJSON();state.historicalEdits.push(body);
      if('expectedStopRate' in body||'stopId' in body)return route.fulfill({status:400,json:{success:false,message:'Fixture rejects edit rate proof or stop mutation'}});
      expenses[0]={...expenses[0],title:body.title??expenses[0].title};
      return ok({expense:expenses[0]});
    }
    // The saved booking is linked by the current atomic endpoint; never accept
    // client-owned itinerary arrays in this fixture.
    if(mode==='lifecycle'&&path===API+'/plan/itinerary/booking-links'&&method==='POST'){
      const body=req.postDataJSON();state.linkAttempts.push(body);state.linkKeys.push(req.headers()['idempotency-key']);state.linkFlags.push(req.headers()['x-wakeru-reviewed-planner-write']);
      expect(Object.keys(body).sort()).toEqual(['bookingId','bookingType','expectedDate','expectedVersion','reviewedStatus','reviewedTime','targetDayId'].sort());
      if(state.ignoreNextLink){state.ignoreNextLink=false;return planOk(plan);}
      const source=(body.bookingType==='stay'?plan.accommodationDetails:body.bookingType==='flight'?plan.flightDetails:plan.transportDetails).find(b=>b._id===body.bookingId);
      if(!source || body.expectedVersion!==plan.version)return route.fulfill({status:409,json:{success:false,error:{code:'PLAN_VERSION_CHANGED',message:'Fixture version mismatch'}}});
      const booking=source as Record<string,unknown>;
      const day=plan.itinerary.find(d=>d.date===body.expectedDate);
      if((day?day._id:null)!==body.targetDayId)return route.fulfill({status:409,json:{success:false,message:'Fixture day mismatch'}});
      const target: typeof plan.itinerary[number]=day??{_id:'fixture-day-'+body.expectedDate,date:body.expectedDate,activities:[]};
      const activity={_id:'fixture-linked-'+body.bookingId,activity:body.bookingType==='stay'?'Hotel check-in · '+booking.hotelName:(body.bookingType==='flight'?'Flight ':booking.type+': ')+booking.from+' → '+booking.to,
        category:body.bookingType==='stay'?'stay':'transit',location:body.bookingType==='stay'?(booking.address||booking.hotelName):booking.to,time:body.reviewedTime||'',linkedBookingType:body.bookingType,linkedBookingId:body.bookingId,linkedBookingStatus:body.reviewedStatus};
      const ack={tripId:ID,bookingType:body.bookingType,bookingId:body.bookingId,date:body.expectedDate,dayId:target._id,activityId:activity._id,version:plan.version+1,created:true,linkedBookingStatus:body.reviewedStatus,planningTime:body.reviewedTime,planningTimeSource:body.reviewedTime?'reviewed_manual_time':'unknown'};
      if(state.ackOnlyNextLink){state.ackOnlyNextLink=false;return planOk(ack);}
      if(!day)plan.itinerary.push(target);
      target.activities.push(activity);
      plan.version++;
      return planOk(ack);
    }
    if(path===API+'/plan/accommodations'&&method==='POST'){
      const payload=req.postDataJSON();state.bookingWrites.push(payload);accommodations.push(stay('created-stay',payload.hotelName,payload.cost,payload.currency));plan.version++;state.budgetUnavailable=true;
      return ok(plan);
    }
    if(path===API+'/plan/flights/fixture-flight'&&method==='PATCH'){
      const payload=req.postDataJSON();state.bookingWrites.push(payload);Object.assign(flights[0],payload);for(const day of plan.itinerary)for(const activity of day.activities)if(activity.linkedBookingId===flights[0]._id&&'status' in payload)activity.linkedBookingStatus=payload.status;plan.version++;
      return ok(plan);
    }
    if(method!=='GET'){state.unexpectedWrites.push(method+' '+path);return route.fulfill({status:405,json:{success:false,message:'Synthetic fixture only'}});}
    if(path===API)return state.tripReadsFail?route.fulfill({status:503,json:{success:false,error:{code:'FIXTURE_UNAVAILABLE',message:'Synthetic trip refresh unavailable'}}}):ok({trip:trip()});
    if(path==='/api/v1/trips')return ok({trips:[trip()],pagination:{page:1,totalPages:1,total:1}});
    if(path===API+'/financial-timeline'){
      state.timelineReads++;
      if(state.timelineUnavailable)return route.fulfill({status:403,json:{success:false,message:'Fixture membership removed'}});
      return ok({events:[{id:'0:fixture-expense',at:'2026-12-27T10:00:00.000Z',type:'expense_created',actorUid:OWNER.id,expenseId:'fixture-expense',localAmount:{minorUnits:'12345',currency:'INR'},baseAmount:null,notes:'private canary never shown'}],nextCursor:null,hasMore:false,coverage:'current_shared_non_archived_verified_source',completeHistoricalCoverage:false});
    }
    if(path===API+'/plan/budget'){
      state.budgetReads++;
      if(state.budgetUnavailable){state.budgetUnavailableReads++;return route.fulfill({status:503,json:{success:false,error:{code:'BUDGET_FX_UNAVAILABLE',message:'Fixture verified FX unavailable'}}});}
      const totalEstimated=accommodations.length?(flights[0].status==='cancelled'?251.94:751.94):500;
      const paceDay=state.paceProofMode==='stale'?'2020-01-01':new Date().toISOString().slice(0,10);
      const spendingPace=state.paceProofMode==='none'?undefined:{status:'available',tripId:ID,currency:'INR',dayBasis:'UTC',asOfUtcDay:paceDay,basis:'verified_shared_nonarchived',phase:'during',exponent:2,budgetMinor:'1000000',spentMinor:'900000',remainingMinor:'100000',remainingDays:3,dailyAllowanceMinor:'33333',projectedTotalMinor:'1200000',alert:{code:'near_limit',type:'critical',message:'untrusted arbitrary server text'}};
      return ok({overview:{totalBudget:10000,totalEstimated,totalSpent:1320,remaining:8680,utilizationPercentage:13,currency:'INR'},categories:{},plannedCosts:{flights:flights[0].status==='cancelled'?0:500,accommodation:accommodations.length?251.94:0,transport:0},stopBreakdown:[],alerts:[],spendingPace});
    }
    if(mode==='lifecycle'&&path===API+'/plan/flights/upcoming')return ok([{...flights[0],status:'confirmed'}]);
    if(path===API+'/plan'&&state.failFullPlan)return route.fulfill({status:403,json:{success:false,message:'Fixture current plan access denied'}});
    if(path.startsWith(API+'/plan'))return planOk(plan);
    if(path===API+'/members')return ok({members:trip().members});
    if(path==='/api/v1/expenses/fixture-old-expense')return ok({expense:expenses[0]});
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
  await dialog.getByLabel('Currency').selectOption('IDR');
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
  await expect(edit.getByLabel('Currency')).toHaveAttribute('aria-invalid','true');
  await expect(edit.getByRole('alert').filter({hasText:'Select a supported currency.'})).toBeVisible();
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

const reviewedUuid=/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
test('WAK-FX-STOP-001 reviewed create rate mismatch rejects stale proof, failed refresh retains draft, explicit refresh and new Save only',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic fixture only');
  const state=await fixture(context);
  state.rateProofGuard=true;state.stops[1].currentExchangeRate=0.005;
  await page.goto(JOURNEY+'/expenses'); // warm exact ledger route
  await page.goto(expenseRoute+'?stopId=legacy-idr');
  const title=page.locator('input[name="title"]'),amount=page.locator('input[name="amountLocal"]');
  await title.fill('Fixture reviewed rate lunch');await amount.fill('10000');
  await expect(page.getByText(/≈ ₹50\.00/).first()).toBeVisible();
  const save=page.getByRole('button',{name:'Save Expense',exact:true});
  state.stops[1].currentExchangeRate=0.006;
  await save.click();
  const alert=page.getByRole('alert').filter({hasText:'Destination rate review required.'});
  await expect(alert).toBeVisible();await expect(save).toBeDisabled();
  await expect(title).toHaveValue('Fixture reviewed rate lunch');await expect(amount).toHaveValue('10000');
  expect(state.expenses).toHaveLength(1);expect(state.expenseWrites).toHaveLength(0);
  expect(state.expenseAttempts).toHaveLength(1);
  expect(state.expenseAttempts[0].key).toMatch(reviewedUuid);
  expect(state.expenseAttempts[0].body.expectedStopRate).toEqual({localCurrency:'IDR',baseCurrency:'INR',exchangeRate:0.005});
  expect(state.expenseAttempts[0].body).not.toHaveProperty('requestScope');
  expect(state.expenseAttempts[0].body).not.toHaveProperty('requestKey');
  const refresh=alert.getByRole('button',{name:'Refresh destination rate',exact:true});
  state.tripReadsFail=true;
  await refresh.click();
  await expect(alert.getByText(/Could not verify a current rate/)).toBeVisible({timeout:60_000});
  await expect(save).toBeDisabled();await expect(title).toHaveValue('Fixture reviewed rate lunch');
  expect(state.expenseAttempts).toHaveLength(1);
  state.tripReadsFail=false;
  await refresh.click();
  await expect(page.getByRole('status').filter({hasText:'Rate refreshed: 1 IDR = 0.006 INR'})).toBeVisible();
  await expect(page.getByText(/≈ ₹60\.00/).first()).toBeVisible();
  await expect(title).toHaveValue('Fixture reviewed rate lunch');await expect(amount).toHaveValue('10000');
  await expect(save).toBeEnabled();
  expect(state.expenseAttempts).toHaveLength(1); // refresh did not write
  await save.click();
  await expect(page).toHaveURL(new RegExp(JOURNEY+'/expenses/?$'));
  expect(state.expenseAttempts).toHaveLength(2);expect(state.expenseWrites).toHaveLength(1);
  const second=state.expenseAttempts[1];
  expect(second.key).toMatch(reviewedUuid);expect(second.key).not.toBe(state.expenseAttempts[0].key);
  expect(second.body.expectedStopRate).toEqual({localCurrency:'IDR',baseCurrency:'INR',exchangeRate:0.006});
  expect(state.expenses.map(row=>row.amountBase)).toEqual([100,60]);
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-FX-STOP-001 invalid persisted current rate requires review; same reviewed body keeps UUID, tiny precision exact and historical stop immutable',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic fixture only');
  const state=await fixture(context);
  state.rateProofGuard=true;state.stops[1].currentExchangeRate=0.005;
  await page.goto(JOURNEY+'/expenses');
  await page.goto(expenseRoute+'?stopId=legacy-idr');
  const title=page.locator('input[name="title"]'),amount=page.locator('input[name="amountLocal"]');
  await title.fill('Fixture same reviewed lunch');await amount.fill('10000');
  await expect(page.getByText(/≈ ₹50\.00/).first()).toBeVisible();
  const save=page.getByRole('button',{name:'Save Expense',exact:true});
  state.stops[1].currentExchangeRate=undefined;
  await save.click();
  const alert=page.getByRole('alert').filter({hasText:'Destination rate review required.'});
  await expect(alert).toBeVisible();
  expect(state.expenseAttempts).toHaveLength(1);
  const refresh=alert.getByRole('button',{name:'Refresh destination rate'});
  await refresh.click();
  await expect(alert.getByText(/Could not verify a current rate/)).toBeVisible();
  await expect(save).toBeDisabled();await expect(title).toHaveValue('Fixture same reviewed lunch');
  expect(state.expenseAttempts).toHaveLength(1);
  state.stops[1].currentExchangeRate=0.005;
  await refresh.click();
  await expect(page.getByRole('status').filter({hasText:'Rate refreshed: 1 IDR = 0.005 INR'})).toBeVisible();
  await expect(save).toBeEnabled();
  await save.click();await expect(page).toHaveURL(new RegExp(JOURNEY+'/expenses/?$'));
  expect(state.expenseAttempts).toHaveLength(2);
  expect(state.expenseAttempts[1]).toEqual(state.expenseAttempts[0]);
  expect(state.expenses.map(row=>row.amountBase)).toEqual([100,50]);

  state.stops[1].currentExchangeRate=0.00000001;
  await page.goto(expenseRoute+'?stopId=legacy-idr');
  await title.fill('Fixture tiny reviewed rate');await amount.fill('100000000');
  await expect(page.getByText(/≈ ₹1\.00/).first()).toBeVisible();
  await save.click();await expect(page).toHaveURL(new RegExp(JOURNEY+'/expenses/?$'));
  expect(state.expenseAttempts.at(-1)?.body.expectedStopRate).toEqual({localCurrency:'IDR',baseCurrency:'INR',exchangeRate:0.00000001});
  expect(state.expenses.map(row=>row.amountBase)).toEqual([100,50,1]);

  state.stops[1].currentExchangeRate=0.006;
  await page.goto(JOURNEY+'/expenses/edit?expenseId=fixture-old-expense');
  const stop=page.getByLabel('Stop & currency');
  await expect(stop).toBeDisabled();await expect(stop).toHaveValue('legacy-idr');
  await expect(page.getByText(/≈ ₹100\.00/).first()).toBeVisible();
  await expect(page.getByText(/≈ ₹120\.00/)).toHaveCount(0);
  await title.fill('Fixture historical title edited');
  await page.getByRole('button',{name:'Save Changes',exact:true}).click();
  await expect(page).toHaveURL(/\/expenses\/fixture-old-expense$/);
  expect(state.historicalEdits).toHaveLength(1);
  expect(state.historicalEdits[0]).not.toHaveProperty('expectedStopRate');
  expect(state.historicalEdits[0]).not.toHaveProperty('stopId');
  expect(state.historicalEdits[0]).not.toHaveProperty('requestScope');
  expect(state.historicalEdits[0]).toMatchObject({amountLocal:20000,title:'Fixture historical title edited'});
  expect(state.expenses[0]).toMatchObject({amountBase:100,exchangeRateUsed:0.005,stopId:'legacy-idr'});
  // Missing original stop is displayed as unavailable, never relabeled to primary.
  state.stops.splice(state.stops.findIndex(row=>row._id==='legacy-idr'),1);
  await page.goto(JOURNEY+'/expenses/edit?expenseId=fixture-old-expense');
  await expect(stop).toBeDisabled();await expect(stop).toHaveValue('legacy-idr');
  await expect(stop.locator('option:checked')).toHaveText('Original or selected destination unavailable');
  await expect(page.getByText(/≈ ₹100\.00/).first()).toBeVisible();
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-PLAN-BOOK-001/002 persisted links navigate exact pre/core/post dates, reject hollow success and cancel without active readiness',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Use isolated fixture');
  await page.clock.setFixedTime(new Date('2026-12-24T12:00:00Z'));
  const state=await fixture(context,'lifecycle');
  await openBookings(page);
  const stay=page.getByRole('article').filter({hasText:'Fixture pre-trip hotel'});
  state.ignoreNextLink=true;
  await stay.getByRole('button',{name:'Show in itinerary'}).click();
  await expect(page.getByText('Link not confirmed',{exact:true})).toBeVisible();
  expect(state.plan.itinerary.flatMap(d=>d.activities)).toHaveLength(0);
  await stay.getByRole('button',{name:'Show in itinerary'}).click();
  await expect(page.getByText('Shown in itinerary',{exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:/Pre-trip/})).toBeVisible();
  await expect(page.getByText(/Hotel check-in.*Fixture pre-trip hotel/).first()).toBeVisible();
  await openBookings(page);
  await stay.getByRole('button',{name:'Open in itinerary'}).click();
  await expect(page.getByRole('heading',{name:/Pre-trip/})).toBeVisible();
  expect(state.linkAttempts).toHaveLength(2);
  expect(state.linkKeys[0]).toMatch(/^[0-9a-f-]{36}$/i);
  expect(state.linkKeys[0]).toBe(state.linkKeys[1]);
  expect(state.linkFlags).toEqual(['true','true']);
  await openBookings(page);
  const flight=page.getByRole('article').filter({hasText:'FX100'});
  await expect(page.getByText(/Next flight: Fixture City/)).toBeVisible();
  await flight.getByRole('button',{name:'Show in itinerary'}).click();
  await expect(page.getByText('1 of 10 trip days planned',{exact:false})).toBeVisible();
  await expect(page.getByText(/Flight Fixture City/).first()).toBeVisible();
  await openBookings(page);
  const rail=page.getByRole('article').filter({hasText:'Fixture Terminal'});
  await rail.getByRole('button',{name:'Show in itinerary'}).click();
  await expect(page.getByRole('heading',{name:/Post-trip/})).toBeVisible();
  await openBookings(page);
  await flight.getByRole('button',{name:'Edit',exact:true}).click();
  const edit=page.getByRole('dialog',{name:'Edit flight'});
  await edit.getByLabel('Status').selectOption('cancelled');
  await edit.getByRole('button',{name:'Save flight'}).click();
  await expect(edit).toBeHidden();
  await expect(page.getByText(/Next flight:/)).toHaveCount(0);
  await expect(page.getByText(/Cancelled record: INR ₹500\.00/)).toBeVisible();
  await openBookings(page);
  await expect(page.getByText(/Next flight:/)).toHaveCount(0);
  await flight.getByRole('button',{name:'Open in itinerary'}).click();
  await expect(page.getByText('0 of 10 trip days planned',{exact:false})).toBeVisible();
  await expect(page.getByText('Cancelled',{exact:true}).first()).toBeVisible();
  await expect(page.getByText(/1 booking missing \(flight\)/)).toBeVisible();
  expect(state.plan.itinerary.flatMap(d=>d.activities).map(a=>a.linkedBookingId).sort()).toEqual(['fixture-flight','fixture-post-rail','lifecycle-stay']);
  expect(state.plan.flightDetails[0]).toMatchObject({_id:'fixture-flight',cost:500,currency:'INR',status:'cancelled'});
  expect(state.expenseWrites).toHaveLength(0);expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-PLAN-BOOK-001 fresh current atomic link preserves unrelated and protected rows and rejects a hollow readback',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Use isolated fixture');
  const state=await fixture(context,'lifecycle');
  state.plan.itinerary.push({_id:'fixture-day-28',date:'2026-12-28',activities:[]});
  await openBookings(page);
  const flight=page.getByRole('article').filter({hasText:'FX100'});
  const target=state.plan.itinerary.find(row=>row._id==='fixture-day-28')!;
  // Another client adds unrelated activities after the displayed day was loaded.
  // Atomic append uses the current version and never transmits those activities.
  const manual={_id:'fixture-manual-existing',activity:'Keep unrelated fixture walk',time:'09:00',category:'activity',cost:31.25,currency:'USD'};
  const protectedRow={_id:'fixture-protected-rail',activity:'Existing linked fixture rail',time:'09:00',category:'transit',linkedBookingType:'transport',linkedBookingId:'other-rail',linkedBookingStatus:'confirmed',cost:1200,currency:'JPY',notes:'Keep fixture notes'};
  target.activities.push(manual,protectedRow);
  state.plan.version++;
  state.ackOnlyNextLink=true;
  await flight.getByRole('button',{name:'Show in itinerary'}).click();
  await expect(page.getByText('Link not confirmed',{exact:true})).toBeVisible();
  expect(target.activities).toEqual([manual,protectedRow]);
  expect(state.linkAttempts).toHaveLength(1);
  await flight.getByRole('button',{name:'Show in itinerary'}).click();
  await expect(page.getByText('Shown in itinerary',{exact:true})).toBeVisible();
  expect(state.linkKeys[0]).toBe(state.linkKeys[1]);
  expect(state.linkFlags).toEqual(['true','true']);
  expect(target.activities.slice(0,2)).toEqual([manual,protectedRow]);
  expect(target.activities.filter(row=>row.linkedBookingId==='fixture-flight')).toHaveLength(1);
  const attempted=state.linkAttempts[1] as Record<string,unknown>;
  expect(attempted).toMatchObject({bookingId:'fixture-flight',bookingType:'flight',targetDayId:target._id,expectedDate:'2026-12-28'});
  expect(attempted).not.toHaveProperty('activities');
  await openBookings(page);
  await flight.getByRole('button',{name:'Open in itinerary'}).click();
  await expect(page.getByText('Already in itinerary',{exact:true})).toBeVisible();
  expect(state.linkAttempts).toHaveLength(2);
  await openBookings(page);
  state.failFullPlan=true;
  const stay=page.getByRole('article').filter({hasText:'Fixture pre-trip hotel'});
  await stay.getByRole('button',{name:'Show in itinerary'}).click();
  await expect(page.getByText('Link not confirmed — refresh itinerary before retrying',{exact:true})).toBeVisible();
  await expect.poll(()=>state.linkAttempts.length).toBe(2);
  expect(state.expenseWrites).toHaveLength(0);expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-PLAN-DEST-002 same-name route labels use real ordinal, country and date with exact persisted IDs',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Use isolated fixture');
  const state=await fixture(context,'lifecycle');
  await page.goto(JOURNEY);
  await page.getByRole('tab',{name:'Planner',exact:true}).click();
  const days=page.getByRole('tablist',{name:'Trip days'});
  const editDay=async(day:RegExp,id:string,label:RegExp)=>{
    await days.getByRole('tab',{name:day}).click();
    await page.getByRole('button',{name:'Day options'}).click();
    await page.getByRole('button',{name:'Edit destination / focus'}).click();
    const dialog=page.getByRole('dialog');
    const select=dialog.getByLabel('Destination stop');
    await expect(select.getByRole('option',{name:'No destination yet',exact:true})).toHaveCount(1);
    await expect(select.getByRole('option',{name:/Stop 2 · Panaji · IN · 2026-12-24/})).toHaveAttribute('value','first-panaji');
    await expect(select.getByRole('option',{name:/Stop 3 · Panaji · IN · 2026-12-25/})).toHaveAttribute('value','second-panaji');
    await select.selectOption(id);
    await dialog.getByRole('button',{name:'Save',exact:true}).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(label).first()).toBeVisible();
  };
  await editDay(/^24\b/,'first-panaji',/Stop 2 · Panaji · IN · 2026-12-24/);
  await editDay(/^25\b/,'second-panaji',/Stop 3 · Panaji · IN · 2026-12-25/);
  expect(state.plan.itinerary.find(d=>d.date==='2026-12-24')?.stopId).toBe('first-panaji');
  expect(state.plan.itinerary.find(d=>d.date==='2026-12-25')?.stopId).toBe('second-panaji');
  await page.reload();await page.getByRole('tab',{name:'Planner',exact:true}).click();
  await days.getByRole('tab',{name:/^24\b/}).click();
  await expect(page.getByText(/Stop 2 · Panaji · IN · 2026-12-24/).first()).toBeVisible();
  await days.getByRole('tab',{name:/^25\b/}).click();
  await expect(page.getByText(/Stop 3 · Panaji · IN · 2026-12-25/).first()).toBeVisible();
  expect(state.stops.map(s=>s.name)).toEqual(['Primary Stop','Panaji','Panaji']);
  expect(state.unexpectedWrites).toEqual([]);
});


test('PROD07 and PROD05 verified read-only budget guidance and shared financial activity',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Use isolated fixture');
  const state=await fixture(context,'booking');state.paceProofMode='verified';
  await openBookings(page);
  await page.getByRole('button',{name:'Trip details & budget'}).click({timeout:15000});
  const guidance=page.getByRole('region',{name:'Verified budget guidance'});
  await expect(guidance.getByText('At least 90% of the plan budget is used.')).toBeVisible();
  await expect(guidance.getByText('₹333.33',{exact:true})).toBeVisible();
  await expect(page.getByText('untrusted arbitrary server text')).toHaveCount(0);
  state.paceProofMode='stale';await page.reload();
  await page.getByRole('tab',{name:'Planner',exact:true}).click({timeout:30000});
  await page.getByRole('tab',{name:/^Bookings/}).click({timeout:30000});
  await page.getByRole('button',{name:'Trip details & budget'}).click({timeout:15000});
  await expect(guidance.getByText('Verified budget guidance unavailable.')).toBeVisible();
  await expect(guidance.getByText('At least 90% of the plan budget is used.')).toHaveCount(0);
  await page.getByRole('tab',{name:'Expenses',exact:true}).click({timeout:30000});
  const history=page.getByRole('region',{name:'Shared financial activity'});
  await expect(history).toBeVisible();expect(state.timelineReads).toBe(0);
  const drawer=page.getByRole('dialog',{name:'Shared financial activity'});
  const historyButton=history.getByRole('button',{name:'View history'});
  await historyButton.click();
  await expect(drawer.getByText('Expense recorded')).toBeVisible();
  await expect(drawer.getByText('₹123.45 (recorded amount)')).toBeVisible();
  await expect(drawer.getByText(/not a complete ledger or balance/)).toBeVisible();
  await expect(page.getByText('private canary never shown')).toHaveCount(0);
  await page.keyboard.press('Escape');await expect(drawer).not.toBeVisible();await expect(historyButton).toBeFocused();
  state.timelineUnavailable=true;
  await historyButton.click();
  await expect(drawer.getByText('Shared history unavailable.')).toBeVisible();
  await expect(drawer.getByText('Expense recorded')).toHaveCount(0);
  expect(state.unexpectedWrites).toEqual([]);
});
