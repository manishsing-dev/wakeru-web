import {test,expect,type BrowserContext} from '@playwright/test';
const LOCAL='http://localhost:3220';
const tripId='fixture-note-trip';
const protectedText='This note is protected and is not available to view.';
const syntheticCiphertext='SYNTHETIC_PRIVATE_FIELD_NOT_FOR_RENDERING';
const readable='Authorized fixture note <example> only';
const people=[{_id:'fixture-owner',id:'fixture-owner',userId:'fixture-owner',displayName:'Fixture Owner',role:'owner',isActive:true},{_id:'fixture-member',id:'fixture-member',userId:'fixture-member',displayName:'Fixture Member',role:'member',isActive:true}];
const trip={_id:tripId,title:'Fixture Note Trip',baseCurrency:'INR',status:'active',createdBy:people[0].id,ownerId:people[0].id,startDate:'2026-12-20',endDate:'2026-12-28',members:people,stops:[{_id:'fixture-stop',name:'Primary Stop',currency:'INR',currentExchangeRate:1,order:0}]};
const noteById:Record<string,string|undefined>={'fixture-absent':undefined,'fixture-encrypted':'[ENCRYPTED_PII]','fixture-redacted':'[REDACTED]','fixture-readable':readable,'fixture-drawer':readable,'fixture-edit':'[ENCRYPTED_PII]'};
const titles:Record<string,string>={'fixture-absent':'Fixture No Note','fixture-encrypted':'Fixture Protected','fixture-redacted':'Fixture Redacted','fixture-readable':'Fixture Readable','fixture-drawer':'Fixture Drawer Authorized','fixture-edit':'Fixture Edit Protected'};
function expense(id:string){
  return {_id:id,id,tripId,stopId:'fixture-stop',title:titles[id]||'Fixture Denied Expense',category:'food',amount:500,amountLocal:500,amountBase:500,currency:'INR',localCurrency:'INR',baseCurrency:'INR',date:'2026-12-24T00:00:00Z',paidBy:people[0].id,paidByName:people[0].displayName,addedBy:people[0].id,splitMethod:'equal',splits:people.map(p=>({userId:p.id,displayName:p.displayName,amountLocal:250,amountBase:250,percentage:50,isPaid:false})),isSettled:id!=='fixture-edit',comments:[],tags:[],receiptImages:[],...(noteById[id]!==undefined?{notes:noteById[id]}:{}),notesEncrypted:syntheticCiphertext,internalPrivateField:syntheticCiphertext,expenseHistory:[{changes:{notes:syntheticCiphertext}}]};
}

async function fixture(context:BrowserContext,viewer:'owner'|'member'){
  const person=people[viewer==='owner'?0:1],user={...person,role:'user',roles:['user'],activeMode:'customer',email:viewer+'@example.test',preferences:{theme:'light',defaultCurrency:'INR',language:'en',timezone:'UTC'}};
  const state={drawerDenied:false,requests:[] as string[],patches:[] as Record<string,unknown>[],unexpectedWrites:[] as string[]};
  await context.addCookies([{name:'wakeru_access_token',value:'qa_note_privacy_fixture',url:LOCAL}]);
  await context.addInitScript(()=>localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false})));
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url()),path=url.pathname,method=route.request().method();
    if(url.origin!==LOCAL)return route.abort();
    if(!path.startsWith('/api/'))return route.continue();
    const match=path.match(/^\/api\/v1\/expenses\/(fixture-[a-z]+)$/);
    if(match&&method==='PATCH'&&match[1]==='fixture-edit'){
      state.patches.push(route.request().postDataJSON());
      return route.fulfill({json:{success:true,data:{expense:{...expense(match[1]),...state.patches.at(-1)}}}});
    }
    if(method!=='GET') {state.unexpectedWrites.push(method+' '+path);return route.fulfill({status:405,json:{success:false,message:'Local synthetic fixture only'}});}
    if(path.includes('/auth/me'))return route.fulfill({json:{success:true,data:{user,vendor:null,hasVendorAccount:false,regionCode:'IN'}}});
    if(path.includes('/readiness'))return route.fulfill({json:{ready:true}});
    if(match){
      const id=match[1];state.requests.push(id);
      if(id==='fixture-denied'||(id==='fixture-drawer'&&state.drawerDenied)){
        return route.fulfill({status:403,json:{success:false,error:{code:'UNAUTHORIZED_EXPENSE_ACCESS',message:'Expense unavailable'},data:{expense:{...expense(id),notes:'SYNTHETIC_DENIED_NOTE_NOT_FOR_RENDERING'}}}});
      }
      return route.fulfill({json:{success:true,data:{expense:expense(id)}}});
    }
    if(path.includes('/correction-requests'))return route.fulfill({json:{success:true,data:{isLockedBySettlement:false,requests:[],adjustments:[]}}});
    if(path==='/api/v1/expenses/mine')return route.fulfill({json:{success:true,data:{expenses:['fixture-redacted','fixture-drawer'].map(id=>({...expense(id),notes:'SYNTHETIC_UNVERIFIED_LIST_NOTE'})),pagination:{page:1,limit:30,total:2,totalPages:1}}}});
    if(path==='/api/v1/trips/'+tripId)return route.fulfill({json:{success:true,data:{trip}}});
    if(path==='/api/v1/trips')return route.fulfill({json:{success:true,data:{trips:[trip],pagination:{page:1,totalPages:1,total:1}}}});
    if(path.includes('/settlements/trip/'))return route.fulfill({json:{success:true,data:{settlement:null,transactions:[]}}});
    return route.fulfill({json:{success:true,data:{}}});
  });
  return state;
}

for(const [viewer,id,expected] of [
  ['owner','fixture-absent',null],['owner','fixture-encrypted',protectedText],['member','fixture-redacted',protectedText],['member','fixture-readable',readable]
] as const){
  test('WAK-EXP-NOTES-001 '+viewer+' '+id+' note rendering',async({page,context,baseURL})=>{
    test.skip(baseURL!==LOCAL,'Use isolated localhost fixture');
    const state=await fixture(context,viewer);
    await page.goto('/expenses/'+id);
    await expect(page.getByText('Transaction Information',{exact:true})).toBeVisible();
    if(expected===null)await expect(page.getByText('Notes',{exact:true})).toHaveCount(0);
    else await expect(page.getByText(expected,{exact:true})).toBeVisible();
    await expect(page.getByText(/\[ENCRYPTED_PII\]|\[REDACTED\]|SYNTHETIC_PRIVATE_FIELD_NOT_FOR_RENDERING/)).toHaveCount(0);
    await expect(page.locator('example')).toHaveCount(0);
    expect(state.unexpectedWrites).toEqual([]);
  });
}

test('WAK-EXP-NOTES-001 denied private expense exposes neither note nor hidden fields',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Use isolated localhost fixture');
  const state=await fixture(context,'member');
  await page.goto('/expenses/fixture-denied');
  await expect(page.getByText('Unable to Load Expense',{exact:true})).toBeVisible();
  await expect(page.getByText(/SYNTHETIC_DENIED_NOTE|SYNTHETIC_PRIVATE_FIELD|Fixture Denied Expense|Transaction Information/)).toHaveCount(0);
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-EXP-NOTES-001 drawer masks redaction and hides formerly authorized cached note after 403',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Use isolated localhost fixture');
  const state=await fixture(context,'member');
  await page.goto('/expenses');
  await page.getByText('Fixture Redacted',{exact:true}).first().click();
  const redacted=page.getByRole('dialog',{name:'Fixture Redacted'});
  await expect(redacted.getByText(protectedText,{exact:false})).toBeVisible();
  await expect(redacted.getByText(/\[REDACTED\]|SYNTHETIC_UNVERIFIED_LIST_NOTE|SYNTHETIC_PRIVATE_FIELD/)).toHaveCount(0);
  await redacted.getByRole('button',{name:'Close',exact:true}).click();
  await page.getByText('Fixture Drawer Authorized',{exact:true}).first().click();
  const authorized=page.getByRole('dialog',{name:'Fixture Drawer Authorized'});
  await expect(authorized.getByText(readable,{exact:false})).toBeVisible();
  await authorized.getByRole('button',{name:'Close',exact:true}).click();
  // The same account's cached detail is deliberately stale on reopen; the API denies it.
  await page.clock.install({time:new Date()});
  await page.clock.fastForward(46_000);
  state.drawerDenied=true;
  await page.getByText('Fixture Drawer Authorized',{exact:true}).first().click();
  const denied=page.getByRole('dialog',{name:'Expense Details'});
  await expect(denied.getByText('Expense details unavailable')).toBeVisible();
  await expect(denied.getByText(/Authorized fixture note|SYNTHETIC_UNVERIFIED_LIST_NOTE|SYNTHETIC_DENIED_NOTE|SYNTHETIC_PRIVATE_FIELD/)).toHaveCount(0);
  expect(state.requests.filter(id=>id==='fixture-drawer').length).toBeGreaterThanOrEqual(2);
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-EXP-NOTES-001 protected edit never exposes or sends marker, existing note left unchanged',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Use isolated localhost fixture');
  const state=await fixture(context,'owner');
  await page.goto('/trips/'+tripId+'/expenses/edit?expenseId=fixture-edit');
  const field=page.getByRole('textbox',{name:'Notes (Optional)'});
  await expect(field).toBeVisible();
  await expect(field).toBeDisabled();
  await expect(field).toHaveValue('');
  await expect(page.getByText('This note is protected and will be left unchanged.')).toBeVisible();
  await expect(page.getByText(/\[ENCRYPTED_PII\]|SYNTHETIC_PRIVATE_FIELD/)).toHaveCount(0);
  await page.locator('input[name="title"]').fill('Fixture Edit Other Field');
  await page.getByRole('button',{name:'Save Changes',exact:true}).first().click();
  await expect.poll(()=>state.patches.length).toBe(1);
  expect(state.patches[0]).not.toHaveProperty('notes');
  expect(state.patches[0]).not.toHaveProperty('notesEncrypted');
  expect(state.unexpectedWrites).toEqual([]);
});
