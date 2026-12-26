import assert from 'node:assert/strict';
import test from 'node:test';
import { areShareWeightsValid, buildExpenseSplitPayload, parseShareWeight, stepShareWeight, totalShareWeights, initialShareWeight, validateExpenseFormState } from '../../src/components/expenses/expenseFormValidation.ts';
import { previewExpenseSplits } from '../../src/components/expenses/previewExpenseSplits.ts';
import { initialStopRate, parseStopRate, savedStopRate } from '../../src/components/trips/stopExchangeRate.ts';
import { bookingCostSummary } from '../../src/lib/bookingCostSummary.ts';

test('WAK-EXP-SHARES-001 valid fractional weights allocate matching exact minor units and exclude zeros', () => {
  const draft = { activeMembers:[{userId:'a'},{userId:'b'},{userId:'c'}], effectivePaidBy:'a', parsedAmount:100.01, currency:'INR', baseCurrency:'INR', exchangeRate:1, equalMemberIds:['a','b'], exactByMember:{}, percentageByMember:{}, sharesByMember:{a:'1.5', b:'1', c:'0'}, splitMethod:'shares' as const };
  assert.equal(areShareWeightsValid(draft.activeMembers,draft.sharesByMember),true);
  assert.equal(totalShareWeights(draft.activeMembers,draft.sharesByMember),2.5);
  assert.deepEqual(previewExpenseSplits(draft).map(row=>[row.userId,row.amountLocal,row.shares]),[['a',60.01,1.5],['b',40,1]]);
  const payload = buildExpenseSplitPayload(draft);
  assert.deepEqual('members' in payload ? payload.members?.map(row=>[row.userId,'shares' in row ? row.shares : null]) : [],[['a',1.5],['b',1]]);
  for (const invalid of ['','-1','1.0001','1e3','Infinity','10000000','9007199254740992']) {
    assert.equal(parseShareWeight(invalid),null);
    const invalidDraft={...draft,sharesByMember:{a:invalid,b:'1',c:'0'}};
    assert.deepEqual(previewExpenseSplits(invalidDraft),[]);
    assert.throws(()=>buildExpenseSplitPayload(invalidDraft),RangeError);
  }
  for (const [input,expected] of [['0',0],['2',2],['0.5',0.5],['9999999.999',9999999.999]] as const) assert.equal(parseShareWeight(input),expected);
  const noShares={...draft,sharesByMember:{a:'0',b:'0',c:'0'}};
  assert.deepEqual(previewExpenseSplits(noShares),[]);
  assert.throws(()=>buildExpenseSplitPayload(noShares),RangeError);
  assert.ok(validateExpenseFormState({selectedTripId:'trip',parsedAmount:100.01,title:'test',stopsCount:1,effectiveStopId:'stop',splitMethod:'shares',equalMemberIds:[],totalPercent:0,totalExact:0,totalShares:1,sharesAreValid:false}).some(x=>x.field==='split'));
  assert.equal(totalShareWeights(draft.activeMembers,{a:'0.1',b:'0.2',c:'0'}),0.3);
  assert.equal(stepShareWeight('1.005',1),'2.005');
  assert.equal(stepShareWeight('2.005',-1),'1.005');
  assert.equal(stepShareWeight('9999999.999',1),null);
  assert.equal(stepShareWeight('0.5',-1),'0');
  assert.equal(stepShareWeight('1.0001',1),null);
});
test('WAK-EXP-SHARES-001 existing fractional and excluded allocation hydrates exact draft', () => {
  const expense = {splitMethod:'shares',splits:[{userId:'a',shares:1.5},{userId:'b',shares:0.5},{userId:'legacy'}]};
  assert.equal(initialShareWeight('a',expense),'1.5');
  assert.equal(initialShareWeight('b',expense),'0.5');
  assert.equal(initialShareWeight('unselected',expense),'0');
  assert.equal(initialShareWeight('legacy',expense),'');
  assert.equal(initialShareWeight('a',{splitMethod:'equal'}),'1');
  assert.equal(initialShareWeight('a'),'1');
});
test('WAK-FX-STOP-001 foreign rate requires explicit positive input; base currency stays 1', () => {
  assert.equal(initialStopRate('IDR','INR'),'');
  assert.equal(initialStopRate('IDR','INR',0.005),'0.005');
  assert.equal(initialStopRate('INR','INR'), '1');
  for (const v of ['','0','-1','NaN','Infinity','1e-3','0.000000001','1.123456789','10000000000','9999999999.12345678']) assert.equal(parseStopRate('IDR','INR',v),null);
  assert.equal(parseStopRate('IDR','INR','0.005'),0.005);
  assert.equal(parseStopRate('IDR','INR','.005'),0.005);
  assert.equal(parseStopRate('IDR','INR','0.00000001'),0.00000001);
  assert.equal(initialStopRate('IDR','INR',1e-8),'0.00000001');
  assert.equal(savedStopRate('IDR','INR',undefined),null);
  assert.equal(savedStopRate('IDR','INR',0),null);
  assert.equal(savedStopRate('INR','INR',undefined),1);
  assert.equal(savedStopRate('INR','INR',2),null);
  assert.equal(savedStopRate('INR','INR',0),null);
  assert.equal(savedStopRate(undefined,'INR',1),null);
  assert.equal(parseStopRate('INR','INR',''),1);
});
test('WAK-PLAN-BOOK-FX-001 IDR and INR are reported separately, without false conversion', () => {
  assert.deepEqual(bookingCostSummary([{cost:50000,currency:'IDR'},{cost:500,currency:'INR'},{cost:0.5,currency:'INR'},{cost:9999}]),[{currency:'IDR',amount:50000},{currency:'INR',amount:500.5}]);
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
  assert.match(handler, /reviewedPayerLinkProof\(/);
  assert.match(handler, /freshPayerReview\(/);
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
  const stops = [{_id:'placeholder',name:'Primary Stop'}, {_id:'first',name:'Panaji',city:'Panaji',country:'IN',startDate:'2026-12-24',endDate:'2026-12-25'}, {_id:'second',name:'Panaji',city:'Panaji',country:'IN',startDate:'2026-12-27'}] as Parameters<typeof formatPlannerStopOptions>[0];
  assert.deepEqual(formatPlannerStopOptions(stops), [
    {id:'first',label:'Stop 2 · Panaji · IN · 2026-12-24 – 2026-12-25'}, {id:'second',label:'Stop 3 · Panaji · IN · 2026-12-27'}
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
  assert.deepEqual(bookingCostsByStatus(prices), {
    activeCount:1,cancelledCount:1,
    active:[{currency:'IDR',amount:50000}],
    cancelled:[{currency:'INR',amount:500}],activeUnknownCount:0,cancelledUnknownCount:0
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

test('WAK-PLAN-BOOK-SYNC-001 linked activity edit preserves exact server-owned fields and only changes notes', async () => {
  const { bookingEditTarget, isBookingOwnedActivity, withLinkedActivityNotes, isBookingLinkConflict, isValidLinkedBookingDate, isValidLinkedTransitTime } =
    await import('../../src/app/(traveler)/trips/[id]/bookingScheduleOwnership.ts');
  const source = {
    _id:'activity', activity:'Flight A → B', time:'08:30 AM', location:'B', category:'transit' as const,
    linkedBookingId:'flight-id', linkedBookingType:'flight' as const, linkedBookingStatus:'confirmed', notes:'old',
    cost:500,currency:'INR',
  };
  assert.equal(isBookingOwnedActivity(source),true);
  assert.equal(isBookingOwnedActivity({...source,linkedBookingId:undefined,linkedBookingType:undefined}),false);
  assert.deepEqual(bookingEditTarget(source),{type:'flight',id:'flight-id'});
  assert.equal(bookingEditTarget({...source,linkedBookingId:undefined}),null);
  assert.deepEqual(withLinkedActivityNotes(source,'  fresh  '),{...source,notes:'fresh'});
  assert.equal(source.notes,'old');
  assert.equal(isBookingLinkConflict({status:409,code:'BOOKING_LINK_CONFLICT'}),true);
  assert.equal(isBookingLinkConflict({status:409,code:'OTHER_CONFLICT'}),false);
  assert.equal(isBookingLinkConflict({status:500,code:'BOOKING_LINK_CONFLICT'}),false);
  assert.equal(isValidLinkedBookingDate('2026-02-30'),false);
  assert.equal(isValidLinkedBookingDate('2026-12-18'),true);
  assert.equal(isValidLinkedTransitTime(''),false);
  assert.equal(isValidLinkedTransitTime('24:00'),false);
  assert.equal(isValidLinkedTransitTime('14:45'),true);
});

test('WAK-PLAN-BOOK-SYNC-001 notes, linked booking editor, disabled removal and conflict stay wired without sequential mutation', async () => {
  const {readFileSync} = await import('node:fs');
  const root = new URL('../../',import.meta.url);
  const planPath = 'src/app/(traveler)/trips/[id]/';
  const timeline = readFileSync(new URL(planPath+'TripItineraryTimeline.tsx',root),'utf8');
  const workspace = readFileSync(new URL(planPath+'TravelPlanWorkspace.tsx',root),'utf8');
  const logistics = readFileSync(new URL(planPath+'TravelPlanLogisticsSections.tsx',root),'utf8');
  assert.match(timeline,/withLinkedActivityNotes\(linkedActivity, activityNotes\)/);
  assert.match(timeline,/disabled=\{updateDayMutation.isPending \|\| isBookingOwnedActivity\(activity\)\}/);
  assert.match(timeline,/disabled=\{getEntryActivities\(activeEntry\).some\(isBookingOwnedActivity\)\}/);
  assert.match(timeline,/onOpenBookingEditor\(linkedTarget\)/);
  assert.match(workspace,/initialBookingEdit=\{bookingEditTarget\}/);
  assert.match(logistics,/initialFlight\?_id|initialFlight\?\._id/);
  const save = logistics.slice(logistics.indexOf('const handleSaveFlight'),logistics.indexOf('const handleDeleteFlight'));
  assert.match(save,/updateFlightMutation.mutateAsync/);
  assert.doesNotMatch(save,/updateItineraryDayMutation|addItineraryDayMutation/);
  assert.match(save,/isBookingLinkConflict/);
  assert.match(logistics,/Booking change not saved/);
});

test('WAK-PLAN-BOOK-SYNC-001 transient planner refresh may retain only matching authorized editor draft', async () => {
  const { mayRetainPlannerDraft } = await import('../../src/app/(traveler)/trips/[id]/bookingScheduleOwnership.ts');
  const base = {error:{status:503}, authenticated:true, canEdit:true, tripId:'trip-a',tripRecordId:'trip-a',planTripId:'trip-a',placeholder:false};
  assert.equal(mayRetainPlannerDraft(base),true);
  for (const status of [401,403,404,409]) assert.equal(mayRetainPlannerDraft({...base,error:{status}}),false);
  assert.equal(mayRetainPlannerDraft({...base,planTripId:'trip-b'}),false);
  assert.equal(mayRetainPlannerDraft({...base,tripRecordId:'trip-b'}),false);
  assert.equal(mayRetainPlannerDraft({...base,authenticated:false}),false);
  assert.equal(mayRetainPlannerDraft({...base,canEdit:false}),false);
  assert.equal(mayRetainPlannerDraft({...base,placeholder:true}),false);
});

test('WAK-PLAN-BOOK-FX-001 missing denominations remain separate unavailable records not nominal base costs', async()=>{
  const {bookingCostsByStatus}=await import('../../src/lib/bookingCostSummary.ts');
  assert.deepEqual(bookingCostsByStatus([{cost:50000,currency:'IDR'},{cost:500,currency:'INR'},
    {cost:99},{cost:7,currency:' ',status:'cancelled'},{cost:0},{cost:0,status:'cancelled'}]),{
    activeCount:4,cancelledCount:2,active:[{currency:'IDR',amount:50000},{currency:'INR',amount:500}],
    cancelled:[],activeUnknownCount:1,cancelledUnknownCount:1
  });
});

test('WAK-PLAN-BOOK-FX-001 prefilled expense cost requires exact identified stop currency',async()=>{
  const {bookingExpenseDraft}=await import('../../src/lib/bookingExpenseDraft.ts');
  const stops=[{_id:'inr',currency:'INR'},{_id:'idr',currency:'IDR'},{_id:'unknown'}];
  assert.deepEqual(bookingExpenseDraft({cost:50000,currency:'IDR',stopId:'idr'},stops),{stopId:'idr',bookingCurrency:'IDR',amount:50000,needsAmount:false});
  assert.deepEqual(bookingExpenseDraft({cost:50000,currency:'IDR'},stops),{stopId:'inr',bookingCurrency:'IDR',amount:undefined,needsAmount:true});
  assert.deepEqual(bookingExpenseDraft({cost:50000,stopId:'idr'},stops),{stopId:'idr',bookingCurrency:null,amount:undefined,needsAmount:true});
  assert.deepEqual(bookingExpenseDraft({cost:1,currency:'INR',stopId:'missing'},stops),{stopId:undefined,bookingCurrency:'INR',amount:undefined,needsAmount:true});
  assert.deepEqual(bookingExpenseDraft({cost:0,currency:'INR'},stops),{stopId:'inr',bookingCurrency:'INR',amount:0,needsAmount:false});
});
