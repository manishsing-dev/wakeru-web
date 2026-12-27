import { test, expect, type BrowserContext } from '@playwright/test';

const LOCAL='http://localhost:3220', biz='fixture-vendor-business';
const urlBase='/vendor/businesses/'+biz;
const apiBase='/api/v1'+urlBase;
const catalogCountries=[
  {iso2:'IN',name:'India',currency:'INR',isActive:true},
  {iso2:'US',name:'United States',currency:'USD',isActive:true},
  {iso2:'VN',name:'Vietnam',currency:'VND',isActive:true},
  {iso2:'KW',name:'Kuwait',currency:'KWD',isActive:true},
];
const roomCaps={schedulingMode:'DATE_RANGE',pricingModel:'PER_DURATION',fulfillmentMode:'QR_CHECKIN',bookingFlowMode:'INSTANT_BOOK',supportsUnitInventory:true,supportsTimeSlots:false,supportsCapacity:true,usesDateRange:true,isQuoteOnly:false,usesRouteDispatch:false,usesQuantityOrder:false};
const activityCaps={...roomCaps,schedulingMode:'TIME_SLOT',pricingModel:'PER_PERSON_OR_UNIT',supportsUnitInventory:false,supportsTimeSlots:true,usesDateRange:false};
const photoCaps={...roomCaps,schedulingMode:'QUOTE_MILESTONE',pricingModel:'VENDOR_QUOTE',fulfillmentMode:'DELIVERY_PROOF',bookingFlowMode:'QUOTE_FIRST',supportsUnitInventory:false,supportsCapacity:false,usesDateRange:false,isQuoteOnly:true};
const definitions={
  room:{slug:'room',label:'Room / Stay',unit:'per night',blueprintSlug:'hotel',capabilities:roomCaps,fields:[{key:'totalUnits',label:'Total Rooms / Units',type:'number',min:1,max:500},{key:'checkInTime',label:'Standard Check-in Time',type:'string'}]},
  activity:{slug:'activity',label:'Scheduled Activity',unit:'per person',blueprintSlug:'tour_guide',capabilities:activityCaps,fields:[{key:'durationHours',label:'Duration (Hours)',type:'number',min:0.5,max:72}]},
  package:{slug:'package',label:'Photography Package',unit:'per session',blueprintSlug:'photographer',capabilities:photoCaps,fields:[{key:'deliverableCount',label:'Edited Photos Included',type:'number',min:1,max:2000}]},
};
type Service = Record<string,unknown>;
type Rule = {id:string;serviceId:string|null;startDate:string;endDate:string;isBlocked:boolean;priceOverrideMinor:number|null;unitsAvailableOverride?:number|null};
async function setup(context:BrowserContext,options:{category:'hotel'|'photographer';country:string;currency?:string;region:string;initialServices?:Service[];rules?:Rule[];rejectOnce?:boolean}){
  const state={services:[...(options.initialServices||[])],creates:[] as Service[],updates:[] as Service[],ruleWrites:[] as Service[],rules:[...(options.rules||[])],unexpectedWrites:[] as string[],rejectOnce:Boolean(options.rejectOnce)};
  const business={id:biz,businessName:'Synthetic Fixture Listing',category:options.category,country:options.country,regionCode:options.region,...(options.currency?{currency:options.currency}:{}),city:'Fixture City',status:'draft',kycState:'DRAFT',verificationStatus:'pending'};
  const user={_id:'fixture-vendor',id:'fixture-vendor',role:'vendor',roles:['vendor'],activeMode:'vendor',displayName:'Fixture Vendor',name:'Fixture Vendor',email:'fixture@example.test',preferences:{theme:'light',defaultCurrency:'INR',timezone:'UTC'}};
  await context.addCookies([{name:'wakeru_access_token',value:'qa_vendor_precision_fixture',url:LOCAL}]);
  await context.addInitScript(()=>localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false})));
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url()),path=url.pathname,method=route.request().method();
    if(url.origin!==LOCAL)return route.abort();
    if(!path.startsWith('/api/'))return route.continue();
    const ok=(data:unknown)=>route.fulfill({json:{success:true,data}});
    if(path===apiBase+'/services'&&method==='POST'){
      const body=route.request().postDataJSON() as Service;
      state.creates.push(body);
      if(body.status!=='draft')return route.fulfill({status:403,json:{success:false,message:'Fixture allows only private drafts'}});
      if(state.rejectOnce){state.rejectOnce=false;return route.fulfill({status:400,json:{success:false,message:'Synthetic draft save rejected'}});}
      const created={...body,id:'fixture-svc-'+(state.services.length+1),businessId:biz};state.services.push(created);return ok(created);
    }
    if(/^\/api\/v1\/vendor\/services\/fixture-svc-\d+$/.test(path)&&method==='PATCH'){
      const body=route.request().postDataJSON() as Service;state.updates.push(body);
      const service=state.services.find(row=>String(row.id)===path.split('/').at(-1));
      if(!service)return route.fulfill({status:404,json:{success:false}});
      Object.assign(service,body);return ok(service);
    }
    if(path===apiBase+'/availability-overrides'&&method==='POST'){
      const body=route.request().postDataJSON() as Service;state.ruleWrites.push(body);
      if(body.priceOverrideMinor!=null&&!body.serviceId)return route.fulfill({status:400,json:{success:false,message:'AVAILABILITY_RATE_SCOPE_REQUIRED'}});
      const end=new Date(String(body.endDate||body.startDate)+'T00:00:00Z');if(body.inclusiveEnd)end.setUTCDate(end.getUTCDate()+1);
      const rule={...body,id:'fixture-rule-'+state.ruleWrites.length,endDate:end.toISOString().slice(0,10)} as Rule;
      state.rules.push(rule);return ok(rule);
    }
    if(method!=='GET'){state.unexpectedWrites.push(method+' '+path);return route.fulfill({status:405,json:{success:false,message:'Local private fixture only'}});}
    if(path.includes('/auth/me'))return ok({user,vendor:{id:'fixture-vendor-account',businessName:'Fixture Vendor'},hasVendorAccount:true,regionCode:'IN'});
    if(path.includes('/readiness'))return route.fulfill({json:{ready:true}});
    if(path.includes('/vendor/session'))return ok({hasVendorAccount:true,vendor:{id:'fixture-vendor-account'},role:'vendor',authenticated:true});
    if(path.includes('/platform/flags'))return ok({adsEnabled:true,marketplaceEnabled:true});
    if(path===apiBase)return ok(business);
    if(path===apiBase+'/services'||path==='/api/v1/services/businesses/'+biz+'/manage')return ok(state.services);
    if(path.endsWith('/master/geo/countries'))return ok(catalogCountries);
    if(path.endsWith('/services/catalog')){
      const choices=options.category==='hotel'?[definitions.room,definitions.activity]:[definitions.package];
      const slug=url.searchParams.get('serviceType');
      const selected=choices.find(row=>row.slug===slug);
      const units=(selected?[selected]:choices).map(row=>({slug:row.unit.replace(/ /g,'_'),value:row.unit,label:row.unit,isActive:true,serviceTypes:[row.slug]}));
      return ok({regionCode:options.region,version:'fixture-v1',source:'database',businessCategory:{slug:options.category,mappingStatus:'mapped'},serviceTypes:choices.map(row=>({slug:row.slug,label:row.label,defaultUnit:row.unit,isActive:true,blueprintSlug:row.blueprintSlug,capabilities:row.capabilities})),priceUnits:units,facilities:[],...(selected?{selectedService:{serviceType:selected.slug,canonicalServiceType:selected.slug,isKnown:true,isActive:true,isAllowedForCategory:true,mappingStatus:'active',capabilities:selected.capabilities,blueprint:{id:'fixture-blueprint-'+selected.slug,masterItemSlug:selected.blueprintSlug,vendorFormSchema:{fields:selected.fields},travelerFormSchema:{fields:[]},version:1,isActive:true}}}:{})});
    }
    if(path===apiBase+'/availability-overrides')return ok(state.rules);
    if(path.endsWith('/setup-checklist'))return ok(null);
    if(path.endsWith('/overview'))return ok(business);
    return ok([]);
  });
  return state;
}

for(const row of [
  {currency:'INR',country:'India',region:'IN',value:'1250.50',edit:'1375.51',bad:'1250.501',minor:125050,editedMinor:137551,listingCurrency:'INR'},
  {currency:'USD',country:'United States',region:'US',value:'125.25',edit:'126.31',bad:'125.251',minor:12525,editedMinor:12631,listingCurrency:'USD'},
  {currency:'VND',country:'Vietnam',region:'SEA',value:'1250',edit:'1375',bad:'1250.1',minor:1250,editedMinor:1375,listingCurrency:undefined},
  {currency:'KWD',country:'Kuwait',region:'MEA',value:'12.345',edit:'13.678',bad:'12.3451',minor:12345,editedMinor:13678,listingCurrency:undefined},
]){
  test('WAK-VENDOR-FX-001/SVC-002/003 exact '+row.currency+' draft create/edit/preview',async({page,context,baseURL})=>{
    test.skip(baseURL!==LOCAL,'Local fixture only');
    const state=await setup(context,{category:'photographer',country:row.country,currency:row.listingCurrency,region:row.region,rejectOnce:row.currency==='INR'});
    await page.goto(urlBase+'/services?create=1');
    const currency=page.getByLabel('Selling currency');
    await expect(currency).toHaveValue(row.currency);
    const price=page.getByRole('spinbutton',{name:'Price ('+row.currency+')'});
    await page.getByLabel('Service Name').fill('Fixture Currency Package');
    await page.locator('#create-price-unit').selectOption('per session');
    await price.fill(row.bad);
    await page.getByRole('button',{name:'Save Draft',exact:true}).click();
    await expect(page.getByText(row.currency==='VND'?/a whole amount/:/up to [23] decimal places/).first()).toBeVisible();
    expect(state.creates).toHaveLength(0);
    await price.fill(row.value);
    if(row.currency==='INR'){
      await page.getByRole('button',{name:'Save Draft',exact:true}).click();
      await expect(page.getByText('Synthetic draft save rejected').first()).toBeVisible();
      await expect(page.getByRole('row',{name:/Fixture Currency Package/})).toHaveCount(0);
      await expect(price).toHaveValue(row.value);
    }
    await page.getByRole('button',{name:'Save Draft',exact:true}).click();
    await expect.poll(()=>state.creates.at(-1)).toMatchObject({basePriceMinor:row.minor,currency:row.currency,status:'draft',isAvailable:false});
    await expect(page.getByRole('row',{name:/Fixture Currency Package/})).toHaveCount(1);
    await page.goto(urlBase+'/services');
    await expect(page.getByRole('row',{name:/Fixture Currency Package/})).toHaveCount(1);
    await page.getByRole('row',{name:/Fixture Currency Package/}).click();
    await page.getByRole('button',{name:'Edit Service',exact:true}).click();
    await expect(price).toHaveValue(String(Number(row.value)));
    await price.fill(row.edit);
    await page.getByRole('button',{name:'Save Service',exact:true}).click();
    await expect.poll(()=>state.updates.at(-1)).toMatchObject({basePriceMinor:row.editedMinor});
    expect(state.updates[0]).not.toHaveProperty('currency');
    expect(state.services[0].currency).toBe(row.currency);
    await page.goto(urlBase+'/preview');
    await expect(page.getByText('Fixture Currency Package',{exact:true})).toBeVisible();
    const numeric=new Intl.NumberFormat('en-IN',{minimumFractionDigits:row.currency==='KWD'?3:row.currency==='VND'?0:2,maximumFractionDigits:row.currency==='KWD'?3:row.currency==='VND'?0:2}).format(Number(row.edit));
    await expect(page.getByText(numeric,{exact:false}).first()).toBeVisible();
    expect(state.unexpectedWrites).toEqual([]);
  });
}

test('WAK-VENDOR-SVC-001/005 one authoritative room count, rejects zero, mirrors four then one, activity strips room fields',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Local fixture only');
  const state=await setup(context,{category:'hotel',country:'India',currency:'INR',region:'IN'});
  await page.goto(urlBase+'/services?create=1');
  const units=page.getByRole('spinbutton',{name:'Sellable rooms / units'});
  await expect(units).toHaveCount(1);
  await expect(page.getByLabel('Total Rooms / Units')).toHaveCount(0);
  await expect(page.getByLabel('Standard Check-in Time')).toBeVisible();
  await page.getByLabel('Service Name').fill('Fixture Twin Room');
  await page.getByRole('spinbutton',{name:'Price (INR)'}).fill('2400.50');
  await page.locator('#create-price-unit').selectOption('per night');
  await units.fill('0');
  await page.getByRole('button',{name:'Save Draft',exact:true}).click();
  expect(state.creates).toHaveLength(0);
  await expect.poll(()=>units.evaluate(el=>(el as HTMLInputElement).validity.valid)).toBe(false);
  await units.fill('4');
  await page.getByLabel('Standard Check-in Time').fill('15:00');
  await page.getByRole('button',{name:'Save Draft',exact:true}).click();
  await expect.poll(()=>state.creates[0]).toMatchObject({totalInventory:4,attributes:{totalUnits:4,checkInTime:'15:00'},status:'draft'});
  await expect(page.getByRole('row',{name:/Fixture Twin Room/})).toHaveCount(1);
  await page.goto(urlBase+'/services');
  await page.getByRole('row',{name:/Fixture Twin Room/}).click();
  await expect(page.getByText('Sellable inventory',{exact:true}).locator('..')).toContainText('4');
  await page.getByRole('button',{name:'Edit Service',exact:true}).click();
  await expect(units).toHaveValue('4');
  await expect(page.getByLabel('Total Rooms / Units')).toHaveCount(0);
  await units.fill('1');
  await page.getByRole('button',{name:'Save Service',exact:true}).click();
  await expect.poll(()=>state.updates[0]).toMatchObject({totalInventory:1,attributes:{totalUnits:1}});
  await page.goto(urlBase+'/services?create=1');
  await expect(units).toBeVisible();
  await units.fill('4');
  await page.getByLabel('Standard Check-in Time').fill('15:00');
  await page.locator('#create-service-type').selectOption('activity');
  await expect(units).toHaveCount(0);
  await expect(page.getByLabel('Standard Check-in Time')).toHaveCount(0);
  await expect(page.getByLabel('Duration (Hours)')).toBeVisible();
  await page.getByLabel('Service Name').fill('Fixture Activity');
  await page.getByRole('spinbutton',{name:'Price (INR)'}).fill('1375.50');
  await page.locator('#create-price-unit').selectOption('per person');
  await page.getByRole('button',{name:'Save Draft',exact:true}).click();
  await expect.poll(()=>state.creates.at(-1)).toMatchObject({serviceType:'activity',basePriceMinor:137550,totalInventory:1,status:'draft'});
  expect(state.creates.at(-1)?.attributes || {}).not.toHaveProperty('totalUnits');
  expect(state.creates.at(-1)?.attributes || {}).not.toHaveProperty('checkInTime');
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-VENDOR-AVAIL-001/002 inclusive dates, scoped currency, global legacy rate and overlapping/adjacent rules',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Local fixture only');
  const initialServices=[{id:'fixture-room-inr',serviceName:'Fixture INR Room',currency:'INR',serviceType:'room'},{id:'fixture-room-usd',serviceName:'Fixture USD Room',currency:'USD',serviceType:'room'}];
  const rules:Rule[]=[{id:'fixture-rate',serviceId:'fixture-room-inr',startDate:'2027-01-20',endDate:'2027-01-21',priceOverrideMinor:289000,isBlocked:false},{id:'legacy-global-rate',serviceId:null,startDate:'2027-01-25',endDate:'2027-01-26',priceOverrideMinor:10000,isBlocked:false}];
  const state=await setup(context,{category:'hotel',country:'India',region:'IN',initialServices,rules});
  await page.goto(urlBase+'/availability');
  await expect(page.getByText('2027-01-20 → 2027-01-20')).toBeVisible();
  await expect(page.getByText(/10,000 minor units \(currency unavailable\)/)).toBeVisible();
  await page.getByLabel(/Block Dates/).uncheck();
  const price=page.locator('#ov-price'),select=page.locator('#ov-svc');
  await page.locator('#ov-start').fill('2027-01-19');
  await page.locator('#ov-end').fill('2027-01-20');
  await price.fill('3090');
  await page.getByRole('button',{name:'Save Availability Rule'}).click();
  await expect(page.getByText(/Rate conflict on 2027-01-20/)).toBeVisible();
  expect(state.ruleWrites).toHaveLength(0);
  await select.selectOption('fixture-room-usd');
  await expect(page.getByText(/Rate draft in INR retained/)).toBeVisible();
  await page.getByRole('button',{name:'Save Availability Rule'}).click();
  await expect(page.getByText(/different currency/)).toBeVisible();
  expect(state.ruleWrites).toHaveLength(0);
  await select.selectOption('');
  await expect(price).toBeDisabled();
  await expect(price).toHaveValue('3090');
  await expect(page.getByText(/Business-wide blocks and units remain available/)).toBeVisible();
  await page.getByRole('button',{name:'Save Availability Rule'}).click();
  await expect(page.getByText(/Select a specific service/)).toBeVisible();
  expect(state.ruleWrites).toHaveLength(0);
  await page.getByLabel(/Block Dates/).check();
  await page.locator('#ov-start').fill('2027-01-15');
  await page.locator('#ov-end').fill('2027-01-16');
  await page.getByRole('button',{name:'Save Availability Rule'}).click();
  await expect.poll(()=>state.ruleWrites[0]).toMatchObject({serviceId:null,startDate:'2027-01-15',endDate:'2027-01-16',inclusiveEnd:true,isBlocked:true,priceOverrideMinor:null});
  await expect(page.getByText('2027-01-15 → 2027-01-16')).toBeVisible();
  await expect(select).toHaveValue('');
  await select.selectOption('fixture-room-inr');
  await page.getByLabel(/Block Dates/).uncheck();
  await expect(price).toHaveValue('3090');
  await page.locator('#ov-start').fill('2027-01-19');
  await page.locator('#ov-end').fill('2027-01-19');
  await page.getByRole('button',{name:'Save Availability Rule'}).click();
  await expect.poll(()=>state.ruleWrites[1]).toMatchObject({serviceId:'fixture-room-inr',inclusiveEnd:true,endDate:'2027-01-19',priceOverrideMinor:309000});
  await page.reload();
  await expect(page.getByText('2027-01-15 → 2027-01-16')).toBeVisible();
  await expect(page.getByText('2027-01-19 → 2027-01-19')).toBeVisible();
  await expect(page.getByText('2027-01-20 → 2027-01-20')).toBeVisible();
  expect(state.unexpectedWrites).toEqual([]);
});
