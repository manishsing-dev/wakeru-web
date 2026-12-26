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

test('WAK-EXP-CLAIM-001 only actual awaiting claims trigger linked or trip-level warnings', async () => {
  const { expenseClaimNotice } = await import('../../src/components/expenses/expenseClaimNotice.ts');
  assert.equal(expenseClaimNotice(undefined,'expense-a'),null);
  assert.equal(expenseClaimNotice([{status:'pending',settledExpenseIds:['expense-a']}],'expense-a'),null);
  assert.equal(expenseClaimNotice([{status:'confirmed',settledExpenseIds:['expense-a']}],'expense-a'),null);
  assert.equal(expenseClaimNotice([{status:'INITIATED',settledExpenseIds:['expense-a']}],'expense-a'),'linked');
  assert.equal(expenseClaimNotice([{status:'initiated',settledExpenseIds:['expense-b']}],'expense-a'),'trip');
  assert.equal(expenseClaimNotice([{status:'initiated'}],'expense-a'),'trip');
  assert.equal(expenseClaimNotice([{status:'initiated'}],undefined),null);
});
test('WAK-TRIP-STOP-LIMIT-UX-001 known finite cap gates adding only', async () => {
  const { isStopQuotaReached } = await import('../../src/components/trips/stopQuota.ts');
  assert.equal(isStopQuotaReached('add',5,5,true),true);
  assert.equal(isStopQuotaReached('add',4,5,true),false);
  assert.equal(isStopQuotaReached('edit',5,5,true),false);
  assert.equal(isStopQuotaReached('add',5,5,false),false);
  assert.equal(isStopQuotaReached('add',5,null,true),false);
  assert.equal(isStopQuotaReached('add',0,0,true),true);
});

test('WAK-EXP-CLAIM-001 and WAK-TRIP-STOP-LIMIT-UX-001 wire notices to forms without automatic navigation or claim writes', async () => {
  const { readFileSync } = await import('node:fs');
  const expense = readFileSync(new URL('../../src/components/expenses/ExpenseFormClient.tsx',import.meta.url),'utf8');
  assert.match(expense, /enabled: Boolean\(editingExpenseId && selectedTripId\)/);
  assert.match(expense, /not a confirmed change to a reported payment/);
  assert.match(expense, /The server determines whether the edit can be accepted/);
  const stop = readFileSync(new URL('../../src/components/trips/StopFormClient.tsx',import.meta.url),'utf8').split("// 'use client';")[0];
  const submit = stop.slice(stop.indexOf('  const handleSubmit ='),stop.indexOf('  return (',stop.indexOf('  const handleSubmit =')));
  const limit = submit.slice(submit.indexOf('if (quotaReached)'),submit.indexOf('const { isoCode'));
  assert.match(limit,/return;/);
  assert.doesNotMatch(limit,/router\.(push|replace)/);
  assert.match(stop,/quotaReached \? \(/);
  assert.match(stop,/Review plans/);
});

test('WAK-PLAN-BOOK-002 cancellation separates recorded cost and activity readiness without changing history', async () => {
  const { bookingCostsByStatus } = await import('../../src/lib/bookingCostSummary.ts');
  const { linkedActivityIsCancelled, buildChronologicalTimelineEntries } =
    await import('../../src/app/(traveler)/trips/[id]/travelPlanTimelineUtils.ts');
  const prices = [{cost:50000,currency:'IDR',status:'confirmed'},{cost:500,currency:'INR',status:'cancelled'}];
  assert.deepEqual(bookingCostsByStatus(prices,'INR'), {
    activeCount:1,cancelledCount:1,
    active:[{currency:'IDR',amount:50000}],
    cancelled:[{currency:'INR',amount:500}]
  });
  assert.equal(prices[1].cost,500);
  const activity = {activity:'Flight',time:'10:00',linkedBookingType:'flight',linkedBookingId:'flight-a',linkedBookingStatus:'confirmed'} as const;
  const bookings = {flights:[{_id:'flight-a',status:'cancelled'}]} as Parameters<typeof linkedActivityIsCancelled>[1];
  assert.equal(linkedActivityIsCancelled(activity,bookings),true);
  assert.equal(linkedActivityIsCancelled({...activity, linkedBookingStatus:'cancelled'}, {flights:[{_id:'flight-a',status:'confirmed'}]} as Parameters<typeof linkedActivityIsCancelled>[1]),false);
  const day = {date:'2026-12-26',destination:'Panaji',activities:[activity],dayNumber:1};
  const days = [day] as Parameters<typeof buildChronologicalTimelineEntries>[0]['days'];
  const result = buildChronologicalTimelineEntries({tripStartDate:'2026-12-26',tripEndDate:'2026-12-26',days,orderedStops:[],bookings});
  assert.equal(result.tripDaysPlanned,0);
  assert.equal(result.entries[0].day?.activities?.length,1);
  const withActive = [{...day,activities:[activity,{activity:'Lunch',time:'13:00'}]}] as Parameters<typeof buildChronologicalTimelineEntries>[0]['days'];
  assert.equal(buildChronologicalTimelineEntries({tripStartDate:'2026-12-26',tripEndDate:'2026-12-26',days:withActive,orderedStops:[],bookings}).tripDaysPlanned,1);
});

test('WAK-PLAN-MOVE-001 only saved, unlinked activities on distinct saved days produce versioned intent', async () => {
  const { itineraryMoveIntent } = await import('../../src/app/(traveler)/trips/[id]/itineraryMoveIntent.ts');
  const activity = {id:'activity-a',activity:'Lunch',time:'13:00'};
  const source = {id:'source',activities:[activity]};
  const target = {_id:'target'};
  assert.deepEqual(itineraryMoveIntent(source,activity,target,3),{
    dayId:'source',activityId:'activity-a',targetDayId:'target',expectedVersion:3,
  });
  assert.equal(itineraryMoveIntent(source,activity,source,3),null);
  assert.equal(itineraryMoveIntent(source,activity,{},3),null);
  assert.equal(itineraryMoveIntent(source,activity,target,undefined),null);
  assert.equal(itineraryMoveIntent(source,activity,target,0),null);
  assert.equal(itineraryMoveIntent(source,{...activity,linkedBookingId:'flight-a'},target,3),null);
  assert.equal(itineraryMoveIntent({...source,activities:[]},activity,target,3),null);
  assert.equal(source.activities.length,1);
});
test('WAK-PLAN-MOVE-001 client posts one atomic request with idempotency; never removes source first', async () => {
  const {readFileSync} = await import('node:fs');
  const root = new URL('../../',import.meta.url);
  const api = readFileSync(new URL('src/api/trips.ts',root),'utf8');
  const method = api.slice(api.indexOf('  moveItineraryActivity:'),api.indexOf('  deleteItineraryDay:'));
  assert.match(method,/apiClient\.post\(/);
  assert.match(method,/activities\/\$\{encodeURIComponent\(activityId\)\}\/move/);
  assert.match(method,/\{targetDayId, expectedVersion\}/);
  assert.match(method,/\{idempotencyKey\}/);
  const ui = readFileSync(new URL('src/app/(traveler)/trips/[id]/TripItineraryTimeline.tsx',root),'utf8');
  const handler = ui.slice(ui.indexOf('  const handleMoveActivity ='),ui.indexOf('  const activeStop ='));
  assert.match(handler,/moveActivityMutation\.mutateAsync\(/);
  assert.match(handler,/moveReceipts\.current\.has\(fingerprint\)/);
  assert.match(handler,/version !== planVersion/);
  assert.doesNotMatch(handler,/updateDayMutation|addDayMutation|deleteDayMutation|sourceRemaining/);
  assert.match(handler,/Move not confirmed/);
  const hooks = readFileSync(new URL('src/hooks/useTravelPlan.ts',root),'utf8');
  const hook = hooks.slice(hooks.indexOf('export function useMoveItineraryActivity'),hooks.indexOf('export function useDeleteItineraryDay'));
  assert.match(hook,/onSettled: async/);
  assert.match(hook,/invalidateQueries/);
});

test('WAK-EXP-CLAIM-001 only explicit 409 claim conflict is a blocked allocation edit and draft stays in place', async () => {
  const { isPaymentClaimConflict } = await import('../../src/components/expenses/expenseSaveError.ts');
  assert.equal(isPaymentClaimConflict({status:409,code:'PAYMENT_CLAIM_EXISTS'}),true);
  assert.equal(isPaymentClaimConflict({status:409,code:'STALE_VERSION'}),false);
  assert.equal(isPaymentClaimConflict({status:500,code:'PAYMENT_CLAIM_EXISTS'}),false);
  assert.equal(isPaymentClaimConflict(new Error('PAYMENT_CLAIM_EXISTS')),false);
  const {readFileSync} = await import('node:fs');
  const hook = readFileSync(new URL('../../src/components/expenses/useExpenseSave.ts',import.meta.url),'utf8');
  const updateError = hook.slice(hook.indexOf('onError: (err: unknown)'),hook.indexOf('      return;',hook.indexOf('onError: (err: unknown)')));
  assert.match(updateError,/setPaymentClaimConflict\(conflict\)/);
  assert.match(updateError,/setSaveError/);
  assert.doesNotMatch(updateError,/router\.push|updateExpense\(/);
  const form = readFileSync(new URL('../../src/components/expenses/ExpenseFormClient.tsx',import.meta.url),'utf8');
  assert.match(form,/Allocation change not saved/);
  assert.match(form,/Review the settlement in a new tab/);
  assert.match(form,/This message does not confirm a change to any payment claim/);
});
