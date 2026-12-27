import assert from 'node:assert/strict';
import { it } from 'node:test';
import { draftReceiptContext, beginDraftAttempt, completeDraftAttempt, releaseDefinitivelyRejectedDraft } from '../../src/lib/vendorDraftReceipt.ts';
const scope={userId:'fixture-user',vendorId:'fixture-vendor',region:'IN'};
const storage=()=>{
  const data=new Map<string,string>();
  return {data,getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v)},removeItem:(k:string)=>{data.delete(k)}};
};
it('cross-reload exact receipt recovers the same key; different body and legacy uncertain replay fail closed',async()=>{
  const s=storage(),body={businessName:'Synthetic draft',contact:'fixture@example.test'};
  const c=await draftReceiptContext(scope,body);
  const first=beginDraftAttempt(c,true,s);
  const retry=beginDraftAttempt(await draftReceiptContext(scope,{contact:body.contact,businessName:body.businessName}),true,s);
  assert.equal(first.key,retry.key);assert.equal(retry.reused,true);
  assert.ok(!JSON.stringify([...s.data]).includes(body.contact));
  const changed=await draftReceiptContext(scope,{...body,businessName:'different'});
  assert.throws(()=>beginDraftAttempt(changed,true,s));
  assert.throws(()=>beginDraftAttempt(c,false,s));
  releaseDefinitivelyRejectedDraft(retry,{status:400},s);assert.equal(beginDraftAttempt(c,true,s).key,first.key);
  completeDraftAttempt(retry,s);
  const next=beginDraftAttempt(changed,true,s);assert.notEqual(next.key,first.key);
  completeDraftAttempt(next,s);
  assert.equal(beginDraftAttempt(c,true,s).key,first.key);
  const legacy=storage();
  beginDraftAttempt(c,false,legacy);
  assert.throws(()=>beginDraftAttempt(c,true,legacy));
});
it('only a first definite validation rejection releases a draft key; vendor/account/region isolated',async()=>{
  const s=storage(),c=await draftReceiptContext(scope,{name:'qa'});
  const first=beginDraftAttempt(c,true,s);releaseDefinitivelyRejectedDraft(first,{status:400},s);
  const retry=beginDraftAttempt(c,true,s);assert.notEqual(first.key,retry.key);
  releaseDefinitivelyRejectedDraft(retry,{status:503},s);
  assert.equal(beginDraftAttempt(c,true,s).key,retry.key);
  for(const other of [{...scope,userId:'other'},{...scope,vendorId:'other'},{...scope,region:'US'}]){
    const fresh=await draftReceiptContext(other,{name:'qa'});assert.notEqual(fresh.slot,c.slot);assert.notEqual(beginDraftAttempt(fresh,true,s).key,retry.key);
  }
});
