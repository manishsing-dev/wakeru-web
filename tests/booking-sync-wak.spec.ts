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
    ['status-only',booking('status-only')],
    ['legacy-host',booking('legacy-host',{status:'ACCEPTED'})],
    ...['cancel-online','cancel-stale','cancel-denied','cancel-bad'].map(id=>[id,booking(id,{status:'PENDING',paymentMode:'ONLINE_ESCROW'})] as const),
  ]);
  const state={rows,writes:[] as {id:string;body:Record<string,unknown>;key:string}[],unexpectedWrites:[] as string[],external:[] as string[],deny:new Set<string>(),denyStatus:new Set<string>(),statusOverrides:new Map<string,Record<string,unknown>>(),statusReads:0,reservationReads:0,cancellations:[] as string[]};
  let reservation:Record<string,unknown>|null=null;
  const legacy={id:'fixture-reservation-legacy',bookingRequestId:'legacy-host',travelerUserId:owner.id,regionCode:'IN',businessId:'fixture-business',serviceId:'fixture-service',paymentMode:'PAY_AT_HOST',status:'confirmed',priceSnapshotMinor:500,currency:'JPY',bookingReference:'QA-legacy',businessName:'Fixture legacy host'};
  rows.set('legacy-host',{...rows.get('legacy-host')!,reservation:legacy});
  const statusFor=(id:string)=>{
    const current=rows.get(id)!;
    const host=Boolean(current.reservation)&&current.paymentMode==='PAY_AT_HOST';
    const online=current.paymentMode==='ONLINE_ESCROW'||id==='status-only';
    const legacyHost=id==='legacy-host';
    const base={bookingRequestId:id,bookingStatus:String(current.status).toLowerCase(),paymentMode:online?'ONLINE_ESCROW':'PAY_AT_HOST',
      recordedPaymentStatus:host&&!legacyHost?'PAY_AT_HOST_CONFIRMED':online?'CREATED':null,
      provider:host&&!legacyHost?'pay_at_host':online?'razorpay':null,providerMode:host?'not_applicable':online?'unknown':null,
      quote:{amountMinor:current.priceSnapshotMinor,currency:current.currency,currencyExponent:0},reservation:host?current.reservation:null,
      captureStatus:host?(legacyHost?'pay_at_host_reservation':'pay_at_host_confirmed'):online?'pending':'not_started',captureVerified:false,fundsCaptured:host?false:null,launchAllowed:false};
    return {...base,...state.statusOverrides.get(id)};
  };
  await context.addCookies([{name:'wakeru_access_token',value:'qa_checkout_fixture',url:LOCAL}]);
  await context.addInitScript(()=>{localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false}));localStorage.setItem('wakeru:voucher_bookings_v1',JSON.stringify({denied:{id:'denied',businessName:'Stale private cached booking',status:'ACCEPTED'}}));});
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();
    if(url.origin!==LOCAL){if(url.hostname==='fixture-gateway.example.test')state.external.push(url.hostname);return route.abort();}
    if(!path.startsWith('/api/'))return route.continue();
    const ok=(data:unknown)=>route.fulfill({json:{success:true,data}});
    if(path.includes('/auth/me'))return ok({user:owner,vendor:null,hasVendorAccount:false,regionCode:'IN'});
    if(path.includes('/readiness'))return route.fulfill({json:{status:'ready'}});
    if(path==='/api/v1/discover/traveler/bookings'&&method==='GET')return ok(Array.from(rows.values()));
    const cancel=path.match(/^\/api\/v1\/discover\/booking-requests\/([\w-]+)\/cancel$/);
    if(cancel&&method==='POST'){
      const id=cancel[1];state.cancellations.push(id);
      if(id==='cancel-bad')return ok({id:'wrong-booking',status:'cancelled',refundStatus:'processed',refundAmountMinor:500});
      const current=rows.get(id)!;
      if(!current||current.status!=='PENDING')return route.fulfill({status:409,json:{success:false,message:'Synthetic stale cancellation'}});
      rows.set(id,{...current,status:'CANCELLED'});
      return ok({...current,status:'cancelled',refundStatus:'review_required',refundAmountMinor:null,refundRecord:null});
    }
    const statusMatch=path.match(/^\/api\/v1\/discover\/traveler\/bookings\/([\w-]+)\/payment-status$/);
    if(statusMatch&&method==='GET'){state.statusReads++;return state.deny.has(statusMatch[1])||state.denyStatus.has(statusMatch[1])?route.fulfill({status:403,json:{success:false,message:'Synthetic status denied'}}):ok(statusFor(statusMatch[1]));}
    const match=path.match(/^\/api\/v1\/discover\/traveler\/bookings\/([\w-]+)$/);
    if(match&&method==='GET')return state.deny.has(match[1])?route.fulfill({status:403,json:{success:false,message:'Synthetic owner denied'}}):ok(rows.get(match[1])??null);
    const checkout=path.match(/^\/api\/v1\/discover\/bookings\/(\w+)\/checkout$/);
    if(checkout&&method==='POST'){
      const id=checkout[1],body=req.postDataJSON(),key=req.headers()['idempotency-key'];state.writes.push({id,body,key});
      const current=rows.get(id)!;
      const r={id:'fixture-reservation-'+id,bookingRequestId:id,travelerUserId:owner.id,regionCode:'IN',businessId:current.businessId,serviceId:current.serviceId,paymentMode:'PAY_AT_HOST',status:'confirmed',priceSnapshotMinor:current.priceSnapshotMinor,currency:current.currency,bookingReference:current.bookingReference,businessName:current.businessName,startAt:'2026-12-28T00:00:00Z',endAt:'2026-12-29T00:00:00Z'};
      const pay={id:'fixture-payment-'+id,bookingRequestId:id,travelerUserId:owner.id,businessId:current.businessId,serviceId:current.serviceId,paymentMode:'PAY_AT_HOST',provider:'pay_at_host',providerOrderId:null,status:'PAY_AT_HOST_CONFIRMED',reservationId:r.id,grossAmountMinor:current.priceSnapshotMinor,currency:current.currency};
      if(id==='bad')return ok({bookingPayment:pay,reservation:r,paymentMode:'PAY_AT_HOST',requiresGatewayCheckout:true,checkoutUrl:'https://fixture-gateway.example.test/unsafe'});
      if(id!=='good'||body.paymentMode!=='PAY_AT_HOST')return route.fulfill({status:409,json:{success:false,message:'Synthetic mode conflict'}});
      reservation=r;rows.set(id,{...current,status:'CONFIRMED',reservation:r});
      return ok({bookingPayment:pay,reservation:r,paymentMode:'PAY_AT_HOST',requiresGatewayCheckout:false});
    }
    if(path.startsWith('/api/v1/discover/traveler/reservations/')&&method==='GET'){state.reservationReads++;return ok(path.endsWith(legacy.id)?legacy:reservation);}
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

async function voucherFixture(context:import('@playwright/test').BrowserContext){
  const owner=(account:'A'|'B')=>({_id:'fixture-voucher-'+account,id:'fixture-voucher-'+account,name:'Fixture Voucher '+account,displayName:'Fixture Voucher '+account,email:'fixture@example.test',role:'user',activeMode:'customer',preferences:{theme:'light',defaultCurrency:'INR',language:'en',timezone:'UTC'}});
  const reservation={id:'fixture-voucher',bookingRequestId:'fixture-booking',travelerUserId:owner('A').id,regionCode:'IN',bookingReference:'QA-NONSECRET-REF',businessId:'fixture-business',businessName:'Fixture live venue',serviceId:'fixture-service',serviceName:'Fixture public room',status:'confirmed',priceSnapshotMinor:500,currency:'JPY',digitalKey:{code:'fixture-old-pin-821',pin:'fixture-old-code-481',wifiSsid:'fixture-old-wifi',wifiPassword:'fixture-old-password'},fulfillmentPayload:{vaultPin:'fixture-old-vault',rideStartOtp:'fixture-old-otp',qrReference:'fixture-old-qr',exactAddress:'fixture-private-access-address'},service:{id:'fixture-service',serviceName:'Fixture public room',attributes:{vaultPin:'fixture-raw-attr'}},bookingRequest:{travelerEmail:'fixture-private@example.test'}};
  const state={account:'A' as 'A'|'B',mode:'authorized' as 'authorized'|'denied'|'unknown',writes:[] as string[],reads:0};
  await context.addCookies([{name:'wakeru_access_token',value:'qa_voucher_A',url:LOCAL}]);
  await context.addInitScript(()=>{localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false}));localStorage.setItem('wakeru:vouchers_v1',JSON.stringify({'fixture-voucher':{id:'fixture-voucher',businessName:'Stale private cached voucher',digitalKey:{code:'fixture-cached-secret'}}}));});
  await context.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(url.origin!==LOCAL)return route.abort();
    if(!path.startsWith('/api/'))return route.continue();
    const ok=(data:unknown)=>route.fulfill({json:{success:true,data}});
    if(req.method()!=='GET'){state.writes.push(req.method()+' '+path);return route.fulfill({status:405,json:{success:false,message:'Synthetic read only'}});}
    if(path.includes('/auth/me'))return ok({user:owner(state.account),vendor:null,hasVendorAccount:false,regionCode:'IN'});
    if(path.includes('/readiness'))return route.fulfill({json:{status:'ready'}});
    if(path==='/api/v1/discover/traveler/reservations/fixture-voucher'){
      state.reads++;
      // Account B mock deliberately returns owner A's data even with a 200,
      // verifying the client rejects wrong nonnull canonical owner.
      if(state.mode==='denied')return route.fulfill({status:403,json:{success:false,message:'Synthetic owner denied'}});
      return ok(state.mode==='unknown'?{...reservation,status:undefined}:reservation);
    }
    if(path==='/api/v1/discover/traveler/bookings')return ok([{id:'fixture-other',businessId:'fixture-business',businessName:'Fixture Other Booking',businessCategory:'other',serviceId:'fixture-other-service',serviceType:'custom',service:{id:'fixture-other-service',serviceName:'Fixture custom service',serviceType:'custom',attributes:{roomType:'Fixture safe room',vaultPin:'fixture-other-secret-pin',wifiPassword:'fixture-other-secret-password',qrReference:'fixture-other-secret-qr',arbitraryField:'fixture-other-arbitrary-value',amenities:['Fixture public amenity']}},status:'ACCEPTED',bookingReference:'QA-OTHER',priceSnapshotMinor:1234,currency:'INR',bookingDate:'2026-12-29',createdAt:'2026-12-26T00:00:00Z'}]);
    if(path.startsWith('/api/v1/discover/businesses/'))return ok({id:'fixture-business',businessName:'Fixture Public Venue',currency:'JPY'});
    if(path==='/api/v1/trips')return ok({trips:[{_id:'fixture-expense-trip',id:'fixture-expense-trip',title:'Fixture expense trip',baseCurrency:'INR',status:'active',members:[],stops:[]}],pagination:{page:1,total:1,totalPages:1}});
    if(path==='/api/v1/trips/fixture-expense-trip')return ok({trip:{_id:'fixture-expense-trip',id:'fixture-expense-trip',title:'Fixture expense trip',baseCurrency:'INR',status:'active',members:[],stops:[]}});
    return ok({});
  });
  return state;
}

test('WAK voucher P0 no proofless access values/cache, exact quote, live deny/account mismatch and no paid-amount prefill',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const state=await voucherFixture(context);
  await page.goto('/reservations/fixture-voucher');
  await expect(page.getByText('Fixture live venue',{exact:true}).first()).toBeVisible();
  await expect(page.getByText(/Booking reference \(not an access code\): QA-NONSECRET-REF/)).toBeVisible();
  await expect(page.getByText('Check-in credentials unavailable',{exact:true})).toBeVisible();
  await expect(page.getByText(/JPY.*500/)).toBeVisible();
  for(const secret of ['fixture-old-pin-821','fixture-old-code-481','fixture-old-wifi','fixture-old-password','fixture-old-vault','fixture-old-otp','fixture-old-qr','fixture-private-access-address','fixture-raw-attr','fixture-cached-secret'])
    await expect(page.getByText(secret,{exact:false})).toHaveCount(0);
  await page.getByRole('button',{name:'Split with Group'}).click();
  const split=page.getByRole('dialog',{name:'Split Reservation with Trip'});
  await split.getByRole('button',{name:'Fixture expense trip'}).click();
  await expect(page).toHaveURL(/\/trips\/fixture-expense-trip\/expenses\/add\?/);
  const params=new URL(page.url()).searchParams;
  expect(params.get('title')).toBe('Fixture live venue');expect(params.has('amount')).toBe(false);
  await page.goto('/reservations/fixture-voucher');
  await expect(page.getByText('Fixture live venue',{exact:true}).first()).toBeVisible();
  state.mode='unknown';await page.getByRole('button',{name:'Refresh reservation status'}).click();
  await expect(page.getByText('Reservation status unavailable',{exact:true})).toBeVisible();
  await expect(page.getByText('CONFIRMED PASS',{exact:true})).toHaveCount(0);
  state.mode='denied';await page.getByRole('button',{name:'Refresh reservation status'}).click();
  await expect(page.getByText('Unable to Load Reservation',{exact:true})).toBeVisible();
  await expect(page.getByText('Fixture live venue',{exact:true})).toHaveCount(0);
  await expect(page.getByText('Stale private cached voucher',{exact:true})).toHaveCount(0);
  expect(await page.evaluate(()=>localStorage.getItem('wakeru:vouchers_v1'))).toContain('fixture-cached-secret');
  state.mode='authorized';state.account='B';await context.addCookies([{name:'wakeru_access_token',value:'qa_voucher_B',url:LOCAL}]);
  await page.reload();await expect(page.getByText('Unable to Load Reservation',{exact:true})).toBeVisible();
  await expect(page.getByText('Fixture live venue',{exact:true})).toHaveCount(0);expect(state.writes).toEqual([]);
});

test('WAK voucher P0 other-category booking drawer keeps public details but withholds arbitrary attributes',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const state=await voucherFixture(context);
  await page.goto('/bookings');
  await expect(page.getByText('Fixture Other Booking',{exact:true}).first()).toBeVisible();
  await page.getByRole('button',{name:'Review & Checkout'}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.getByText('Fixture safe room',{exact:true})).toBeVisible();
  await expect(dialog.getByText('Fixture public amenity',{exact:true})).toBeVisible();
  for(const secret of ['fixture-other-secret-pin','fixture-other-secret-password','fixture-other-secret-qr','fixture-other-arbitrary-value'])
    await expect(dialog.getByText(secret,{exact:false})).toHaveCount(0);
  expect(state.writes).toEqual([]);
});

test('WAK owned payment status blocks hidden pending order and mismatched/unavailable proof; no orphan guarantee or online launch',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const state=await checkoutFixture(context);
  const checkout=page.getByRole('button',{name:'Complete Checkout'}),refresh=page.getByRole('button',{name:'Refresh booking status'});
  await page.goto('/bookings/status-only');
  await expect(page.getByText('Checkout status needs review',{exact:true})).toBeVisible();
  // Booking row still says PAY_AT_HOST; owned status sees a pending online order.
  await expect(checkout).toHaveCount(0);
  expect(state.writes).toEqual([]);
  await page.goto('/bookings/stale');
  await expect(page.getByText('No local payment recorded',{exact:true})).toBeVisible();
  await expect(page.getByText(/does not prove there is no external pending payment intent/)).toBeVisible();
  await expect(checkout).toBeEnabled();
  state.statusOverrides.set('stale',{quote:{amountMinor:501,currency:'JPY',currencyExponent:0}});
  await refresh.click();await expect(page.getByText('Payment status unavailable',{exact:true})).toBeVisible();
  await expect(checkout).toHaveCount(0);expect(state.writes).toEqual([]);
  state.statusOverrides.delete('stale');state.denyStatus.add('stale');
  await refresh.click();await expect(page.getByText('Payment status unavailable',{exact:true})).toBeVisible();
  await expect(checkout).toHaveCount(0);
  state.denyStatus.delete('stale');await refresh.click();await expect(checkout).toBeEnabled();
  await checkout.click();
  const modal=page.getByRole('dialog',{name:'Confirm Reservation Checkout'});
  await expect(modal.getByText('Online payment unavailable',{exact:true})).toBeVisible();
  state.statusOverrides.set('stale',{captureStatus:'pending',paymentMode:'ONLINE_ESCROW',recordedPaymentStatus:'CREATED',provider:'razorpay',providerMode:'unknown'});
  await modal.getByRole('button',{name:/Reserve Now · Pay at Venue/}).click();
  await expect(page.getByText('Review current booking',{exact:true})).toBeVisible();
  await expect(page.getByText('Checkout status needs review',{exact:true})).toBeVisible();
  expect(state.writes).toEqual([]);expect(state.external).toEqual([]);
  await page.goto('/bookings/legacy-host');
  await expect(page.getByText('Verified reservation · Pay at venue',{exact:true})).toBeVisible();
  await expect(checkout).toHaveCount(0);
  await page.getByRole('button',{name:'Open Voucher Pass'}).click();
  await expect(page).toHaveURL(/\/reservations\/fixture-reservation-legacy$/);
  expect(state.writes).toEqual([]);expect(state.unexpectedWrites).toEqual([]);expect(context.pages()).toHaveLength(1);
});


test('WAK financial freeze cancellation requires fresh owned pending detail and truthful refund review',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const state=await checkoutFixture(context);
  const start=async(id:string)=>{
    await page.goto('/bookings/'+id);
    await page.getByRole('button',{name:'Cancel Request',exact:true}).click();
    const dialog=page.getByRole('dialog');
    await expect(dialog.getByText('This withdraws your request from the vendor. It does not confirm a refund.')).toBeVisible();
    return dialog.getByRole('button',{name:'Cancel Request',exact:true});
  };
  let confirm=await start('cancel-stale');
  state.rows.set('cancel-stale',{...state.rows.get('cancel-stale')!,status:'ACCEPTED'});
  await confirm.click();
  await expect(page.getByText('Review current booking',{exact:true})).toBeVisible();
  expect(state.cancellations).toEqual([]);
  confirm=await start('cancel-denied');state.deny.add('cancel-denied');await confirm.click();
  await expect(page.getByText('Unable to Load Booking',{exact:true})).toBeVisible();
  expect(state.cancellations).toEqual([]);
  confirm=await start('cancel-bad');await confirm.click();
  await expect(page.getByText(/Cancellation needs review. Refresh the current booking before any further action/)).toBeVisible();
  await expect(page.getByRole('button',{name:'Cancel Request',exact:true})).toHaveCount(0);
  expect(state.cancellations).toEqual(['cancel-bad']);
  await page.goto('/bookings');
  const card=page.locator('main').getByText('Fixture cancel-online',{exact:true}).first();
  await expect(card).toBeVisible();
  // List routes to owned detail instead of writing based on a cached row.
  const item=card.locator('xpath=ancestor::*[.//button[contains(., "Review cancellation")]][1]');
  await item.getByRole('button',{name:'Review cancellation'}).click();
  await expect(page).toHaveURL(/\/bookings\/cancel-online$/);
  expect(state.cancellations).toEqual(['cancel-bad']);
  await page.getByRole('button',{name:'Cancel Request',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Cancel Request',exact:true}).click();
  await expect(page.getByText('Refund requires review; no refund amount or receipt has been verified.').first()).toBeVisible();
  await expect(page.getByRole('button',{name:'Cancel Request',exact:true})).toHaveCount(0);
  expect(state.cancellations).toEqual(['cancel-bad','cancel-online']);
  await page.reload();
  await expect(page.getByText('Refund status is unavailable; cancellation does not confirm a refund.')).toBeVisible();
  expect(state.cancellations).toEqual(['cancel-bad','cancel-online']);
  expect(state.writes).toEqual([]);expect(state.unexpectedWrites).toEqual([]);expect(state.external).toEqual([]);
});

test('WAK booking receipt UI compact and readable; exponent-correct itemization, no raw audit code or unsafe actions',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const state=await checkoutFixture(context);
  const fixture=state.rows.get('stale')!;
  const reason='[AUDIT_CLEANUP] Conflicting owner self-booking automatically cancelled';
  state.rows.clear();
  state.rows.set('receipt',{...fixture,id:'receipt',businessName:'Fixture Receipt Venue',bookingReference:'QA-RECEIPT',
    status:'CANCELLED',bookingType:'STAY',serviceName:'Fixture Room',paymentStatus:'CREATED',currency:'KWD',priceSnapshotMinor:1050,
    guestCount:2,unitsCount:1,checkInDate:'2026-12-28',checkOutDate:'2026-12-29',cancelledAt:'2026-12-29T12:00:00Z',
    cancellationReason:reason,notes:'Fixture traveler note',statusHistory:[{status:'CANCELLED',createdAt:'2026-12-29T12:00:00Z',reason}],
    service:{id:'fixture-service',serviceName:'Fixture Room',serviceType:'room',priceUnit:'per_night',attributes:{
      roomType:'Fixture Deluxe',maxGuests:2,vaultPin:'fixture-secret',amenities:['WiFi','Garden','Parking','Pool','Breakfast','Lift','Desk'],inclusions:['Fixture breakfast']}},
    priceBreakdown:{currency:'KWD',travelerPaysMinor:1050,totalMinor:1050,subtotalMinor:1000,taxMinor:100,discountMinor:50}});
  state.statusOverrides.set('receipt',{quote:{amountMinor:1050,currency:'KWD',currencyExponent:3}});
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/bookings');
  await expect(page.getByText(/KWD .*1\.050/)).toBeVisible();
  const opener=page.getByRole('button',{name:'View details',exact:true});
  await opener.click();
  const dialog=page.getByRole('dialog',{name:'Fixture Receipt Venue',exact:true});
  const receipt=dialog.getByTestId('booking-drawer-receipt');
  await expect(receipt.getByText('A conflicting booking by the venue owner was automatically cancelled.').first()).toBeVisible();
  await expect(receipt.getByText(/AUDIT_CLEANUP|fixture-secret/)).toHaveCount(0);
  await expect(receipt.getByText(/KWD .*1\.050/)).toHaveCount(1);
  await expect(receipt.getByText(/KWD .*1\.000/)).toBeVisible();
  await expect(receipt.getByText(/−KWD .*0\.050/)).toBeVisible();
  await expect(receipt.getByText('Pay at venue',{exact:true})).toHaveCount(1);
  await expect(receipt.getByText('Fixture Deluxe',{exact:true})).toBeVisible();
  await receipt.getByRole('button',{name:'+1 more',exact:true}).click();
  await expect(receipt.getByText('Desk',{exact:true})).toBeVisible();
  await expect(receipt.getByRole('button',{name:'Show less',exact:true})).toHaveAttribute('aria-expanded','true');
  await expect(dialog.getByRole('button',{name:'Book again'})).toBeVisible();
  await expect(dialog.getByRole('button',{name:'Open full booking'})).toBeVisible();
  for(const action of ['Continue checkout','Review cancellation','View reservation pass']) await expect(dialog.getByRole('button',{name:action})).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  await page.setViewportSize({width:390,height:844});
  await opener.click();
  await expect(dialog.getByRole('button',{name:'Open full booking'})).toBeVisible();
  expect(await receipt.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBeTruthy();
  await dialog.getByRole('button',{name:'Open full booking'}).click();
  await expect(page).toHaveURL(/\/bookings\/receipt$/);
  const detail=page.getByTestId('booking-detail-receipt');
  await expect(detail.getByText('Refund status is unavailable; cancellation does not confirm a refund.')).toBeVisible();
  await expect(detail.getByText('Checkout status needs review',{exact:true})).toBeVisible();
  await expect(detail.getByText(/Do not start a replacement checkout or pay again/)).toBeVisible();
  await expect(detail.getByText(/KWD .*1\.050/).first()).toBeVisible();
  await expect(detail.getByText(/AUDIT_CLEANUP/)).toHaveCount(0);
  for(const action of ['Complete Checkout','Cancel Request','Open Voucher Pass']) await expect(page.getByRole('button',{name:action,exact:true})).toHaveCount(0);
  expect(await detail.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBeTruthy();
  await page.getByRole('button',{name:'Refresh booking status'}).click();
  await expect(detail.getByText('Checkout status needs review',{exact:true})).toBeVisible();
  expect(state.writes).toEqual([]);expect(state.cancellations).toEqual([]);expect(state.unexpectedWrites).toEqual([]);expect(state.external).toEqual([]);
});
