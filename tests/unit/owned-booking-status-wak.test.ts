import test from 'node:test';
import assert from 'node:assert/strict';
import {ownedBookingStatus,matchesOwnedBookingStatus,reviewHostWithPaymentStatus,verifiedHostReservationWithStatus} from '../../src/lib/ownedBookingStatus.ts';
const booking={id:'fixture',travelerUserId:'owner',businessId:'biz',serviceId:'svc',status:'ACCEPTED',paymentMode:'PAY_AT_HOST',priceSnapshotMinor:0,currency:'JPY'};
const common={bookingRequestId:'fixture',bookingStatus:'accepted',paymentMode:'PAY_AT_HOST',recordedPaymentStatus:null,provider:null,providerMode:null,
  quote:{amountMinor:0,currency:'JPY',currencyExponent:0},reservation:null,captureStatus:'not_started',captureVerified:false,fundsCaptured:null,launchAllowed:false};
test('owned payment status exact no-local-intent proof allows explicit host only, no future provider or capture inference',()=>{
  const proof=ownedBookingStatus(common,'fixture')!;
  assert.ok(proof);assert.ok(matchesOwnedBookingStatus(proof,booking));assert.ok(reviewHostWithPaymentStatus(booking,'fixture','owner',proof));
  for(const patch of [{quote:{amountMinor:0,currency:'JPY',currencyExponent:2}},{bookingRequestId:'wrong'},{fundsCaptured:false},{captureVerified:true},{launchAllowed:true},{provider:'mock'},{recordedPaymentStatus:'CREATED'},{paymentMode:null}])
    assert.equal(ownedBookingStatus({...common,...patch},'fixture'),null);
  assert.equal(reviewHostWithPaymentStatus({...booking,priceSnapshotMinor:10},'fixture','owner',proof),null);
  assert.equal(reviewHostWithPaymentStatus(booking,'fixture','wrong',proof),null);
  const pending=ownedBookingStatus({...common,paymentMode:'ONLINE_ESCROW',provider:'razorpay',providerMode:'unknown',recordedPaymentStatus:'CREATED',captureStatus:'pending'},'fixture')!;
  assert.ok(pending);assert.ok(matchesOwnedBookingStatus(pending,booking));assert.equal(reviewHostWithPaymentStatus(booking,'fixture','owner',pending),null);
});
test('host reservation status requires exact association, no funds, no replacement',()=>{
  const reservation={id:'res',bookingRequestId:'fixture',travelerUserId:'owner',businessId:'biz',serviceId:'svc',paymentMode:'PAY_AT_HOST',status:'confirmed',priceSnapshotMinor:0,currency:'JPY'};
  const confirmed={...booking,status:'CONFIRMED',reservation};
  const host=ownedBookingStatus({...common,bookingStatus:'confirmed',provider:'pay_at_host',providerMode:'not_applicable',recordedPaymentStatus:'PAY_AT_HOST_CONFIRMED',captureStatus:'pay_at_host_confirmed',fundsCaptured:false,reservation},'fixture')!;
  assert.ok(host);assert.equal(verifiedHostReservationWithStatus(confirmed,'fixture','owner',host),'res');
  assert.equal(verifiedHostReservationWithStatus({...confirmed,reservation:{...reservation,id:'other'}},'fixture','owner',host),null);
  const legacy=ownedBookingStatus({...common,providerMode:'not_applicable',captureStatus:'pay_at_host_reservation',fundsCaptured:false,reservation},'fixture')!;
  assert.ok(legacy);assert.equal(verifiedHostReservationWithStatus({...booking,reservation},'fixture','owner',legacy),'res');
  assert.equal(reviewHostWithPaymentStatus({...booking,reservation},'fixture','owner',legacy),null);
  assert.equal(ownedBookingStatus({...common,providerMode:'not_applicable',captureStatus:'pay_at_host_reservation',fundsCaptured:null,reservation},'fixture'),null);
});
