import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exactSettlementHistoryAmount, settlementParticipantRole, verifiedContributionRows, verifiedContributionIds, contributionLabel } from '../../src/lib/settlementContributionLinks.ts';

test('roles are exact identity matches and ambiguous aliases never create personal debt', () => {
  const ids = new Set(['owner','fb-owner']);
  const misleadingDisplayName = {from:'other',to:'third',fromName:'Same Name'};
  assert.equal(settlementParticipantRole(misleadingDisplayName,ids),'observer');
  assert.equal(settlementParticipantRole({from:{firebaseUid:'fb-owner'},to:'third'},ids),'payer');
  assert.equal(settlementParticipantRole({from:'other',to:'owner'},ids),'receiver');
  assert.equal(settlementParticipantRole({from:' owner',to:'third'},ids),'observer');
  assert.equal(settlementParticipantRole({from:'owner',to:'fb-owner'},ids),'observer');
});
test('only unique exact explicit server links are shown and missing pages stay unknown', () => {
  const entries = [{_id:'x',id:'x',title:'Exact'},{_id:'other',title:'Same-name false link'},{_id:'y',title:'Second'},{_id:'ambiguous',id:'wrong',title:'Mismatch'}];
  assert.deepEqual(verifiedContributionRows(undefined,entries),{total:null,rows:[]});
  assert.deepEqual(verifiedContributionRows([],entries),{total:0,rows:[]});
  assert.deepEqual(verifiedContributionRows(['y','x','missing','ambiguous'],entries),{total:4,rows:[entries[2],entries[0]]});
  for (const invalid of [['x','x'],[' x'],['../x'],[123],Array(1),{},null]) assert.equal(verifiedContributionIds(invalid),null);
  assert.deepEqual(verifiedContributionRows(['x'],[entries[0],{_id:'x',title:'Conflicting copy'}]),{total:1,rows:[]});
  assert.equal(contributionLabel(null),'Expense links unavailable');
  assert.equal(contributionLabel(1),'1 linked expense');
});

test('history never infers a missing historical payment from the current balance', () => {
  for (const invalid of [undefined,null,'150',NaN,-1,Infinity]) assert.equal(exactSettlementHistoryAmount(invalid),null);
  assert.equal(exactSettlementHistoryAmount(150),150);
  assert.equal(exactSettlementHistoryAmount(0),0);
});
