import assert from 'node:assert/strict';
import test from 'node:test';
import { areShareWeightsValid, buildExpenseSplitPayload, parseShareWeight, validateExpenseFormState } from '../../src/components/expenses/expenseFormValidation.ts';
import { previewExpenseSplits } from '../../src/components/expenses/previewExpenseSplits.ts';
import { initialStopRate, parseStopRate } from '../../src/components/trips/stopExchangeRate.ts';
import { bookingCostSummary } from '../../src/lib/bookingCostSummary.ts';

test('WAK-EXP-SHARES-001 fractional weights block preview and payload instead of truncating', () => {
  const draft = { activeMembers:[{userId:'a'},{userId:'b'}], effectivePaidBy:'a', parsedAmount:100.01, currency:'INR', baseCurrency:'INR', exchangeRate:1, equalMemberIds:['a','b'], exactByMember:{}, percentageByMember:{}, sharesByMember:{a:'1.5', b:'1'}, splitMethod:'shares' as const };
  assert.equal(areShareWeightsValid(draft.activeMembers,draft.sharesByMember),false);
  assert.deepEqual(previewExpenseSplits(draft),[]);
  assert.throws(() => buildExpenseSplitPayload(draft),RangeError);
  assert.ok(validateExpenseFormState({selectedTripId:'trip',parsedAmount:100.01,title:'test',stopsCount:1,effectiveStopId:'stop',splitMethod:'shares',equalMemberIds:[],totalPercent:0,totalExact:0,totalShares:1,sharesAreValid:false}).some(x=>x.field==='split'));
  for (const invalid of ['1.5','', '-1','1e3','Infinity','9007199254740992']) assert.equal(parseShareWeight(invalid),null);
  assert.equal(parseShareWeight('0'),0);
  assert.equal(parseShareWeight('2'),2);
});
test('WAK-FX-STOP-001 foreign rate requires explicit positive input; base currency stays 1', () => {
  assert.equal(initialStopRate('IDR','INR'),'');
  assert.equal(initialStopRate('IDR','INR',0.005),'0.005');
  assert.equal(initialStopRate('INR','INR'), '1');
  for (const v of ['','0','-1','NaN','Infinity']) assert.equal(parseStopRate('IDR','INR',v),null);
  assert.equal(parseStopRate('IDR','INR','0.005'),0.005);
  assert.equal(parseStopRate('INR','INR',''),1);
});
test('WAK-PLAN-BOOK-FX-001 IDR and INR are reported separately, without false conversion', () => {
  assert.deepEqual(bookingCostSummary([{cost:50000,currency:'IDR'},{cost:500,currency:'INR'},{cost:0.5,currency:'INR'}],'INR'),[{currency:'IDR',amount:50000},{currency:'INR',amount:500.5}]);
});

test('WAK-SET-LOADING-001 only a verified current empty snapshot reports ready', async () => {
  const { settlementDisplayStatus } = await import('../../src/lib/settlementDisplayStatus.ts');
  assert.equal(settlementDisplayStatus(undefined, true, false, false),'loading');
  assert.equal(settlementDisplayStatus([], true, false, false),'loading');
  assert.equal(settlementDisplayStatus([], false, true, false),'unavailable');
  assert.equal(settlementDisplayStatus(undefined, false, false, false),'unavailable');
  assert.equal(settlementDisplayStatus([], false, false, true),'stale');
  assert.equal(settlementDisplayStatus([], false, false, false),'ready');
  assert.equal(settlementDisplayStatus([{amount:270}], false, false, false),'ready');
});

test('WAK-UPI-01 payment link API calls GET; explicit report remains separate', async () => {
  const { readFileSync } = await import('node:fs');
  const api = readFileSync(new URL('../../src/api/settlements.ts', import.meta.url),'utf8');
  const linkMethod = api.slice(api.indexOf('  getPaymentLink:'),api.indexOf('  confirmPayment:'));
  assert.match(linkMethod,/apiClient\.get\(/);
  assert.match(linkMethod,/payment-link/);
  assert.doesNotMatch(linkMethod,/apiClient\.(post|put|patch|delete)\(/);
  const ui = readFileSync(new URL('../../src/app/(traveler)/settlements/[tripId]/TripSettlementClient.tsx', import.meta.url),'utf8');
  const handler = ui.slice(ui.indexOf('  const handlePayNow ='),ui.indexOf('  const handleConfirm ='));
  assert.match(handler,/getPaymentLink\(/);
  assert.doesNotMatch(handler, /settleSingle\(|retryPayment\(|initiatePayment\(/);
  assert.match(handler, /upi:\/\/pay\?/);
});

test('WAK-PLAN-BOOK-003 manual bookings do not render simulated ticket barcodes and preserve reference-only notice', async () => {
  const { readFileSync } = await import('node:fs');
  const cards = readFileSync(new URL('../../src/app/(traveler)/trips/[id]/BookingTicketCards.tsx', import.meta.url),'utf8');
  const modal = readFileSync(new URL('../../src/app/(traveler)/trips/[id]/TravelPlanLogisticsSections.tsx', import.meta.url),'utf8');
  assert.doesNotMatch(cards, /TicketQrSvg|TicketBarcodeSvg|ELECTRONIC BOARDING PASS/);
  assert.doesNotMatch(modal, /TicketQrSvg|TicketBarcodeSvg/);
  assert.match(modal, /Reference only — not valid for boarding or check-in/);
  assert.match(modal, /No booking reference entered/);
  assert.match(cards, /flight.status \|\| 'pending'/);
});

test('WAK-PLAN-DEST-002 planner labels distinguish repeated destinations and preserve stop IDs', async () => {
  const { formatPlannerStopOptions } = await import('../../src/app/(traveler)/trips/[id]/tripDestinationUtils.ts');
  const stops = [{_id:'first',name:'Panaji',city:'Panaji'}, {_id:'second',name:'Panaji',city:'Panaji'}] as Parameters<typeof formatPlannerStopOptions>[0];
  assert.deepEqual(formatPlannerStopOptions(stops), [
    {id:'first',label:'Stop 1 · Panaji'}, {id:'second',label:'Stop 2 · Panaji'}
  ]);
  assert.equal(stops[1].name,'Panaji');
});
