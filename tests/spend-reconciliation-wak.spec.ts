import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const LOCAL='http://localhost:3220';
test('WAK-FIN-RECON-001 authoritative approved correction stays distinct across ledger, report, summary and failed refresh',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Use the local-only playwright.meeting-local.config.ts');
  const tripId='fixture-reconciliation';
  const people=['Fixture Payer','Fixture A','Fixture B','Fixture C'].map((displayName,index)=>({
    userId:'fixture-user-'+index,displayName,role:index===0?'owner':'member',isActive:true,totalPaidBase:index===0?1000:0,totalOwesBase:250,
  }));
  const stops=[{_id:'fixture-stop',name:'Fixture Stop',currency:'IDR',totalSpentBase:1000,totalSpentLocal:200000,expenseCount:4,order:0}];
  const trip={_id:tripId,title:'Fixture Correction Journey',baseCurrency:'INR',status:'completed',totalSpentBase:1000,startDate:'2026-12-18',endDate:'2026-12-19',members:people,stops};
  const expenses=[
    {_id:'original',tripId,title:'Original fixture expense',category:'food',stopId:'fixture-stop',amount:1000,amountLocal:1000,amountBase:1000,localCurrency:'INR',baseCurrency:'INR',currency:'INR',paidBy:people[0].userId,isSettled:true,date:'2026-12-18'},
    ...people.slice(1).map((person,index)=>({_id:'adjustment-'+index,tripId,title:'Adjustment ledger record '+index,category:'food',stopId:'fixture-stop',amount:25,amountLocal:25,amountBase:25,localCurrency:'INR',baseCurrency:'INR',currency:'INR',paidBy:person.userId,isSettled:false,date:'2026-12-19'})),
  ];
  const reconciliationTotal={grossMinor:'100000',approvedAdjustmentMinor:'-10000',netMinor:'90000',originalExpenseCount:1};
  const reconciliation={
    basis:'shared_nonarchived',currency:'INR',baseExponent:2,status:'verified',...reconciliationTotal,
    approvedCorrectionCount:1,adjustmentRecordCount:3,categories:[{category:'food',...reconciliationTotal}],stops:[{stopId:'fixture-stop',...reconciliationTotal}],
    legacyComparison:'matches_gross',warningCodes:['LEGACY_TOTAL_IS_GROSS'],
  };
  const settlement={_id:'fixture-settlement',tripId,baseCurrency:'INR',transactions:people.slice(1).map((person,index)=>({
    id:'fixture-payment-'+index,fromUserId:people[0].userId,fromUserName:people[0].displayName,toUserId:person.userId,toUserName:person.displayName,
    amount:25,amountBase:25,currency:'INR',status:'pending',
  }))};
  let mode:'verified'|'unreconciled'|'failed'|'forbidden'='verified';
  let initialWait=true;
  let release:()=>void=()=>{};
  const held=new Promise<void>(resolve=>{release=resolve;});
  let projectionReads=0;
  await context.addCookies([{name:'wakeru_access_token',value:'qa_reconciliation_fixture',url:LOCAL}]);
  await context.addInitScript(()=>localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({
    hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false,
  })));
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==LOCAL)return route.abort();
    if(!url.pathname.startsWith('/api/'))return route.continue();
    if(route.request().method()!=='GET')return route.fulfill({status:405,json:{success:false,message:'Read-only reconciliation fixture'}});
    if(url.pathname.includes('/auth/me'))return route.fulfill({json:{success:true,data:{
      user:{_id:people[0].userId,id:people[0].userId,name:people[0].displayName,displayName:people[0].displayName,email:'fixture@example.test',role:'user',roles:['user'],activeMode:'customer',
        preferences:{theme:'light',defaultCurrency:'INR',language:'en',timezone:'UTC'}},vendor:null,hasVendorAccount:false,regionCode:'IN',
    }}});
    if(url.pathname.includes('/readiness'))return route.fulfill({json:{ready:true}});
    const base='/api/v1/trips/'+tripId;
    if(url.pathname===base+'/spend-reconciliation'){
      projectionReads++;
      if(initialWait)await held;
      if(mode==='failed'||mode==='forbidden')return route.fulfill({status:mode==='failed'?503:403,json:{success:false,error:{code:'FIXTURE_UNAVAILABLE',message:'Fixture unavailable'}}});
      const unknown={...reconciliationTotal,approvedAdjustmentMinor:null,netMinor:null};
      const data=mode==='verified'?reconciliation:{...reconciliation,...unknown,status:'unreconciled',approvedCorrectionCount:null,adjustmentRecordCount:null,
        categories:[{category:'food',...unknown}],stops:[{stopId:'fixture-stop',...unknown}],legacyComparison:'differs',warningCodes:['UNEXPLAINED_LEGACY_TOTAL']};
      return route.fulfill({json:{success:true,data:{reconciliation:data}}});
    }
    if(url.pathname===base+'/summary')return route.fulfill({json:{success:true,data:{summary:{...trip,stopCount:1,memberCount:4}}}});
    if(url.pathname===base)return route.fulfill({json:{success:true,data:{trip}}});
    if(url.pathname.includes('/settlements/trip/'+tripId))return route.fulfill({json:{success:true,data:{settlement,summary:{pendingCount:3}}}});
    if(url.pathname.includes('/expenses/trip/'+tripId)&&url.pathname.includes('/analytics'))return route.fulfill({json:{success:true,data:{overall:{totalSpent:1000,expenseCount:4},byCategory:[],dailyTrend:[]}}});
    if(url.pathname.includes('/expenses/trip/'+tripId))return route.fulfill({json:{success:true,data:{items:expenses,expenses,pagination:{page:1,limit:30,totalPages:1,total:4}}}});
    return route.fulfill({json:{success:true,data:{}}});
  });
  const panel=page.getByRole('region',{name:'Shared spend reconciliation'});
  const verifyPanel=async()=>{
    await expect(panel.getByText('Gross recorded spend')).toBeVisible();
    await expect(panel.getByText('₹1,000.00',{exact:true})).toBeVisible();
    await expect(panel.getByText('-₹100.00',{exact:true})).toBeVisible();
    await expect(panel.getByText('₹900.00',{exact:true})).toBeVisible();
    await expect(panel.getByText(/matches gross, not adjusted net/)).toBeVisible();
    await expect(panel.getByText('Adjustment ledger records',{exact:true})).toBeVisible();
  };
  await page.goto('/trips/'+tripId);
  await page.getByRole('tab',{name:'Expenses'}).click();
  await expect(panel.getByText('Loading verified reconciliation…')).toBeVisible();
  await expect(panel.getByText('₹900.00',{exact:true})).toHaveCount(0);
  initialWait=false;release();
  await verifyPanel();
  await panel.getByText('Verified category and stop breakdown').click();
  await expect(panel.getByText(/Fixture Stop/)).toBeVisible();

  await page.getByRole('button',{name:'Full Ledger View'}).click();
  await verifyPanel();
  await expect(page.getByText(/4 loaded items · Loaded base row sum: ₹1,075.00/)).toBeVisible();
  await expect(page.getByText('Original fixture expense').first()).toBeVisible();

  await page.goto('/trips/'+tripId);
  await page.getByRole('button',{name:/PDF Report/i}).click();
  const preview=page.getByRole('textbox',{name:'Text report preview'});
  await expect.poll(()=>preview.inputValue()).toContain('Net approved spend: ₹900.00');
  const report=await preview.inputValue();
  expect(report).toContain('TOTAL SPENT (REPORTED): ₹1,000.00');
  expect(report).toContain('Approved signed adjustments: -₹100.00');
  expect(report).toContain('Adjustment ledger records: 3');
  expect(report).toContain('Fixture Payer: Owes ₹75.00');
  expect(report).toContain('LOADED EXPENSE RECORDS (4)');
  expect(report).not.toContain('Net approved spend: ₹1,075.00');
  const downloadPromise=page.waitForEvent('download');
  await page.getByRole('button',{name:/Download Printable Report/i}).click();
  const html=await readFile((await (await downloadPromise).path())!,'utf8');
  expect(html).toContain('Net approved spend: ₹900.00');
  expect(html).toContain('Approved signed adjustments: -₹100.00');
  expect(html).toContain('Owes ₹75.00');

  await page.goto('/trips/'+tripId+'/summary');
  await verifyPanel();
  await expect(page.getByText('Reported Stop Spend (Base Currency)')).toBeVisible();
  mode='unreconciled';
  await page.reload();
  await expect(panel.getByText(/could not be fully reconciled/)).toBeVisible();
  await expect(panel.getByText('₹900.00',{exact:true})).toHaveCount(0);
  await expect(panel.getByText('Unavailable',{exact:true}).first()).toBeVisible();
  mode='failed';
  await page.reload();
  await expect(panel.getByText(/Reconciliation unavailable/)).toBeVisible();
  await expect(panel.getByText('₹900.00',{exact:true})).toHaveCount(0);
  mode='verified';
  await panel.getByRole('button',{name:'Retry reconciliation'}).click();
  await verifyPanel();
  mode='forbidden';
  await page.reload();
  await expect(panel.getByText(/Reconciliation unavailable/)).toBeVisible();
  await expect(panel.getByText('₹900.00',{exact:true})).toHaveCount(0);
  expect(projectionReads).toBeGreaterThanOrEqual(5);
});
