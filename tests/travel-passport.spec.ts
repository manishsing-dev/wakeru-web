import { test, expect } from '@playwright/test';

const local = 'http://127.0.0.1:3156';
const titles = { 'trip-explorer': 'Synthetic Coast Journal', 'trip-winter': 'Synthetic Winter Journal' };
const winter = {
  id: 'fixture-theme', slug: 'fixture-christmas', name: 'Fixture Christmas', presetKey: 'christmas',
  targetSurface: 'dashboard', wallpaperKey: null, wallpaperUrl: null, wallpaperMeta: null,
  startsAt: new Date(Date.now() - 60_000).toISOString(),
  endsAt: new Date(Date.now() + 3600_000).toISOString(),
  accentPreset: 'christmas',
  circlePattern: { enabled: true, style: 'geometric-orbit', opacity: 0.72, density: 'balanced', ornamentCircles: true },
  decorations: { treeEnabled: true, treeScale: 'md', ornamentCount: 5, snowDots: true, dashboardIntensity: 'subtle' },
  version: 1,
};

test('private Passport local fixture: original story, responsive pages, resolver fallback and cross-trip navigation', async ({ page, context, baseURL }, info) => {
  test.skip(baseURL !== local,'Use playwright.passport.config.ts, never a live backend');
  let theme: 'none' | 'winter' | 'unavailable' = 'none';
  let seasonalEnabled = true;
  let delayWinter = false;
  let releaseWinter: (() => void) | undefined;
  const winterWait = new Promise<void>(resolve => { releaseWinter = resolve; });
  await context.addCookies([{name:'wakeru_access_token',value:'qa_passport_fixture_token',url:local}]);
  await context.addInitScript(() => localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({
    hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false,
  })));
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== local) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    if (url.pathname.includes('/readiness')) return route.fulfill({json:{ready:true}});
    if (url.pathname.endsWith('/users/consent')) return route.fulfill({json:{success:true,data:{consent:{essential:true,location:false,camera:false,contacts:false,marketing:false,analytics:false,hasRecordedDecision:true,source:'settings',updatedAt:'2026-12-28T00:00:00.000Z'}}}});
    if (url.pathname.includes('/auth/me')) return route.fulfill({json:{success:true,data:{
      user:{_id:'fixture-user',id:'fixture-user',name:'Fixture Traveler',displayName:'Fixture Traveler',email:'fixture@example.test',role:'user',roles:['user'],activeMode:'customer',
        preferences:{theme:'light',defaultCurrency:'INR',language:'en',timezone:'UTC',appearance:{themePreset:'light',backgroundType:'color',backgroundColor:null,backgroundImage:null,seasonalThemesEnabled:seasonalEnabled}}},
      vendor:null,hasVendorAccount:false,regionCode:'IN',
    }}});
    if (url.pathname.includes('/config/seasonal-theme/dashboard')) {
      if (theme === 'unavailable') return route.fulfill({status:503,json:{success:false}});
      return route.fulfill({json:{success:true,data:{theme:theme==='winter' ? winter : null}}});
    }
    const match = url.pathname.match(/\/trips\/(trip-explorer|trip-winter)(\/story)?$/);
    if (match) {
      const id = match[1] as keyof typeof titles;
      if (delayWinter && id==='trip-winter') await winterWait;
      if (match[2]) return route.fulfill({json:{success:true,data:{story:{title:titles[id],duration:'4 days'}}}});
      return route.fulfill({json:{success:true,data:{trip:{
        _id:id,title:titles[id],destination:'Synthetic destination',status:id==='trip-explorer'?'completed':'planning',
        startDate:'2026-12-21',endDate:'2026-12-24',baseCurrency:'INR',members:[{userId:'fixture-user',role:'owner',isActive:true}],totalSpentBase:99,
        stops:[{_id:'stop-2',name:'Second fixture stop',order:2},{_id:'stop-1',name:'First fixture stop',order:1}],
      }}}});
    }
    return route.fulfill({json:{success:true,data:{}}});
  });
  const stage = page.getByRole('region',{name:'Private travel passport'});
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/trips/trip-explorer/story');
  await expect(stage).toHaveAttribute('data-preset','explorer');
  await expect(stage.getByText(titles['trip-explorer'],{exact:true}).first()).toBeVisible();
  await expect(stage.getByText('Private keepsake')).toBeVisible();
  await page.screenshot({path:info.outputPath('desktop-explorer.png')});
  await page.emulateMedia({reducedMotion:'no-preference'});
  // Capture computed motion at insertion, not after a slow runner has already completed the 620ms turn.
  const motionProof = page.evaluate(() => new Promise<{style:string, animation:string, direction:string|null, material:string|null, hidden:string|null}>(resolve=>{
    const observer=new MutationObserver(()=>{
      const leaf=document.querySelector('[data-testid="passport-page-turn"]');
      if(!leaf)return;const style=getComputedStyle(leaf);
      observer.disconnect();resolve({style:style.transformStyle,animation:style.animationName,direction:leaf.getAttribute('data-direction'),material:leaf.getAttribute('data-material'),hidden:leaf.getAttribute('aria-hidden')});
    });observer.observe(document.body,{subtree:true,childList:true});
  }));
  await stage.getByRole('button',{name:'Open passport'}).click();
  const leaf=stage.getByTestId('passport-page-turn');
  const motion=await motionProof;
  expect(motion).toMatchObject({style:'preserve-3d',direction:'forward',material:'cover',hidden:'true'});
  expect(motion.animation).toContain('leaf-forward');
  await expect(stage.getByRole('status')).toHaveText('Arrival · 2 / 6');
  await expect(leaf).toHaveCount(0);
  for(const name of ['Previous','Next']) {
    const ratio=await stage.getByRole('button',{name}).evaluate(el=>{
      const color=getComputedStyle(el);const luminance=(value:string)=>{const channels=value.match(/\d+(?:\.\d+)?/g)!.slice(0,3).map(Number).map(n=>n/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;};
      const a=luminance(color.color),b=luminance(color.backgroundColor);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    });expect(ratio).toBeGreaterThanOrEqual(4.5);
  }
  await stage.focus();
  await page.keyboard.press('ArrowRight');
  await expect(stage.locator('ol li')).toHaveText(['01First fixture stop','02Second fixture stop']);
  await stage.getByRole('button',{name:'Next'}).focus();
  await page.keyboard.press('ArrowRight');
  await expect(stage.getByRole('status')).toHaveText('Numbers · 4 / 6');
  await stage.getByRole('button',{name:'Go to Journey'}).click();
  await expect(stage.getByRole('status')).toHaveText('Journey · 3 / 6');
  // Navigation stays responsive; backward direction is verified by the bounded state test.
  await expect(stage.getByRole('button',{name:'Go to Journey'})).toHaveAttribute('aria-current','page');
  await page.emulateMedia({reducedMotion:'reduce'});
  await stage.getByRole('button',{name:'Go to Numbers'}).click();
  await expect(stage.getByRole('status')).toHaveText('Numbers · 4 / 6');
  await expect(stage.getByTestId('passport-page-turn')).toBeHidden();
  await page.emulateMedia({reducedMotion:'no-preference'});
  await stage.getByRole('button',{name:'Next'}).click();
  await expect(stage.getByRole('status')).toHaveText('Postcard · 5 / 6');
  await stage.getByRole('button',{name:'Next'}).click();
  await expect(stage.getByRole('status')).toHaveText('Back cover · 6 / 6');
  await stage.getByRole('button',{name:'Reopen'}).click();
  await expect(stage.getByRole('heading',{name:'Travel Passport'})).toBeVisible();
  await page.getByRole('button',{name:'Original Story'}).click();
  await expect(page.getByRole('heading',{name:titles['trip-explorer']})).toBeVisible();
  await expect(stage).toHaveCount(0);
  await page.getByRole('button',{name:'Travel Passport'}).click();
  await expect(stage).toBeVisible();

  // A deliberately delayed next trip must not show the previous trip's private story.
  theme = 'winter'; delayWinter = true;
  await page.setViewportSize({width:390,height:844});
  await page.goto('/trips/trip-winter/story',{waitUntil:'domcontentloaded'});
  await expect(page.getByText(titles['trip-explorer'],{exact:true})).toHaveCount(0);
  releaseWinter?.();
  await expect(stage).toHaveAttribute('data-preset','christmas');
  await expect(stage.getByText(titles['trip-winter'],{exact:true}).first()).toBeVisible();
  await expect(stage.getByText('Private trip preview')).toBeVisible();
  await page.screenshot({path:info.outputPath('mobile-winter.png')});
  await stage.getByRole('button',{name:'Open passport'}).click();
  await stage.getByRole('button',{name:'Next'}).click();
  await expect(stage.getByText('First fixture stop')).toBeVisible();
  expect(await stage.evaluate(el=>el.scrollWidth <= el.clientWidth+1)).toBeTruthy();
  await expect(stage.getByTestId('passport-page-turn')).toHaveCount(0);
  await page.screenshot({path:info.outputPath('mobile-winter-spread.png')});
  await stage.getByRole('button',{name:'Next'}).click();
  await expect(stage.getByRole('status')).toHaveText('Numbers · 4 / 6');
  await stage.getByRole('button',{name:'Previous'}).click();
  await expect(stage.getByText('First fixture stop')).toBeVisible();

  // Both failed resolver and explicit opt-out must fall back without losing content.
  theme='unavailable';
  const failedResolver = page.waitForResponse(response => response.url().includes('/config/seasonal-theme/dashboard') && response.status()===503);
  await page.reload();
  await failedResolver;
  await expect(stage).toHaveAttribute('data-preset','explorer');
  await expect(stage.getByText(titles['trip-winter'],{exact:true}).first()).toBeVisible();
  theme='winter';seasonalEnabled=false;
  await page.reload();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('wakeru-seasonal-themes-enabled'))).toBe('false');
  await expect(stage).toHaveAttribute('data-preset','explorer');
  await expect(stage.getByText(titles['trip-winter'],{exact:true}).first()).toBeVisible();
  await context.clearCookies();
  await page.goto('/trips/trip-winter/story');
  await expect(page).toHaveURL(/\/login/);
  await expect(stage).toHaveCount(0);
});
