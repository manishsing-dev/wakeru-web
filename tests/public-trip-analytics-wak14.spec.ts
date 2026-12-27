import { test, expect, type BrowserContext } from '@playwright/test';

const LOCAL='http://localhost:3220',TRIP='fixture-public-analytics',PATH='/trips/'+TRIP+'/analytics';
const scope='active_public_expense_rows';
const user=(account:'A'|'B')=>({_id:'fixture-analytics-'+account,id:'fixture-analytics-'+account,name:'Fixture '+account,displayName:'Fixture '+account,email:'fixture-'+account+'@example.test',role:'user',activeMode:'customer',preferences:{theme:'light',defaultCurrency:'INR',language:'en',timezone:'UTC'}});
function mixed(){
  const bucket={totalLocal:null,localCurrency:null,localByCurrency:{JPY:200,KWD:3},totalBase:300,totalAmount:300,total:300,count:2};
  return {baseCurrency:'INR',baseCurrencyExponent:2,scope,overall:{totalExpenses:2,totalSpent:300,avgExpense:150,maxExpense:200,minExpense:100},
    byCategory:[{...bucket,_id:'food',category:'food',avgAmount:150}],dailyTrend:[{...bucket,_id:'2026-12-01',date:'2026-12-01'}],
    byMember:[{_id:'fixture-payer',paidByName:'Fixture contributor',count:2,totalPaid:300,avgExpense:150}],
    topDay:{_id:'2026-12-01',total:300},vsBudget:{budget:1000,spent:300,remaining:700,percentUsed:30}};
}
function empty(){
  return {baseCurrency:'KWD',baseCurrencyExponent:3,scope,overall:{totalExpenses:0,totalSpent:0,avgExpense:0,maxExpense:0,minExpense:0},
    byCategory:[],dailyTrend:[],byMember:[],topDay:null,vsBudget:{budget:1,spent:0,remaining:1,percentUsed:0}};
}
function small(baseCurrency:string,baseCurrencyExponent:number,amount:number){
  const b={totalLocal:amount,localCurrency:baseCurrency,localByCurrency:{[baseCurrency]:amount},totalBase:amount,totalAmount:amount,total:amount,count:1};
  return {baseCurrency,baseCurrencyExponent,scope,overall:{totalExpenses:1,totalSpent:amount,avgExpense:amount,maxExpense:amount,minExpense:amount},
    byCategory:[{...b,_id:'food',category:'food',avgAmount:amount}],dailyTrend:[{...b,_id:'2026-12-01',date:'2026-12-01'}],
    byMember:[{_id:'fixture-payer',paidByName:'Fixture contributor',count:1,totalPaid:amount,avgExpense:amount}],topDay:{_id:'2026-12-01',total:amount},vsBudget:null};
}
async function fixture(context:BrowserContext){
  const releaseCallbacks:(()=>void)[]=[];
  const state={mode:'mixed' as 'mixed'|'old'|'invalid'|'conflict'|'empty'|'kwd'|'jpy'|'forbidden',
    account:'A' as 'A'|'B',holdA:false,blocked:0,deepReads:0,requests:[] as {account:string;mode:string}[],unexpectedWrites:[] as string[],
    release:()=>{state.holdA=false;releaseCallbacks.splice(0).forEach(fn=>fn());}};
  await context.addCookies([{name:'wakeru_access_token',value:'qa_public_analytics_A',url:LOCAL}]);
  await context.addInitScript(()=>localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false})));
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(url.origin!==LOCAL)return route.abort();
    if(!path.startsWith('/api/'))return route.continue();
    if(req.method()!=='GET'){state.unexpectedWrites.push(req.method()+' '+path);return route.fulfill({status:405,json:{success:false,message:'Fixture only'}});}
    const ok=(data:unknown)=>route.fulfill({json:{success:true,data}});
    if(path.includes('/auth/me'))return ok({user:user(state.account),vendor:null,hasVendorAccount:false,regionCode:'IN'});
    if(path.includes('/readiness'))return route.fulfill({json:{status:'ready'}});
    if(path==='/api/v1/analytics/trip/'+TRIP){
      state.deepReads++; // unverified old deep API must never be used
      return ok({summary:{totalSpent:999999,averagePerDay:999999},categories:[{category:'leaked-old-field',total:999999}],settlement:{settlementRate:100}});
    }
    if(path==='/api/v1/trips/'+TRIP){
      if(state.mode==='forbidden')return route.fulfill({status:403,json:{success:false,message:'Not authorized in fixture'}});
      const currency=state.mode==='kwd'||state.mode==='empty'?'KWD':state.mode==='jpy'?'JPY':'INR';
      return ok({trip:{_id:TRIP,id:TRIP,title:'Fixture Account '+state.account+' Journey',baseCurrency:currency,
        totalSpentBase:999999,startDate:'2026-12-01',endDate:'2026-12-02',members:[],stops:[]}});
    }
    if(path==='/api/v1/expenses/trip/'+TRIP+'/analytics'){
      const account=state.account,mode=state.mode;
      state.requests.push({account,mode});
      if(account==='A'&&state.holdA){state.blocked++;await new Promise<void>(resolve=>releaseCallbacks.push(resolve));}
      // A held old response can be aborted by the browser when account changes.
      if(mode==='forbidden')return route.fulfill({status:403,json:{success:false,message:'Not authorized in fixture'}}).catch(()=>{});
      if(mode==='conflict')return route.fulfill({status:409,json:{success:false,error:{code:'ANALYTICS_CURRENCY_MISMATCH',message:'Synthetic mixed base'}}}).catch(()=>{});
      if(mode==='old')return ok({overall:{totalSpent:999999,expenseCount:1},byCategory:[],dailyTrend:[]}).catch(()=>{});
      if(mode==='invalid'){
        const p=mixed();
        return ok({...p,byCategory:[{...p.byCategory[0],totalLocal:203,localCurrency:'INR'}]}).catch(()=>{});
      }
      return ok(mode==='empty'?empty():mode==='kwd'?small('KWD',3,0.003):mode==='jpy'?small('JPY',0,1):mixed()).catch(()=>{});
    }
    return ok({});
  });
  return state;
}

test('WAK14 standalone shared analytics verifies explicit scope, grouped sources and base exponents; old/malformed/refetch/account switch never show fake data',async({context,page,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const state=await fixture(context);
  try{
    await page.goto(PATH);
    const region=page.getByRole('region',{name:'Verified shared expense analytics'});
    await expect(region.getByText('₹300.00',{exact:true}).first()).toBeVisible();
    await expect(region.getByText('2 public expense rows',{exact:true})).toBeVisible();
    await expect(region.getByText(/Base currency: INR/)).toBeVisible();
    await expect(region.getByRole('list',{name:'Original currencies by category'})).toContainText('JPY 200 · KWD 3');
    await expect(region.getByRole('figure',{name:'Shared category spend (INR)'}).getByRole('img',{name:'food: ₹300.00'})).toBeVisible();
    await expect(region.getByRole('figure',{name:'Shared daily spend (INR)'}).getByRole('img',{name:'2026-12-01: ₹300.00'})).toBeVisible();
    await expect(region.getByText('Fixture contributor',{exact:false})).toHaveCount(0);
    await expect(page.getByText('Fixture Account A Journey',{exact:true})).toBeVisible();
    expect(state.deepReads).toBe(0);

    // Delay the old schema, proving stale values aren't rendered during refresh.
    state.mode='old';state.holdA=true;
    await page.getByRole('button',{name:'Refresh',exact:true}).click();
    await expect.poll(()=>state.blocked).toBeGreaterThan(0);
    await expect(page.getByText('Loading current shared expense analytics…',{exact:true})).toBeVisible();
    await expect(region).toHaveCount(0);
    state.release();
    await expect(page.getByText('Public trip analytics unavailable',{exact:true})).toBeVisible();
    await expect(region).toHaveCount(0);
    for(const mode of ['invalid','conflict'] as const){
      state.mode=mode;
      const count=state.requests.length;
      await page.getByRole('button',{name:'Refresh',exact:true}).click();
      await expect.poll(()=>state.requests.length).toBeGreaterThan(count);
      await expect(page.getByText('Public trip analytics unavailable',{exact:true})).toBeVisible();
      await expect(region).toHaveCount(0);
    }

    state.mode='empty';
    await page.getByRole('button',{name:'Refresh',exact:true}).click();
    await expect(region.getByText('No shared expense rows in this report',{exact:true})).toBeVisible();
    await expect(region.getByText('0 public expense rows',{exact:true})).toBeVisible();
    await expect(region.getByText(/KWD\s*0\.000/).first()).toBeVisible();
    await expect(region.getByText(/Base currency: KWD/)).toBeVisible();
    state.mode='kwd';
    await page.getByRole('button',{name:'Refresh',exact:true}).click();
    await expect(region.getByRole('figure',{name:'Shared daily spend (KWD)'}).getByRole('img',{name:/2026-12-01: KWD\s*0\.003/})).toBeVisible();
    await expect(region.getByRole('list',{name:'Original currencies by category'})).toContainText('KWD 0.003');
    state.mode='jpy';
    await page.getByRole('button',{name:'Refresh',exact:true}).click();
    await expect(region.getByRole('figure',{name:'Shared daily spend (JPY)'}).getByRole('img',{name:/2026-12-01: ¥1$/})).toBeVisible();
    await expect(region.getByRole('list',{name:'Original currencies by category'})).toContainText('JPY 1');

    // Account B replaces the synthetic session while A has a pending request.
    state.mode='mixed';state.holdA=true;
    const blocked=state.blocked;
    await page.getByRole('button',{name:'Refresh',exact:true}).click();
    await expect.poll(()=>state.blocked).toBeGreaterThan(blocked);
    state.account='B';state.mode='forbidden';
    await context.addCookies([{name:'wakeru_access_token',value:'qa_public_analytics_B',url:LOCAL}]);
    await page.reload();
    await expect(page.getByText('Public trip analytics unavailable',{exact:true})).toBeVisible();
    state.release();
    await expect(region).toHaveCount(0);
    await expect(page.getByText('Fixture Account A Journey',{exact:true})).toHaveCount(0);
    expect(state.requests.some(r=>r.account==='B'&&r.mode==='forbidden')).toBe(true);

    state.mode='empty';
    await page.getByRole('button',{name:'Refresh',exact:true}).click();
    await expect(region.getByText('No shared expense rows in this report',{exact:true})).toBeVisible();
    await expect(page.getByText('Fixture Account B Journey',{exact:true})).toBeVisible();
    await expect(region.getByText('0 public expense rows',{exact:true})).toBeVisible();
    expect(state.deepReads).toBe(0);
    expect(state.unexpectedWrites).toEqual([]);
  }finally{state.release();}
});
