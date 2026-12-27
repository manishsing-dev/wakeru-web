import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const LOCAL='http://localhost:3220',TRIP='fixture-export-status',PATH='/settlements/'+TRIP,API='/api/v1/settlements/trip/'+TRIP;
const OWNER={_id:'fixture-export-owner',id:'fixture-export-owner',name:'Fixture Owner',displayName:'Fixture Owner',email:'fixture@example.test',role:'user',activeMode:'customer',preferences:{theme:'light',defaultCurrency:'INR',language:'en',timezone:'UTC'}};
const statuses=['pending','initiated','confirmed','disputed','rejected'];
type Tx={_id:string;id:string;from:string;to:string;fromName:string;toName:string;amountBase:number;baseCurrency:string;status?:string;claimId:string|null;version:number};
const tx=(status:string|undefined,i:number):Tx=>({_id:'export-'+i,id:'export-'+i,from:OWNER.id,to:'fixture-recipient-'+i,
  fromName:'Fixture, "Owner"',toName:'Fixture '+(status||'missing')+' recipient',amountBase:(i+1)*10.25,baseCurrency:'INR',
  ...(status===undefined?{}:{status}),claimId:status==='initiated'?'claim_export':null,version:1});
const mixed=statuses.map(tx);
const totals=(rows:Tx[])=>({
  totalTransactions:rows.length,totalAmount:rows.reduce((sum,row)=>sum+row.amountBase,0),
  pendingCount:rows.filter(r=>r.status==='pending').length,initiatedCount:rows.filter(r=>r.status==='initiated').length,
  confirmedCount:rows.filter(r=>r.status==='confirmed').length,disputedCount:rows.filter(r=>r.status==='disputed').length,
  rejectedCount:rows.filter(r=>r.status==='rejected').length,isFullySettled:rows.length>0&&rows.every(r=>r.status==='confirmed'),
});
async function fixture(context:BrowserContext){
  const state={mode:'mixed' as 'mixed'|'unknown'|'empty',exportMode:'valid' as 'valid'|'old'|'unsafe'|'malformed',
    downloads:[] as {format:string;body:string}[],unexpectedWrites:[] as string[]};
  const rows=()=>state.mode==='empty'?[]:state.mode==='unknown'?[...mixed,tx('legacy',5),tx(undefined,6)]:mixed;
  const escape=(v:string)=>'"'+v.replace(/"/g,'""')+'"';
  const header='From,To,Amount,Currency,Status,UPI Link\n';
  const exportBody=(format:string)=>{
    if(format==='csv')return header+rows().map(r=>[escape(r.fromName),escape(r.toName),String(r.amountBase),escape(r.baseCurrency),escape(r.status||''),escape(state.exportMode==='unsafe'?'synthetic-nonempty': '')].join(',')).join('\n')+(state.exportMode==='malformed'?'\n"unterminated':'');
    const summary:Record<string,unknown>=totals(rows());
    if(state.exportMode==='old')delete summary.initiatedCount;
    if(state.exportMode==='malformed')summary.rejectedCount=90;
    return JSON.stringify({success:true,data:{tripName:'Fixture export journey',baseCurrency:'INR',calculatedAt:'2026-12-27T00:00:00Z',
      transactions:rows().map(r=>({from:r.fromName,to:r.toName,amount:r.amountBase,currency:r.baseCurrency,status:r.status,upiLink:state.exportMode==='unsafe'?'synthetic-nonempty':null})),summary}},null,4)+'\n';
  };
  await context.addCookies([{name:'wakeru_access_token',value:'qa_export_status_fixture',url:LOCAL}]);
  await context.addInitScript(()=>localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false})));
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(url.origin!==LOCAL)return route.abort();
    if(!path.startsWith('/api/'))return route.continue();
    if(req.method()!=='GET'){state.unexpectedWrites.push(req.method()+' '+path);return route.fulfill({status:405,json:{success:false,message:'Export read-only fixture'}});}
    const ok=(data:unknown)=>route.fulfill({json:{success:true,data}});
    if(path.includes('/auth/me'))return ok({user:OWNER,vendor:null,hasVendorAccount:false,regionCode:'IN'});
    if(path.includes('/readiness'))return route.fulfill({json:{status:'ready'}});
    if(path===API+'/export'){
      const format=url.searchParams.get('format')||'json',body=exportBody(format);
      state.downloads.push({format,body});
      return route.fulfill({status:200,body,contentType:format==='csv'?'text/csv;charset=utf-8':'application/json'});
    }
    if(path===API)return ok({settlement:{_id:'fixture-settlement',tripId:TRIP,baseCurrency:'INR',transactions:rows(),isStale:false,...totals(rows())}});
    if(path===API+'/summary')return ok({tripId:TRIP,memberBalances:[]});
    if(path===API+'/history')return ok({history:[]});
    if(path==='/api/v1/trips/'+TRIP)return ok({trip:{_id:TRIP,title:'Fixture export journey',baseCurrency:'INR',members:[{userId:OWNER.id,displayName:OWNER.displayName,role:'owner'}],stops:[]}});
    if(path.includes('/expenses/trip/'))return ok({expenses:[],pagination:{page:1,total:0,totalPages:1}});
    return ok({});
  });
  return state;
}
async function download(page:Page,format:'CSV'|'JSON'){
  const p=page.waitForEvent('download');
  await page.getByRole('button',{name:format,exact:true}).click();
  const file=await p;
  expect(file.suggestedFilename()).toBe('settlement-'+TRIP+'.'+format.toLowerCase());
  return readFile((await file.path())!,'utf8');
}

test('WAKSETEXPORT exact mixed statuses table and timeline reconcile unchanged JSON+CSV, confirmed/disputed/rejected and empty reload',async({context,page,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const state=await fixture(context);
  await page.goto(PATH);
  const summary=page.getByText('Confirmed 1/5 · Pending 1 · Awaiting 1 · Disputed 1 · Rejected 1 · Outstanding 4',{exact:true});
  await expect(summary).toBeVisible();
  for(const [status,label] of [['pending','Pending'],['initiated','Awaiting Confirmation'],['confirmed','Confirmed'],['disputed','Disputed'],['rejected','Rejected · Retry']]){
    const row=page.getByRole('row').filter({hasText:'Fixture '+status+' recipient'});
    await expect(row.getByText(label,{exact:true})).toBeVisible();
  }
  await page.getByRole('tab',{name:'Awaiting (1)',exact:true}).click();
  await expect(page.getByRole('row').filter({hasText:'Fixture initiated recipient'})).toBeVisible();
  await expect(page.getByRole('row').filter({hasText:'Fixture pending recipient'})).toHaveCount(0);
  await page.getByRole('tab',{name:'All (5)',exact:true}).click();
  await page.getByRole('button',{name:'Timeline',exact:true}).click();
  await expect(summary).toBeVisible();
  for(const label of ['Pending','Awaiting Confirmation','Confirmed','Disputed','Rejected · Retry'])await expect(page.getByText(label,{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Table',exact:true}).click();
  const json=await download(page,'JSON');
  expect(json).toBe(state.downloads.at(-1)?.body);
  const data=JSON.parse(json).data;
  expect(data.summary).toEqual(totals(mixed));
  expect(data.transactions.map((r:{status:string})=>r.status)).toEqual(statuses);
  expect(data.transactions.every((r:{upiLink:unknown;currency:string})=>r.upiLink===null&&r.currency==='INR')).toBe(true);
  const csv=await download(page,'CSV');
  expect(csv).toBe(state.downloads.at(-1)?.body);
  expect(csv).toContain('"Fixture, ""Owner"""');
  expect(csv.split('\n').slice(1).every(r=>r.endsWith(',""'))).toBe(true);
  await page.reload();await expect(summary).toBeVisible();
  state.mode='empty';await page.reload();
  await expect(page.getByText('Confirmed 0/0 · Pending 0 · Awaiting 0 · Disputed 0 · Rejected 0 · Outstanding 0',{exact:true})).toBeVisible();
  await expect(page.getByText('No transfers',{exact:true})).toBeVisible();
  const empty=await download(page,'JSON');
  expect(empty).toBe(state.downloads.at(-1)?.body);
  expect(JSON.parse(empty).data.summary).toEqual(totals([]));
  expect(await download(page,'CSV')).toBe('From,To,Amount,Currency,Status,UPI Link\n');
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAKSETEXPORT unknown status never pending and unsafe/old/malformed server export does not download',async({context,page,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const state=await fixture(context);
  let actualDownloads=0;page.on('download',()=>actualDownloads++);
  await page.goto(PATH);
  await expect(page.getByText('Confirmed 1/5 · Pending 1 · Awaiting 1 · Disputed 1 · Rejected 1 · Outstanding 4',{exact:true})).toBeVisible();
  for(const [mode,format] of [['old','JSON'],['unsafe','CSV'],['unsafe','JSON'],['malformed','CSV'],['malformed','JSON']] as const){
    state.exportMode=mode;
    const n=state.downloads.length;
    await page.getByRole('button',{name:format,exact:true}).click();
    await expect.poll(()=>state.downloads.length).toBe(n+1);
    await expect(page.getByText('Export unavailable',{exact:true}).first()).toBeVisible();
    await expect(page.getByRole('button',{name:format,exact:true})).toBeEnabled();
    expect(actualDownloads).toBe(0);
  }
  state.exportMode='valid';state.mode='unknown';
  await page.reload();
  await expect(page.getByText('Confirmed 1/7 · Pending 1 · Awaiting 1 · Disputed 1 · Rejected 1 · Outstanding Unavailable · Unknown 2',{exact:true})).toBeVisible();
  for(const name of ['legacy','missing']){
    const row=page.getByRole('row').filter({hasText:'Fixture '+name+' recipient'});
    await expect(row.getByText('Status unavailable',{exact:true})).toBeVisible();
    await expect(row.getByRole('checkbox')).toHaveCount(0);
    await expect(row.getByRole('button',{name:/Mark Paid|Open UPI|Remind|Dispute|Withdraw|Revert/})).toHaveCount(0);
  }
  await expect(page.getByText('Group balances unavailable until all transfer statuses are verified.')).toBeVisible();
  for(const format of ['JSON','CSV'] as const){
    const n=state.downloads.length;
    await page.getByRole('button',{name:format,exact:true}).click();
    await expect.poll(()=>state.downloads.length).toBe(n+1);
    await expect(page.getByText('Export unavailable',{exact:true}).first()).toBeVisible();
    expect(actualDownloads).toBe(0);
  }
  expect(state.unexpectedWrites).toEqual([]);
});
