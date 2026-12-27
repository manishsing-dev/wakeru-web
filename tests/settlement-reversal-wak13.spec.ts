import { test, expect, type BrowserContext } from '@playwright/test';
const LOCAL='http://localhost:3220';
const TRIP='fixture-claim-trip',PATH='/settlements/'+TRIP,API='/api/v1/settlements/trip/'+TRIP;
const OWNER={id:'fixture-claim-owner',_id:'fixture-claim-owner',name:'Fixture Owner',displayName:'Fixture Owner',email:'fixture@example.test',role:'user',activeMode:'customer',preferences:{theme:'light',defaultCurrency:'INR',language:'en',timezone:'UTC'}};
const recipient='fixture-recipient';
const uuid=/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
type Tx={_id:string;id:string;from:string;to:string;fromName:string;toName:string;amountBase:number;status:string;claimId?:string|null;version?:number;claimedAmountBase?:number;settledExpenseIds?:string[]};
const makeTx=(id:string,name:string,amount:number,status:string,claimId?:string|null,version?:number):Tx=>({_id:id,id,from:OWNER.id,to:recipient,fromName:OWNER.displayName,toName:name,amountBase:amount,status,...(claimId!==undefined?{claimId}:{}),...(version!==undefined?{version}:{}),...(status==='initiated'?{claimedAmountBase:amount}:{})});
async function fixture(context:BrowserContext, includeIncoming=false, contributions=false){
  let active=makeTx('txn-reviewed','Reviewed Recipient',100,'initiated','claim_old',7);
  let legacy=makeTx('txn-legacy','Legacy Recipient',60,'disputed',null,3);
  if(contributions)legacy={...legacy,settledExpenseIds:['fixture-exact-link','fixture-missing-link']};
  const extras=[
    makeTx('txn-missing','Missing Claim Recipient',55,'initiated',undefined,2),
    makeTx('txn-version','Missing Version Recipient',50,'initiated','claim_missing_version',undefined),
    makeTx('txn-confirmed','Confirmed Recipient',40,'confirmed',null,9),
    {...makeTx('txn-spoof','Different Actor Recipient',30,'initiated','claim_observer',1),from:'different-canonical-id',to:'other-recipient'},
  ];
  if(includeIncoming)extras.push({...makeTx('txn-incoming','Fixture Owner',35,'initiated','claim_incoming',5),from:recipient,to:OWNER.id,fromName:'Incoming Fixture Payer'});
  const settlement=()=>({_id:'fixture-settlement',tripId:TRIP,baseCurrency:'INR',currency:'INR',transactions:[active,legacy,...extras],totalSettlementVolume:335,isFullySettled:false,isStale:false});
  const state={
    mode:'normal' as 'normal'|'malformed'|'uncertain',
    replacement:false,closed:false,newer:false,unrelatedConfirmed:false,
    writes:[] as {path:string;body:Record<string,unknown>;key:string}[], notificationActions:[] as unknown[], unexpectedWrites:[] as string[],noticeReads:0,
    replace:()=>{state.replacement=true;active={...active,status:'initiated',claimId:'claim_replacement',version:8,amountBase:125,claimedAmountBase:125};},
    createNewer:()=>{state.newer=true;active={...active,status:'initiated',claimId:'claim_newer',version:10,amountBase:125,claimedAmountBase:125};},
  };
  const notice=(id:string,title:string,claimId:string|undefined,txnId:string,label:string,status='pending_confirmation',actionable=true)=>({_id:id,id,title,userId:OWNER.id,type:'SETTLEMENT_REQUEST',message:'Synthetic notice',isRead:!actionable,isActionable:actionable,createdAt:'2026-12-26T12:00:00Z',data:{tripId:TRIP,transactionId:txnId,...(claimId?{claimId}:{}),claimStatus:status},actionButtons:actionable?[{label,action:'confirm_payment',value:txnId,style:'primary'}]:[]});
  const notifications=()=>{
    const rows=[notice('old','Fixture old notice','claim_old','txn-reviewed','Confirm old notice',state.replacement?'superseded':'pending_confirmation',!state.replacement),
      notice('unrelated','Fixture unrelated notice','claim_unrelated','txn-other','Confirm unrelated notice',state.unrelatedConfirmed?'confirmed':'pending_confirmation',!state.unrelatedConfirmed),
      notice('unverified','Fixture unverified notice',undefined,'txn-reviewed','Confirm unverified notice')];
    if(state.replacement)rows.push(notice('replacement','Fixture replacement notice','claim_replacement','txn-reviewed','Confirm replacement notice')); // deliberately stale even after verified closure
    if(state.newer)rows.push(notice('newer','Fixture newer notice','claim_newer','txn-reviewed','Confirm newer notice'));
    return {notifications:rows,unreadCount:rows.filter(n=>!n.isRead).length,pagination:{page:1,total:rows.length,pages:1,totalPages:1,hasMore:false}};
  };
  await context.addCookies([{name:'wakeru_access_token',value:'qa_fixture_claims',url:LOCAL}]);
  await context.addInitScript(()=>localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false})));
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();
    if(url.origin!==LOCAL)return route.abort();
    if(!path.startsWith('/api/'))return route.continue();
    const ok=(data:unknown)=>route.fulfill({json:{success:true,data}});
    if(path.includes('/auth/me'))return ok({user:OWNER,vendor:null,hasVendorAccount:false,regionCode:'IN'});
    if(path.includes('/readiness'))return route.fulfill({json:{status:'ready'}});
    const reversal=path.match(/\/settlements\/trip\/fixture-claim-trip\/transactions\/(txn-reviewed|txn-legacy)\/revert$/);
    if(reversal&&method==='POST'){
      const body=req.postDataJSON();state.writes.push({path,body,key:req.headers()['idempotency-key']});
      const current=reversal[1]==='txn-legacy'?legacy:active;
      if(body.claimId!==current.claimId||body.version!==current.version||current.status==='confirmed'){
        return route.fulfill({status:409,json:{success:false,error:{code:'PAYMENT_CLAIM_CHANGED',message:'Fixture claim changed; review the active claim.'}}});
      }
      if(state.mode==='uncertain')return route.fulfill({status:504,json:{success:false,error:{code:'FIXTURE_TIMEOUT',message:'Synthetic unconfirmed response'}}});
      if(state.mode==='malformed')return ok({transaction:{...current,status:'pending'},settlement:settlement(),closedClaimId:'claim_wrong'});
      const closedClaimId=current.claimId;
      const pending={...current,status:'pending',claimId:null,version:(current.version||1)+1,claimedAmountBase:undefined};
      if(reversal[1]==='txn-legacy')legacy=pending;
      else {active=pending;state.closed=true;}
      return ok({transaction:pending,settlement:settlement(),closedClaimId});
    }
    if(path===API+'/transactions/txn-other/confirm'&&method==='POST'){
      state.notificationActions.push(req.postDataJSON());state.unrelatedConfirmed=true;
      return route.fulfill({status:409,json:{success:false,error:{code:'PAYMENT_CLAIM_CHANGED',message:'Fixture authoritative notification changed'}}});
    }
    if(method!=='GET'){state.unexpectedWrites.push(method+' '+path);return route.fulfill({status:405,json:{success:false,message:'Synthetic fixture only'}});}
    if(path===API)return ok({settlement:settlement()});
    if(path===API+'/summary')return ok({tripId:TRIP,memberBalances:[]});
    if(path===API+'/history')return ok({history:contributions?[
      {_id:'history-partial',action:'payment_reverted',transactionId:'txn-reviewed',actorName:'Fixture User',amount:15, timestamp:'2026-12-26T10:00:00Z'},
      {_id:'history-unknown',action:'payment_reverted',transactionId:'txn-reviewed',actorName:'Fixture User',timestamp:'2026-12-26T11:00:00Z'}
    ]:[]});
    if(path==='/api/v1/trips/'+TRIP)return ok({trip:{_id:TRIP,id:TRIP,title:'Fixture Claim Journey',baseCurrency:'INR',members:[{userId:OWNER.id,displayName:OWNER.displayName,role:'owner'},{userId:recipient,displayName:'Fixture Recipient',role:'member'}],stops:[]}});
    if(path.includes('/expenses/trip/')){
      const rows=contributions?[
        {_id:'fixture-exact-link',id:'fixture-exact-link',title:'Verified synthetic expense',tripId:TRIP,amountBase:60,amountLocal:60,category:'transport',paidBy:recipient,splits:[]},
        {_id:'fixture-unrelated',id:'fixture-unrelated',title:'Unrelated synthetic expense canary',tripId:TRIP,amountBase:20,amountLocal:20,category:'transport',paidBy:recipient,splits:[]}
      ]:[];
      return ok({expenses:rows,pagination:{page:1,totalPages:1,total:rows.length}});
    }
    if(path==='/api/v1/notifications'){state.noticeReads++;return ok(notifications());}
    if(path==='/api/v1/notifications/unread-count')return ok({unreadCount:notifications().unreadCount});
    if(path==='/api/v1/notifications/stats')return ok({stats:{}});
    return ok({});
  });
  return state;
}

test('WAK-36 exact settlement participant and contribution links never guess from display names', async ({context,page,baseURL}) => {
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const state=await fixture(context,false,true);
  await page.goto(PATH);
  const spoof=page.getByRole('row').filter({hasText:'Different Actor Recipient'});
  await expect(spoof.getByText('Group transfer',{exact:true})).toBeVisible();
  await expect(spoof.getByText('You pay',{exact:true})).toHaveCount(0);
  const reviewed=page.getByRole('row').filter({hasText:'Reviewed Recipient'});
  await expect(reviewed.getByText('You pay',{exact:true})).toBeVisible();
  await reviewed.getByRole('button',{name:'Expense links unavailable'}).click();
  await expect(page.getByRole('dialog').getByText('The server has not provided verified expense links for this transfer.')).toBeVisible();
  await page.keyboard.press('Escape');
  const linked=page.getByRole('row').filter({hasText:'Legacy Recipient'});
  await linked.getByRole('button',{name:'2 linked expenses'}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.getByText('Verified synthetic expense')).toBeVisible();
  await expect(dialog.getByText('1 of 2 linked expenses loaded. Some linked details are unavailable.')).toBeVisible();
  await expect(dialog.getByText('Unrelated synthetic expense canary')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'History',exact:true}).click();
  await expect(page.getByRole('dialog').getByText('Amount unavailable')).toBeVisible();
  await expect(page.getByRole('dialog').getByText(/₹\s*15\.00/)).toBeVisible();
  await expect(page.getByRole('dialog').getByText(/₹\s*100\.00/)).toHaveCount(0);

  expect(state.writes).toEqual([]);
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-13 stale reviewed reversal cannot withdraw replacement, malformed/uncertain outcomes do not close, exact UUID receipt and stale notice gate',async({context,page,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const state=await fixture(context);
  // Warm Notifications before the SPA transition; prevents dev HMR resetting cache after withdrawal.
  await page.goto('/notifications');
  await expect(page.getByText('Fixture old notice',{exact:true})).toBeVisible();
  await page.goto(PATH);
  const reviewed=page.getByRole('row').filter({hasText:'Reviewed Recipient'});
  const withdraw=reviewed.getByRole('button',{name:'Withdraw',exact:true});
  await expect(withdraw).toBeEnabled();
  await expect(page.getByRole('row').filter({hasText:'Missing Claim Recipient'}).getByRole('button',{name:'Withdraw',exact:true})).toBeDisabled();
  await expect(page.getByRole('row').filter({hasText:'Missing Version Recipient'}).getByRole('button',{name:'Withdraw',exact:true})).toBeDisabled();
  await expect(page.getByRole('row').filter({hasText:'Confirmed Recipient'}).getByRole('button',{name:/Withdraw|Revert/})).toHaveCount(0);
  await expect(page.getByRole('row').filter({hasText:'Different Actor Recipient'}).getByRole('button',{name:/Withdraw|Revert/})).toHaveCount(0);

  const confirm=async()=>{
    await withdraw.click({timeout:15_000});
    const dialog=page.getByRole('dialog').filter({hasText:'Undo Payment Claim?'});
    await dialog.getByRole('button',{name:'Withdraw Claim',exact:true}).click({timeout:15_000});
  };
  await withdraw.click({timeout:15_000});
  const dialog=page.getByRole('dialog').filter({hasText:'Undo Payment Claim?'});
  state.replace();
  await dialog.getByRole('button',{name:'Withdraw Claim',exact:true}).click({timeout:15_000});
  await expect.poll(()=>state.writes.length).toBe(1);
  expect(state.writes[0].body).toEqual({claimId:'claim_old',version:7});
  expect(state.writes[0].key).toMatch(uuid);
  await expect(page.getByText('Withdrawal not confirmed',{exact:true}).first()).toBeVisible();
  await expect(reviewed.getByText('Awaiting confirmation of ₹125.00')).toBeVisible();
  expect(state.closed).toBe(false);

  state.mode='malformed';
  await confirm();
  await expect.poll(()=>state.writes.length).toBe(2);
  expect(state.writes[1].body).toEqual({claimId:'claim_replacement',version:8});
  expect(state.writes[1].key).toMatch(uuid);
  expect(state.writes[1].key).not.toBe(state.writes[0].key);
  await expect(page.getByText('Withdrawal not confirmed',{exact:true}).first()).toBeVisible();
  await expect(page.getByText('Claim withdrawn',{exact:true})).toHaveCount(0);
  await expect(withdraw).toBeEnabled();
  expect(state.closed).toBe(false);

  state.mode='uncertain';
  await confirm();
  await expect.poll(()=>state.writes.length).toBeGreaterThanOrEqual(5); // two transport retries reuse receipt
  await expect(withdraw).toBeEnabled();
  const previous=state.writes.length;
  for(const write of state.writes.slice(1)){expect(write.key).toBe(state.writes[1].key);expect(write.body).toEqual(state.writes[1].body);}
  state.mode='normal';
  await confirm();
  await expect.poll(()=>state.writes.length).toBe(previous+1);
  expect(state.writes.at(-1)?.key).toBe(state.writes[1].key);
  await expect(page.getByText('Claim withdrawn',{exact:true})).toBeVisible();
  await expect(reviewed.getByText('Pending',{exact:true})).toBeVisible();
  expect(state.closed).toBe(true);
  state.createNewer();

  await page.getByRole('link',{name:'Notifications',exact:true}).first().click({timeout:15_000});
  await expect(page.getByText('Fixture replacement notice',{exact:true})).toBeVisible();
  await expect(page.getByText('Withdrawn',{exact:true})).toHaveCount(1);
  await expect(page.getByRole('button',{name:'Confirm replacement notice',exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Confirm newer notice',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Confirm unrelated notice',exact:true})).toBeVisible();
  await expect(page.getByText('Superseded',{exact:true})).toHaveCount(1);
  const before=state.noticeReads;
  await page.getByRole('button',{name:'Refresh',exact:true}).click({timeout:15_000});
  await expect.poll(()=>state.noticeReads).toBeGreaterThan(before);
  await expect(page.getByText('Withdrawn',{exact:true})).toHaveCount(1);
  await expect(page.getByRole('button',{name:'Confirm replacement notice',exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Confirm newer notice',exact:true})).toBeVisible();

  // A generic stale response is not withdrawal evidence; only the authoritative
  // subsequent notice says confirmed, and no mark-read POST is inferred.
  await page.getByRole('button',{name:'Confirm unrelated notice',exact:true}).click({timeout:15_000});
  await expect.poll(()=>state.notificationActions.length).toBe(1);
  await expect(page.getByText('Confirmed',{exact:true})).toHaveCount(1);
  await expect(page.getByText('Withdrawn',{exact:true})).toHaveCount(1);
  await expect(page.getByRole('button',{name:'Confirm unrelated notice',exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Confirm newer notice',exact:true})).toBeVisible();
  expect(state.notificationActions).toEqual([{claimId:'claim_unrelated'}]);
  await page.getByRole('button',{name:'Confirm unverified notice',exact:true}).click({timeout:15_000});
  await expect(page).toHaveURL(new RegExp(PATH+'/?$'));
  expect(state.notificationActions).toHaveLength(1);
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-UPI-01 receiver can confirm or reject but cannot withdraw in table',async({context,page,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const state=await fixture(context,true);
  await page.goto(PATH);
  const incoming=page.getByRole('row').filter({hasText:'Incoming Fixture Payer'});
  await expect(incoming.getByRole('button',{name:'Confirm',exact:true})).toBeEnabled();
  await expect(incoming.getByRole('button',{name:'Reject',exact:true})).toBeEnabled();
  await expect(incoming.getByRole('button',{name:/Withdraw|Revert/})).toHaveCount(0);
  expect(state.writes).toHaveLength(0);
  expect(state.unexpectedWrites).toHaveLength(0);
});

test('WAK-13 explicit legacy null is a reviewed transfer reset, not a named withdrawn claim',async({context,page,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const state=await fixture(context);
  await page.goto(PATH);
  const row=page.getByRole('row').filter({hasText:'Legacy Recipient'});
  const revert=row.getByRole('button',{name:'Revert',exact:true});
  await expect(revert).toBeEnabled();
  await revert.click({timeout:15_000});
  const dialog=page.getByRole('dialog').filter({hasText:'Revert Unconfirmed Transfer?'});
  await expect(dialog.getByText(/without closing a named claim/)).toBeVisible();
  await dialog.getByRole('button',{name:'Revert Transfer'}).click({timeout:15_000});
  await expect.poll(()=>state.writes.length).toBe(1);
  expect(state.writes[0].body).toEqual({claimId:null,version:3});
  expect(state.writes[0].key).toMatch(uuid);
  await expect(page.getByText('Transfer reset',{exact:true})).toBeVisible();
  await expect(row.getByText('Pending',{exact:true})).toBeVisible();
  await expect(page.getByText('Claim withdrawn',{exact:true})).toHaveCount(0);
  expect(state.unexpectedWrites).toEqual([]);
});

async function payerFixture(context:BrowserContext){
  let active={...makeTx('payer-reviewed','Reviewed Payee',100,'pending',null,3),baseCurrency:'INR'};
  let retry={...makeTx('payer-retry','Retry Payee',45,'rejected','claim_rejected',5),baseCurrency:'INR'};
  const link={...makeTx('payer-link','Link Payee',50,'pending',null,1),baseCurrency:'INR'};
  const missing={...makeTx('payer-missing','Missing Review Payee',45,'pending',undefined,2),baseCurrency:'INR'};
  const settlement=()=>({_id:'fixture-settlement',tripId:TRIP,baseCurrency:'INR',currency:'INR',transactions:[active,retry,link,missing],totalSettlementVolume:240,isFullySettled:false,isStale:false});
  const state={mode:'malformed' as 'malformed'|'uncertain'|'normal',linkProof:false,linkReads:0,writes:[] as {path:string;body:Record<string,unknown>;key:string}[],unexpectedWrites:[] as string[],change:()=>{active={...active,version:4,amountBase:125};},snapshot:settlement};
  const notice={_id:'payer-notice',id:'payer-notice',title:'Synthetic payer notice',userId:OWNER.id,type:'SETTLEMENT_REQUEST',message:'Synthetic stale payer notice',isRead:false,isActionable:true,createdAt:'2026-12-26T12:00:00Z',data:{tripId:TRIP,transactionId:active.id,claimId:'claim_old'},actionButtons:[{label:'Report this payment',action:'mark_paid',value:active.id,style:'primary'}]};
  await context.addCookies([{name:'wakeru_access_token',value:'qa_fixture_reviewed_payer',url:LOCAL}]);
  await context.addInitScript(()=>localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false})));
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();
    if(url.origin!==LOCAL)return route.abort();
    if(!path.startsWith('/api/'))return route.continue();
    const ok=(data:unknown)=>route.fulfill({json:{success:true,data}});
    if(path.includes('/auth/me'))return ok({user:OWNER,vendor:null,hasVendorAccount:false,regionCode:'IN'});
    if(path.includes('/readiness'))return route.fulfill({json:{status:'ready'}});
    if(path===API+'/transactions/payer-link/payment-link'&&method==='GET'){
      state.linkReads++;
      const upiDeepLink='upi://pay?pa=fixture%40test&am=50.00&cu=INR';
      return ok(state.linkProof?{upiDeepLink,transactionId:link.id,version:link.version,claimId:null,baseCurrency:'INR',baseCurrencyExponent:2,amountBase:50,amountBaseMinor:'5000'}:{upiDeepLink});
    }
    if((path===API+'/transactions/payer-reviewed/settle'||path===API+'/retry')&&method==='POST'){
      const body=req.postDataJSON(),key=req.headers()['idempotency-key'];state.writes.push({path,body,key});
      const current=path.endsWith('/retry')?retry:active;
      if(body.claimId!==current.claimId||body.version!==current.version||!uuid.test(key))return route.fulfill({status:409,json:{success:false,message:'Synthetic reviewed row changed'}});
      const initiated={...current,status:'initiated',claimId:'claim_fixture_'+(current.version!+1),version:current.version!+1,claimedAmountBase:body.partialAmount??current.amountBase};
      if(path.endsWith('/retry')){retry=initiated;return ok({transaction:retry});}
      if(state.mode==='uncertain')return route.fulfill({status:504,json:{success:false,message:'Synthetic uncertain report'}});
      if(state.mode==='malformed')return ok({transaction:{...initiated,claimedAmountBase:undefined},settlement:settlement()});
      active=initiated;return ok({transaction:active,settlement:settlement()});
    }
    if(method!=='GET'){state.unexpectedWrites.push(method+' '+path);return route.fulfill({status:405,json:{success:false,message:'Synthetic fixture only'}});}
    if(path===API)return ok({settlement:settlement()});
    if(path===API+'/summary')return ok({tripId:TRIP,memberBalances:[]});
    if(path===API+'/history')return ok({history:[]});
    if(path==='/api/v1/trips/'+TRIP)return ok({trip:{_id:TRIP,id:TRIP,title:'Fixture Claim Journey',baseCurrency:'INR',members:[{userId:OWNER.id,displayName:OWNER.displayName,role:'owner'},{userId:recipient,displayName:'Fixture Recipient',role:'member'}],stops:[]}});
    if(path.includes('/expenses/trip/'))return ok({expenses:[],pagination:{page:1,totalPages:1,total:0}});
    if(path==='/api/v1/notifications')return ok({notifications:[notice],unreadCount:1,pagination:{page:1,total:1,pages:1,totalPages:1,hasMore:false}});
    if(path==='/api/v1/notifications/unread-count')return ok({unreadCount:1});
    if(path==='/api/v1/notifications/stats')return ok({stats:{}});
    return ok({});
  });
  return state;
}

test('WAK payer report review: stale before write, exact partial proof, malformed/uncertain receipt reuse after reload and reviewed retry',async({context,page,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const state=await payerFixture(context);
  await page.goto(PATH);
  const row=page.getByRole('row').filter({hasText:'Reviewed Payee'});
  const mark=row.getByRole('button',{name:'Mark Paid',exact:true});
  const modal=page.getByRole('dialog',{name:'Confirm Offline Payment Claim'});
  const amount=modal.getByLabel('Payment amount (INR)');
  const send=modal.getByRole('button',{name:'Send payment claim'});
  await expect(mark).toBeEnabled();
  await expect(page.getByRole('row').filter({hasText:'Missing Review Payee'}).getByRole('button',{name:'Mark Paid'})).toBeDisabled();
  await mark.click();await expect(modal).toBeVisible();
  await amount.fill('0.001');await send.click();
  await expect(page.getByText('Invalid payment amount',{exact:true})).toBeVisible();expect(state.writes).toHaveLength(0);
  await amount.fill('12.34');state.change();await send.click();
  await expect(page.getByText('Review current transfer',{exact:true})).toBeVisible();
  expect(state.writes).toHaveLength(0);await expect(modal).toBeVisible();await expect(amount).toHaveValue('12.34');
  await modal.getByRole('button',{name:'Cancel',exact:true}).click();
  await mark.click();await expect(modal.getByText(/INR ₹125\.00/)).toBeVisible();
  await amount.fill('12.34');await modal.getByLabel('Reference Note (Optional)').fill('Synthetic reference');
  await send.click();
  await expect.poll(()=>state.writes.length).toBe(1);
  expect(state.writes[0].body).toEqual({claimId:null,version:4,paymentMethod:'cash',notes:'Synthetic reference',partialAmount:12.34});
  expect(state.writes[0].key).toMatch(uuid);
  await expect(page.getByText('Payment report not confirmed',{exact:true}).first()).toBeVisible();
  await expect(modal).toBeVisible();await expect(page.getByText('Payment report recorded',{exact:true})).toHaveCount(0);
  await amount.fill('20');await send.click();
  await expect(page.getByText('Report not submitted',{exact:true})).toBeVisible();expect(state.writes).toHaveLength(1);
  await page.reload();await mark.click();await amount.fill('12.34');await modal.getByLabel('Reference Note (Optional)').fill('Synthetic reference');
  state.mode='uncertain';await send.click();await expect.poll(()=>state.writes.length).toBeGreaterThanOrEqual(4);
  await expect(send).toBeEnabled();await expect(modal).toBeVisible();
  for(const write of state.writes)expect(write).toEqual(state.writes[0]);
  state.mode='normal';const previous=state.writes.length;await send.click();
  await expect.poll(()=>state.writes.length).toBe(previous+1);
  expect(state.writes.at(-1)).toEqual(state.writes[0]);
  await expect(page.getByText('Payment report recorded',{exact:true})).toBeVisible();
  await expect(modal).toBeHidden();
  await expect(row.getByText('Awaiting confirmation of ₹12.34')).toBeVisible();
  expect(state.snapshot().transactions[0]).toMatchObject({amountBase:125,claimedAmountBase:12.34,version:5,status:'initiated'});
  const retry=page.getByRole('row').filter({hasText:'Retry Payee'}).getByRole('button',{name:'Retry',exact:true});
  await retry.click();await page.getByRole('dialog').getByRole('button',{name:'Retry payment report',exact:true}).click();
  await expect.poll(()=>state.writes.at(-1)?.path).toBe(API+'/retry');
  expect(state.writes.at(-1)?.body).toEqual({transactionId:'payer-retry',claimId:'claim_rejected',version:5});
  expect(state.writes.at(-1)?.key).toMatch(uuid);
  await expect(page.getByRole('row').filter({hasText:'Retry Payee'}).getByText('Awaiting confirmation of ₹45.00')).toBeVisible();
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK payer notice CTA opens exact current review with no write and GET UPI requires explicit proof',async({context,page,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Synthetic loopback only');
  const state=await payerFixture(context);
  await page.goto('/notifications');
  await page.getByRole('button',{name:'Report this payment',exact:true}).click();
  await expect(page).toHaveURL(/reviewTransfer=payer-reviewed/);
  await expect(page.getByText('Review the current transfer',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Review payment report'})).toBeVisible();
  expect(state.writes).toHaveLength(0);expect(state.unexpectedWrites).toEqual([]);
  const link=page.getByRole('row').filter({hasText:'Link Payee'}).getByRole('button',{name:'Open UPI App',exact:true});
  await link.click();await expect(page.getByText('UPI link not verified',{exact:true})).toBeVisible();
  await expect(page.getByRole('dialog',{name:'Open UPI Payment'})).toHaveCount(0);
  state.linkProof=true;await link.click();
  const modal=page.getByRole('dialog',{name:'Open UPI Payment'});
  await expect(modal).toBeVisible();
  await expect(modal.getByRole('link',{name:'Open UPI App'})).toHaveAttribute('href','upi://pay?pa=fixture%40test&am=50.00&cu=INR');
  // Never click the external link.
  await modal.getByRole('button',{name:'Close',exact:true}).click();
  expect(state.linkReads).toBe(2);expect(state.writes).toHaveLength(0);expect(state.unexpectedWrites).toEqual([]);
});
