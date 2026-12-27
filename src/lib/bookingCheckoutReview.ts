type Row=Record<string,unknown>;
const CURRENCY_EXPONENTS:Readonly<Record<string,number>>=Object.freeze(Object.fromEntries([
  ...['JPY','KRW','VND','CLP','ISK'].map(code=>[code,0]),
  ...['BHD','KWD','OMR','JOD'].map(code=>[code,3]),
  ...['INR','USD','EUR','GBP','AUD','CAD','CHF','SGD','AED','SAR','THB','MYR','IDR','PHP'].map(code=>[code,2]),
]));
function row(value:unknown):Row|null{return value&&typeof value==='object'&&!Array.isArray(value)?value as Row:null;}
function id(value:unknown):value is string{return typeof value==='string'&&Boolean(value.trim());}
function status(value:unknown):string{return typeof value==='string'?value.toUpperCase():'';}
export interface HostCheckoutReview {
  bookingId:string;travelerUserId:string;businessId:string;serviceId:string;amountMinor:number;currency:string;
}
export function bookingQuoteExponent(currency:unknown):number|null{
  return typeof currency==='string'&&Object.prototype.hasOwnProperty.call(CURRENCY_EXPONENTS,currency)?CURRENCY_EXPONENTS[currency]:null;
}
function quote(value:unknown){
  const data=row(value);
  if(!data||typeof data.priceSnapshotMinor!=='number'||!Number.isSafeInteger(data.priceSnapshotMinor)||data.priceSnapshotMinor<0||
    typeof data.currency!=='string'||!Object.prototype.hasOwnProperty.call(CURRENCY_EXPONENTS,data.currency))return null;
  return {amountMinor:data.priceSnapshotMinor,currency:data.currency};
}
export function formatBookingQuote(value:unknown):string|null{
  const amount=quote(value);if(!amount)return null;
  const exponent=CURRENCY_EXPONENTS[amount.currency];
  return amount.currency+' '+new Intl.NumberFormat('en-IN',{style:'currency',currency:amount.currency,minimumFractionDigits:exponent,maximumFractionDigits:exponent})
    .format(amount.amountMinor/(10**exponent));
}
/** Historical booking detail does not prove a missing payment relation means no order.
 * The backend's checkout mode-conflict guard remains authoritative. Never enter a
 * new checkout from a row with any known online/pending/reservation evidence. */
export function hasKnownCheckoutHistory(value:unknown):boolean{
  const data=row(value);
  if(!data)return true;
  return Boolean(data.paymentMode==='ONLINE_ESCROW'||data.bookingPayment||data.payment||data.reservation||data.reservationId||
    (typeof data.paymentMode==='string'&&data.paymentMode!==''&&data.paymentMode!=='PAY_AT_HOST')||
    (typeof data.paymentStatus==='string'&&data.paymentStatus.trim()&&!['NONE','NOT_STARTED'].includes(status(data.paymentStatus))));
}
export function reviewHostCheckout(value:unknown,bookingId:string,actor:string):HostCheckoutReview|null{
  const data=row(value),amount=quote(value);
  if(!data||!amount||!id(actor)||data.id!==bookingId||data.travelerUserId!==actor||
    status(data.status)!=='ACCEPTED'||!id(data.businessId)||!id(data.serviceId)||hasKnownCheckoutHistory(data))return null;
  return {bookingId,travelerUserId:actor,businessId:data.businessId,serviceId:data.serviceId,...amount};
}
export function sameHostCheckout(a:HostCheckoutReview|null,b:HostCheckoutReview|null):boolean{
  return Boolean(a&&b&&a.bookingId===b.bookingId&&a.travelerUserId===b.travelerUserId&&a.businessId===b.businessId&&a.serviceId===b.serviceId&&a.currency===b.currency&&a.amountMinor===b.amountMinor);
}
function exactHostReservation(value:unknown,review:HostCheckoutReview):string|null{
  const r=row(value);
  return r&&id(r.id)&&r.bookingRequestId===review.bookingId&&r.travelerUserId===review.travelerUserId&&
    r.businessId===review.businessId&&r.serviceId===review.serviceId&&r.paymentMode==='PAY_AT_HOST'&&
    ['CONFIRMED','COMPLETED'].includes(status(r.status))&&r.priceSnapshotMinor===review.amountMinor&&r.currency===review.currency?r.id:null;
}
export function verifiedHostCheckoutAck(value:unknown,review:HostCheckoutReview):string|null{
  const result=row(value),pay=row(result?.bookingPayment);
  if(!result||!pay||result.paymentMode!=='PAY_AT_HOST'||result.requiresGatewayCheckout!==false||
    result.checkoutUrl||result.gatewayUrl||result.clientSecret||result.orderId||pay.providerOrderId||
    !id(pay.id)||pay.provider!=='pay_at_host'||pay.paymentMode!=='PAY_AT_HOST'||pay.status!=='PAY_AT_HOST_CONFIRMED'||
    pay.bookingRequestId!==review.bookingId||pay.travelerUserId!==review.travelerUserId||pay.businessId!==review.businessId||pay.serviceId!==review.serviceId||
    pay.grossAmountMinor!==review.amountMinor||pay.currency!==review.currency)return null;
  const reservationId=exactHostReservation(result.reservation,review);
  return reservationId&&pay.reservationId===reservationId?reservationId:null;
}
export function verifiedHostReservationFromBooking(value:unknown,bookingId:string,actor:string,allowAcceptedLegacyReservation=false):string|null{
  const data=row(value),amount=quote(value);
  if(!data||!amount||data.id!==bookingId||data.travelerUserId!==actor||!id(data.businessId)||!id(data.serviceId)||
    data.paymentMode!=='PAY_AT_HOST'||!['CONFIRMED','COMPLETED',...(allowAcceptedLegacyReservation?['ACCEPTED']:[])].includes(status(data.status)))return null;
  return exactHostReservation(data.reservation,{bookingId,travelerUserId:actor,businessId:data.businessId,serviceId:data.serviceId,...amount});
}
export function verifiesOwnedHostReservation(value:unknown,booking:unknown,bookingId:string,actor:string,allowAcceptedLegacyReservation=false):boolean{
  const data=row(booking),amount=quote(booking);
  const expected=verifiedHostReservationFromBooking(booking,bookingId,actor,allowAcceptedLegacyReservation);
  return Boolean(expected&&data&&amount&&id(data.businessId)&&id(data.serviceId)&&
    exactHostReservation(value,{bookingId,travelerUserId:actor,businessId:data.businessId,serviceId:data.serviceId,...amount})===expected);
}
/** Per-tab opaque receipt only; same reviewed request retries never choose a new UUID. */
export async function hostCheckoutReceipt(scope:{userId:string;region:string},review:HostCheckoutReview,storage:Pick<Storage,'getItem'|'setItem'>):Promise<string|null>{
  try{
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([scope.userId,scope.region,review])));
    const slot='wakeru_host_checkout_v1:'+Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
    const old=storage.getItem(slot),valid=/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
    if(old!==null)return valid.test(old)?old:null;
    const key=crypto.randomUUID();if(!valid.test(key))return null;
    storage.setItem(slot,key);return key;
  }catch{return null;}
}
