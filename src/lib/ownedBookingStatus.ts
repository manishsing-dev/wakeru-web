import { bookingQuoteExponent, reviewHostCheckout, verifiedHostReservationFromBooking, type HostCheckoutReview } from './bookingCheckoutReview.ts';
type Row=Record<string,unknown>;
const row=(v:unknown):Row|null=>v&&typeof v==='object'&&!Array.isArray(v)?v as Row:null;
type Mode='PAY_AT_HOST'|'ONLINE_ESCROW';
type Capture='not_started'|'pending'|'pay_at_host_confirmed'|'pay_at_host_reservation'|'review_required';
type Quote={amountMinor:number;currency:string;currencyExponent:number};
type ReservationProof={id:string;bookingRequestId:string;businessId:string;serviceId:string;paymentMode:Mode;status:string;priceSnapshotMinor:number;currency:string};
export interface OwnedBookingStatus {
  bookingRequestId:string;bookingStatus:string|null;paymentMode:Mode|null;recordedPaymentStatus:string|null;
  provider:string|null;providerMode:string|null;quote:Quote|null;reservation:ReservationProof|null;
  captureStatus:Capture;captureVerified:false;fundsCaptured:false|null;launchAllowed:false;
}
const statuses=new Set(['pending','accepted','confirmed','completed','declined','expired','cancelled']);
const recorded=new Set(['CREATED','AUTHORIZED','ESCROW_HELD','PAY_AT_HOST_CONFIRMED','LATE_CAPTURE_REFUND_PENDING','REFUNDED','PARTIALLY_REFUNDED','FAILED']);
const captures=new Set<Capture>(['not_started','pending','pay_at_host_confirmed','pay_at_host_reservation','review_required']);
const isId=(v:unknown):v is string=>typeof v==='string'&&Boolean(v.trim());
const knownProvider=(v:unknown):v is string|null=>v===null||typeof v==='string'&&['pay_at_host','razorpay','stripe','mock'].includes(v);
const knownProviderMode=(v:unknown):v is string|null=>v===null||typeof v==='string'&&['test','live','mock','unknown','not_applicable'].includes(v);
const isMode=(v:unknown):v is Mode=>v==='PAY_AT_HOST'||v==='ONLINE_ESCROW';
const exactMinor=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
/** Read-only interim contract. A future capture or launch grant is not accepted
 * until that exact provider/provenance contract is implemented and tested. */
export function ownedBookingStatus(value:unknown,bookingId:string):OwnedBookingStatus|null{
  const raw=row(value);
  if(!raw||!bookingId||raw.bookingRequestId!==bookingId||!(raw.bookingStatus===null||typeof raw.bookingStatus==='string'&&statuses.has(raw.bookingStatus))||
    !(raw.paymentMode===null||isMode(raw.paymentMode))||!(raw.recordedPaymentStatus===null||typeof raw.recordedPaymentStatus==='string'&&recorded.has(raw.recordedPaymentStatus))||
    !knownProvider(raw.provider)||!knownProviderMode(raw.providerMode)||raw.captureVerified!==false||raw.launchAllowed!==false||!(raw.fundsCaptured===null||raw.fundsCaptured===false)||
    typeof raw.captureStatus!=='string'||!captures.has(raw.captureStatus as Capture))return null;
  let quote:Quote|null=null,reservation:ReservationProof|null=null;
  if(raw.quote!==null){
    const q=row(raw.quote);
    if(!q||!exactMinor(q.amountMinor)||typeof q.currency!=='string'||typeof q.currencyExponent!=='number'||bookingQuoteExponent(q.currency)!==q.currencyExponent)return null;
    quote={amountMinor:q.amountMinor,currency:q.currency,currencyExponent:q.currencyExponent};
  }
  if(raw.reservation!==null){
    const r=row(raw.reservation);
    if(!r||!isId(r.id)||r.bookingRequestId!==bookingId||!isId(r.businessId)||!isId(r.serviceId)||!isMode(r.paymentMode)||typeof r.status!=='string'||
      !exactMinor(r.priceSnapshotMinor)||typeof r.currency!=='string'||!quote||quote.amountMinor!==r.priceSnapshotMinor||quote.currency!==r.currency)return null;
    reservation={id:r.id,bookingRequestId:bookingId,businessId:r.businessId,serviceId:r.serviceId,paymentMode:r.paymentMode,status:r.status,priceSnapshotMinor:r.priceSnapshotMinor,currency:r.currency};
  }
  const captureStatus=raw.captureStatus as Capture;
  if(captureStatus==='not_started'&&(!quote||!isMode(raw.paymentMode)||raw.recordedPaymentStatus!==null||raw.provider!==null||raw.providerMode!==null||raw.fundsCaptured!==null||reservation!==null))return null;
  const host=captureStatus==='pay_at_host_confirmed'||captureStatus==='pay_at_host_reservation';
  if(host&&(!quote||!reservation||raw.paymentMode!=='PAY_AT_HOST'||reservation.paymentMode!=='PAY_AT_HOST'||raw.fundsCaptured!==false||raw.providerMode!=='not_applicable'))return null;
  if(host&&reservation){
    const rs=reservation.status.toLowerCase();
    if(!((['accepted','confirmed'].includes(String(raw.bookingStatus))&&rs==='confirmed')||
         (raw.bookingStatus==='completed'&&rs==='completed')||
         (raw.bookingStatus==='cancelled'&&['cancelled','canceled','no_show'].includes(rs))))return null;
  }
  if(!host&&raw.fundsCaptured!==null)return null;
  if(captureStatus==='pay_at_host_confirmed'&&(raw.recordedPaymentStatus!=='PAY_AT_HOST_CONFIRMED'||raw.provider!=='pay_at_host'))return null;
  if(captureStatus==='pay_at_host_reservation'&&(raw.recordedPaymentStatus!==null||raw.provider!==null||raw.providerMode!=='not_applicable'))return null;
  return {bookingRequestId:bookingId,bookingStatus:raw.bookingStatus as string|null,paymentMode:raw.paymentMode as Mode|null,
    recordedPaymentStatus:raw.recordedPaymentStatus as string|null,provider:raw.provider,providerMode:raw.providerMode,quote,reservation,
    captureStatus,captureVerified:false,fundsCaptured:raw.fundsCaptured,launchAllowed:false};
}
export function matchesOwnedBookingStatus(proof:OwnedBookingStatus|null,booking:unknown):boolean{
  const data=row(booking);
  if(!proof||!data||data.id!==proof.bookingRequestId||!proof.quote||typeof data.status!=='string')return false;
  const status=data.status.toLowerCase();
  const canonical=status==='requested'?'pending':status==='canceled'?'cancelled':status;
  // Deliberately do not compare booking.paymentMode; an existing payment row
  // may be ONLINE_ESCROW even when the old booking still says PAY_AT_HOST.
  if(proof.bookingStatus!==canonical||proof.quote.amountMinor!==data.priceSnapshotMinor||proof.quote.currency!==data.currency)return false;
  if(proof.reservation){
    const reservation=row(data.reservation);
    if(!reservation||reservation.id!==proof.reservation.id||reservation.bookingRequestId!==proof.bookingRequestId||
      reservation.businessId!==proof.reservation.businessId||reservation.serviceId!==proof.reservation.serviceId||
      proof.reservation.businessId!==data.businessId||proof.reservation.serviceId!==data.serviceId||
      reservation.paymentMode!==proof.reservation.paymentMode||String(reservation.status).toLowerCase()!==proof.reservation.status.toLowerCase()||
      reservation.priceSnapshotMinor!==proof.reservation.priceSnapshotMinor||reservation.currency!==proof.reservation.currency)return false;
  }else if(proof.captureStatus==='not_started'&&(data.reservation||data.reservationId))return false;
  return true;
}
export function reviewHostWithPaymentStatus(booking:unknown,bookingId:string,actor:string,proof:OwnedBookingStatus|null):HostCheckoutReview|null{
  const review=reviewHostCheckout(booking,bookingId,actor);
  return review&&matchesOwnedBookingStatus(proof,booking)&&proof?.captureStatus==='not_started'&&proof.bookingStatus==='accepted'&&
    proof.paymentMode==='PAY_AT_HOST'&&proof.recordedPaymentStatus===null&&proof.reservation===null&&proof.fundsCaptured===null?review:null;
}
export function verifiedHostReservationWithStatus(booking:unknown,bookingId:string,actor:string,proof:OwnedBookingStatus|null):string|null{
  const legacy=proof?.captureStatus==='pay_at_host_reservation'&&proof.bookingStatus==='accepted';
  const reservationId=verifiedHostReservationFromBooking(booking,bookingId,actor,legacy),data=row(booking);
  if(!reservationId||!data||!proof||!matchesOwnedBookingStatus(proof,booking)||proof.fundsCaptured!==false||
    !['pay_at_host_confirmed','pay_at_host_reservation'].includes(proof.captureStatus)||proof.reservation?.id!==reservationId||
    proof.reservation.businessId!==data.businessId||proof.reservation.serviceId!==data.serviceId||proof.reservation.status.toLowerCase()!==String(row(data.reservation)?.status).toLowerCase())return null;
  return reservationId;
}
