import test from 'node:test';
import assert from 'node:assert/strict';
import { currentVendorBookingDetail,currentVendorBookingListRow,currentVendorBookingReservation,reviewVendorBookingReservation,sameVendorBookingReservationReview } from '../../src/lib/vendorBookingReview.ts';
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
