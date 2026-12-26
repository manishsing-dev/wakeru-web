import { test, expect } from '@playwright/test';
const LOCAL='http://localhost:3220';
const user={_id:'fixture-budget-user',id:'fixture-budget-user',name:'Fixture Budget',displayName:'Fixture Budget',email:'budget@example.test',role:'user',activeMode:'customer',preferences:{theme:'light',defaultCurrency:'INR',language:'en',timezone:'UTC'}};

test('budget category activity uses the current UTC period and its returned currency, not selected budget currency',async({context,page,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const month=new Date().toISOString().slice(0,7);
  const requests:string[]=[];
  const unexpectedWrites:string[]=[];
  let mode:'ready'|'empty'|'error'='ready';
  await context.addCookies([{name:'wakeru_access_token',value:'qa_fixture_budget',url:LOCAL}]);
  await context.addInitScript(()=>localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false})));
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(url.origin!==LOCAL)return route.abort();
    if(!path.startsWith('/api/'))return route.continue();
    if(req.method()!=='GET'){unexpectedWrites.push(req.method()+' '+path);return route.fulfill({status:405,json:{success:false,message:'Synthetic read-only fixture'}});}
    const ok=(data:unknown)=>route.fulfill({json:{success:true,data}});
    if(path.includes('/auth/me'))return ok({user,vendor:null,hasVendorAccount:false,regionCode:'IN'});
    if(path.includes('/readiness'))return route.fulfill({json:{status:'ready'}});
    if(path==='/api/v1/finance/budget/categories'){
      requests.push(path);
      if(mode==='error')return route.fulfill({status:503,json:{success:false,message:'Fixture category service unavailable'}});
      return ok(mode==='empty'?[]:[
        {category:'food',currency:'USD',count:2,totalSpent:45.67},
        {category:'transport',count:3,totalSpent:12.34}, // No authoritative denomination: do not display amount.
        {category:'shopping',currency:'USD',count:4,totalSpent:null}, // Not a known zero.
      ]);
    }
    if(path==='/api/v1/finance/budget'){
      requests.push(path+'?'+url.searchParams.toString());
      return ok({budget:{_id:'fixture-budget-eur',userId:user.id,month,currency:'EUR',totalBudget:1000,totalSpent:120,
        categoryBudgets:[{category:'food',amount:300,spent:100},{category:'transport',amount:100,spent:20}],isActive:true}});
    }
    if(path.includes('/finance/dashboard')){
      requests.push(path+'?'+url.searchParams.toString());
      return ok({monthlyOverview:{month,currency:'EUR',budget:1000,totalExpense:120},categoryBreakdown:[{category:'food',spent:100,budget:300},{category:'transport',spent:20,budget:100}]});
    }
    return ok({});
  });
  await page.goto('/finance/budget');
  await expect(page.getByLabel('Overall Monthly Budget (EUR)')).toHaveValue('1000');
  await expect(page.getByText('€120.00',{exact:true})).toBeVisible();
  await expect(page.getByText('€880.00',{exact:true})).toBeVisible();
  await expect(page.getByText('Spent €100.00',{exact:true})).toBeVisible();
  await expect(page.getByText(/2 tx · USD .*\$45\.67 · This UTC month/)).toBeVisible();
  await expect(page.getByText(/€45\.67|₹45\.67|45\.67 total|3 tx ·|4 tx ·/)).toHaveCount(0);
  expect(requests.some(path=>path.includes('/finance/budget?')&&path.includes('month='+month))).toBe(true);
  expect(requests.some(path=>path.includes('/finance/dashboard?')&&path.includes('month='+month))).toBe(true);
  expect(unexpectedWrites).toEqual([]);
  mode='empty';
  await page.reload();
  await expect.poll(()=>requests.filter(path=>path==='/api/v1/finance/budget/categories').length).toBeGreaterThanOrEqual(2);
  await expect(page.getByLabel('Overall Monthly Budget (EUR)')).toHaveValue('1000');
  await expect(page.getByText('€120.00',{exact:true})).toBeVisible();
  await expect(page.getByText('Spent €100.00',{exact:true})).toBeVisible();
  await expect(page.getByText(/This UTC month|45\.67 total/)).toHaveCount(0);
  expect(unexpectedWrites).toEqual([]);
  const previous=requests.filter(path=>path==='/api/v1/finance/budget/categories').length;
  mode='error';
  await page.reload();
  await expect.poll(()=>requests.filter(path=>path==='/api/v1/finance/budget/categories').length).toBeGreaterThan(previous);
  await expect(page.getByLabel('Overall Monthly Budget (EUR)')).toHaveValue('1000');
  await expect(page.getByText('€120.00',{exact:true})).toBeVisible();
  await expect(page.getByText(/This UTC month|45\.67 total/)).toHaveCount(0);
  expect(unexpectedWrites).toEqual([]);
});
