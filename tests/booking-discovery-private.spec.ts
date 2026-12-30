import {test,expect,type Page,type Route} from '@playwright/test';
const BASE='http://localhost:3220',uid='fixture-traveler';
const svc=(businessId:string,id:string,name:string,currency:string|undefined,price:number)=>({businessId,id,serviceName:name,serviceType:'room',currency,basePriceMinor:price,status:'published',isAvailable:true,priceUnit:'per night',totalInventory:3});
const stay=svc('biz_kyoto','svc_jpy','Fixture Kyoto Room','JPY',12345);
const quote=svc('biz_kyoto','svc_quote','Fixture Custom Quote','JPY',0);
const business=(id:string,name:string,services:ReturnType<typeof svc>[])=>({id,businessName:name,regionCode:'IN',vendorId:'fixture-vendor',category:'STAY',status:'active',isOpen:true,listingPaymentMode:'DIRECT',verificationStatus:'VERIFIED',address:'Fixture address',city:'Goa',country:'India',description:'Synthetic stay',services,media:[],offers:[],rating:4.5});
const kyoto=business('biz_kyoto','Fixture Kyoto Lodge',[stay,quote]);
const kwd=business('biz_kwd','Fixture Dune Resort',[svc('biz_kwd','svc_kwd','Dune Room','KWD',12345)]);
const unknown=business('biz_unknown','Fixture Unpriced Stay',[svc('biz_unknown','svc_missing','Unknown Room',undefined,500000)]);
const ok=(route:Route,data:unknown)=>route.fulfill({json:{success:true,data}});
async function setup(page:Page) {
  const state={cityCalls:0,nearbyCalls:0,failCity:true,nearbyReceipt:undefined as unknown,cityReceipt:undefined as unknown,mode:'unavailable' as 'unavailable'|'wrong'|'available',holds:[] as Record<string,unknown>[],requests:[] as Record<string,unknown>[],availability:[] as string[],external:[] as string[]};
  await page.context().addCookies([{name:'wakeru_access_token',value:'qa_discovery',url:BASE}]);
  await page.context().addInitScript(()=>localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,source:'settings',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false})));
  await page.context().route('**/*',route=>{
    const u=new URL(route.request().url()),p=u.pathname,m=route.request().method();
    if(u.origin!==BASE){state.external.push(u.hostname);return route.abort();}
    if(!p.startsWith('/api/'))return route.continue();
    if(p.endsWith('/users/consent'))return ok(route,{consent:{essential:true,hasRecordedDecision:true,source:'settings',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false}});
    if(p.endsWith('/auth/me'))return ok(route,{user:{id:uid,_id:uid,role:'user',activeMode:'customer',email:'fixture@example.test',displayName:'Fixture',preferences:{defaultCurrency:'INR',language:'en',theme:'light'}},regionCode:'IN'});
    if(p.endsWith('/master/destinations'))return ok(route,[{id:'goa',city:'Goa',name:'Goa',country:'India',regionCode:'IN',isActive:true}]);
    if(p.endsWith('/discover/businesses/nearby')){state.nearbyCalls++;expect(route.request().headers()['x-region-code']).toBe('IN');return state.nearbyReceipt!==undefined?route.fulfill({json:state.nearbyReceipt}):ok(route,[kyoto,kwd,unknown]);}
    if(p.endsWith('/discover/businesses/destination')){state.cityCalls++;expect(route.request().headers()['x-region-code']).toBe('IN');return state.cityReceipt!==undefined?route.fulfill({json:state.cityReceipt}):state.failCity?route.fulfill({status:503,json:{success:false,message:'Fixture unavailable'}}):ok(route,[kyoto]);}
    if(p.endsWith('/discover/businesses/biz_kyoto/availability')){
      expect(route.request().headers()['x-region-code']).toBe('IN');
      state.availability.push(u.search);
      const units=Number(u.searchParams.get('unitsNeeded')),available=state.mode!=='unavailable';
      return ok(route,{businessId:'biz_kyoto',serviceId:'svc_jpy',unitsNeeded:units,startAt:u.searchParams.get('checkIn')+'T00:00:00.000Z',endAt:u.searchParams.get('checkOut')+'T00:00:00.000Z',available,blocked:false,totalInventory:available?3:0,availableUnits:available?3:0,bookedUnits:0,heldUnits:0,currency:state.mode==='wrong'?'USD':'JPY',checkedAt:new Date().toISOString(),availabilityBasis:'UNRESERVED_CONSERVATIVE_SNAPSHOT',priceBasis:'UNIT_RATE_NOT_FINAL_QUOTE'});
    }
    if(p.endsWith('/discover/services/svc_jpy/holds')&&m==='POST'){
      const body=route.request().postDataJSON();state.holds.push(body);expect(route.request().headers()['x-region-code']).toBe('IN');
      return ok(route,{...body,id:'hold_fixture',serviceId:'svc_jpy',travelerUserId:uid,regionCode:'IN',status:'ACTIVE',expiresAt:new Date(Date.now()+600000).toISOString()});
    }
    if(p.endsWith('/discover/businesses/biz_kyoto/booking-requests')&&m==='POST'){
      state.requests.push(route.request().postDataJSON());expect(route.request().headers()['x-region-code']).toBe('IN');return ok(route,{id:'fixture_request',status:'PENDING',businessId:'biz_kyoto',serviceId:'svc_jpy'});
    }
    if(p.endsWith('/discover/businesses/biz_kyoto'))return ok(route,kyoto);
    if(p.includes('/businesses/biz_kyoto')&&p.endsWith('/services')||p.endsWith('/services/businesses/biz_kyoto'))return ok(route,[stay,quote]);
    if(p.endsWith('/master/blueprints/room'))return ok(route,{id:'room',masterItemSlug:'room',schedulingMode:'DATE_RANGE'});
    if(p.includes('/trips'))return ok(route,{trips:[],pagination:{page:1,totalPages:0,total:0}});
    if(m!=='GET')return route.fulfill({status:405,json:{success:false,message:'Synthetic fixture only'}});
    return ok(route,[]);
  });
  return state;
}
test('desktop discovery exact currency, local search and city failure retries city not nearby',async({page,baseURL})=>{
  test.skip(baseURL!==BASE,'Loopback fixture only');
  await page.setViewportSize({width:1440,height:900});
  const state=await setup(page);
  await page.goto('/discover',{waitUntil:'domcontentloaded'});
  await expect(page.getByText('Fixture Kyoto Lodge',{exact:true})).toBeVisible();
  await expect(page.getByText(/12,345/).first()).toBeVisible();
  await expect(page.getByText(/12\.345/).first()).toBeVisible();
  await expect(page.getByText('Request quote',{exact:true})).toBeVisible();
  const search=page.getByRole('searchbox',{name:'Search stays, restaurants, tours, or cities...'});
  await search.fill('Kyoto');
  await expect(page.getByText('Fixture Dune Resort',{exact:true})).toHaveCount(0);
  await search.fill('');
  await page.getByRole('button',{name:/Filters/}).click();
  await page.getByLabel('Filter by city').selectOption('Goa');
  await page.getByRole('button',{name:'Done'}).click();
  await expect(page.getByText('Unable to Load Venues',{exact:true})).toBeVisible();
  await expect(page.getByText('No Matching Venues',{exact:true})).toHaveCount(0);
  const nearby=state.nearbyCalls,city=state.cityCalls;state.failCity=false;
  await page.getByRole('main').getByRole('button',{name:'Try Again',exact:true}).click();
  await expect(page.getByText('Fixture Kyoto Lodge',{exact:true})).toBeVisible();
  expect(state.cityCalls).toBeGreaterThan(city);expect(state.nearbyCalls).toBe(nearby);
  await page.getByRole('button',{name:'View Details'}).click();
  await expect(page).toHaveURL(/\/discover\/business\/biz_kyoto/);
  await expect(page.getByText('Fixture Kyoto Room',{exact:true})).toBeVisible();
  expect(state.holds).toEqual([]);expect(state.requests).toEqual([]);
});
test('mobile exact date-range qty proof, unavailable/foreign currency, hold and request-only exact payload',async({page,baseURL})=>{
  test.skip(baseURL!==BASE,'Loopback fixture only');
  await page.setViewportSize({width:390,height:844});
  const state=await setup(page);
  await page.goto('/discover/business/biz_kyoto?checkIn=2030-01-02&checkOut=2030-01-04&guests=3',{waitUntil:'domcontentloaded'});
  await expect(page.getByText('Fixture Kyoto Room',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Request quote',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Request booking',exact:true}).click();
  const modal=page.getByRole('dialog',{name:/Request Booking/});
  await expect(modal.getByText('Limited / Unavailable',{exact:true})).toBeVisible();
  await expect(modal.getByRole('button',{name:'Lock Slot'})).toBeDisabled();
  await expect(modal.getByRole('button',{name:'Send Booking Request'})).toBeDisabled();
  await expect(modal.getByLabel('Guests')).toHaveValue('3');
  state.mode='wrong';await modal.getByLabel('Rooms / units').fill('2');
  await expect(modal.getByText('Not verified',{exact:true})).toBeVisible();
  await expect(modal.getByRole('button',{name:'Lock Slot'})).toBeDisabled();
  state.mode='available';await modal.getByRole('button',{name:'Check availability again'}).click();
  await expect(modal.getByText('3 units indicated',{exact:true})).toBeVisible();
  expect(state.availability.some(q=>new URLSearchParams(q).get('unitsNeeded')==='2')).toBe(true);
  await expect(modal.getByRole('button',{name:'Lock Slot'})).toBeEnabled();
  await modal.getByRole('button',{name:'Lock Slot'}).click();
  await expect(modal.getByText(/Inventory Hold Active/)).toBeVisible();
  expect(state.holds).toHaveLength(1);expect(state.holds[0]).toMatchObject({businessId:'biz_kyoto',schedulingMode:'DATE_RANGE',startAt:'2030-01-02T00:00:00.000Z',endAt:'2030-01-04T00:00:00.000Z',quantity:2});
  await expect(modal.getByLabel('Rooms / units')).toBeDisabled();
  await modal.getByRole('button',{name:'Send Booking Request'}).click();
  await expect(page).toHaveURL(/\/bookings\/fixture_request$/);
  expect(state.requests).toHaveLength(1);expect(state.requests[0]).toMatchObject({serviceId:'svc_jpy',checkInDate:'2030-01-02',checkOutDate:'2030-01-04',guestCount:3,unitsCount:2,holdId:'hold_fixture'});
  expect(state.requests[0].paymentMode).toBeUndefined();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('discovery receipt rejects malformed and foreign regions while verified empty remains empty', async({page,baseURL})=>{
  test.skip(baseURL!==BASE,'Loopback fixture only');
  await page.setViewportSize({width:1280,height:850});
  const state=await setup(page);
  state.nearbyReceipt={success:true,data:{businesses:[]}};
  await page.goto('/discover',{waitUntil:'domcontentloaded'});
  const main=page.getByRole('main');
  const unavailable=()=>expect(main.getByText('Unable to Load Venues',{exact:true})).toBeVisible();
  const retry=()=>main.getByRole('button',{name:'Try Again',exact:true}).click();
  const empty=()=>expect(main.getByText('No Matching Venues',{exact:true})).toBeVisible();
  await unavailable();
  await expect(main.getByText('No Matching Venues',{exact:true})).toHaveCount(0);
  state.nearbyReceipt={success:true,data:[kyoto,{...kwd,regionCode:'US'}]};
  const before=state.nearbyCalls;
  await retry();
  await expect.poll(()=>state.nearbyCalls).toBeGreaterThan(before);
  await unavailable();
  await expect(main.getByText(kyoto.businessName,{exact:true})).toHaveCount(0);
  state.nearbyReceipt={success:true,data:[]};
  await retry();
  await empty();
  state.nearbyReceipt={success:true,data:[kyoto]};
  await main.getByRole('button',{name:'Refresh Nearby',exact:true}).click();
  await expect(main.getByText(kyoto.businessName,{exact:true})).toBeVisible();
  state.cityReceipt={success:true,data:[{...kyoto,regionCode:undefined}]};
  await page.getByRole('button',{name:/Filters/}).click();
  await page.getByLabel('Filter by city').selectOption('Goa');
  await page.getByRole('button',{name:'Done'}).click();
  await unavailable();
  await expect(main.getByText(kyoto.businessName,{exact:true})).toHaveCount(0);
  state.cityReceipt={success:true,data:[]};
  const nearby=state.nearbyCalls;
  await retry();
  await empty();
  expect(state.nearbyCalls).toBe(nearby);
  state.cityReceipt={success:true,data:{businesses:[]}};
  await page.goto('/compare',{waitUntil:'domcontentloaded'});
  await page.getByRole('main').getByRole('button',{name:'Add Venue',exact:true}).first().click();
  const picker=page.getByRole('dialog',{name:'Add Venue to Comparison'});
  await expect(picker.getByText(/Goa · India/)).toBeVisible();
  await expect(picker.getByText('Unable to Load Suggestions',{exact:true})).toBeVisible();
  await expect(picker.getByText('No More Suggestions Here',{exact:true})).toHaveCount(0);
  state.cityReceipt={success:true,data:[]};
  await picker.getByRole('button',{name:'Try Again',exact:true}).click();
  await expect(picker.getByText('No More Suggestions Here',{exact:true})).toBeVisible();
  expect(state.holds).toEqual([]);expect(state.requests).toEqual([]);
});
