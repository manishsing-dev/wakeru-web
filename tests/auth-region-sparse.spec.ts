import { test, expect } from '@playwright/test';

test.describe('authoritative authenticated region with sparse preferences', () => {
  for (const region of ['US', 'EU', 'SEA'] as const) {
    test(`${region} sparse profile syncs region store, API header and local persistence before preferences resolve`, async ({ page, context, baseURL }) => {
      const origin = new URL(baseURL ?? 'http://localhost:3000').origin;
      await context.addCookies([
        {name:'wakeru_access_token',value:'synthetic-region-token',url:origin},
        {name:'wakeru_region_code',value:'IN',url:origin},
      ]);
      await page.addInitScript(() => {
        localStorage.setItem('wakeru_active_region_code_v1','IN');
        localStorage.setItem('wakeru_active_language_v1','en');
      });
      // Never allow this synthetic fixture to contact a live service.
      await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      let releasePreferences!: () => void;
      const pendingPreferences = new Promise<void>(resolve => releasePreferences=resolve);
      let preferenceHeader: string | null | undefined;
      const preferenceWrites: unknown[] = [];
      const user={_id:'synthetic-region-user',id:'synthetic-region-user',email:'region@example.test',
        displayName:'Region Fixture',role:'user',activeMode:'customer',isActive:true};
      await page.route('**/api/v1/**', async route => {
        const req=route.request();
        if (new URL(req.url()).origin!==origin) return route.abort();
        const pathname=new URL(req.url()).pathname;
        const send=(data: unknown, status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify({success:status<400,data})});
        if(pathname.endsWith('/auth/me')) return send({user,hasVendorAccount:false,regionCode:region});
        if(pathname.endsWith('/users/preferences')) {
          if(req.method()==='GET') {
            preferenceHeader=await req.headerValue('x-region-code');
            await pendingPreferences;
            // Preference region is not the authority returned by auth/me.
            return send({preferences:{regionCode:'IN',defaultCurrency:'CAD',language:'en',timezone:'Asia/Kolkata'}});
          }
          if(req.method()==='PUT') {
            preferenceWrites.push(req.postDataJSON());
            return send({user});
          }
        }
        if(pathname.endsWith('/users/profile')) return send({user});
        if(pathname.includes('/notifications')) return send([]);
        return send({});
      });
      try {
        await page.goto('/profile',{waitUntil:'domcontentloaded'});
        await page.getByRole('button',{name:/Region, Language & Currency/}).click();
        const selector=page.getByLabel('Marketplace Region');
        await expect(selector).toHaveValue(region,{timeout:5000});
        await expect.poll(()=>preferenceHeader).toBe(region);
        await expect.poll(async()=> (await context.cookies()).find(cookie=>cookie.name==='wakeru_region_code')?.value).toBe(region);
        expect(await page.evaluate(()=>localStorage.getItem('wakeru_active_region_code_v1'))).toBe(region);
        const response=page.waitForResponse(resp=>resp.url().includes('/users/preferences')&&resp.request().method()==='GET');
        // US also exercises an explicit regional choice during the original
        // deferred hydration; it should retain its new currency/region.
        if(region==='US') {
          await selector.selectOption('EU');
          await expect(selector).toHaveValue('EU');
          await expect.poll(()=>preferenceWrites).toEqual([{defaultCurrency:'EUR',currency:'EUR'}]);
        }
        releasePreferences();
        await (await response).finished();
        await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
        const expectedRegion=region==='US'?'EU':region;
        if(region==='US') {
          await expect(page.getByText(/EU · EUR/)).toBeVisible();
        } else {
          await expect(page.getByText(new RegExp(`${region} · CAD`))).toBeVisible();
          expect(preferenceWrites).toEqual([]);
        }
        await expect(selector).toHaveValue(expectedRegion);
        await expect.poll(async()=> (await context.cookies()).find(cookie=>cookie.name==='wakeru_region_code')?.value).toBe(expectedRegion);
      } finally { releasePreferences(); }
    });
  }
});
