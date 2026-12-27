import test from 'node:test';
import assert from 'node:assert/strict';
import {safeVendorReservation,sameReservationReview,isEligibleVendorCompletion,verifiedVendorCompletion,confirmsVendorCompletion} from '../../src/lib/vendorReservationProof.ts';

test('WAK vendor reservation projection never retains legacy credential canaries or guesses currency/reference',()=>{
  const row={id:'res',businessId:'biz',regionCode:'IN',serviceId:'svc',bookingRequestId:'booking',status:'confirmed',priceSnapshotMinor:0,currency:'JPY',digitalKey:{pin:'SYNTHETIC_KEY'},fulfillmentPayload:{vaultPin:'SYNTHETIC_PIN',qrReference:'SYNTHETIC_QR',wifiSsid:'SYNTHETIC_WIFI'}};
  const safe=safeVendorReservation(row,'biz','IN');
  assert.equal(safe?.amountMinor,0);
  assert.equal(safe?.currency,'JPY');
  assert.equal(safe?.bookingReference,null);
  assert.doesNotMatch(JSON.stringify(safe),/SYNTHETIC/);
  assert.equal(safeVendorReservation({...row,currency:undefined},'biz','IN')?.amountMinor,null);
  assert.equal(safeVendorReservation({...row,priceSnapshotMinor:undefined},'biz','IN')?.amountMinor,null);
  assert.equal(safeVendorReservation({...row,id:' res '},'biz','IN'),null);
  assert.equal(safeVendorReservation(row,'other','IN'),null);
  assert.equal(safeVendorReservation(row,'biz','US'),null);
});
test('WAK vendor completion requires exact reviewed reservation and fresh terminal evidence, never backup booking DTO',()=>{
  const row={id:'res',businessId:'biz',regionCode:'IN',serviceId:'svc',bookingRequestId:'booking',status:'confirmed'};
  const review=safeVendorReservation(row,'biz','IN')!;
  assert.equal(isEligibleVendorCompletion(review),true);
  assert.equal(sameReservationReview(review,safeVendorReservation({...row,status:'cancelled'},'biz','IN')),false);
  const completed={...row,status:'completed',completedAt:'2026-12-27T00:00:00Z'};
  const valid=verifiedVendorCompletion({success:true,data:completed},review);
  assert.ok(valid);
  assert.equal(confirmsVendorCompletion(valid,review),true);
  assert.equal(verifiedVendorCompletion({success:true,data:{...completed,id:'booking'}},review),null);
  assert.equal(verifiedVendorCompletion({success:true,data:{...completed,bookingRequestId:'other'}},review),null);
  assert.equal(verifiedVendorCompletion({success:true,data:row},review),null);
  assert.equal(verifiedVendorCompletion({success:true,data:{...completed,completedAt:undefined}},review),null);
  assert.equal(verifiedVendorCompletion({success:true},review),null);
  assert.equal(confirmsVendorCompletion(review,review),false);
});

test('UTC arrival filter includes both boundary days and excludes invalid dates, wrong status and unknown arrivals',async()=>{
  const {validReservationUtcRange,reservationMatchesFilter}=await import('../../src/lib/vendorReservationProof.ts');
  const row={id:'r',businessId:'biz',regionCode:'IN',serviceId:'svc',bookingRequestId:'br',status:'CONFIRMED'};
  const filter={status:'confirmed' as const,arrivalFromUtc:'2026-12-28',arrivalThroughUtc:'2026-12-28'};
  const valid=(startAt:string,status='confirmed')=>safeVendorReservation({...row,startAt,status},'biz','IN')!;
  assert.equal(validReservationUtcRange('2026-02-30','2026-03-01'),false);
  assert.equal(validReservationUtcRange('2026-12-29','2026-12-28'),false);
  assert.equal(validReservationUtcRange('2026-12-28','2026-12-28'),true);
  assert.equal(reservationMatchesFilter(valid('2026-12-28T00:00:00Z'),filter),true);
  assert.equal(reservationMatchesFilter(valid('2026-12-28T23:59:59.999Z'),filter),true);
  assert.equal(reservationMatchesFilter(valid('2026-12-29T00:00:00Z'),filter),false);
  assert.equal(reservationMatchesFilter(valid('2026-12-27T23:59:59.999Z'),filter),false);
  assert.equal(reservationMatchesFilter(valid('2026-12-28T18:30:00Z','completed'),filter),false);
  assert.equal(reservationMatchesFilter(safeVendorReservation(row,'biz','IN')!,filter),false);
});
