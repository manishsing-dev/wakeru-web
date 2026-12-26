import test from 'node:test';
import assert from 'node:assert/strict';
import { formatBookingQuote,reviewHostCheckout,sameHostCheckout,verifiedHostCheckoutAck,verifiedHostReservationFromBooking,verifiesOwnedHostReservation,hostCheckoutReceipt } from '../../src/lib/bookingCheckoutReview.ts';
const booking={id:'booking',travelerUserId:'owner',businessId:'business',serviceId:'service',status:'ACCEPTED',paymentMode:'PAY_AT_HOST',priceSnapshotMinor:0,currency:'JPY'};
const review=reviewHostCheckout(booking,'booking','owner')!;
const reservation={id:'res',bookingRequestId:'booking',travelerUserId:'owner',businessId:'business',serviceId:'service',paymentMode:'PAY_AT_HOST',status:'confirmed',priceSnapshotMinor:0,currency:'JPY'};
const payment={id:'payment',bookingRequestId:'booking',travelerUserId:'owner',businessId:'business',serviceId:'service',paymentMode:'PAY_AT_HOST',provider:'pay_at_host',providerOrderId:null,status:'PAY_AT_HOST_CONFIRMED',reservationId:'res',grossAmountMinor:0,currency:'JPY'};
const ack={paymentMode:'PAY_AT_HOST',requiresGatewayCheckout:false,bookingPayment:payment,reservation};
test('owner-scoped exact host review rejects pending online or stale/missing quote, zero known and exponent preserved',()=>{
  assert.ok(review);assert.match(formatBookingQuote(booking)!,/JPY.*0/);
  assert.match(formatBookingQuote({...booking,priceSnapshotMinor:500})!,/500/);
  assert.match(formatBookingQuote({...booking,currency:'KWD',priceSnapshotMinor:3})!,/0\.003/);
  for(const patch of [{travelerUserId:'wrong'},{travelerUserId:undefined},{serviceId:undefined},{paymentMode:'ONLINE_ESCROW'},{bookingPayment:{status:'CREATED'}},{reservationId:'res'},{reservation},{currency:'ZZZ'},{priceSnapshotMinor:NaN},{priceSnapshotMinor:0.5},{status:'CONFIRMED'}])
    assert.equal(reviewHostCheckout({...booking,...patch},'booking','owner'),null);
  assert.equal(sameHostCheckout(review,{...review,amountMinor:1}),false);
});
test('checkout ack requires exact no-gateway host payment and owned reservation, not nominal status',()=>{
  assert.equal(verifiedHostCheckoutAck(ack,review),'res');
  for(const patch of [{requiresGatewayCheckout:true},{checkoutUrl:'https://fixture.example.test'},{orderId:'fixture'},{paymentMode:'ONLINE_ESCROW'},
    {bookingPayment:{...payment,provider:'mock'}},{bookingPayment:{...payment,travelerUserId:'wrong'}},{bookingPayment:{...payment,grossAmountMinor:2}},
    {reservation:{...reservation,bookingRequestId:'wrong'}},{reservation:{...reservation,status:'accepted'}}])
    assert.equal(verifiedHostCheckoutAck({...ack,...patch},review),null);
  const confirmed={...booking,status:'CONFIRMED',reservation};
  assert.equal(verifiedHostReservationFromBooking(confirmed,'booking','owner'),'res');
  assert.equal(verifiedHostReservationFromBooking({...confirmed,paymentMode:'ONLINE_ESCROW'},'booking','owner'),null);
  assert.equal(verifiesOwnedHostReservation(reservation,confirmed,'booking','owner'),true);
  assert.equal(verifiesOwnedHostReservation({...reservation,travelerUserId:'wrong'},confirmed,'booking','owner'),false);
});
test('host receipt opaque per-account/quote retains same UUID and no raw booking data',async()=>{
  const map=new Map<string,string>(),storage={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);}};
  const scope={userId:'owner',region:'IN'};
  const key=await hostCheckoutReceipt(scope,review,storage);assert.ok(key);
  assert.equal(await hostCheckoutReceipt(scope,review,storage),key);
  assert.notEqual(await hostCheckoutReceipt({...scope,region:'US'},review,storage),key);
  assert.notEqual(await hostCheckoutReceipt(scope,{...review,amountMinor:1},storage),key);
  assert.ok(!JSON.stringify([...map]).includes('"owner"'));
});
