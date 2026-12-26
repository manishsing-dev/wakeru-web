import test from 'node:test';
import assert from 'node:assert/strict';
import {
  confirmsPayerReport, formatReviewedPayerAmount, payerReportBody, payerReportReceipt,
  reviewPayerTransfer, reviewedPayerLinkProof, samePayerReview,
} from '../../src/lib/settlementPayerReview.ts';
const actors=new Set(['payer']);
const tx={_id:'txn',id:'txn',from:'payer',to:'recipient',amountBase:100,baseCurrency:'INR',claimId:null,version:3,status:'pending'};
const snapshot={tripId:'trip',baseCurrency:'INR',isStale:false};
const reviewed=()=>reviewPayerTransfer(tx,actors,'trip',snapshot,'settle')!;
test('reviewed payer exact actor, currency, amount, status, claim and version',()=>{
  const review=reviewed();assert.ok(review);assert.equal(review.balance,100);
  for(const patch of [{from:'other'},{to:'payer'},{claimId:undefined},{claimId:'fake'},{version:undefined},{version:0},{amountBase:0},{amountBase:0.001},{baseCurrency:undefined},{status:'confirmed'}])
    assert.equal(reviewPayerTransfer({...tx,...patch},actors,'trip',snapshot,'settle'),null);
  assert.equal(reviewPayerTransfer(tx,actors,'trip',{...snapshot,isStale:true},'settle'),null);
  assert.equal(reviewPayerTransfer(tx,actors,'trip',{...snapshot,tripId:'other'},'settle'),null);
  assert.equal(reviewPayerTransfer({...tx,status:'initiated',claimId:'claim_old',claimedAmountBase:1},actors,'trip',snapshot,'retry'),null);
  assert.ok(reviewPayerTransfer({...tx,status:'initiated',claimId:'claim_old',claimedAmountBase:100},actors,'trip',snapshot,'retry'));
  assert.equal(samePayerReview(review,{...review,version:4}),false);
  const kwd=reviewPayerTransfer({...tx,baseCurrency:'KWD',amountBase:0.003},actors,'trip',{...snapshot,baseCurrency:'KWD'},'settle')!;
  assert.equal(kwd.exponent,3);assert.ok(payerReportBody(kwd,'0.001'));assert.equal(payerReportBody(kwd,'0.0001'),null);
  const jpy=reviewPayerTransfer({...tx,baseCurrency:'JPY',amountBase:10},actors,'trip',{...snapshot,baseCurrency:'JPY'},'settle')!;
  assert.equal(payerReportBody(jpy,'1.0'),null);assert.ok(payerReportBody(jpy,'1'));
  const idr=reviewPayerTransfer({...tx,baseCurrency:'IDR',amountBase:0.01},actors,'trip',{...snapshot,baseCurrency:'IDR'},'settle')!;
  assert.match(formatReviewedPayerAmount(idr),/0\.01/);
  assert.equal(reviewPayerTransfer({...tx,baseCurrency:'ZZZ'},actors,'trip',{...snapshot,baseCurrency:'ZZZ'},'settle'),null);
});
test('exact submitted body and ack, no rounding or false completion',()=>{
  const review=reviewed(), body=payerReportBody(review,'12.34','cash','  fixture note ')!;
  assert.deepEqual(body,{claimId:null,version:3,paymentMethod:'cash',notes:'fixture note',partialAmount:12.34});
  for(const input of ['0','-1','0.001','101','1e1','Infinity'])assert.equal(payerReportBody(review,input),null);
  const row={...tx,version:4,status:'initiated',claimId:'claim_new',claimedAmountBase:12.34};
  assert.ok(confirmsPayerReport({transaction:row,settlement:snapshot},review,body,'settle'));
  for(const patch of [{claimId:null},{version:5},{amountBase:87.66},{claimedAmountBase:100},{claimedAmountBase:undefined},{baseCurrency:'USD'},{to:'other'},{status:'confirmed'},{id:'other'}])
    assert.equal(confirmsPayerReport({transaction:{...row,...patch},settlement:snapshot},review,body,'settle'),false);
  assert.equal(confirmsPayerReport({transaction:row},review,body,'settle'),false);
  assert.ok(confirmsPayerReport({transaction:{...row,claimedAmountBase:100}},review,payerReportBody(review,'')!,'retry'));
});
test('reviewed GET link fails closed with URI alone or mismatched proof/amount',()=>{
  const review=reviewed(),uri='upi://pay?pa=fixture%40test&am=100.00&cu=INR';
  const proof={upiDeepLink:uri,transactionId:tx._id,version:tx.version,claimId:null,baseCurrency:'INR',baseCurrencyExponent:2,amountBase:100,amountBaseMinor:'10000'};
  assert.equal(reviewedPayerLinkProof(proof,review),uri);
  assert.equal(reviewedPayerLinkProof({upiDeepLink:uri},review),null);
  for(const patch of [{claimId:undefined},{version:4},{amountBaseMinor:'100'},{upiDeepLink:uri.replace('100.00','99.99')},{upiDeepLink:uri+'&am=100'},{baseCurrencyExponent:0}])
    assert.equal(reviewedPayerLinkProof({...proof,...patch},review),null);
});
test('payer receipt survives uncertain same-version reload and account isolation without storing raw private details',async()=>{
  const store=new Map<string,string>();const storage={getItem:(key:string)=>store.get(key)??null,setItem:(key:string,value:string)=>{store.set(key,value);}};
  const review=reviewed(), body=payerReportBody(review,'10','cash','not persisted plaintext')!;
  const scope={userId:'payer',region:'IN'};
  const first=await payerReportReceipt(scope,review,body,'settle',storage);
  assert.ok('key' in first);assert.match(first.key,/^[a-f0-9-]{36}$/i);
  assert.deepEqual(await payerReportReceipt(scope,review,body,'settle',storage),first);
  assert.ok('error' in await payerReportReceipt(scope,review,{...body,partialAmount:20},'settle',storage));
  assert.ok('error' in await payerReportReceipt(scope,review,body,'retry',storage));
  assert.notDeepEqual(await payerReportReceipt({...scope,userId:'other'},review,body,'settle',storage),first);
  const next={...review,version:4};
  assert.notDeepEqual(await payerReportReceipt(scope,next,{...body,version:4},'settle',storage),first);
  const raw=JSON.stringify([...store.entries()]);
  for(const secret of ['not persisted plaintext','recipient','payer","','txn'])assert.ok(!raw.includes(secret));
});
