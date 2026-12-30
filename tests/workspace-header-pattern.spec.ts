import { test, expect, type BrowserContext, type Page } from '@playwright/test';

const blueprint = {id:'fixture-blueprint',slug:'fixture-goa',title:'Fixture Goa',coverPhotoUrl:'https://example.test/community-cover.webp',creatorUserId:'fixture-header',visibility:'PUBLIC_COMMUNITY',destinationCity:'Goa',destinationCountry:'India',summary:'Synthetic weekend trip',durationDays:3,currency:'INR',recommendedGroupSize:2,cloneCount:1,budgetTier:'STANDARD',estimatedTotalMinor:1200000,estimatedPerPersonMinor:600000,tags:['coastal','walk'],budgetBenchmarks:[],days:[]};

async function fixture(context:BrowserContext, origin:string, theme:'light'|'dark') {
  const appearance = {themePreset:theme,fontPreset:'system',backgroundType:'image',backgroundImage:'cover_94',backgroundBlur:0,cardStyle:'glass',cardSurfaceStyle:'glass',backgroundPattern:{enabled:false,style:'geometric-orbit'},seasonalThemesEnabled:false};
  const preferences = {theme,defaultCurrency:'INR',language:'en',timezone:'UTC',appearance};
  const user = {_id:'fixture-header',id:'fixture-header',name:'Header Fixture',displayName:'Header Fixture',email:'fixture@example.test',roles:['user'],role:'user',activeMode:'customer',preferences};
  const consent = {essential:true,hasRecordedDecision:true,source:'banner',location:false,camera:false,contacts:false,marketing:false,analytics:false,updatedAt:new Date().toISOString()};
  const writes:Array<Record<string,unknown>>=[];
  const nonPreferenceWrites:string[]=[];
  await context.addCookies([{name:'wakeru_access_token',value:'qa_fixture_header',url:origin}]);
  await context.addInitScript(value=>localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify(value)),consent);
  await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url()),path=url.pathname;
    if(url.origin!==origin){
      if(request.resourceType()==='image')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#607e80"/><path d="M0 0 L800 300 L0 600 Z" fill="#cde0da"/></svg>'});
      return route.abort();
    }
    if(!path.startsWith('/api/'))return route.continue();
    const ok=(data:unknown)=>route.fulfill({json:{success:true,data}});
    if(path.endsWith('/users/preferences')&&request.method()==='PUT'){
      const body=request.postDataJSON();
      writes.push(body);
      Object.assign(appearance,body.appearance??{});
      return ok({user});
    }
    if(request.method()!=='GET'){nonPreferenceWrites.push(request.method()+' '+path);return route.fulfill({status:405,json:{success:false}});}
    if(path.includes('/auth/me'))return ok({user,vendor:null,hasVendorAccount:false,regionCode:'IN'});
    if(path.includes('/readiness'))return route.fulfill({json:{status:'ready',ready:true}});
    if(path.includes('/seasonal-theme'))return ok({theme:null});
    if(path.endsWith('/users/consent'))return ok({consent});
    if(path.endsWith('/users/preferences'))return ok({preferences});
    if(path.endsWith('/users/profile'))return ok({user});
    if(path.endsWith('/friends'))return ok({friends:[],count:0});
    if(path.endsWith('/friends/requests'))return ok({requests:[],count:0});
    if(path.endsWith('/friends/trip-invites'))return ok({invites:[],count:0});
    if(path.endsWith('/friends/suggestions'))return ok({suggestions:[]});
    if(path.endsWith('/invitations/pending')||path.endsWith('/invitations/sent'))return ok({invitations:[],count:0});
    if(path.endsWith('/trips/join-requests/all'))return ok({requests:[],count:0});
    if(path.endsWith('/community/blueprints/mine'))return ok({blueprints:[blueprint]});
    if(path.endsWith('/community/blueprints/fixture-goa'))return ok({blueprint});
    if(path.endsWith('/community/blueprints'))return ok({blueprints:[blueprint],pagination:{page:1,total:1,totalPages:1}});
    if(path.endsWith('/trips'))return ok({trips:[],pagination:{page:1,total:0,totalPages:1}});
    if(path.endsWith('/receipts'))return ok({receipts:[],pagination:{page:1,total:0,totalPages:1}});
    if(path.endsWith('/discover/businesses/compare'))return ok({businesses:[]});
    return ok({});
  });
  return {appearance,writes,nonPreferenceWrites};
}

const pages = [
  ['/friends','Friends & Companions','Add Friend'],
  ['/invitations','Invitations & Requests','Send Invite'],
  ['/requests','Invitations & Requests','Back'],
  ['/community','Explore trip templates','Create from Scratch'],
  ['/community/fixture-goa','Fixture Goa',null],
  ['/appearance','Appearance Studio','Reset Defaults'],
  ['/receipts','Receipts Library','Scan Receipt'],
  ['/saved','Saved Venues & Bookmarks',null],
  ['/trips/all','All Expeditions','Create Trip'],
  ['/quick-actions',/What's next,/,'Back'],
] as const;

async function verifyHeader(page:Page, path:string, title:string|RegExp, action:string|null, width:number, enabled:boolean, style:string) {
  await expect(page.locator('html')).toHaveAttribute('data-bg-pattern',enabled?'on':'off',{timeout:30000});
  const header=page.locator('[data-workspace-pattern-header]').filter({has:page.getByRole('heading',{name:title,exact:typeof title==='string'})});
  await expect(header).toBeVisible({timeout:30000});
  const pattern=header.locator('.workspace-header-pattern');
  await expect(pattern).toHaveCount(enabled?1:0);
  if(enabled){
    await expect(pattern).toHaveAttribute('data-pattern-style',style);
    await expect(pattern).toHaveAttribute('data-pattern-variant','header');
    await expect(pattern).toHaveAttribute('aria-hidden','true');
    await expect(pattern.locator('svg')).toHaveCount(1);
    const bounds=await pattern.evaluate(el=>{
      const r=el.getBoundingClientRect(),h=el.parentElement!.getBoundingClientRect(),s=getComputedStyle(el);
      return {width:r.width,height:r.height,outside:r.left<h.left-1||r.right>h.right+1||r.top<h.top-1||r.bottom>h.bottom+1,pointer:s.pointerEvents,filter:s.filter,backdropFilter:s.backdropFilter,animated:[el,...el.querySelectorAll('*')].some(node=>getComputedStyle(node).animationName!=='none')};
    });
    expect(bounds.width).toBeGreaterThan(0);
    expect(bounds.width).toBeLessThanOrEqual(width===390?225:417);
    expect(bounds.height).toBeGreaterThan(0);
    expect(bounds.outside).toBe(false);
    expect(bounds.pointer).toBe('none');
    expect(bounds.filter).toBe('none');
    expect(bounds.backdropFilter).toBe('none');
    expect(bounds.animated).toBe(false);
  }
  await expect(header).toHaveClass(/card-solid/);
  if(action){
    const button=header.getByRole('button',{name:action,exact:true});
    await expect(button).toBeVisible();
    await button.scrollIntoViewIfNeeded();
    expect(await button.evaluate(el=>{const r=el.getBoundingClientRect();const top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return top===el||el.contains(top);}),path).toBe(true);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path).toBe(true);
  console.log('Pattern',width,path,enabled?style:'off');
}

for(const {width,theme,style,styleLabel} of [
  {width:1920,theme:'light',style:'route-arcs',styleLabel:'Route Arcs'},
  {width:390,theme:'dark',style:'architectural-grid',styleLabel:'Architectural Grid'},
] as const){
  test(`workspace headers respect decorative pattern preference at ${width}px`,async({page,context,baseURL},testInfo)=>{
    test.skip(!baseURL||!['localhost','127.0.0.1'].includes(new URL(baseURL).hostname),'Isolated loopback only');
    const state=await fixture(context,new URL(baseURL!).origin,theme);
    await page.setViewportSize({width,height:960});
    await page.emulateMedia({reducedMotion:'reduce',colorScheme:theme});
    await page.goto('/appearance',{waitUntil:'domcontentloaded',timeout:90000});
    await verifyHeader(page,'/appearance','Appearance Studio','Reset Defaults',width,false,'geometric-orbit');
    await page.getByRole('tab',{name:'Backdrop & Wallpaper'}).click();
    const toggle=page.getByRole('switch',{name:'Decorative Background Patterns'});
    await toggle.click();
    await expect.poll(()=>state.appearance.backgroundPattern.enabled).toBe(true);
    await verifyHeader(page,'/appearance','Appearance Studio','Reset Defaults',width,true,'geometric-orbit');
    await page.getByRole('group',{name:'Background pattern style'}).getByRole('button',{name:styleLabel,exact:true}).click();
    await expect.poll(()=>state.appearance.backgroundPattern.style).toBe(style);
    await verifyHeader(page,'/appearance','Appearance Studio','Reset Defaults',width,true,style);
    for(const [path,title,action] of pages){
      await page.goto(path,{waitUntil:'domcontentloaded',timeout:90000});
      await verifyHeader(page,path,title,action,width,true,style);
      if(path==='/friends'||path==='/community'||path==='/appearance')await page.screenshot({path:testInfo.outputPath(path.slice(1)+'-pattern-on.png')});
    }
    await page.goto('/appearance',{waitUntil:'domcontentloaded',timeout:90000});
    await page.getByRole('tab',{name:'Backdrop & Wallpaper'}).click();
    await page.getByRole('switch',{name:'Decorative Background Patterns'}).click();
    await expect.poll(()=>state.appearance.backgroundPattern.enabled).toBe(false);
    for(const [path,title,action] of pages){
      await page.goto(path,{waitUntil:'domcontentloaded',timeout:90000});
      await verifyHeader(page,path,title,action,width,false,style);
      if(path==='/friends'||path==='/community'||path==='/appearance')await page.screenshot({path:testInfo.outputPath(path.slice(1)+'-pattern-off.png')});
    }
    expect(state.writes).toHaveLength(3);
    expect(state.nonPreferenceWrites).toEqual([]);
  });
}
