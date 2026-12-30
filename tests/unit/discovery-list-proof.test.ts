import test from 'node:test';
import assert from 'node:assert/strict';
import { verifiedDiscoveryList, sameDiscoveryListScope, discoveryListScope } from '../../src/lib/discoveryListProof.ts';

const row = {id:'fixture-business',regionCode:'IN',businessName:'Fixture listing'};
test('only canonical success and the exact requested region constitute discovery list evidence', () => {
  assert.deepEqual(verifiedDiscoveryList({success:true,data:[row],meta:{total:1}},'IN'),[row]);
  assert.deepEqual(verifiedDiscoveryList({success:true,data:[]},'SEA'),[]);
  for (const invalid of [
    null,[],[row],{data:[row]},{success:'true',data:[row]},{success:false,data:[row]},
    {success:true,data:null},{success:true,data:{businesses:[row]}},{success:true,businesses:[row]},
    {success:true,data:[null]},{success:true,data:[{regionCode:'IN'}]},
    {success:true,data:[{...row,id:'  '}]},{success:true,data:[{...row,id:'a'.repeat(129)}]},
    {success:true,data:[{...row,regionCode:'in'}]},
    {success:true,data:[row,{...row,id:'foreign-id',regionCode:'US'}]}
  ]) assert.equal(verifiedDiscoveryList(invalid,'IN'),null);
  assert.equal(verifiedDiscoveryList({success:true,data:[]},'UNVERIFIED'),null);
});
test('scope fence includes anonymous, exact account, uppercase region and generation', () => {
  const a={userId:'anon',region:'IN',revision:1};
  assert.equal(sameDiscoveryListScope(a,{...a}),true);
  assert.equal(sameDiscoveryListScope(a,{...a,userId:'user'}),false);
  assert.equal(sameDiscoveryListScope(a,{...a,region:'EU'}),false);
  assert.equal(sameDiscoveryListScope(a,{...a,revision:2}),false);
  assert.equal(sameDiscoveryListScope({...a,region:'UNVERIFIED'},{...a,region:'UNVERIFIED'}),false);
});

test('anonymous hydrated region choice never substitutes a signed-in authoritative region', () => {
  assert.deepEqual(discoveryListScope({userId:'anon',region:'IN',revision:9},'EU'),{userId:'anon',region:'EU',revision:9});
  assert.deepEqual(discoveryListScope({userId:'anon',region:'UNVERIFIED',revision:10},'SEA'),{userId:'anon',region:'SEA',revision:10});
  assert.deepEqual(discoveryListScope({userId:'user',region:'UNVERIFIED',revision:10},'SEA'),{userId:'user',region:'UNVERIFIED',revision:10});
});
