import test from 'node:test';
import assert from 'node:assert/strict';
import {recordedMinor,reservationPriceGroups,verifiedKycReview,verifiedInvoiceReview,verifiedPayoutSettingsReview,payoutRecordedBalances,dashboardRecordedWallet} from '../../src/lib/payoutReviewProof.ts';

test('WAK payout grouped reservation prices remain separate recorded denominations, no legacy/malformed totals',()=>{
  const groups={completed:[{currency:'JPY',currencyExponent:0,amountMinor:1500,count:1},{currency:'KWD',currencyExponent:3,amountMinor:1234,count:2},{currency:null,currencyExponent:null,amountMinor:null,count:1}],upcoming:[],month:[]};
  const value={vendorAccountId:'vendor',regionCode:'IN',summary:{reservationValueBasis:'recorded_reservation_prices_not_verified_payment',reservationValuesByCurrency:groups}};
  assert.deepEqual(reservationPriceGroups(value,'vendor','IN'),groups);
  assert.equal(reservationPriceGroups(value,'other','IN'),null);
  assert.equal(reservationPriceGroups(value,'vendor','US'),null);
  assert.equal(reservationPriceGroups({summary:{completedEarningsMinor:2734}},'vendor','IN'),null);
  assert.equal(reservationPriceGroups({...value,summary:{...value.summary,reservationValuesByCurrency:{...groups,completed:[{...groups.completed[0],currencyExponent:2}]}}},'vendor','IN'),null);
  const unknownKnown={...value,summary:{...value.summary,reservationValuesByCurrency:{...groups,completed:[{currency:'JPY',currencyExponent:0,amountMinor:null,count:2}]}}};
  assert.deepEqual(reservationPriceGroups(unknownKnown,'vendor','IN')?.completed,[{currency:'JPY',currencyExponent:0,amountMinor:null,count:2}]);
  assert.equal(recordedMinor(null,'INR'),null);
  assert.equal(recordedMinor('0','JPY')?.minor,0);
  assert.equal(recordedMinor('1234','KWD')?.exponent,3);
});
test('WAK admin KYC review and invoice acknowledgement require exact recorded identity and review-only proof',()=>{
  const kyc={success:true,data:{id:'account',regionCode:'IN',kycStatus:'VERIFIED',payoutsEnabled:false,providerVerificationStatus:'review_required'}};
  assert.equal(verifiedKycReview(kyc,'account','IN','VERIFIED'),true);
  assert.equal(verifiedKycReview({...kyc,data:{...kyc.data,payoutsEnabled:true}},'account','IN','VERIFIED'),false);
  assert.equal(verifiedKycReview(kyc,'other','IN','VERIFIED'),false);
  const invoice={success:true,data:{id:'inv',invoiceNumber:'QA-1',payoutBatchId:'batch',vendorAccountId:'vendor',regionCode:'IN',status:'issued',paymentReceiptStatus:'review_required'}};
  assert.deepEqual(verifiedInvoiceReview(invoice,'batch','vendor','IN'),{kind:'issued',invoiceNumber:'QA-1'});
  assert.deepEqual(verifiedInvoiceReview({...invoice,data:{...invoice.data,status:'paid'}},'batch','vendor','IN'),{kind:'historical',invoiceNumber:'QA-1'});
  assert.equal(verifiedInvoiceReview(invoice,'other','vendor','IN'),null);
  assert.equal(verifiedInvoiceReview({...invoice,data:{...invoice.data,paymentReceiptStatus:'verified'}},'batch','vendor','IN'),null);
  const payout={success:true,data:{vendorAccountId:'vendor',regionCode:'IN',payoutAccount:{vendorAccountId:'vendor',regionCode:'IN',providerVerificationStatus:'review_required',bankName:'Fixture bank',accountNumberLast4:'1234'}}};
  assert.equal(verifiedPayoutSettingsReview(payout,'vendor','IN',{bankName:'Fixture bank',accountNumber:'1234'}),true);
  assert.equal(verifiedPayoutSettingsReview(payout,'vendor','IN',{bankName:'other'}),false);
});

test('WAK payout balances require an actual owned account and explicit recorded denomination, never legacy zero',()=>{
  const value={vendorAccountId:'vendor',regionCode:'US',payoutAccount:{vendorAccountId:'vendor',regionCode:'US',payoutCurrency:'USD'},summary:{currency:'USD',balanceEvidence:'recorded_ledger_only',walletBalanceMinor:'0',pendingEscrowMinor:null}};
  assert.deepEqual(payoutRecordedBalances(value,'vendor','US'),{wallet:{currency:'USD',minor:0,exponent:2},escrow:null});
  assert.equal(payoutRecordedBalances({...value,payoutAccount:null},'vendor','US'),null);
  assert.equal(payoutRecordedBalances({...value,summary:{...value.summary,currency:'INR'}},'vendor','US'),null);
  assert.equal(payoutRecordedBalances({walletBalanceMinor:'0',currency:'INR'},'vendor','US'),null);
  assert.equal(payoutRecordedBalances(value,'other','US'),null);
});

test('WAK dashboard legacy wallet default cannot establish current owner account denomination or zero',()=>{
  const actual={vendorAccountId:'vendor',regionCode:'US',accountStatus:'recorded',balanceEvidence:'recorded_ledger_only',currency:'JPY',payoutCurrency:'JPY',currencyExponent:0,walletBalanceMinor:'0',pendingEscrowMinor:'1500'};
  assert.deepEqual(dashboardRecordedWallet(actual,'vendor','US'),{wallet:{currency:'JPY',minor:0,exponent:0},escrow:{currency:'JPY',minor:1500,exponent:0}});
  assert.equal(dashboardRecordedWallet({vendorAccountId:'vendor',currency:'INR',walletBalanceMinor:'0',pendingEscrowMinor:'0',balanceEvidence:'recorded_ledger_only'},'vendor','US'),null);
  assert.equal(dashboardRecordedWallet({...actual,accountStatus:'not_configured'},'vendor','US'),null);
  assert.equal(dashboardRecordedWallet(actual,'other','US'),null);
  assert.equal(dashboardRecordedWallet(actual,'vendor','IN'),null);
  assert.equal(dashboardRecordedWallet({...actual,currencyExponent:2},'vendor','US'),null);
});
