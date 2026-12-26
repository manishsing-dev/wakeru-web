import { test, expect } from '@playwright/test';

const LOCAL = 'http://localhost:3220';

test('WAK-PLAN-BOOK-SYNC-001 linked notes preserve schedule; exact booking editor handles atomic server response and conflict', async ({ page, context, baseURL }) => {
  test.skip(baseURL !== LOCAL, 'Use the isolated playwright.meeting-local.config.ts');
  const id = 'fixture-trip';
  const day1 = '2026-12-18';
  const day2 = '2026-12-19';
  const title = 'Flight Fixture City → Fixture Coast';
  const activity = {
    _id:'fixture-activity', time:'08:30', activity:title, category:'transit',
    linkedBookingType:'flight', linkedBookingId:'fixture-flight', linkedBookingStatus:'confirmed',
    location:'Fixture Coast', notes:'Original note',
  };
  const trip = {
    _id:id, title:'Fixture Booking Journey', status:'active', baseCurrency:'INR',totalSpentBase:0,
    startDate:day1,endDate:day2,members:[{userId:'fixture-user',displayName:'Fixture User',role:'owner',isActive:true}],
    stops:[{_id:'fixture-stop',name:'Fixture Coast',city:'Fixture Coast',currency:'INR',order:0}],
  };
  const plan = {
    _id:'fixture-plan',tripId:id,version:1,itinerary:[
      {_id:'day-one',date:day1,destination:'Fixture Coast',activities:[activity]},
      {_id:'day-two',date:day2,destination:'Fixture Coast',activities:[] as typeof activity[]},
    ],
    flightDetails:[{_id:'fixture-flight',type:'departure',airline:'Fixture Air',flightNo:'QA123',from:'Fixture City',to:'Fixture Coast',date:day1,time:'08:30',status:'confirmed'}],
    accommodationDetails:[],transportDetails:[],checklist:[],packingList:[],documents:[],importantContacts:[],
  };
  let bookingWrites=0, itineraryWrites=0, otherWrites=0;
  let failPlanRefresh=false, failedPlanReads=0;
  await page.clock.setFixedTime(new Date(day1+'T12:00:00Z'));
  await context.addCookies([{name:'wakeru_access_token',value:'qa_booking_fixture',url:LOCAL}]);
  await context.addInitScript(() => localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({
    hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false,
  })));
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== LOCAL) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    if (url.pathname.includes('/auth/me')) return route.fulfill({json:{success:true,data:{
      user:{_id:'fixture-user',id:'fixture-user',name:'Fixture User',displayName:'Fixture User',email:'fixture@example.test',role:'user',roles:['user'],activeMode:'customer',
        preferences:{theme:'light',defaultCurrency:'INR',language:'en',timezone:'UTC'}},
      vendor:null,hasVendorAccount:false,regionCode:'IN',
    }}});
    if (url.pathname.includes('/readiness')) return route.fulfill({json:{ready:true}});
    const method=route.request().method();
    const base='/api/v1/trips/'+id;
    if (url.pathname === base+'/plan/itinerary/day-one' && method==='PATCH') {
      itineraryWrites++;
      const draft = route.request().postDataJSON();
      expect(draft.activities).toEqual([{...activity,notes:'Updated fixture note'}]);
      plan.itinerary[0].activities=draft.activities;
      plan.version++;
      return route.fulfill({json:{success:true,data:plan}});
    }
    if (url.pathname === base+'/plan/flights/fixture-flight' && method==='PATCH') {
      bookingWrites++;
      const draft=route.request().postDataJSON();
      expect(draft.date).toBe(day2);
      expect(draft.time).toBe('14:45');
      if (bookingWrites===1) {
        failPlanRefresh=true;
        return route.fulfill({status:409,json:{success:false,error:{code:'BOOKING_LINK_CONFLICT',message:'Fixture target conflict; review linked itinerary.'}}});
      }
      plan.flightDetails[0]={...plan.flightDetails[0],...draft};
      const existing=plan.itinerary[0].activities[0];
      plan.itinerary[0].activities=[];
      plan.itinerary[1].activities=[{...existing,time:draft.time}];
      plan.version++;
      return route.fulfill({json:{success:true,data:plan}});
    }
    if (url.pathname.startsWith(base+'/plan') && method!=='GET') {
      otherWrites++;
      return route.fulfill({status:409,json:{success:false,error:{code:'UNEXPECTED_TEST_MUTATION',message:'Unexpected write in fixture'}}});
    }
    if (url.pathname===base+'/plan' && failPlanRefresh) {
      failedPlanReads++;
      return route.fulfill({status:503,json:{success:false,error:{code:'FIXTURE_UNAVAILABLE',message:'Synthetic refresh unavailable'}}});
    }
    if (url.pathname.startsWith(base+'/plan')) return route.fulfill({json:{success:true,data:plan}});
    if (url.pathname===base) return route.fulfill({json:{success:true,data:{trip}}});
    if (url.pathname.includes('/expenses/trip/') && url.pathname.includes('/analytics')) {
      return route.fulfill({json:{success:true,data:{overall:{totalSpent:0,expenseCount:0},byCategory:[],dailyTrend:[]}}});
    }
    if (url.pathname.includes('/expenses/trip/')) return route.fulfill({json:{success:true,data:{items:[],expenses:[],pagination:{page:1,limit:30,totalPages:1,total:0}}}});
    return route.fulfill({json:{success:true,data:{}}});
  });
  await page.goto('/trips/'+id);
  await page.getByRole('tab',{name:'Planner'}).click();
  const days=page.getByRole('tablist',{name:'Trip days'}).getByRole('tab');
  await expect(days).toHaveCount(2);
  await days.nth(0).click();
  await expect(page.getByRole('button',{name:'Move '+title+' to another day'})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Remove '+title})).toBeDisabled();
  await page.getByRole('button',{name:'Edit '+title}).click();
  let dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Activity name')).toBeDisabled();
  await expect(dialog.getByLabel(/Time \(optional/)).toBeDisabled();
  await expect(dialog.getByLabel('Location (optional)')).toBeDisabled();
  await dialog.getByLabel('Notes (optional)').fill('Updated fixture note');
  await dialog.getByRole('button',{name:'Save',exact:true}).click();
  await expect(dialog).toBeHidden();
  expect(itineraryWrites).toBe(1);

  await page.getByRole('button',{name:'Edit '+title}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Open booking editor'}).click();
  dialog=page.getByRole('dialog',{name:'Edit flight'});
  await expect(dialog.getByLabel('Flight number')).toHaveValue('QA123');
  await expect(dialog.getByLabel('Date')).toHaveValue(day1);
  await expect(dialog.getByLabel('Time')).toHaveValue('08:30');
  await dialog.getByLabel('Date').fill(day2);
  await dialog.getByLabel('Time').fill('');
  await dialog.getByRole('button',{name:'Save flight'}).click();
  await expect(dialog.getByRole('alert')).toContainText('actual travel date and time');
  expect(bookingWrites).toBe(0);
  await dialog.getByLabel('Time').fill('14:45');
  await dialog.getByRole('button',{name:'Save flight'}).click();
  await expect(dialog.getByRole('alert')).toContainText('Fixture target conflict');
  await expect(dialog.getByLabel('Date')).toHaveValue(day2);
  await expect(dialog.getByLabel('Time')).toHaveValue('14:45');
  await expect.poll(() => failedPlanReads).toBeGreaterThan(0);
  await expect(page.getByText(/Latest itinerary refresh failed/)).toBeVisible();
  await expect(dialog.getByLabel('Time')).toHaveValue('14:45');
  failPlanRefresh=false;
  await dialog.getByRole('button',{name:'Refresh itinerary'}).click();
  await expect(page.getByText(/Latest itinerary refresh failed/)).toHaveCount(0);
  await expect(dialog.getByLabel('Time')).toHaveValue('14:45');
  expect(bookingWrites).toBe(1);
  expect(itineraryWrites).toBe(1);

  // An explicit second submit receives one full server-confirmed plan, not a second itinerary PATCH.
  await dialog.getByRole('button',{name:'Save flight'}).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button',{name:'Delete (linked)',exact:true})).toBeDisabled();
  await page.getByRole('tab',{name:/Itinerary & Checklist/}).click();
  await days.nth(0).click();
  await expect(page.getByRole('button',{name:'Edit '+title})).toHaveCount(0);
  await days.nth(1).click();
  await expect(page.getByRole('button',{name:'Edit '+title})).toHaveCount(1);
  await page.getByRole('button',{name:'Edit '+title}).click();
  await expect(page.getByRole('dialog').getByLabel(/Time \(optional/)).toHaveValue('14:45');
  await expect(page.getByRole('dialog').getByLabel('Notes (optional)')).toHaveValue('Updated fixture note');
  expect(bookingWrites).toBe(2);
  expect(itineraryWrites).toBe(1);
  expect(otherWrites).toBe(0);
});

async function checkoutFixture(context:import('@playwright/test').BrowserContext){
  const owner={_id:'fixture-checkout-owner',id:'fixture-checkout-owner',name:'Fixture Checkout Owner',displayName:'Fixture Checkout Owner',email:'fixture@example.test',role:'user',activeMode:'customer',preferences:{theme:'light',defaultCurrency:'INR',language:'en',timezone:'UTC'}};
  const booking=(id:string,extra:Record<string,unknown>={})=>({id,travelerUserId:owner.id,travelerHash:'fixture-hash',businessId:'fixture-business',serviceId:'fixture-service',businessName:'Fixture '+id,bookingReference:'QA-'+id,status:'ACCEPTED',priceSnapshotMinor:500,currency:'JPY',bookingDate:'2026-12-28',paymentMode:'PAY_AT_HOST',createdAt:'2026-12-26T12:00:00Z',...extra});
  const rows=new Map<string,Record<string,unknown>>([
    ['pending',booking('pending',{paymentMode:'ONLINE_ESCROW'})],
    ['stale',booking('stale')],
    ['bad',booking('bad')],
    ['good',booking('good',{priceSnapshotMinor:0})],
    ['denied',booking('denied')],
  ]);
  const state={rows,writes:[] as {id:string;body:Record<string,unknown>;key:string}[],unexpectedWrites:[] as string[],external:[] as string[],deny:new Set<string>(),reservationReads:0};
  let reservation:Record<string,unknown>|null=null;
  await context.addCookies([{name:'wakeru_access_token',value:'qa_checkout_fixture',url:LOCAL}]);
  await context.addInitScript(()=>{localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false}));localStorage.setItem('wakeru:voucher_bookings_v1',JSON.stringify({denied:{id:'denied',businessName:'Stale private cached booking',status:'ACCEPTED'}}));});
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();
    if(url.origin!==LOCAL){if(url.hostname==='fixture-gateway.example.test')state.external.push(url.hostname);return route.abort();}
    if(!path.startsWith('/api/'))return route.continue();
    const ok=(data:unknown)=>route.fulfill({json:{success:true,data}});
    if(path.includes('/auth/me'))return ok({user:owner,vendor:null,hasVendorAccount:false,regionCode:'IN'});
    if(path.includes('/readiness'))return route.fulfill({json:{status:'ready'}});
    const match=path.match(/^\/api\/v1\/discover\/traveler\/bookings\/(\w+)$/);
    if(match&&method==='GET')return state.deny.has(match[1])?route.fulfill({status:403,json:{success:false,message:'Synthetic owner denied'}}):ok(rows.get(match[1])??null);
    const checkout=path.match(/^\/api\/v1\/discover\/bookings\/(\w+)\/checkout$/);
    if(checkout&&method==='POST'){
      const id=checkout[1],body=req.postDataJSON(),key=req.headers()['idempotency-key'];state.writes.push({id,body,key});
      const current=rows.get(id)!;
      const r={id:'fixture-reservation-'+id,bookingRequestId:id,travelerUserId:owner.id,businessId:current.businessId,serviceId:current.serviceId,paymentMode:'PAY_AT_HOST',status:'confirmed',priceSnapshotMinor:current.priceSnapshotMinor,currency:current.currency,bookingReference:current.bookingReference,businessName:current.businessName,startAt:'2026-12-28T00:00:00Z',endAt:'2026-12-29T00:00:00Z'};
      const pay={id:'fixture-payment-'+id,bookingRequestId:id,travelerUserId:owner.id,businessId:current.businessId,serviceId:current.serviceId,paymentMode:'PAY_AT_HOST',provider:'pay_at_host',providerOrderId:null,status:'PAY_AT_HOST_CONFIRMED',reservationId:r.id,grossAmountMinor:current.priceSnapshotMinor,currency:current.currency};
      if(id==='bad')return ok({bookingPayment:pay,reservation:r,paymentMode:'PAY_AT_HOST',requiresGatewayCheckout:true,checkoutUrl:'https://fixture-gateway.example.test/unsafe'});
      if(id!=='good'||body.paymentMode!=='PAY_AT_HOST')return route.fulfill({status:409,json:{success:false,message:'Synthetic mode conflict'}});
      reservation=r;rows.set(id,{...current,status:'CONFIRMED',reservation:r});
      return ok({bookingPayment:pay,reservation:r,paymentMode:'PAY_AT_HOST',requiresGatewayCheckout:false});
    }
    if(path.startsWith('/api/v1/discover/traveler/reservations/')&&method==='GET'){state.reservationReads++;return ok(reservation);}
    if(method!=='GET'){state.unexpectedWrites.push(method+' '+path);return route.fulfill({status:405,json:{success:false,message:'Synthetic fixture only'}});}
    if(path.includes('/discover/businesses/'))return ok({id:'fixture-business',businessName:'Fixture Business',currency:'JPY'});
    if(path.includes('/trips'))return ok({trips:[],pagination:{page:1,total:0,totalPages:0}});
    return ok({});
  });
  return state;
}

test('WAK checkout P0 no online launch or replacement from known/stale order, malformed gateway ack never confirms',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const state=await checkoutFixture(context);
  const complete=page.getByRole('button',{name:'Complete Checkout'}),modal=page.getByRole('dialog',{name:'Confirm Reservation Checkout'});
  const host=modal.getByRole('button',{name:/Reserve Now · Pay at Venue/});
  await page.goto('/bookings/pending');
  await expect(page.getByText('Checkout status needs review',{exact:true})).toBeVisible();
  await expect(complete).toHaveCount(0);expect(state.writes).toEqual([]);
  await page.goto('/bookings/stale');
  await expect(complete).toBeEnabled();await expect(page.getByText(/JPY.*500/).first()).toBeVisible();
  await complete.click();await expect(modal.getByText('Online payment unavailable',{exact:true})).toBeVisible();
  await expect(modal.getByRole('button',{name:/Pay Online/})).toHaveCount(0);
  state.rows.set('stale',{...state.rows.get('stale')!,paymentMode:'ONLINE_ESCROW'});
  await host.click();
  await expect(page.getByText('Review current booking',{exact:true})).toBeVisible();
  await expect(page.getByText('Checkout status needs review',{exact:true})).toBeVisible();
  expect(state.writes).toEqual([]);
  await page.goto('/bookings/bad');await complete.click();await host.click();
  await expect.poll(()=>state.writes.length).toBe(1);
  await expect(page.getByText('Reservation not confirmed',{exact:true})).toBeVisible();
  await expect(page.getByText('Checkout status needs review',{exact:true})).toBeVisible();
  expect(state.writes[0].body).toEqual({paymentMode:'PAY_AT_HOST',idempotencyKey:state.writes[0].key});
  expect(state.writes[0].key).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i);
  await expect(page).toHaveURL(/\/bookings\/bad$/);
  await expect(page.getByRole('button',{name:'Open Voucher Pass'})).toHaveCount(0);
  expect(context.pages()).toHaveLength(1);expect(state.external).toEqual([]);
  expect(await page.evaluate(()=>localStorage.getItem('wakeru:vouchers_v1'))).toBeNull();
  state.deny.add('denied');await page.goto('/bookings/denied');
  await expect(page.getByText('Unable to Load Booking',{exact:true})).toBeVisible();
  await expect(page.getByText('Stale private cached booking',{exact:true})).toHaveCount(0);
  await expect(complete).toHaveCount(0);
  expect(await page.evaluate(()=>localStorage.getItem('wakeru:voucher_bookings_v1'))).toContain('Stale private cached booking');
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK checkout P0 exact explicit PAY_AT_HOST zero JPY quote and verified owned reservation, no provider launch',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const state=await checkoutFixture(context);
  await page.goto('/bookings/good');
  await expect(page.getByText(/JPY.*0/).first()).toBeVisible();
  await page.getByRole('button',{name:'Complete Checkout'}).click();
  const modal=page.getByRole('dialog',{name:'Confirm Reservation Checkout'});
  await expect(modal.getByText('Online payment unavailable',{exact:true})).toBeVisible();
  await modal.getByRole('button',{name:/Reserve Now · Pay at Venue/}).click();
  await expect.poll(()=>state.writes.length).toBe(1);
  await expect(page).toHaveURL(/\/reservations\/fixture-reservation-good$/);
  expect(state.writes[0].body).toEqual({paymentMode:'PAY_AT_HOST',idempotencyKey:state.writes[0].key});
  expect(state.reservationReads).toBeGreaterThanOrEqual(1);
  expect(context.pages()).toHaveLength(1);
  expect(state.external).toEqual([]);expect(state.unexpectedWrites).toEqual([]);
});
