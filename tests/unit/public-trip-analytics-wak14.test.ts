import test from 'node:test';
import assert from 'node:assert/strict';
import { formatPublicAnalyticsAmount, loadPublicTripAnalyticsForScope, parsePublicTripAnalytics, sourceCurrencySummary } from '../../src/lib/publicTripAnalytics.ts';
import { setActiveQueryScope } from '../../src/lib/queryScope.ts';

const scope='active_public_expense_rows';
function mixed(){
  const bucket={totalLocal:null,localCurrency:null,localByCurrency:{JPY:200,KWD:3},totalBase:300,totalAmount:300,total:300,count:2};
  return {baseCurrency:'INR',baseCurrencyExponent:2,scope,overall:{totalExpenses:2,totalSpent:300,avgExpense:150,maxExpense:200,minExpense:100},
    byCategory:[{...bucket,_id:'food',category:'food',avgAmount:150}],dailyTrend:[{...bucket,_id:'2026-12-01',date:'2026-12-01'}],
    byMember:[{_id:'synthetic-payer',paidByName:'Never used by client',count:2,totalPaid:300,avgExpense:150}],
    topDay:{_id:'2026-12-01',total:300},vsBudget:{budget:1000,spent:300,remaining:700,percentUsed:30}};
}
function empty(baseCurrency='KWD',baseCurrencyExponent=3){
  return {baseCurrency,baseCurrencyExponent,scope,overall:{totalExpenses:0,totalSpent:0,avgExpense:0,maxExpense:0,minExpense:0},
    byCategory:[],dailyTrend:[],byMember:[],topDay:null,vsBudget:{budget:1000,spent:0,remaining:1000,percentUsed:0}};
}
function small(baseCurrency:string,baseCurrencyExponent:number,amount:number){
  const b={totalLocal:amount,localCurrency:baseCurrency,localByCurrency:{[baseCurrency]:amount},totalBase:amount,totalAmount:amount,total:amount,count:1};
  return {baseCurrency,baseCurrencyExponent,scope,overall:{totalExpenses:1,totalSpent:amount,avgExpense:amount,maxExpense:amount,minExpense:amount},
    byCategory:[{...b,_id:'food',category:'food',avgAmount:amount}],dailyTrend:[{...b,_id:'2026-12-01',date:'2026-12-01'}],
    byMember:[{_id:'synthetic-payer',count:1,totalPaid:amount,avgExpense:amount}],topDay:{_id:'2026-12-01',total:amount},vsBudget:null};
}

test('WAK14 public analytics explicit scope, complete exact base totals and source-currency groups; no private member data returned',()=>{
  const report=parsePublicTripAnalytics(mixed())!;
  assert.equal(report.baseCurrency,'INR');assert.equal(report.baseCurrencyExponent,2);
  assert.equal(report.totalExpenses,2);assert.equal(report.totalSpent,300);
  assert.equal(report.categories[0].totalBase,300);assert.equal(report.days[0].totalBase,300);
  assert.equal(report.categories[0].totalLocal,null);
  assert.equal(sourceCurrencySummary(report.categories[0]),'JPY 200 · KWD 3');
  assert.equal(formatPublicAnalyticsAmount(report.totalSpent,report),'₹300.00');
  assert.equal('byMember' in report,false);
  assert.equal('paidByName' in report,false);
});

test('WAK14 older scope/currency, conflicting data and aliases, mixed raw local total and incomplete groups fail unavailable',()=>{
  for(const make of [
    ()=>({...mixed(),scope:undefined}),()=>({...mixed(),baseCurrency:undefined}),()=>({...mixed(),baseCurrencyExponent:undefined}),
    ()=>({...mixed(),scope:'shared_nonarchived'}),
    ()=>({...mixed(),byCategory:[]}),()=>({...mixed(),dailyTrend:[]}),()=>({...mixed(),byMember:[]}),
    ()=>{const p=mixed();p.byCategory[0].totalBase=299;return p;},
    ()=>{const p=mixed();p.dailyTrend[0].totalAmount=100;return p;},
    ()=>{const p=mixed();p.byCategory[0].count=1;return p;},
    ()=>{const p=mixed();return {...p,byCategory:[{...p.byCategory[0],totalLocal:203,localCurrency:'INR'}]};},
    ()=>{const p=mixed();p.overall.totalSpent=300.001;return p;},
    ()=>{const p=mixed();p.dailyTrend[0].localByCurrency={JPY:201,KWD:3};return p;},
    ()=>{const p=mixed();p.vsBudget.spent=9999;return p;},
    ()=>{const p=mixed();p.topDay.total=999;return p;},
  ])assert.equal(parsePublicTripAnalytics(make()),null);
});

test('WAK14 exact zero is distinct from unavailable, explicit KWD three/JPY zero exponent',()=>{
  const e=parsePublicTripAnalytics(empty())!;assert.equal(e.totalSpent,0);assert.equal(e.totalExpenses,0);assert.deepEqual(e.days,[]);
  assert.match(formatPublicAnalyticsAmount(0,e),/0\.000/);
  const kwd=parsePublicTripAnalytics(small('KWD',3,0.003))!;
  assert.equal(kwd.totalSpent,0.003);assert.match(formatPublicAnalyticsAmount(kwd.totalSpent,kwd),/0\.003/);
  const jpy=parsePublicTripAnalytics(small('JPY',0,1))!;
  assert.equal(jpy.totalSpent,1);assert.match(formatPublicAnalyticsAmount(jpy.totalSpent,jpy),/1$/);
  assert.equal(parsePublicTripAnalytics(small('JPY',0,0.01)),null);
  const zeroRow=parsePublicTripAnalytics(small('KWD',3,0))!;
  assert.equal(zeroRow.totalExpenses,1);assert.equal(zeroRow.totalSpent,0);
});

test('WAK14 delayed public report rejected when active account or region changes, current known zero only',async()=>{
  const accountA={userId:'account-a',region:'IN'},accountB={userId:'account-b',region:'IN'};
  try{
    setActiveQueryScope(accountA.userId,accountA.region);
    let release:(value:unknown)=>void=()=>{};
    const request=new Promise<unknown>(resolve=>{release=resolve;});
    const prior=loadPublicTripAnalyticsForScope(accountA,()=>request);
    setActiveQueryScope(accountB.userId,accountB.region);
    release({success:true,data:mixed()});
    await assert.rejects(prior,/Account or region changed/);
    const current=await loadPublicTripAnalyticsForScope(accountB,async()=>({success:true,data:empty()}));
    assert.equal(current.totalSpent,0);
    await assert.rejects(loadPublicTripAnalyticsForScope(accountA,async()=>({success:true,data:mixed()})),/Sign in/);
    const later=loadPublicTripAnalyticsForScope(accountB,async()=>({success:true,data:mixed()}));
    setActiveQueryScope(accountB.userId,'US');
    await assert.rejects(later,/Account or region changed/);
  }finally{setActiveQueryScope(null,'IN');}
});
