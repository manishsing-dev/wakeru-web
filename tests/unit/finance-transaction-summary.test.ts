import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveFilteredTransactionSummary, type TransactionSummaryAmounts } from '../../src/lib/financeTransactionSummary.ts';

const values=(expense=0,income=0,lent=0,borrowed=0,repaid=0):TransactionSummaryAmounts=>({
  totalExpense:expense,totalIncome:income,netAmount:income-expense,totalLent:lent,totalBorrowed:borrowed,totalRepaid:repaid,
});
const INR=values(800,300,12,7,2), USD=values(20,200,3,4,5);
const mixed={baseCurrency:'INR',...values(820,500),byCurrency:{INR,USD}};
test('filtered mixed totals do not trust legacy nominal scalars or missing FX',()=>{
  const historical=resolveFilteredTransactionSummary(mixed,100);
  assert.equal(historical.status,'unavailable');
  assert.equal(historical.combined,null);
  assert.deepEqual(historical.groups,[{currency:'INR',amounts:INR},{currency:'USD',amounts:USD}]);
  const missing=resolveFilteredTransactionSummary({...mixed,totalExpense:null,totalIncome:null,netAmount:null,
    totalLent:null,totalBorrowed:null,totalRepaid:null,normalization:{status:'unavailable',baseCurrency:'INR',reason:'missing_or_stale_fx'}},100);
  assert.deepEqual(missing,historical);
});
test('a verified single group retains its actual denomination, signed net and lending fields',()=>{
  const summary=resolveFilteredTransactionSummary({baseCurrency:'INR',...values(20,200),byCurrency:{USD}},2);
  assert.equal(summary.status,'single_currency');
  assert.deepEqual(summary.combined,{currency:'USD',amounts:USD});
});
test('only a complete converted summary with positive rates for every denomination can display a combined total',()=>{
  const converted={...mixed,...values(2480,17100,264,343,422),
    normalization:{status:'converted',baseCurrency:'INR',source:'cache',rateDate:'2026-12-25',fetchedAt:'2026-12-26T12:00:00Z',rates:{INR:1,USD:84},providerQuotes:{INR:1,USD:1/84}}};
  const result=resolveFilteredTransactionSummary(converted,100);
  assert.equal(result.status,'converted');
  assert.deepEqual(result.combined,{currency:'INR',amounts:values(2480,17100,264,343,422)});
  assert.equal(result.source,'cache');
  assert.equal(result.rateDate,'2026-12-25');
  for(const variant of [
    {...converted,totalIncome:null},
    {...converted,normalization:{...converted.normalization,rates:{INR:1}}},
    {...converted,normalization:{...converted.normalization,rates:{INR:1,USD:0}}},
    {...converted,normalization:{...converted.normalization,rates:{INR:2,USD:84}}},
    {...converted,normalization:{...converted.normalization,fetchedAt:'invalid-date'}},
    {...converted,normalization:{...converted.normalization,rateDate:'2026-02-31'}},
    {...converted,normalization:{...converted.normalization,source:'unknown'}},
    {...converted,normalization:{...converted.normalization,baseCurrency:'USD'}},
  ])assert.equal(resolveFilteredTransactionSummary(variant,100).combined,null);
});
test('known zero requires a complete explicit empty summary and matching count',()=>{
  const empty={baseCurrency:'INR',...values(),byCurrency:{},normalization:{status:'empty',baseCurrency:'INR'}};
  assert.equal(resolveFilteredTransactionSummary(empty,0).status,'empty');
  for(const variant of [undefined,{baseCurrency:'INR',...values()}, {...empty,netAmount:null},{...empty,totalExpense:5}]){
    assert.equal(resolveFilteredTransactionSummary(variant,0).combined,null);
  }
  assert.equal(resolveFilteredTransactionSummary(empty,2).combined,null);
});
test('unknown or corrupt group values never become a zero or relabeled amount',()=>{
  for(const groups of [{INR:{...INR,totalExpense:null}},{USD:{...USD,totalLent:Infinity}},{bad:USD}]){
    const result=resolveFilteredTransactionSummary({...mixed,byCurrency:groups},2);
    assert.equal(result.combined,null);assert.equal(result.groups.length,0);
  }
});
