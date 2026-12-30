import { test, expect, type BrowserContext } from '@playwright/test';

async function fixture(context: BrowserContext, baseURL: string, receiver = false) {
  const origin = new URL(baseURL).origin;
  if (!['127.0.0.1','localhost'].includes(new URL(origin).hostname)) throw Error('Only local synthetic fixtures');
  const account = receiver ? 'bob' : 'payer';
  const appearance = { themePreset: receiver ? 'dark' : 'light', backgroundType: receiver ? 'image' : 'none', backgroundImage: '/__expense-fixture-wallpaper.svg', cardStyle: 'glass' };
  const user = { _id: account, id: account, firebaseUid: receiver ? 'bob' : 'payer-alias', displayName: 'Synthetic traveler', email: 'fixture@example.test', role: 'user', roles: ['user'], activeMode: 'customer', preferences: appearance };
  const expense = {
    _id: 'expense-a', tripId: { _id: 'trip-fixture', title: 'Synthetic trip' }, title: 'Train to Goa', category: 'transport', amount: 600, amountLocal: 600, amountBase: 600, currency: 'INR', localCurrency: 'INR', baseCurrency: 'INR',
    paidBy: 'payer-alias', paidByName: 'Alice Traveler', date: '2026-12-01T00:00:00.000Z', splitMethod: 'equal', isSettled: false,
    splits: [{ userId: 'payer-alias', displayName: 'Alice Traveler', amountLocal: 200, isPaid: false }, { userId: 'bob', displayName: 'Bob Traveler', amountLocal: 200, isPaid: false }, { userId: 'cara', displayName: 'Cara Traveler', amountLocal: 200, isPaid: false }],
    comments: [], stopTitle: 'Synthetic station', tags: ['rail']
  };
  const writes: string[] = [];
  await context.addCookies([{ name: 'wakeru_access_token', value: 'fixture_auth', url: origin }]);
  await context.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/__expense-fixture-wallpaper.svg') return route.fulfill({ contentType:'image/svg+xml', body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500"><path fill="#123044" d="M0 0h500v500H0z"/><circle cx="100" cy="100" r="80" fill="#657E81"/></svg>' });
    if (!url.pathname.startsWith('/api/')) return route.continue();
    if (req.method() !== 'GET') { writes.push(req.method() + ' ' + url.pathname); return route.fulfill({ status: 405, json: { success:false } }); }
    const ok = (data: unknown) => route.fulfill({ json: { success: true, data }});
    if (url.pathname.includes('/readiness')) return route.fulfill({json:{ready:true,success:true,status:'ready'}});
    if (url.pathname.endsWith('/auth/me')) return ok({user,vendor:null,hasVendorAccount:false,regionCode:'IN'});
    if (url.pathname.includes('/users/consent')) return ok({consent:{essential:true,location:false,camera:false,contacts:false,marketing:false,analytics:false,hasRecordedDecision:true,source:'settings',updatedAt:'2026-12-30T00:00:00Z'}});
    if (url.pathname.includes('/users/preferences')) return ok({preferences:appearance});
    if (url.pathname.endsWith('/expenses/expense-a')) return ok({expense});
    if (url.pathname.includes('/expenses/expense-a/')) return ok({isLockedBySettlement:false,requests:[],adjustments:[]});
    return ok({});
  });
  return writes;
}

test('expense workspace displays one payer action per target across mobile and desktop', async ({page,context,baseURL}) => {
  const writes = await fixture(context, baseURL!);
  await page.setViewportSize({width:390,height:844});
  await page.goto('/expenses/expense-a');
  await expect(page.getByRole('heading',{name:'Expense Details',exact:true})).toBeVisible({timeout:60_000});
  for (const width of [390,1280,1920]) {
    await page.setViewportSize({width,height:900});
    const workspace = page.locator('[data-expense-details-workspace]');
    await expect(workspace).toBeVisible();
    await expect(page.getByRole('button',{name:'Mark Bob Traveler as paid',exact:true})).toHaveCount(1);
    await expect(page.getByRole('button',{name:'Mark Cara Traveler as paid',exact:true})).toHaveCount(1);
    await expect(page.getByRole('button',{name:'Mark Alice Traveler as paid',exact:true})).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Settle share',exact:true})).toHaveCount(0);
    for(const name of ['Edit','Archive','Delete']) {
      const control=page.getByRole('button',{name,exact:true});
      await expect(control).toBeVisible();await control.focus();await expect(control).toBeFocused();
    }
    const geometry=await page.evaluate(()=>{
      const root=document.querySelector<HTMLElement>('[data-expense-details-workspace]')!;
      const main=root.closest('main');
      const summary=document.querySelector('[data-expense-summary]')!.getBoundingClientRect();
      const facts=document.querySelector('[data-expense-facts]')!.getBoundingClientRect();
      return {overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth,root:root.clientWidth,main:main?.clientWidth,summaryX:summary.x,factsX:facts.x,summaryY:summary.y,factsY:facts.y,maxWidth:getComputedStyle(root).maxWidth};
    });
    expect(geometry.overflow).toBe(false);expect(geometry.maxWidth).toBe('none');
    if(width>=1280){expect(geometry.factsX).toBeGreaterThan(geometry.summaryX);expect(Math.abs(geometry.factsY-geometry.summaryY)).toBeLessThan(3);}
    else{expect(geometry.factsY).toBeGreaterThan(geometry.summaryY);}
    await expect(page.locator('[data-expense-summary] .card-solid')).toBeVisible();
    await expect(page.locator('[data-expense-summary] img')).toHaveCount(0);
    await page.screenshot({path:`test-results/expense-details-${width}.png`,fullPage:true});
  }
  expect(writes).toEqual([]);
});
test('receiver sees a single own-share action with solid amount surface',async ({page,context,baseURL})=>{
  const writes=await fixture(context,baseURL!,true);
  await page.setViewportSize({width:390,height:844});
  await page.goto('/expenses/expense-a');
  await expect(page.getByRole('heading',{name:'Expense Details',exact:true})).toBeVisible({timeout:60_000});
  await expect(page.getByRole('button',{name:'Settle share',exact:true})).toHaveCount(1);
  await expect(page.getByRole('button',{name:/^Mark .* as paid$/})).toHaveCount(0);
  await expect(page.locator('[data-expense-summary] .card-solid')).toBeVisible();
  await page.screenshot({path:'test-results/expense-details-receiver.png',fullPage:true});
  expect(writes).toEqual([]);
});
