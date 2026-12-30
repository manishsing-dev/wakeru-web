import {test,expect,type BrowserContext} from '@playwright/test';
const LOCAL='http://localhost:3220';
const wallpaperHash='9ef55f04aeae4fedfb720cc428659782';
const blueprint={id:'fixture-blueprint',slug:'fixture-goa',title:'Fixture Goa',coverPhotoUrl:'https://example.test/community-cover.webp',creatorUserId:'fixture-community',visibility:'PUBLIC_COMMUNITY',destinationCity:'Goa',destinationCountry:'India',summary:'Synthetic weekend trip',durationDays:3,currency:'JPY',recommendedGroupSize:2,cloneCount:1,budgetTier:'STANDARD',estimatedTotalMinor:1200000,estimatedPerPersonMinor:600000,tags:['coastal','walk'],budgetBenchmarks:[{category:'Activities',label:'Guided walk',estimatedMinor:600000,costBasis:'PER_PERSON',notes:'Full itinerary estimate'}],days:[{dayNumber:1,title:'Day 1: Day 1: Goa',stops:[{stopOrder:1,title:'Coastal walk',category:'ACTIVITY',timeWindow:'MORNING',startTimeLabel:'09:00',durationMinutes:90,location:{name:'Beach meeting point'},estimatedCostMinor:600000,costBasis:'PER_PERSON',creatorTip:'Bring drinking water'}]},{dayNumber:2,title:'',stops:[]},{dayNumber:3,title:'Beach walk',stops:[]}]};
const second={...blueprint,id:'fixture-blueprint-2',slug:'fixture-hills',title:'Fixture Hills'};
async function fixture(context:BrowserContext,theme:'light'|'dark',wallpaper:boolean){
  const writes:string[]=[];
  const user={_id:'fixture-community',id:'fixture-community',displayName:'Community Fixture',email:'fixture@example.test',role:'user',roles:['user'],activeMode:'customer',preferences:{theme,defaultCurrency:'INR',language:'en',timezone:'UTC',appearance:{themePreset:theme,backgroundType:wallpaper?'image':'color',backgroundImage:'cover_1',backgroundBlur:0,cardSurfaceStyle:'glass'}}};
  await context.addCookies([{name:'wakeru_access_token',value:'qa_community_fixture',url:LOCAL}]);
  await context.addInitScript(({theme,wallpaper})=>{
    localStorage.setItem('themeMode',theme);localStorage.setItem('themePreset',theme);
    localStorage.setItem('backgroundType',wallpaper?'image':'color');localStorage.setItem('backgroundImage','cover_1');
    localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false}));
  },{theme,wallpaper});
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    if(url.origin!==LOCAL){
      if(url.hostname==='example.test'&&path==='/community-cover.webp')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="800" height="400" fill="#acd4c5"/><circle cx="530" cy="100" r="56" fill="#ffdca7"/><path d="M0 270 L250 120 L450 280 L800 130 L800 400 L0 400Z" fill="#376975"/></svg>'});
      if(url.hostname==='i.pinimg.com'&&path.includes(wallpaperHash))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000"><rect width="1000" height="1000" fill="#376975"/><path d="M0 100 L1000 500 L0 900 Z" fill="#b8ded7"/><circle cx="730" cy="320" r="150" fill="#213747"/></svg>'});
      return route.abort();
    }
    if(!path.startsWith('/api/'))return route.continue();
    if(route.request().method()!=='GET'){writes.push(route.request().method()+' '+path);return route.fulfill({status:405,json:{success:false,message:'Local read-only community fixture'}});}
    if(path.includes('/auth/me'))return route.fulfill({json:{success:true,data:{user,vendor:null,hasVendorAccount:false,regionCode:'IN'}}});
    if(path.includes('/readiness'))return route.fulfill({json:{ready:true}});
    if(path.endsWith('/community/blueprints/mine'))return route.fulfill({json:{success:true,data:{blueprints:[blueprint]}}});
    if(path.endsWith('/community/blueprints/fixture-goa'))return route.fulfill({json:{success:true,data:{blueprint}}});
    if(path.endsWith('/community/blueprints')){
      const q=url.searchParams.get('q');
      const blueprints=q==='no match'?[]:q==='many'?[blueprint,second]:[blueprint];
      return route.fulfill({json:{success:true,data:{blueprints,pagination:{page:1,total:blueprints.length,totalPages:1}}}});
    }
    return route.fulfill({json:{success:true,data:{}}});
  });
  return writes;
}

for(const row of [
  {width:1440,theme:'dark',wallpaper:true},{width:390,theme:'light',wallpaper:true},
  {width:1440,theme:'light',wallpaper:false},{width:390,theme:'dark',wallpaper:false},
] as const){
  test('WAK-COM-BG-001 community '+row.width+' '+row.theme+' wallpaper='+row.wallpaper,async({page,context,baseURL},testInfo)=>{
    test.skip(baseURL!==LOCAL,'Use local-only fixture');
    const writes=await fixture(context,row.theme,row.wallpaper);
    await page.setViewportSize({width:row.width,height:900});
    await page.goto('/community');
    await expect(page.getByText('1 template',{exact:true})).toBeVisible();
    const wrapper=page.getByTestId('community-marketplace');
    await expect(wrapper).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
    const header=page.getByRole('heading',{name:'Explore trip templates'}).locator('xpath=ancestor::div[contains(@class,"card-solid")][1]');
    await expect(header).toBeVisible();
    const card=page.getByRole('article',{name:'Fixture Goa'});
    await expect(card).toBeVisible();
    expect((await card.boundingBox())!.width).toBeLessThanOrEqual(320.5);
    await expect.poll(()=>card.locator('img').evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    expect(await wrapper.evaluate(el=>Math.abs(el.getBoundingClientRect().width-el.parentElement!.clientWidth+parseFloat(getComputedStyle(el.parentElement!).paddingLeft)+parseFloat(getComputedStyle(el.parentElement!).paddingRight)))).toBeLessThanOrEqual(2);
    const image=page.locator('img[src*="'+wallpaperHash+'"]');
    await expect(image).toHaveCount(row.wallpaper?1:0);
    if(row.wallpaper)await expect.poll(()=>image.evaluate(node=>(node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(page.getByRole('link',{name:'Preview Fixture Goa'})).toBeVisible();
    await expect(page.getByRole('link',{name:'Use template Fixture Goa'})).toBeVisible();
    await page.getByRole('tab',{name:/My Templates/}).click();
    await expect(page.getByText('Fixture Goa',{exact:true})).toBeVisible();
    await expect(wrapper).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
    await page.getByRole('tab',{name:'Explore Templates'}).click();
    await expect(page.getByRole('link',{name:'Preview Fixture Goa'})).toBeVisible();
    if(row.wallpaper)await page.screenshot({path:testInfo.outputPath('community-wallpaper.png')});
    // Count / title acceptance uses a single synthetic desktop context; never clone a template.
    if(row.width===1440&&row.wallpaper){
      const search=page.getByPlaceholder('Search destinations or themes');
      await search.fill('no match');
      await expect(page.getByText('0 templates',{exact:true})).toBeVisible();
      await expect(page.getByText('No matching templates')).toBeVisible();
      await search.fill('many');
      await expect(page.getByText('2 templates',{exact:true})).toBeVisible();
      await search.fill('');
      await expect(page.getByText('1 template',{exact:true})).toBeVisible();
      await page.getByRole('link',{name:'Preview Fixture Goa'}).click();
      await expect(page.getByText('Day 1: Goa',{exact:true})).toBeVisible();
      await expect(page.getByText('Day 2',{exact:true})).toBeVisible();
      await expect(page.getByText('Day 3: Beach walk',{exact:true})).toBeVisible();
      await expect(page.getByText('Day 1: Day 1: Goa',{exact:true})).toHaveCount(0);
      const detail=page.getByTestId('community-template-detail');
      await expect(detail).toBeVisible();
      await expect(page.getByTestId('template-overview')).toBeVisible();
      await expect(page.getByText('Estimated total for template group')).toBeVisible();
      await expect(page.getByTestId('template-budget-summary')).toContainText('12,000');
      await expect(page.getByTestId('template-budget-summary')).toContainText('6,000');
      await expect(page.getByText('Beach meeting point')).toBeVisible();
      await expect(page.getByText(/90 min/)).toBeVisible();
      await expect(page.getByText(/Bring drinking water/)).toBeVisible();
      await expect(page.getByRole('button',{name:'Switch to Private Link'})).toBeVisible();
      await expect(page.getByRole('button',{name:'Use Template'})).toBeVisible();
      await page.screenshot({path:testInfo.outputPath('community-preview-desktop.png')});
      await page.setViewportSize({width:390,height:900});
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
      await expect(page.getByTestId('template-overview')).toBeVisible();
      await page.screenshot({path:testInfo.outputPath('community-preview-mobile.png')});
    }
    expect(writes).toEqual([]);
  });
}
