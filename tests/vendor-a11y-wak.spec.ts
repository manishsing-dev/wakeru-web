import { test, expect, type BrowserContext } from '@playwright/test';

const LOCAL='http://localhost:3220',BIZ='fixture-a11y-business',BASE='/vendor/businesses/'+BIZ,API='/api/v1'+BASE;
const OWNER={_id:'fixture-vendor-a11y',id:'fixture-vendor-a11y',role:'vendor',roles:['vendor'],activeMode:'vendor',displayName:'Fixture Vendor',name:'Fixture Vendor',email:'fixture@example.test',preferences:{theme:'light',defaultCurrency:'INR',timezone:'UTC'}};
const caps={schedulingMode:'QUOTE_MILESTONE',pricingModel:'VENDOR_QUOTE',fulfillmentMode:'DELIVERY_PROOF',bookingFlowMode:'QUOTE_FIRST',supportsUnitInventory:false,supportsTimeSlots:false,supportsCapacity:false,usesDateRange:false,isQuoteOnly:true,usesRouteDispatch:false,usesQuantityOrder:false};
const services=['Portrait Session','Event Package'].map((name,i)=>({id:'fixture-service-'+i,businessId:BIZ,serviceName:name,name,serviceType:'package',description:'Synthetic '+name,currency:'INR',basePriceMinor:125050,priceUnit:'per session',status:'draft',isAvailable:false,attributes:{deliverableCount:5}}));
const business={id:BIZ,businessName:'Fixture existing draft',category:'photographer',country:'India',state:'Goa',city:'Panaji',address:'Fixture Street',description:'Fixture original description',currency:'INR',regionCode:'IN',status:'draft',kycState:'DRAFT'};
const draftId='fixture-guided-draft';

async function fixture(context:BrowserContext,options:{guided?:boolean;listingName?:string;legacyAnalytics?:boolean}={}){
  const savedBusiness={...business,businessName:options.listingName??business.businessName};
  const state={manualGeo:false,holdRange:'',holdSummaryOnce:false,summaryReads:0,denySession:false,sessionRegion:'IN',blocked:0,rangeRequests:[] as string[],draftWrites:[] as Record<string,unknown>[],unexpectedWrites:[] as string[],saved:undefined as Record<string,unknown>|undefined};
  const callbacks:(()=>void)[]=[];
  const release=()=>{state.holdRange='';state.holdSummaryOnce=false;callbacks.splice(0).forEach(fn=>fn());};
  await context.addCookies([{name:'wakeru_access_token',value:'qa_vendor_a11y_fixture',url:LOCAL}]);
  await context.addInitScript(()=>localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false})));
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();
    if(url.origin!==LOCAL)return route.abort();
    if(!path.startsWith('/api/'))return route.continue();
    const ok=(data:unknown)=>route.fulfill({json:{success:true,data}});
    if(path==='/api/v1/vendor/businesses'&&method==='POST'&&options.guided){
      const body=req.postDataJSON();state.draftWrites.push(body);
      if(state.draftWrites.length===1)return route.fulfill({status:400,json:{success:false,message:'Synthetic draft rejected'}});
      state.saved={...body,id:draftId,status:'draft',kycState:'DRAFT'};
      return ok(state.saved);
    }
    if(method!=='GET'){state.unexpectedWrites.push(method+' '+path);return route.fulfill({status:405,json:{success:false,message:'Fixture read-only except synthetic draft save'}});}
    if(path.includes('/auth/me'))return ok({user:OWNER,vendor:{id:'fixture-vendor-account',businessName:'Fixture Vendor'},hasVendorAccount:true,regionCode:'IN'});
    if(path.includes('/readiness'))return route.fulfill({json:{ready:true}});
    if(path.includes('/vendor/session'))return state.denySession?route.fulfill({status:403,json:{success:false,message:'Synthetic session denial'}}):ok({hasVendorAccount:true,vendor:{id:'fixture-vendor-account',regionCode:state.sessionRegion},role:'vendor',authenticated:true});
    if(path.includes('/platform/flags'))return ok({adsEnabled:true,marketplaceEnabled:true});
    if(path==='/api/v1/vendor/businesses')return ok(options.guided?(state.saved?[state.saved]:[]):[savedBusiness]);
    if(path==='/api/v1/vendor/dashboard/summary')return ok({businessesCount:options.guided?(state.saved?1:0):1,currency:'INR'});
    if(path===API){
      if(options.legacyAnalytics&&url.searchParams.get('view')==='summary'){
        state.summaryReads++;
        if(state.holdSummaryOnce){state.holdSummaryOnce=false;state.blocked++;await new Promise<void>(resolve=>callbacks.push(resolve));}
        const summary={...savedBusiness};delete (summary as Partial<typeof summary>).regionCode;
        try{return await ok(summary);}catch{return;}
      }
      return ok(savedBusiness);
    }
    if(path==='/api/v1/vendor/businesses/'+draftId)return state.saved?ok(state.saved):route.fulfill({status:404,json:{success:false}});
    if(path===API+'/services'||path==='/api/v1/services/businesses/'+BIZ+'/manage')return ok(services);
    if(path.endsWith('/master/bootstrap'))return ok({regionCode:'IN',categories:[],amenities:[],destinations:[],blueprints:[],priceUnits:[],businessCategories:[{slug:'photographer',name:'Event photography',isActive:true}]});
    if(path.endsWith('/master/geo/countries'))return ok(state.manualGeo?[]:[{iso2:'IN',name:'India',currency:'INR',isActive:true},{iso2:'US',name:'United States',currency:'USD',isActive:true},{iso2:'NZ',name:'New Zealand',currency:'NZD',isActive:true}]);
    if(path.endsWith('/master/geo/countries/IN/states'))return ok(state.manualGeo?[]:[{stateCode:'GA',name:'Goa',isActive:true},{stateCode:'MH',name:'Maharashtra',isActive:true}]);
    if(path.endsWith('/master/geo/countries/IN/states/GA/cities'))return ok(state.manualGeo?[]:[{name:'Panaji',lat:15.49,lng:73.82,isActive:true}]);
    if(path.endsWith('/services/catalog'))return ok({regionCode:'IN',version:'fixture-v1',source:'database',businessCategory:{slug:'photographer',mappingStatus:'mapped'},
      serviceTypes:[{slug:'package',label:'Photography Package',defaultUnit:'per session',isActive:true,blueprintSlug:'photographer',capabilities:caps}],
      priceUnits:[{slug:'per_session',value:'per session',label:'per session',isActive:true,serviceTypes:['package']}],facilities:[],
      ...(url.searchParams.get('serviceType')==='package'?{selectedService:{serviceType:'package',canonicalServiceType:'package',isKnown:true,isActive:true,isAllowedForCategory:true,mappingStatus:'active',capabilities:caps,
        blueprint:{id:'fixture-bp',masterItemSlug:'photographer',vendorFormSchema:{fields:[{key:'deliverableCount',label:'Edited Photos Included',type:'number',min:1,max:2000}]},travelerFormSchema:{fields:[]},version:1,isActive:true}}}:{})});
    if(path===API+'/analytics'){
      const tf=url.searchParams.get('timeframe')||'30d';state.rangeRequests.push(tf);
      if(state.holdRange===tf){state.blocked++;await new Promise<void>(resolve=>callbacks.push(resolve));}
      const views=tf==='7d'?70:tf==='1y'?3650:tf==='90d'?900:300;
      return ok({views,impressions:views,uniqueVisitors:views/2,inquiries:7,confirmedBookings:2,ctr:1.5,revenueMinor:125050,totalSpentMinor:2500,currency:'INR'});
    }
    if(path.endsWith('/setup-checklist'))return ok(null);
    if(path.endsWith('/overview'))return ok(savedBusiness);
    return ok([]);
  });
  return {state,release};
}

test('WAK-VENDOR-A11Y-002 named details button and row keyboard, focus containment in read/edit and restored on Escape/Close',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const {state}=await fixture(context);
  await page.goto(BASE+'/services');
  const first=page.getByRole('button',{name:'View details for Portrait Session',exact:true});
  const second=page.getByRole('button',{name:'View details for Event Package',exact:true});
  await expect(first).toHaveAttribute('aria-haspopup','dialog');
  await first.press('Enter');
  let dialog=page.getByRole('dialog',{name:'Portrait Session'});
  const close=dialog.getByRole('button',{name:'Close details',exact:true});
  await expect(close).toBeFocused();
  const last=dialog.getByRole('button',{name:'Delete service',exact:true});
  await close.press('Shift+Tab');await expect(last).toBeFocused();
  await last.press('Tab');await expect(close).toBeFocused();
  const edit=dialog.getByRole('button',{name:'Edit Service',exact:true});
  await edit.press('Enter');
  const name=dialog.getByRole('textbox',{name:'Service Title'});
  await name.fill('Unsaved synthetic edit');
  for(const key of ['Tab','Tab','Shift+Tab','Shift+Tab','Shift+Tab']){
    await page.keyboard.press(key);
    await expect.poll(()=>dialog.evaluate(el=>el.contains(document.activeElement))).toBe(true);
  }
  await dialog.getByRole('button',{name:'Cancel Edit',exact:true}).press('Enter');
  await expect(edit).toBeFocused();
  await expect(name).toHaveCount(0);
  await edit.press('Enter');
  await expect(name).toHaveValue('Portrait Session');
  await name.press('Escape');
  await expect(dialog).toHaveCount(0);await expect(first).toBeFocused();
  await second.press('Space');
  dialog=page.getByRole('dialog',{name:'Event Package'});
  await expect(dialog.getByRole('button',{name:'Close details'})).toBeFocused();
  await dialog.getByRole('button',{name:'Close',exact:true}).click();
  await expect(second).toBeFocused();
  const row=page.getByRole('row').filter({hasText:'Portrait Session'});
  await row.press('Enter');
  await expect(page.getByRole('dialog',{name:'Portrait Session'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(row).toBeFocused();
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-VENDOR-A11Y-001 / ONB-002 named geo fields, required status, keyboard, untouched and dirty navigation, edit Cancel',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const {state}=await fixture(context);
  await page.goto(BASE+'/services');
  await page.goto('/vendor/businesses/create');
  const name=page.getByRole('textbox',{name:'Business / Property Name'});
  const category=page.getByRole('combobox',{name:'Category',exact:true});
  const country=page.getByRole('combobox',{name:'Country',exact:true});
  const stateControl=page.getByRole('combobox',{name:'State / Region',exact:true});
  await expect(category).toHaveAttribute('required','');
  await expect(country).toHaveAttribute('required','');
  await expect(stateControl).not.toHaveAttribute('required','');
  await expect(page.getByRole('textbox',{name:'Description',exact:true})).toBeVisible();
  await name.focus();await page.keyboard.press('Tab');await expect(category).toBeFocused();
  await stateControl.press('ArrowDown');
  const city=page.getByRole('combobox',{name:'City',exact:true});
  await expect(city).toHaveAttribute('required','');
  await city.selectOption('Panaji');
  await expect(city).toHaveValue('Panaji');
  await city.selectOption('__custom__');
  const customCity=page.getByRole('textbox',{name:'City name',exact:true});
  await expect(customCity).toHaveAttribute('required','');
  await customCity.fill('Fixture custom city');
  await name.fill('Fixture unsaved listing');
  const link=page.getByRole('link',{name:'My Listings',exact:true}).first();
  await link.click();
  const discard=page.getByRole('dialog').filter({hasText:'Discard listing changes?'});
  await expect(discard).toBeVisible();
  await discard.getByRole('button',{name:'Keep editing'}).click();
  await expect(name).toHaveValue('Fixture unsaved listing');
  await expect(customCity).toHaveValue('Fixture custom city');
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await discard.getByRole('button',{name:'Discard changes'}).click();
  await expect(page).toHaveURL(new RegExp(BASE+'/services$'));

  state.manualGeo=true;
  await page.goto('/vendor/businesses/create');
  // The real offline fallback preserves the cached country catalog. Untouched
  // forms cancel directly; a country with no state/city catalog uses manual fields.
  await expect(page.getByRole('combobox',{name:'Country',exact:true})).toHaveAttribute('required','');
  await expect(page.getByRole('textbox',{name:'City',exact:true})).toHaveAttribute('required','');
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(page).toHaveURL(new RegExp(BASE+'/services$'));
  await expect(discard).toHaveCount(0);

  await page.goto('/vendor/businesses/create');
  await page.getByRole('combobox',{name:'Country',exact:true}).selectOption('NZ');
  const manualState=page.getByRole('textbox',{name:'State / Region',exact:true});
  const manualCity=page.getByRole('textbox',{name:'City',exact:true});
  await expect(manualState).not.toHaveAttribute('required','');
  await expect(manualCity).toHaveAttribute('required','');
  await manualState.fill('Fixture Region');await manualCity.fill('Fixture City');
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await discard.getByRole('button',{name:'Discard changes'}).click();
  await expect(page).toHaveURL(new RegExp(BASE+'/services$'));

  state.manualGeo=false;
  await page.goto(BASE);
  const open=page.getByRole('button',{name:'Edit Location & Info'});
  await open.click();
  const edit=page.getByRole('dialog',{name:'Edit Listing Location & Info'});
  await expect(edit.getByRole('textbox',{name:'Business Name',exact:true})).toHaveAttribute('required','');
  await expect(edit.getByRole('textbox',{name:'Street Address',exact:true})).toHaveAttribute('required','');
  await expect(edit.getByRole('combobox',{name:'Country',exact:true})).toHaveValue('IN');
  await expect(edit.getByRole('combobox',{name:'State / Region'})).toHaveValue('GA');
  await expect(edit.getByRole('combobox',{name:'City',exact:true})).toHaveValue('Panaji');
  await expect(edit.getByRole('combobox',{name:'City',exact:true})).toHaveAttribute('required','');
  const desc=edit.getByRole('textbox',{name:'Description',exact:true});
  await desc.fill('Discard synthetic location edit');
  await edit.getByRole('button',{name:'Cancel',exact:true}).click();
  await open.click();await expect(desc).toHaveValue('Fixture original description');
  await edit.getByRole('button',{name:'Cancel',exact:true}).click();
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-VENDOR-A11Y-003 keyboard range preserved, unverified current legacy report unavailable and CSV disabled',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const {state,release}=await fixture(context,{legacyAnalytics:true,listingName:' =1+1, "Fixture"'});
  let downloads=0;page.on('download',()=>downloads++);
  try{
    await page.goto(BASE+'/analytics');
    const ranges=page.getByRole('group',{name:'Analytics date range'}),pressed=ranges.getByRole('button',{pressed:true});
    const exportButton=page.getByRole('button',{name:'Export CSV'});
    await expect(pressed).toHaveCount(1);await expect(pressed).toHaveText('30 Days');
    await expect(page.getByText('Analytics Unavailable',{exact:true})).toBeVisible();
    await expect(page.getByText(/No analytics metrics were requested/)).toBeVisible();
    await expect(exportButton).toBeDisabled();
    expect(state.rangeRequests).toEqual([]);
    state.holdSummaryOnce=true;
    await ranges.getByRole('button',{name:'1 Year'}).click();
    await expect(pressed).toHaveText('1 Year');await expect(exportButton).toBeDisabled();
    await expect.poll(()=>state.blocked).toBeGreaterThan(0);
    const seven=ranges.getByRole('button',{name:'7 Days'});
    await seven.press('Enter');await expect(seven).toBeFocused();
    await expect(pressed).toHaveCount(1);await expect(pressed).toHaveText('7 Days');
    await expect(page.getByText('Analytics Unavailable',{exact:true})).toBeVisible();
    release();
    await expect(page.getByText(/Selected rolling timeframe: 7d/)).toBeVisible();
    await expect(page.getByText(/Exact query timestamps are not supplied/)).toBeVisible();
    expect(await page.locator('main').innerText()).not.toMatch(/3,650|1250\.50|Total Views|Generated Revenue/);
    await expect(exportButton).toBeDisabled();
    expect(downloads).toBe(0);expect(state.rangeRequests).toEqual([]);
    const before=state.summaryReads;
    state.denySession=true;await page.reload();
    await expect(page.getByText(/Verify the current vendor account and region/)).toBeVisible();
    expect(state.summaryReads).toBe(before);expect(state.rangeRequests).toEqual([]);
    state.denySession=false;state.sessionRegion='US';await page.reload();
    await expect(page.getByText(/Verify the current vendor account and region/)).toBeVisible();
    expect(state.summaryReads).toBe(before);expect(state.rangeRequests).toEqual([]);
    expect(state.unexpectedWrites).toEqual([]);
  }finally{release();}
});

test('WAK-VENDOR-ONB-001 required guided phone inline focus, failed synthetic draft retained, explicit draft save restored',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const {state}=await fixture(context,{guided:true});
  await page.goto('/vendor/onboarding?step=4');
  const name=page.getByRole('textbox',{name:'Business / Listing Name'});
  await name.fill('Fixture guided private draft');
  await page.locator('#onboarding-category').selectOption('photographer');
  await page.getByRole('combobox',{name:'State / Region'}).selectOption('GA');
  await page.getByRole('combobox',{name:'City',exact:true}).selectOption('Panaji');
  const phone=page.getByRole('textbox',{name:/Business Phone/});
  await expect(phone).toHaveAttribute('required','');
  await phone.fill('');
  await page.getByRole('button',{name:'Create Draft & Continue'}).click();
  await expect(phone).toBeFocused();
  await expect(phone).toHaveAccessibleDescription('Enter a business phone number.');
  await expect(name).toHaveValue('Fixture guided private draft');
  expect(state.draftWrites).toHaveLength(0);
  await phone.fill('9000000001');
  const exit=page.getByRole('button',{name:'Save draft & exit'});
  await exit.press('Enter');
  await expect.poll(()=>state.draftWrites.length).toBe(1);
  await expect(page.getByText('Synthetic draft rejected',{exact:true}).first()).toBeVisible();
  await expect(name).toHaveValue('Fixture guided private draft');
  await expect(exit).toBeEnabled();
  await exit.click();
  await expect.poll(()=>state.draftWrites.length).toBe(2);
  await expect(page).toHaveURL(/\/vendor$/);
  expect(state.saved).toMatchObject({businessName:'Fixture guided private draft',category:'photographer',city:'Panaji',status:'draft'});
  await page.goto('/vendor/businesses/'+draftId);
  await expect(page.getByText('Fixture guided private draft',{exact:true}).first()).toBeVisible();
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-VENDOR-BOOK-001 terminal exact scope, delayed refresh/filter isolation, pagination and unavailable retry',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const {state}=await fixture(context);
  const rows=[{id:'decline',status:'DECLINED',bookingReference:'declined-fixture'}, {id:'expire',status:'EXPIRED',bookingReference:'expired-fixture'}, ...Array.from({length:21},(_,i)=>({id:'cancel-'+i,status:'CANCELLED',bookingReference:'cancelled-'+i}))].map(row=>({...row,businessId:BIZ,currency:'INR',createdAt:'2026-12-21T08:00:00Z'}));
  let hold='',release=()=>{},held=0,expiredAttempts=0;
  await context.route('**'+API+'/booking-requests**',async route=>{
    const request=route.request(),params=new URL(request.url()).searchParams;
    if(request.method()!=='GET'){state.unexpectedWrites.push(request.method());return route.fulfill({status:405,json:{success:false}});}
    const filter=params.get('status')||'ALL',current=Number(params.get('page'));
    if(filter===hold){held++;await new Promise<void>(resolve=>{release=resolve;});}
    const filtered=rows.filter(row=>filter==='ALL'||row.status===filter);
    const data=filtered.slice((current-1)*20,current*20);
    const pagination={page:current,limit:20,total:filtered.length,totalPages:Math.ceil(filtered.length/20)};
    if(filter==='EXPIRED'&&++expiredAttempts===1)return route.fulfill({status:403,json:{success:false,message:'Synthetic scope denied'}});
    if(filter==='EXPIRED'&&expiredAttempts===2)return route.fulfill({json:{success:true,data}});
    return route.fulfill({json:{success:true,data,pagination}});
  });
  const filter=(name:string)=>page.getByRole('button',{name:new RegExp('^'+name,'i')});
  const visibleRow=(ref:string)=>page.getByRole('row',{name:new RegExp(ref,'i')});
  try{
    await page.goto(BASE+'/bookings');
    await expect(visibleRow('declined-fixture')).toBeVisible();
    hold='DECLINED';await filter('declined').click();
    await expect.poll(()=>held).toBe(1);
    await expect(visibleRow('declined-fixture')).toHaveCount(0);
    await expect(page.getByText(/Showing .* of .* requests/)).toHaveCount(0);
    await filter('cancelled').click();await expect(visibleRow('cancelled-0')).toBeVisible();
    await expect(filter('cancelled')).toHaveAttribute('aria-pressed','true');
    await expect(filter('cancelled')).toContainText('21');
    await expect(visibleRow('declined-fixture')).toHaveCount(0);
    hold='';release();
    await expect(visibleRow('cancelled-0')).toBeVisible();
    await expect(visibleRow('declined-fixture')).toHaveCount(0);
    await page.getByRole('button',{name:'Next',exact:true}).click();
    await expect(page.getByText('Showing 1 of 21 requests (page 2 of 2)')).toBeVisible();
    await expect(visibleRow('cancelled-20')).toBeVisible();
    await filter('expired').click();
    await expect(page.getByText('Could not load booking requests',{exact:true})).toBeVisible();
    await expect(visibleRow('cancelled-20')).toHaveCount(0);
    const retry=page.getByRole('button',{name:/retry|try again/i});
    await retry.click();
    await expect.poll(()=>expiredAttempts).toBe(2);
    await expect(page.getByText('Could not load booking requests',{exact:true})).toBeVisible();
    await retry.click();await expect(visibleRow('expired-fixture')).toBeVisible();
    await expect(filter('expired')).toContainText('1');
    await filter('cancelled').click();await expect(visibleRow('cancelled-0')).toBeVisible();
    hold='CANCELLED';await page.getByRole('button',{name:'Refresh',exact:true}).click();
    await expect.poll(()=>held).toBe(2);
    await expect(visibleRow('cancelled-0')).toHaveCount(0);
    await filter('declined').click();await expect(visibleRow('declined-fixture')).toBeVisible();
    hold='';release();
    await expect(visibleRow('declined-fixture')).toBeVisible();
    await expect(visibleRow('cancelled-0')).toHaveCount(0);
    await page.reload();await expect(filter('all requests')).toHaveAttribute('aria-pressed','true');
    await expect(visibleRow('declined-fixture')).toBeVisible();
    expect(state.unexpectedWrites).toEqual([]);
  }finally{hold='';release();}
});

test('WAK-VENDOR-LOC-001 separate launch actions, unavailable map manual verified pin, photo-only upload persists coordinates',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const {state}=await fixture(context);
  let coords:{latitude?:number;longitude?:number}={};
  const writes:unknown[]=[],mediaWrites:unknown[]=[];
  const savedMedia:Record<string,unknown>[]=[];
  await context.route(new RegExp(API+'(?:\\?.*)?$'),route=>{
    const request=route.request();
    if(request.method()==='PATCH'){const body=request.postDataJSON();writes.push(body);coords={...coords,...body};}
    else if(request.method()!=='GET'){state.unexpectedWrites.push(request.method());return route.fulfill({status:405,json:{success:false}});}
    return route.fulfill({json:{success:true,data:{...business,...coords}}});
  });
  await context.route('**'+API+'/setup-checklist',route=>{
    const missingItems=[...(typeof coords.latitude==='number'&&typeof coords.longitude==='number'?[]:['Map pin coordinates']),...(savedMedia.length?[]:['At least 1 venue photo'])];
    const profile={key:'business_profile',title:'Business Profile & Photos',status:missingItems.length?'action_required':'completed',completed:!missingItems.length,ctaLabel:'Upload Photos',href:BASE,missingItems};
    return route.fulfill({json:{success:true,data:{businessId:BIZ,businessName:business.businessName,completedCount:missingItems.length?0:1,totalCount:1,progressPercent:missingItems.length?0:100,lifecycle:{tone:'neutral',label:'Draft'},nextStep:missingItems.length?profile:null,steps:[profile]}}});
  });
  await context.route('**'+API+'/media',route=>{
    const request=route.request();
    if(request.method()==='POST'){const body=request.postDataJSON();mediaWrites.push(body);savedMedia.push({...body,id:'fixture-photo',businessId:BIZ,moderationStatus:'PENDING'});return route.fulfill({json:{success:true,data:savedMedia[0]}});}
    if(request.method()!=='GET'){state.unexpectedWrites.push(request.method());return route.fulfill({status:405,json:{success:false}});}
    return route.fulfill({json:{success:true,data:savedMedia}});
  });
  await page.goto(BASE+'/overview');
  const requirements=page.getByRole('group',{name:'Business profile requirements'});
  await requirements.getByRole('button',{name:'Set map pin'}).click();
  await expect(page).toHaveURL(/#map-pin$/);
  await expect(page.getByText(/enter verified latitude and longitude manually/)).toBeVisible();
  const latitude=page.getByLabel('Latitude'),longitude=page.getByLabel('Longitude'),save=page.getByRole('button',{name:'Save map pin'});
  await expect(latitude).toHaveValue('');await expect(longitude).toHaveValue('');
  await latitude.fill('91');await longitude.fill('73.8');await save.click();
  await expect(page.getByText('Choose a map pin or enter valid latitude and longitude.')).toBeVisible();
  expect(writes).toHaveLength(0);
  await latitude.fill('0');await save.click();
  await expect(page).toHaveURL(/\/overview$/);
  expect(writes).toEqual([{latitude:0,longitude:73.8}]);
  await page.reload();
  await expect(requirements.getByRole('button',{name:'Set map pin'})).toHaveCount(0);
  await requirements.getByRole('button',{name:'Upload venue photo'}).click();
  await expect(page).toHaveURL(/\/media$/);
  await expect(page.getByText('No photos uploaded yet')).toBeVisible();
  await page.getByRole('button',{name:'Add Your First Photo'}).click();
  await page.getByRole('button',{name:'External HTTPS URL'}).click();
  await page.getByLabel('Secure Media URL (https://) *').fill('https://fixture.example.test/venue.png');
  await page.getByLabel('Caption / Alt Text').fill('Synthetic venue photo');
  await page.getByRole('button',{name:'Upload & Submit for Review'}).click();
  await expect.poll(()=>mediaWrites.length).toBe(1);
  await expect(page.getByText('Photos & Videos (1)',{exact:false})).toBeVisible();
  await page.getByRole('link',{name:'Overview',exact:true}).click();
  await expect(page.getByText('1 of 1 steps · 100%')).toBeVisible();
  await expect(requirements).toHaveCount(0);
  await page.reload();await expect(page.getByText('1 of 1 steps · 100%')).toBeVisible();
  await page.goto(BASE+'#map-pin');
  await expect(latitude).toHaveValue('0');await expect(longitude).toHaveValue('73.8');
  expect(coords).toEqual({latitude:0,longitude:73.8});
  expect(writes).toHaveLength(1);expect(mediaWrites).toHaveLength(1);expect(state.unexpectedWrites).toEqual([]);
});
