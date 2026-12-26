import { test, expect, type BrowserContext } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const LOCAL='http://localhost:3220',BIZ='fixture-a11y-business',BASE='/vendor/businesses/'+BIZ,API='/api/v1'+BASE;
const OWNER={_id:'fixture-vendor-a11y',id:'fixture-vendor-a11y',role:'vendor',roles:['vendor'],activeMode:'vendor',displayName:'Fixture Vendor',name:'Fixture Vendor',email:'fixture@example.test',preferences:{theme:'light',defaultCurrency:'INR',timezone:'UTC'}};
const caps={schedulingMode:'QUOTE_MILESTONE',pricingModel:'VENDOR_QUOTE',fulfillmentMode:'DELIVERY_PROOF',bookingFlowMode:'QUOTE_FIRST',supportsUnitInventory:false,supportsTimeSlots:false,supportsCapacity:false,usesDateRange:false,isQuoteOnly:true,usesRouteDispatch:false,usesQuantityOrder:false};
const services=['Portrait Session','Event Package'].map((name,i)=>({id:'fixture-service-'+i,businessId:BIZ,serviceName:name,name,serviceType:'package',description:'Synthetic '+name,currency:'INR',basePriceMinor:125050,priceUnit:'per session',status:'draft',isAvailable:false,attributes:{deliverableCount:5}}));
const business={id:BIZ,businessName:'Fixture existing draft',category:'photographer',country:'India',state:'Goa',city:'Panaji',address:'Fixture Street',description:'Fixture original description',currency:'INR',regionCode:'IN',status:'draft',kycState:'DRAFT'};
const draftId='fixture-guided-draft';

async function fixture(context:BrowserContext,options:{guided?:boolean;listingName?:string}={}){
  const savedBusiness={...business,businessName:options.listingName??business.businessName};
  const state={manualGeo:false,holdRange:'',blocked:0,rangeRequests:[] as string[],draftWrites:[] as Record<string,unknown>[],unexpectedWrites:[] as string[],saved:undefined as Record<string,unknown>|undefined};
  const callbacks:(()=>void)[]=[];
  const release=()=>{state.holdRange='';callbacks.splice(0).forEach(fn=>fn());};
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
    if(path.includes('/vendor/session'))return ok({hasVendorAccount:true,vendor:{id:'fixture-vendor-account'},role:'vendor',authenticated:true});
    if(path.includes('/platform/flags'))return ok({adsEnabled:true,marketplaceEnabled:true});
    if(path==='/api/v1/vendor/businesses')return ok(options.guided?(state.saved?[state.saved]:[]):[savedBusiness]);
    if(path==='/api/v1/vendor/dashboard/summary')return ok({businessesCount:options.guided?(state.saved?1:0):1,currency:'INR'});
    if(path===API)return ok(savedBusiness);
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

test('WAK-VENDOR-A11Y-003 keyboard selected range, populated counts, slow prior range and CSV no fabricated date bounds',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const {state,release}=await fixture(context,{listingName:' =1+1, "Fixture"'});
  try{
    await page.goto(BASE+'/analytics');
    const ranges=page.getByRole('group',{name:'Analytics date range'}),pressed=ranges.getByRole('button',{pressed:true});
    const exportButton=page.getByRole('button',{name:'Export CSV'});
    await expect(pressed).toHaveCount(1);await expect(pressed).toHaveText('30 Days');
    await expect(page.getByText('300',{exact:true}).first()).toBeVisible();
    state.holdRange='1y';
    await ranges.getByRole('button',{name:'1 Year'}).click();
    await expect(pressed).toHaveText('1 Year');await expect(exportButton).toBeDisabled();
    await expect.poll(()=>state.blocked).toBeGreaterThan(0);
    const seven=ranges.getByRole('button',{name:'7 Days'});
    await seven.press('Enter');await expect(seven).toBeFocused();
    await expect(pressed).toHaveCount(1);await expect(pressed).toHaveText('7 Days');
    await expect(page.getByText('70',{exact:true}).first()).toBeVisible();
    release();
    await expect(page.getByText('70',{exact:true}).first()).toBeVisible();
    await expect(page.getByText('3,650',{exact:true})).toHaveCount(0);
    await expect(page.getByText(/Exact query timestamps are not supplied/)).toBeVisible();
    await expect(exportButton).toBeEnabled();
    const promise=page.waitForEvent('download');await exportButton.click();const file=await promise;
    const csv=await readFile((await file.path())!,'utf8');
    expect(csv).toContain('"Timeframe","7d"');
    expect(csv).toContain('"Views","70"');
    expect(csv).toContain(`"Listing Name","' =1+1, ""Fixture"""`);
    expect(csv).toContain('"Revenue (INR)","1250.50"');
    expect(csv).toContain('"Period Start",""');
    expect(csv).toContain('"Period End",""');
    expect(csv).toContain('Exact start/end not supplied by server');
    expect(csv).toContain('source completeness not independently verified');
    expect(file.suggestedFilename()).toMatch(/-7d-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(state.rangeRequests).toEqual(expect.arrayContaining(['30d','1y','7d']));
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
