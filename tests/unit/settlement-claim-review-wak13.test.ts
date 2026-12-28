import test from 'node:test';
import assert from 'node:assert/strict';
import { QueryClient } from '@tanstack/react-query';
import { confirmsReviewedReversal, isExactReversalActor, isExactSettlementParticipant, reviewSettlementReversal, reviewedClaimId, reversalReceipt } from '../../src/lib/settlementClaimReview.ts';
import { applyClaimWithdrawals, applyCommittedClaimWithdrawal, knownClaimWithdrawals } from '../../src/lib/settlementClaimNotifications.ts';
import { notificationListKey, notificationUnreadKey } from '../../src/lib/notificationReview.ts';
import { getActiveQueryScopeRevision, setActiveQueryScope } from '../../src/lib/queryScope.ts';

const tx={_id:'txn',from:'owner',to:'recipient',fromName:'Same Display Name',status:'initiated',claimId:'claim_A',version:7};
const actorIds=new Set(['owner']);
const reviewed={tripId:'trip',transactionId:'txn',claimId:'claim_A',version:7};
const scope={userId:'owner',region:'IN'};
const receipt1='9b9da435-0106-4a72-8c4c-a3ede4b2edcb',receipt2='a7852713-2201-4a28-943a-cfd66c4bde9e';
const closure={accountId:'owner',tripId:'trip',transactionId:'txn',claimId:'claim_A'};
const notice=(id:string,claimId='claim_A',transactionId='txn',tripId='trip',userId='owner')=>({_id:id,id,userId,type:'SETTLEMENT_REQUEST',title:id,message:'Fixture',isRead:false,isActionable:true,actionButtons:[{label:'Confirm',action:'confirm_payment'}],createdAt:'2026-12-26',data:{tripId,transactionId,claimId,claimStatus:'pending_confirmation'}});

test('WAK13 exact current reviewed claim and version only; legacy null explicit, omitted unknown, no display-name inference',()=>{
  assert.deepEqual(reviewSettlementReversal(tx,actorIds,'trip','trip'),reviewed);
  assert.equal(reviewSettlementReversal({...tx,status:'confirmed'},actorIds,'trip','trip'),null);
  assert.equal(reviewSettlementReversal(tx,new Set(['Same Display Name']),'trip','trip'),null);
  assert.equal(isExactSettlementParticipant({...tx,from:{displayName:'owner'}},actorIds),false);
  assert.equal(reviewSettlementReversal(tx,actorIds,'other','trip'),null);
  for(const claimId of [undefined,'',' malformed','name','txn','claim_']){
    assert.equal(reviewedClaimId({...tx,claimId}),undefined);
    assert.equal(reviewSettlementReversal({...tx,claimId},actorIds,'trip','trip'),null);
  }
  for(const version of [undefined,'7',0,1.5,Infinity]){
    assert.equal(reviewSettlementReversal({...tx,version},actorIds,'trip','trip'),null);
  }
  assert.deepEqual(reviewSettlementReversal({...tx,status:'disputed',claimId:null},actorIds,'trip','trip'),{...reviewed,claimId:null});
  assert.equal(reviewedClaimId({version:7}),undefined);
});
test('WAK-UPI-01 only the exact payer may withdraw a reported claim',()=>{
  const receiver=new Set(['recipient']);
  const observer=new Set(['admin']);
  assert.equal(isExactReversalActor(tx,actorIds),true);
  for(const actor of [receiver,observer]){
    assert.equal(isExactReversalActor(tx,actor),false);
    assert.equal(reviewSettlementReversal(tx,actor,'trip','trip'),null);
    assert.equal(reviewSettlementReversal({...tx,status:'disputed'},actor,'trip','trip'),null);
  }
  assert.equal(reviewSettlementReversal({...tx,status:'initiated',claimId:null},receiver,'trip','trip'),null);
  assert.equal(reviewSettlementReversal({...tx,status:'disputed',claimId:null},receiver,'trip','trip')?.claimId,null);
  assert.equal(isExactReversalActor({...tx,status:'disputed',claimId:undefined},receiver),false);
});
test('WAK13 response must explicitly identify same closed claim and pending committed transaction',()=>{
  const data={closedClaimId:'claim_A',transaction:{_id:'txn',status:'PENDING'},settlement:{tripId:'trip'}};
  assert.equal(confirmsReviewedReversal(data,reviewed),true);
  for(const variant of [
    {...data,closedClaimId:'claim_B'},{...data,closedClaimId:null},{...data,closedClaimId:undefined},
    {...data,transaction:{_id:'different',status:'pending'}},{...data,transaction:{_id:'txn',status:'initiated'}},
    {...data,settlement:{tripId:'other'}},undefined,
  ])assert.equal(confirmsReviewedReversal(variant,reviewed),false);
  assert.equal(confirmsReviewedReversal({...data,closedClaimId:null},{...reviewed,claimId:null}),true);
});
test('WAK13 mounted uncertain retry uses one UUIDv4, rotates on reviewed identity/version/account change',()=>{
  const first=reversalReceipt(null,scope,reviewed,()=>receipt1);
  assert.equal(first?.key,receipt1);
  assert.equal(reversalReceipt(first,scope,reviewed,()=>receipt2)?.key,receipt1);
  assert.equal(reversalReceipt(first,scope,{...reviewed,claimId:'claim_B',version:8},()=>receipt2)?.key,receipt2);
  assert.equal(reversalReceipt(first,{...scope,userId:'recipient'},reviewed,()=>receipt2)?.key,receipt2);
  assert.equal(reversalReceipt(null,scope,reviewed,()=>undefined),null);
  assert.equal(reversalReceipt(null,scope,reviewed,()=> 'txn_7'),null);
});
test('WAK13 closed cached notice only matches exact account+trip+transaction+claim; duplicate variant cannot double decrement',()=>{
  const original={unreadCount:5,notifications:[notice('old'),notice('replacement','claim_B'),notice('other-txn','claim_A','txn-other'),notice('other-trip','claim_A','txn','other'),notice('other-account','claim_A','txn','trip','recipient')]};
  const a=applyClaimWithdrawals(original,[closure]);
  assert.deepEqual(a.unreadIds,['old']);assert.equal(a.payload.unreadCount,4);
  assert.equal(a.payload.notifications[0].isActionable,false);assert.equal(a.payload.notifications[0].isRead,true);
  assert.equal(a.payload.notifications[0].data.claimStatus,'withdrawn');
  assert.deepEqual(a.payload.notifications[0].actionButtons,[]);
  assert.deepEqual(a.payload.notifications.slice(1),original.notifications.slice(1));
  const b=applyClaimWithdrawals(a.payload,[closure]);
  assert.equal(b.payload.unreadCount,4);assert.equal(b.unreadIds.length,0);
});
test('WAK13 scoped query cache patches matching lists and one header decrement, stale GET guard and other accounts safe',async()=>{
  const qc=new QueryClient({defaultOptions:{queries:{gcTime:Infinity}}});
  try{
    setActiveQueryScope('owner','IN');
    const scoped={...scope,revision:getActiveQueryScopeRevision()};
    const key1=notificationListKey(scoped,{page:1,limit:50}),key2=notificationListKey(scoped,{unreadOnly:true,page:1,limit:50});
    const other=notificationListKey({...scoped,userId:'recipient'},{page:1,limit:50}),unreadKey=notificationUnreadKey(scoped);
    const payload={notifications:[notice('old'),notice('new','claim_B')],unreadCount:2};
    qc.setQueryData(key1,payload);qc.setQueryData(key2,payload);qc.setQueryData(other,{notifications:[notice('other','claim_A','txn','trip','recipient')],unreadCount:1});
    qc.setQueryData(unreadKey,2);
    await applyCommittedClaimWithdrawal(qc,scope,closure);
    assert.equal(qc.getQueryData(unreadKey),1);
    assert.equal(qc.getQueryData<typeof payload>(key1)?.unreadCount,1);
    assert.equal(qc.getQueryData<typeof payload>(key2)?.unreadCount,1);
    assert.equal(qc.getQueryData<typeof payload>(other)?.notifications[0].isActionable,true);
    const stale=applyClaimWithdrawals(payload,knownClaimWithdrawals(qc,scope));
    assert.equal(stale.payload.notifications[0].isActionable,false);
    assert.equal(stale.payload.notifications[1].isActionable,true);
    assert.equal(stale.payload.unreadCount,1);
    await applyCommittedClaimWithdrawal(qc,scope,closure);
    assert.equal(qc.getQueryData(unreadKey),1);
    setActiveQueryScope('recipient','IN');
    await applyCommittedClaimWithdrawal(qc,scope,closure);
    assert.equal(qc.getQueryData<typeof payload>(other)?.notifications[0].isActionable,true);
    qc.clear();assert.equal(knownClaimWithdrawals(qc,scope).length,0);
  }finally{qc.clear();setActiveQueryScope(null,'IN');}
});
