import { test, expect, type BrowserContext } from '@playwright/test';

const LOCAL='http://localhost:3220';
const owner={_id:'fixture-owner',id:'fixture-owner',userId:'fixture-owner',name:'Fixture Owner',displayName:'Fixture Owner',email:'fixture@example.test',role:'user',roles:['user'],activeMode:'customer',isActive:true,preferences:{theme:'light',defaultCurrency:'INR',timezone:'UTC'}};
const ownerMember={...owner,role:'owner'};
const reason='Trips with itinerary, bookings, checklists, or documents cannot be permanently deleted. Archive the trip instead.';
const tileSvg='<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#d2eac9"/><path d="M0 100 H256 M100 0 V256" stroke="#668844"/></svg>';
type Mode='success'|'fallback'|'outage';
async function fixture(context:BrowserContext){
  const state={
    tiles:'success' as Mode,urls:[] as string[],stopPosts:[] as Record<string,unknown>[],deletes:[] as string[],
    staleLocked:false,unexpectedWrites:[] as string[],searchFailed:false,
  };
  const trip=(id:string)=>({
    _id:id,id,title:'Fixture '+id,ownerId:id==='fixture-member'?'other-owner':owner.id,createdBy:id==='fixture-member'?'other-owner':owner.id,
    baseCurrency:'INR',status:'active',isArchived:false,totalSpentBase:0,startDate:'2026-12-20',endDate:'2026-12-26',
    members:id==='fixture-member'?[{...ownerMember,userId:'other-owner',_id:'other-owner',id:'other-owner',email:'other-owner@example.test',displayName:'Other Fixture Owner'},{...ownerMember,role:'member'}]:[ownerMember],
    stops:[{_id:'primary',name:'Primary Stop',currency:'INR',expenseCount:0}],stopCount:1,hasFinancialHistory:false,
    ...(id==='fixture-unknown'?{}:{canDeletePermanent:id!=='fixture-populated'&&id!=='fixture-member'&&!(id==='fixture-stale'&&state.staleLocked)}),
    ...(id==='fixture-populated'||(id==='fixture-stale'&&state.staleLocked)?{deleteBlockedReason:reason}:{}),
  });
  await context.addCookies([{name:'wakeru_access_token',value:'qa_map_lifecycle_fixture',url:LOCAL}]);
  await context.addInitScript(()=>localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false})));
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url()),method=route.request().method(),path=url.pathname;
    if(url.origin!==LOCAL){
      if(url.hostname==='server.arcgisonline.com'||url.hostname.endsWith('.tile.openstreetmap.org')||url.hostname==='tile.openstreetmap.org'){
        state.urls.push(url.hostname+path);
        const failed=state.tiles==='outage'||(state.tiles==='fallback'&&url.hostname==='server.arcgisonline.com');
        return failed?route.abort():route.fulfill({contentType:'image/svg+xml',headers:{'Cache-Control':'no-store'},body:tileSvg});
      }
      return route.abort();
    }
    if(!path.startsWith('/api/'))return route.continue();
    const match=path.match(/^\/api\/v1\/trips\/(fixture-[a-z]+)(?:\/(members|stops|permanent))?$/);
    if(match?.[2]==='stops'&&method==='POST'){
      state.stopPosts.push(route.request().postDataJSON());
      return route.fulfill({json:{success:true,data:{stop:{_id:'fixture-created-stop',...state.stopPosts.at(-1)},trip:trip(match[1])}}});
    }
    if(match?.[2]==='permanent'&&method==='DELETE'){
      state.deletes.push(match[1]);
      if(match[1]==='fixture-stale')state.staleLocked=true;
      // No real delete occurs. The fixture server simulates the atomic endpoint outcome.
      return match[1]==='fixture-eligible'
        ?route.fulfill({json:{success:true,data:{}}})
        :route.fulfill({status:match[1]==='fixture-member'?403:409,json:{success:false,error:{code:'TRIP_HAS_PLAN_DATA',message:reason},message:reason}});
    }
    if(method!=='GET'){
      state.unexpectedWrites.push(method+' '+path);
      return route.fulfill({status:405,json:{success:false,message:'Synthetic fixture only'}});
    }
    if(path.includes('/auth/me'))return route.fulfill({json:{success:true,data:{user:owner,vendor:null,hasVendorAccount:false,regionCode:'IN'}}});
    if(path.includes('/readiness'))return route.fulfill({json:{ready:true}});
    if(path.includes('/subscription/entitlements'))return route.fulfill({json:{success:true,data:{limits:{stopsPerTrip:{value:25,unlimited:false}},usage:{stopsPerTrip:1},remaining:{stopsPerTrip:24}}}});
    if(path.includes('/location/search'))return route.fulfill({status:400,json:{success:false,message:'Fixture place search unavailable'}});
    if(path.includes('/location/'))return route.fulfill({json:{success:true,data:{}}});
    if(match?.[2]==='members')return route.fulfill({json:{success:true,data:{members:trip(match[1]).members}}});
    if(match&&!match[2])return route.fulfill({json:{success:true,data:{trip:trip(match[1])}}});
    if(path.includes('/expenses/trip/'))return route.fulfill({json:{success:true,data:{items:[],expenses:[],pagination:{page:1,totalPages:1,total:0}}}});
    if(path==='/api/v1/trips')return route.fulfill({json:{success:true,data:{trips:[],pagination:{page:1,totalPages:1,totalCount:0}}}});
    return route.fulfill({json:{success:true,data:{}}});
  });
  return state;
}

test('WAK-29 all four tile styles and click-to-pin',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Use isolated localhost fixture');
  const state=await fixture(context);
  await page.goto('/trips/fixture-map/stops/add');
  await expect(page.getByRole('button',{name:'Clean map'})).toBeVisible();
  await expect(page.locator('img.leaflet-tile-loaded[src*="World_Light_Gray_Base"]').first()).toBeVisible();
  await page.locator('.leaflet-container').first().click({position:{x:155,y:135}});
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1);
  await expect(page.locator('.leaflet-marker-icon > div > div').first()).toBeVisible();
  for(const [name,url] of [['Street','tile.openstreetmap.org'],['Dark','World_Dark_Gray_Base'],['Satellite','World_Imagery']] as const){
    await page.getByRole('button',{name:name+' map'}).click();
    await expect(page.locator('img.leaflet-tile-loaded[src*="'+url+'"]').first()).toBeVisible();
  }
  expect(state.urls.every(url=>!url.toLowerCase().includes('carto'))).toBe(true);
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-29 configured fallback when primary tiles fail',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Use isolated localhost fixture');
  const state=await fixture(context);
  state.tiles='fallback';
  await page.goto('/trips/fixture-map/stops/add');
  await expect(page.locator('img.leaflet-tile-loaded[src*="tile.openstreetmap.org"]').first()).toBeVisible();
  await expect(page.getByText('Using alternate street map tiles.')).toBeVisible();
  expect(state.urls.some(url=>url.includes('World_Light_Gray_Base'))).toBe(true);
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-29 mobile total outage preserves pin and valid manual stop entry without invented coordinates',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Use isolated localhost fixture');
  const state=await fixture(context);
  await page.setViewportSize({width:390,height:844});
  await page.goto('/trips/fixture-map/stops/add');
  await expect(page.locator('img.leaflet-tile-loaded[src*="World_Light_Gray_Base"]').first()).toBeVisible();
  await page.locator('.leaflet-container').first().click({position:{x:125,y:125}});
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1);
  await page.getByRole('textbox',{name:'Destination Name'}).fill('Fixture Manual Stop');
  await page.getByRole('textbox',{name:'City',exact:true}).fill('Fixture City');
  // Neither Dark nor fallback Street has been loaded in this fresh browser context.
  state.tiles='outage';
  await page.getByRole('button',{name:'Dark map'}).click();
  await expect(page.getByText('Map unavailable',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Retry map'})).toBeVisible();
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1);
  await expect(page.getByRole('textbox',{name:'Destination Name'})).toHaveValue('Fixture Manual Stop');
  await page.getByRole('button',{name:'Clear',exact:true}).click();
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(0);
  await page.getByRole('textbox',{name:'Formatted Address'}).fill('10 Fixture Lane');
  await page.getByRole('textbox',{name:'Notes (optional)'}).fill('Bring the fixture map.');
  await expect(page.getByText(/Without a pin, the address is saved in Notes/)).toBeVisible();
  await page.getByPlaceholder('Search city or landmark...').fill('Fixture Place');
  await page.getByRole('button',{name:'Locate',exact:true}).click();
  await expect(page.getByText(/Enter destination details manually/).first()).toBeVisible();
  await page.getByRole('button',{name:'Add Stop to Trip'}).click();
  await expect.poll(()=>state.stopPosts.length).toBe(1);
  expect(state.stopPosts[0]).toMatchObject({name:'Fixture Manual Stop',city:'Fixture City',notes:'Manual address: 10 Fixture Lane\nBring the fixture map.'});
  expect(state.stopPosts[0]).not.toHaveProperty('location');
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-TRIP-LIFE-001 populated and unknown states locked, direct fixture denial',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Use isolated localhost fixture');
  const state=await fixture(context);
  await page.goto('/trips/fixture-populated/settings');
  await expect(page.getByRole('button',{name:'Archive Trip'})).toBeEnabled();
  await expect(page.getByRole('button',{name:'Delete Locked (Active Trip)'})).toBeDisabled();
  await expect(page.getByText(reason,{exact:true})).toBeVisible();
  const direct=await page.evaluate(async()=>{const result=await fetch('/api/v1/trips/fixture-populated/permanent',{method:'DELETE'});return {status:result.status,body:await result.json()};});
  expect(direct.status).toBe(409);
  expect(direct.body.error.code).toBe('TRIP_HAS_PLAN_DATA');
  await page.goto('/trips/fixture-unknown/settings');
  await expect(page.getByRole('button',{name:'Delete Unavailable'})).toBeDisabled();
  await expect(page.getByText(/eligibility is unavailable/)).toBeVisible();
  expect(state.deletes).toEqual(['fixture-populated']);
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-TRIP-LIFE-001 non-owner cannot trigger deletion',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Use isolated localhost fixture');
  const state=await fixture(context);
  await page.goto('/trips/fixture-member/settings');
  await expect(page.getByText(/Only the trip Owner can archive/)).toBeVisible();
  await expect(page.getByRole('button',{name:'Delete Empty Draft'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Archive Trip'})).toHaveCount(0);
  expect(state.deletes).toEqual([]);
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-TRIP-LIFE-001 stale denial refreshes locked UI; confirmed eligible owner empty draft only', async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Use isolated localhost fixture');
  const state=await fixture(context);
  await page.goto('/trips/fixture-stale/settings');
  await page.getByRole('button',{name:'Delete Empty Draft'}).click();
  await page.getByRole('button',{name:'Delete Permanently',exact:true}).click();
  await expect(page.getByRole('button',{name:'Delete Locked (Active Trip)'})).toBeDisabled();
  await expect(page.getByText(reason,{exact:true}).first()).toBeVisible();
  await expect(page).toHaveURL(/fixture-stale\/settings/);
  await page.goto('/trips/fixture-eligible/settings');
  await expect(page.getByRole('button',{name:'Delete Empty Draft'})).toBeEnabled();
  await page.getByRole('button',{name:'Delete Empty Draft'}).click();
  await page.getByRole('button',{name:'Delete Permanently',exact:true}).click();
  await expect(page).toHaveURL(/\/trips$/);
  expect(state.deletes).toEqual(['fixture-stale','fixture-eligible']);
  expect(state.stopPosts).toEqual([]);
  expect(state.unexpectedWrites).toEqual([]);
});
