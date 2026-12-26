import { test, expect, type Page, type BrowserContext } from '@playwright/test';
const LOCAL='http://localhost:3220', tripId='fixture-join-trip';
const owner={_id:'fixture-owner',id:'fixture-owner',userId:'fixture-owner',name:'Fixture Owner',displayName:'Fixture Owner',email:'owner@example.test',role:'owner',roles:['user'],activeMode:'customer',isActive:true,preferences:{theme:'light',defaultCurrency:'INR',language:'en',timezone:'UTC'}};
const base='/api/v1/trips/'+tripId;
const requester={_id:'request-named',tripId,tripTitle:'Fixture Join Trip',userId:'fixture-named',userName:' Fixture Named ',status:'pending',createdAt:'2026-12-22T01:00:00Z'};
const anonymous={_id:'request-unnamed',tripId,tripTitle:'Fixture Join Trip',userId:'fixture-unnamed',userName:' ',user:{_id:'fixture-unnamed',email:'private-unnamed@example.test'},status:'pending',createdAt:'2026-12-22T02:00:00Z'};
const matched={_id:'fixture-matched',id:'fixture-matched',displayName:'Fixture Matched',email:'matched@example.test'};
function gate(){let release:()=>void=()=>{};const hold=new Promise<void>(resolve=>{release=resolve;});return {hold,release};}

async function fixture(context:BrowserContext, page:Page) {
  const state={requests:[{...requester},{...anonymous}],memberAdded:false,searches:[] as string[],decisions:[] as string[],unexpectedWrites:[] as string[],slow:gate(),decision:gate(),holdDecision:false,failSearch:true};
  const members=()=>[owner,...(state.memberAdded?[{_id:'fixture-named',id:'fixture-named',userId:'fixture-named',displayName:state.requests[0].userName.trim(),role:'member',isActive:true}]:[])];
  const trip=()=>({_id:tripId,title:'Fixture Join Trip',ownerId:owner.id,createdBy:owner.id,baseCurrency:'INR',status:'active',totalSpentBase:0,startDate:'2026-12-20',endDate:'2026-12-26',members:members(),stops:[],pendingJoinRequestsCount:state.requests.filter(row=>row.status==='pending').length});
  await context.addCookies([{name:'wakeru_access_token',value:'qa_join_invite_fixture',url:LOCAL}]);
  await context.addInitScript(()=>localStorage.setItem('wakeru_consent_preferences_v1',JSON.stringify({hasRecordedDecision:true,source:'banner',updatedAt:new Date().toISOString(),location:false,camera:false,contacts:false,marketing:false,analytics:false})));
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url()),method=route.request().method();
    if(url.origin!==LOCAL)return route.abort();
    if(!url.pathname.startsWith('/api/'))return route.continue();
    const decision=url.pathname.match(new RegExp('^'+base+'/join-requests/(request-named|request-unnamed)/(approve|reject)$'));
    if(method==='POST'&&decision){
      if(state.holdDecision)await state.decision.hold;
      const [,id,action]=decision;
      state.decisions.push(id+':'+action);
      const request=state.requests.find(row=>row._id===id);
      if(!request||request.status!=='pending')return route.fulfill({status:409,json:{success:false,message:'Request already resolved'}});
      request.status=action==='approve'?'approved':'rejected';
      if(action==='approve'&&id==='request-named')state.memberAdded=true;
      return route.fulfill({json:{success:true,data:{trip:trip()}}});
    }
    if(method!=='GET'){
      state.unexpectedWrites.push(method+' '+url.pathname);
      return route.fulfill({status:405,json:{success:false,message:'Synthetic read-only route except fixture join decisions'}});
    }
    if(url.pathname.includes('/auth/me'))return route.fulfill({json:{success:true,data:{user:owner,vendor:null,hasVendorAccount:false,regionCode:'IN'}}});
    if(url.pathname.includes('/readiness'))return route.fulfill({json:{ready:true}});
    if(url.pathname===base+'/join-requests'||url.pathname==='/api/v1/trips/join-requests/all') {
      const pending=state.requests.filter(row=>row.status==='pending');
      const requests=url.pathname==='/api/v1/trips/join-requests/all'
        ? pending.map(row=>({...row,tripId:{_id:tripId,title:'Fixture Join Trip'},user:{...('user' in row?row.user:{}),displayName:row.userName}}))
        : pending;
      return route.fulfill({json:{success:true,data:{requests}}});
    }
    if(url.pathname===base+'/members')return route.fulfill({json:{success:true,data:{members:members()}}});
    if(url.pathname===base)return route.fulfill({json:{success:true,data:{trip:trip()}}});
    if(url.pathname==='/api/v1/trips')return route.fulfill({json:{success:true,data:{trips:[trip()],pagination:{page:1,totalPages:1,totalCount:1}}}});
    if(url.pathname.includes('/invitations/'))return route.fulfill({json:{success:true,data:{invitations:[]}}});
    if(url.pathname==='/api/v1/users/search'){
      const query=url.searchParams.get('query')||'';state.searches.push(query);
      if(query==='slow fixture')await state.slow.hold;
      if(query==='failure fixture'&&state.failSearch)return route.fulfill({status:400,json:{success:false,message:'Fixture search temporarily unavailable'}});
      const users=query==='matched fixture'||query==='failure fixture'?[matched]:query==='slow fixture'?[{...matched,displayName:'Stale Slow Result'}]:[];
      try{return await route.fulfill({json:{success:true,data:{users}}});}catch{return;}
    }
    if(url.pathname.includes('/expenses/trip/'))return route.fulfill({json:{success:true,data:{items:[],expenses:[],pagination:{page:1,totalPages:1,total:0}}}});
    return route.fulfill({json:{success:true,data:{}}});
  });
  const openMembers=async()=>{await page.goto('/trips/'+tripId);await page.getByRole('tab',{name:'Members'}).click();};
  const openInbox=async()=>{await page.goto('/invitations');await page.getByRole('tab',{name:/Join Requests/}).click();};
  return {state,openMembers,openInbox};
}

test('WAK-40 distinct named and unnamed requests, updated name, approve/reject terminal outcomes on both surfaces',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Use local-only fixture');
  const {state,openMembers,openInbox}=await fixture(context,page);
  await openMembers();
  await expect(page.getByText('Pending Join Requests (2)')).toBeVisible();
  await expect(page.getByText('Fixture Named',{exact:true})).toBeVisible();
  await expect(page.getByText('Requester name unavailable',{exact:true})).toBeVisible();
  await expect(page.getByText('private-unnamed@example.test')).toHaveCount(0);
  await openInbox();
  await expect(page.getByText('Fixture Named',{exact:true})).toBeVisible();
  await expect(page.getByText('Requester name unavailable',{exact:true})).toBeVisible();
  await expect(page.getByText('private-unnamed@example.test')).toHaveCount(0);
  state.requests[0].userName='Fixture Renamed';
  await page.reload();await page.getByRole('tab',{name:/Join Requests/}).click();
  await expect(page.getByText('Fixture Renamed',{exact:true})).toBeVisible();
  await expect(page.getByText('Fixture Named',{exact:true})).toHaveCount(0);
  await openMembers();
  await expect(page.getByText('Fixture Renamed',{exact:true})).toBeVisible();
  state.holdDecision=true;
  await page.getByRole('button',{name:'Approve',exact:true}).first().click();
  await expect(page.getByRole('button',{name:'Approve',exact:true}).last()).toBeDisabled();
  await expect(page.getByRole('button',{name:'Decline',exact:true}).last()).toBeDisabled();
  state.decision.release();
  await expect(page.getByText('Pending Join Requests (1)')).toBeVisible();
  await expect(page.getByText('Fixture Renamed',{exact:true})).toBeVisible();
  await expect(page.getByText('Your crew · 2')).toBeVisible();
  await expect(page.getByText('Member',{exact:true}).first()).toBeVisible();
  await openInbox();
  await expect(page.getByText('Fixture Renamed',{exact:true})).toHaveCount(0);
  await expect(page.getByText('Requester name unavailable',{exact:true})).toBeVisible();
  state.decision=gate();
  await page.getByRole('button',{name:'Reject',exact:true}).click();
  await expect(page.getByRole('button',{name:'Approve',exact:true})).toBeDisabled();
  state.decision.release();
  await expect(page.getByText('No pending join requests')).toBeVisible();
  await openMembers();
  await expect(page.getByText(/Pending Join Requests/)).toHaveCount(0);
  await expect(page.getByText('Requester name unavailable')).toHaveCount(0);
  await expect(page.getByText('Your crew · 2')).toBeVisible();
  await expect(page.getByText('Fixture Renamed',{exact:true})).toBeVisible();
  await expect(page.getByText('Member',{exact:true}).first()).toBeVisible();
  expect(state.decisions).toEqual(['request-named:approve','request-unnamed:reject']);
  expect(state.unexpectedWrites).toEqual([]);
});

test('WAK-INV-SEARCH-001 accessible matched/no-match/debounce/slow/error/retry, no invitation or member write',async({page,context,baseURL})=>{
  test.skip(baseURL!==LOCAL,'Use local-only fixture');
  const {state,openMembers,openInbox}=await fixture(context,page);
  await openMembers();
  await page.getByRole('button',{name:'Add Member',exact:true}).first().click();
  const modal=page.getByRole('dialog',{name:'Invite & Add Members'});
  const input=modal.getByRole('textbox',{name:'Search users by name or email'});
  await expect(modal.getByText(/Type at least 2 characters/)).toBeVisible();
  await input.fill('x');await expect(modal.getByText('Enter at least 2 characters to search.')).toBeVisible();
  await input.fill('no match fixture');await expect(modal.getByText(/No matching users found/)).toBeVisible();
  await input.fill('slow fixture');await expect(modal.getByText('Searching users…')).toBeVisible();
  await expect.poll(()=>state.searches.includes('slow fixture')).toBe(true);
  await input.fill('intermediate fixture');await input.fill('matched fixture');
  await expect(modal.getByText('Fixture Matched',{exact:true})).toBeVisible();
  await expect(modal.getByText('1 matching user found.')).toBeVisible();
  state.slow.release();
  await expect(modal.getByText('Stale Slow Result')).toHaveCount(0);
  expect(state.searches).not.toContain('intermediate fixture');
  await input.fill('failure fixture');
  await expect(modal.getByRole('alert')).toBeVisible();
  state.failSearch=false;
  await modal.getByRole('button',{name:'Retry search'}).click();
  await expect(modal.getByText('Fixture Matched',{exact:true})).toBeVisible();
  await expect(modal.getByRole('button',{name:'Add',exact:true})).toBeEnabled();
  // Never click Add. Central invite selection is also explicitly bound to current query.
  await openInbox();
  await page.getByRole('button',{name:'Send Invite',exact:true}).click();
  const send=page.getByRole('dialog',{name:'Send Trip Invitation'});
  const sendButton=send.getByRole('button',{name:'Send Invite',exact:true});
  await expect(sendButton).toBeDisabled();
  const traveler=send.getByRole('textbox',{name:'Search traveler by name or email'});
  await traveler.fill('matched fixture');
  await send.getByRole('button',{name:/Fixture Matched/}).click();
  await expect(sendButton).toBeEnabled();
  await traveler.fill('no match fixture');
  await expect(sendButton).toBeDisabled();
  await expect(send.getByText('No matching users found.')).toBeVisible();
  expect(state.decisions).toEqual([]);
  expect(state.unexpectedWrites).toEqual([]);
});
