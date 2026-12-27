import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectAnalyticsPeriod, finiteAmount } from '../../src/lib/analyticsCurrency.ts';

const usd={currency:'USD',summary:{baseCurrency:'USD',totalSpent:150,totalExpenses:2},categories:[{category:'food',totalAmount:150}],monthlySpending:[{month:'2026-12',totalAmount:150}]};
const inr={currency:'INR',summary:{baseCurrency:'INR',totalSpent:1000,totalExpenses:1},categories:[{category:'transport',totalAmount:1000}],monthlySpending:[]};
const mixed={currency:null,summary:{baseCurrency:null,totalSpent:null,totalExpenses:3},byCurrency:[usd,inr],categories:[]};
test('mixed user analytics selects an independent currency; never sums or substitutes other groups',()=>{
  const selected=selectAnalyticsPeriod(mixed,'user','INR');
  assert.equal(selected.mixed,true);
  assert.equal(selected.currency,'INR');
  assert.deepEqual(selected.selected,inr);
  assert.equal(selected.totalExpenses,1);
  assert.deepEqual(selected.groups.map(group=>[group.currency,group.totalSpent]),[['USD',150],['INR',1000]]);
  assert.equal(selectAnalyticsPeriod(mixed,'user','JPY').currency,'USD');
  assert.equal(selectAnalyticsPeriod({...mixed,byCurrency:[usd,usd]},'user').status,'unavailable');
});
test('yearly groups use their own currency and no other period data',()=>{
  const yearUSD={currency:'USD',totalSpent:20,totalExpenses:1,monthlyBreakdown:[{month:1,totalAmount:20}]};
  const yearINR={currency:'INR',totalSpent:0,totalExpenses:2,monthlyBreakdown:[{month:2,totalAmount:0}]};
  const year={currency:null,totalSpent:null,totalExpenses:3,byCurrency:[yearUSD,yearINR]};
  assert.deepEqual(selectAnalyticsPeriod(year,'yearly','INR').selected,yearINR);
  assert.deepEqual(selectAnalyticsPeriod(year,'yearly','USD').selected,yearUSD);
  assert.equal(selectAnalyticsPeriod({currency:null,totalSpent:0,totalExpenses:0,byCurrency:[]},'yearly','INR').status,'empty');
  assert.equal(selectAnalyticsPeriod({currency:null,totalSpent:null,totalExpenses:0,byCurrency:[]},'yearly').status,'unavailable');
});
test('known empty zero, single legacy currency and unknown monetary values remain distinct',()=>{
  const empty=selectAnalyticsPeriod({summary:{baseCurrency:null,totalSpent:0,totalExpenses:0},byCurrency:[]},'user');
  assert.equal(empty.status,'empty');assert.equal(empty.totalExpenses,0);assert.equal(empty.currency,null);
  assert.equal(selectAnalyticsPeriod(usd,'user').currency,'USD');
  assert.equal(selectAnalyticsPeriod({summary:{baseCurrency:null,totalSpent:100,totalExpenses:1}},'user').status,'unavailable');
  assert.equal(selectAnalyticsPeriod(undefined,'user').status,'unavailable');
  assert.equal(finiteAmount(null),null);assert.equal(finiteAmount(0),0);assert.equal(finiteAmount(NaN),null);
});
