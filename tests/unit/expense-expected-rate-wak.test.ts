import test from 'node:test';
import assert from 'node:assert/strict';
import { isExpectedStopRate, isExpenseRateReviewConflict, reviewedDestinationRate, reviewedRateLabel, sameReviewedDestinationRate } from '../../src/components/expenses/expenseRateReview.ts';

test('WAKFX create proof includes only selected explicit pair and exact saved rate, including tiny and known identity',()=>{
  const proof=reviewedDestinationRate('idr',{_id:'idr',currency:'IDR',currentExchangeRate:0.005},'INR')!;
  assert.deepEqual(proof,{stopId:'idr',proof:{localCurrency:'IDR',baseCurrency:'INR',exchangeRate:0.005}});
  assert.equal(isExpectedStopRate(proof.proof),true);
  assert.equal(reviewedRateLabel(proof),'1 IDR = 0.005 INR');
  for(const bad of [undefined,0,NaN,Infinity,.000000001,1e10,0.005123456]){
    assert.equal(reviewedDestinationRate('idr',{_id:'idr',currency:'IDR',currentExchangeRate:bad},'INR'),null);
  }
  assert.equal(reviewedDestinationRate('idr',{_id:'another',currency:'IDR',currentExchangeRate:0.005},'INR'),null);
  assert.equal(reviewedDestinationRate('idr',{_id:'idr',currency:undefined,currentExchangeRate:1},'INR'),null);
  assert.equal(reviewedDestinationRate('idr',{_id:'idr',currency:'IDR',currentExchangeRate:0.005},undefined),null);
  const identity=reviewedDestinationRate('local',{_id:'local',currency:'INR'},'INR')!;
  assert.deepEqual(identity.proof,{localCurrency:'INR',baseCurrency:'INR',exchangeRate:1});
  assert.equal(reviewedDestinationRate('local',{_id:'local',currency:'INR',currentExchangeRate:2},'INR'),null);
  const tiny=reviewedDestinationRate('idr',{_id:'idr',currency:'IDR',currentExchangeRate:0.00000001},'INR')!;
  assert.equal(tiny.proof.exchangeRate,1e-8);
  assert.equal(reviewedRateLabel(tiny),'1 IDR = 0.00000001 INR');
  assert.equal(sameReviewedDestinationRate(proof,proof),true);
  assert.equal(sameReviewedDestinationRate(proof,{...proof,proof:{...proof.proof,exchangeRate:.006}}),false);
  assert.equal(sameReviewedDestinationRate(proof,{...proof,stopId:'other'}),false);
  assert.equal(sameReviewedDestinationRate(proof,null),false);
  assert.equal(isExpectedStopRate({...proof.proof,unknown:true}),false);
  assert.equal(isExpectedStopRate({localCurrency:'INR',baseCurrency:'INR',exchangeRate:2}),false);
});

test('WAKFX classify only exact current-rate HTTP409 for explicit draft review, not uncertain 503 or generic conflict',()=>{
  for(const code of ['EXPENSE_RATE_REVIEW_REQUIRED','INVALID_STOP_EXCHANGE_RATE'])assert.equal(isExpenseRateReviewConflict({status:409,code}),true);
  assert.equal(isExpenseRateReviewConflict({status:503,code:'EXPENSE_RATE_REVIEW_REQUIRED'}),false);
  assert.equal(isExpenseRateReviewConflict({status:409,code:'OTHER'}),false);
  assert.equal(isExpenseRateReviewConflict({status:400,code:'INVALID_EXPECTED_STOP_RATE'}),false);
  assert.equal(isExpenseRateReviewConflict(new Error('EXPENSE_RATE_REVIEW_REQUIRED')),false);
});
