import test from 'node:test';
import assert from 'node:assert/strict';
import { confirmsVendorBookingAction,currentVendorBookingDetail,currentVendorBookingListRow,currentVendorBookingReservation,reviewVendorBookingAction,reviewVendorBookingReservation,sameVendorBookingReservationReview } from '../../src/lib/vendorBookingReview.ts';
import { POST as legacyComplete } from '../../src/app/api/v1/vendor/bookings/[id]/complete/route.ts';
const scope={userId:'actor',vendorId:'vendor',region:'IN'} as const;
const reservation={id:'reservation',bookingRequestId:'booking',businessId:'business',serviceId:'service',regionCode:'IN',status:'confirmed',priceSnapshotMinor:0,currency:'JPY'};
const detail={id:'booking',businessId:'business',serviceId:'service',regionCode:'IN',status:'accepted',business:{id:'business',vendorId:'vendor',regionCode:'IN'},reservation};
const response=(data:unknown)=>({success:true,data});

test('WAK global completion current detail requires exact vendor, region, booking and actual eligible reservation identity',()=>{
  const list={...detail,business:{id:'business'}};
  assert.equal(currentVendorBookingListRow(list,scope),true);
  assert.equal(currentVendorBookingListRow({...list,regionCode:'US'},scope),false);
  assert.equal(currentVendorBookingDetail(response(list),scope,'booking'),false);
  assert.equal(currentVendorBookingDetail(response(detail),scope,'booking'),true);
  const proof=reviewVendorBookingReservation(response(detail),scope,'booking');
  assert.equal(proof?.reservation.id,'reservation');assert.equal(proof?.reservation.amountMinor,0);
  for(const value of [
    {...detail,business:{...detail.business,vendorId:'other'}},
    {...detail,regionCode:'US'},
    {...detail,status:'completed'},
    {...detail,serviceId:'other'},
    {...detail,reservation:{...reservation,id:undefined}},
    {...detail,reservation:{...reservation,id:'../other/path'}},
    {...detail,reservation:{...reservation,regionCode:'US'}},
    {...detail,reservation:{...reservation,bookingRequestId:'other'}},
    {...detail,reservation:{...reservation,status:'cancelled'}},
  ])assert.equal(reviewVendorBookingReservation(response(value),scope,'booking'),null);
  assert.equal(reviewVendorBookingReservation({success:false,data:detail},scope,'booking'),null);
  assert.equal(reviewVendorBookingReservation(response(detail),scope,'different'),null);
});
test('WAK global navigation requires fresh exact booking state and independent reservation read, not generic 2xx',()=>{
  const review=reviewVendorBookingReservation(response(detail),scope,'booking')!;
  assert.equal(sameVendorBookingReservationReview(review,review),true);
  const changed=reviewVendorBookingReservation(response({...detail,status:'confirmed'}),scope,'booking');
  assert.equal(sameVendorBookingReservationReview(review,changed),false);
  assert.equal(currentVendorBookingReservation(response(reservation),review)?.id,'reservation');
  assert.equal(currentVendorBookingReservation(response({...reservation,id:'booking'}),review),null);
  assert.equal(currentVendorBookingReservation(response({...reservation,status:'completed'}),review),null);
  assert.equal(currentVendorBookingReservation(response({...reservation,serviceId:'other'}),review),null);
  assert.equal(currentVendorBookingReservation({success:true},review),null);
});
test('legacy booking completion BFF alias rejects without any upstream request',async()=>{
  const original=globalThis.fetch;let calls=0;
  globalThis.fetch=(async()=>{calls++;throw Error('Unexpected network');}) as typeof fetch;
  try{
    const result=await legacyComplete();
    assert.equal(result.status,409);assert.equal(result.headers.get('Cache-Control'),'no-store');
    assert.equal((await result.json()).error.code,'RESERVATION_COMPLETION_REQUIRES_RESERVATION');
    assert.equal(calls,0);
  }finally{globalThis.fetch=original;}
});

test('WAK dashboard primary preview verifies live pending record, quote, schedule and status before explicit action; ACK/readback exact',()=>{
  const pending={...detail,status:'pending',priceSnapshotMinor:1250,currency:'JPY',updatedAt:'2026-12-26T10:00:00Z',bookingDate:'2026-12-28',startAt:'2026-12-28T10:00:00Z',endAt:'2026-12-29T10:00:00Z',expiresAt:'2026-12-28T00:00:00Z'};
  const preview={...pending,business:{id:'business'}};
  const now=Date.parse('2026-12-27T00:00:00Z');
  const review=reviewVendorBookingAction(preview,response(pending),scope,'booking','ACCEPTED',now)!;
  assert.ok(review);
  assert.equal(review.expectedStatus,'pending');
  const versioned=reviewVendorBookingAction({...preview,version:4},response({...pending,version:4}),scope,'booking','ACCEPTED',now);
  assert.equal(versioned?.expectedVersion,4);
  assert.equal(reviewVendorBookingAction({...preview,version:4},response({...pending,version:5}),scope,'booking','ACCEPTED',now),null);
  for(const changed of [{...pending,status:'accepted'},{...pending,priceSnapshotMinor:999},{...pending,serviceId:'other'},{...pending,startAt:'2026-12-28T11:00:00Z'},{...pending,updatedAt:'2026-12-26T11:00:00Z'},{...pending,business:{...pending.business,vendorId:'other'}},{...pending,regionCode:'US'}]){
    assert.equal(reviewVendorBookingAction(preview,response(changed),scope,'booking','ACCEPTED',now),null);
  }
  assert.equal(reviewVendorBookingAction(preview,response(pending),scope,'booking','ACCEPTED',Date.parse('2026-12-29T00:00:00Z')),null);
  assert.ok(reviewVendorBookingAction(preview,response(pending),scope,'booking','DECLINED',Date.parse('2026-12-29T00:00:00Z')));
  assert.equal(reviewVendorBookingAction({...preview,currency:'XYZ'},response({...pending,currency:'XYZ'}),scope,'booking','ACCEPTED',now),null);
  const ack={id:'booking',businessId:'business',serviceId:'service',regionCode:'IN',status:'accepted'};
  assert.equal(confirmsVendorBookingAction(response(ack),review,'accepted'),true);
  assert.equal(confirmsVendorBookingAction(response(ack),review,'accepted',scope),false); // ACK lacks owner detail
  assert.equal(confirmsVendorBookingAction(response({...pending,status:'accepted'}),review,'accepted',scope),true);
  assert.equal(confirmsVendorBookingAction(response({...pending,status:'confirmed'}),review,'accepted',scope),false);
  assert.equal(confirmsVendorBookingAction(response({...ack,id:'another'}),review,'accepted'),false);
});
