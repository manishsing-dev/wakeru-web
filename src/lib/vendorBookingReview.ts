import type { VendorFinanceScope } from './vendorFinanceScope.ts';
import { isEligibleVendorCompletion, safeVendorReservation, sameReservationReview, type SafeVendorReservation } from './vendorReservationProof.ts';

type Row=Record<string,unknown>;
const asRow=(value:unknown):Row|null=>value&&typeof value==='object'&&!Array.isArray(value)?value as Row:null;
const exact=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(value);
const statuses=new Set(['requested','pending','accepted','confirmed','completed','declined','rejected','cancelled','canceled','expired']);
const status=(value:unknown)=>typeof value==='string'&&statuses.has(value.toLowerCase())?value.toLowerCase():null;

/** The global list is a current vendor-authorized endpoint, but its selected
 * business projection omits owner/region. Verify the actual booking region and
 * business identity; never use a list item as reviewed completion authority. */
export function currentVendorBookingListRow(value:unknown,scope:VendorFinanceScope):boolean {
  const data=asRow(value),business=asRow(data?.business);
  return Boolean(data&&exact(data.id)&&exact(data.businessId)&&data.regionCode===scope.region&&business?.id===data.businessId&&status(data.status));
}
/** Full owned-detail endpoint supplies the canonical business owner/region. */
export function currentVendorBookingDetail(value:unknown,scope:VendorFinanceScope,requestId:string):boolean {
  const outer=asRow(value),data=asRow(outer?.data),business=asRow(data?.business);
  return Boolean(outer?.success===true&&data?.id===requestId&&currentVendorBookingListRow(data,scope)&&business?.vendorId===scope.vendorId&&business.regionCode===scope.region);
}
export interface VendorBookingReservationReview {bookingId:string;bookingStatus:string;reservation:SafeVendorReservation}
/** Only a live owned booking detail with a coherent linked reservation is
 * eligible for navigation to the independent guarded reservation workflow. */
export function reviewVendorBookingReservation(value:unknown,scope:VendorFinanceScope,requestId:string):VendorBookingReservationReview|null{
  if(!currentVendorBookingDetail(value,scope,requestId))return null;
  const data=asRow(asRow(value)?.data)!;
  const bookingStatus=status(data.status);
  if(!bookingStatus||!['accepted','confirmed'].includes(bookingStatus)||!exact(data.businessId)||!exact(data.serviceId))return null;
  const nested=asRow(data.reservation),id=nested?.id;
  if(!exact(id))return null;
  const reservation=safeVendorReservation(nested,data.businessId,scope.region,id);
  if(!reservation||reservation.bookingRequestId!==requestId||reservation.serviceId!==data.serviceId||!isEligibleVendorCompletion(reservation))return null;
  return {bookingId:requestId,bookingStatus,reservation};
}
export function sameVendorBookingReservationReview(left:VendorBookingReservationReview,right:VendorBookingReservationReview|null):boolean{
  return Boolean(right&&left.bookingId===right.bookingId&&left.bookingStatus===right.bookingStatus&&sameReservationReview(left.reservation,right.reservation));
}
export function currentVendorBookingReservation(value:unknown,review:VendorBookingReservationReview):SafeVendorReservation|null {
  const outer=asRow(value);
  if(outer?.success!==true)return null;
  const reservation=safeVendorReservation(outer.data,review.reservation.businessId,review.reservation.regionCode,review.reservation.id);
  return reservation&&sameReservationReview(review.reservation,reservation)&&isEligibleVendorCompletion(reservation)?reservation:null;
}
