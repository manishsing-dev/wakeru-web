import {listingCivilDay,listingCivilDateRange} from './listingCivilTime.ts';
import { bookingQuoteExponent } from './bookingCheckoutReview.ts';
type Row=Record<string,unknown>;
const row=(value:unknown):Row|null=>value&&typeof value==='object'&&!Array.isArray(value)?value as Row:null;
const text=(value:unknown):string|null=>typeof value==='string'&&value.trim()?value.trim():null;
const identity=(value:unknown):string|null=>typeof value==='string'&&value.length>0&&value===value.trim()?value:null;
const date=(value:unknown):string|null=>typeof value==='string'&&Number.isFinite(Date.parse(value))?value:null;
export interface SafeVendorReservation {
  id:string;businessId:string;regionCode:string;serviceId:string;bookingRequestId:string;
  bookingReference:string|null;serviceName:string|null;status:string;startAt:string|null;completedAt:string|null;
  amountMinor:number|null;currency:string|null;
}
/** Project strictly necessary operational fields, never access credentials, raw payloads or guessed passes. */
export function safeVendorReservation(value:unknown,businessId:string,region:string,reservationId?:string):SafeVendorReservation|null{
  const data=row(value),id=identity(data?.id),serviceId=identity(data?.serviceId),bookingRequestId=identity(data?.bookingRequestId);
  if(!data||!id||!serviceId||!bookingRequestId||data.businessId!==businessId||data.regionCode!==region||(reservationId!==undefined&&data.id!==reservationId))return null;
  const currency=typeof data.currency==='string'&&bookingQuoteExponent(data.currency)!==null?data.currency:null;
  const amountMinor=currency&&typeof data.priceSnapshotMinor==='number'&&Number.isSafeInteger(data.priceSnapshotMinor)&&data.priceSnapshotMinor>=0?data.priceSnapshotMinor:null;
  const service=row(data.service);
  return {id,businessId,regionCode:region,serviceId,bookingRequestId,bookingReference:text(data.bookingReference),serviceName:text(service?.serviceName)||text(data.serviceName),status:text(data.status)?.toLowerCase()||'unknown',
    startAt:date(data.startAt),completedAt:date(data.completedAt),amountMinor,currency};
}
export function sameReservationReview(left:SafeVendorReservation,right:SafeVendorReservation|null):boolean{
  return Boolean(right&&left.id===right.id&&left.businessId===right.businessId&&left.regionCode===right.regionCode&&left.serviceId===right.serviceId&&left.bookingRequestId===right.bookingRequestId&&left.status===right.status);
}
export function isEligibleVendorCompletion(value:SafeVendorReservation|null):boolean{
  return Boolean(value&&['confirmed','accepted'].includes(value.status));
}
export function verifiedVendorCompletion(value:unknown,review:SafeVendorReservation):SafeVendorReservation|null{
  const response=row(value);
  if(response?.success!==true)return null;
  const completed=safeVendorReservation(response.data,review.businessId,review.regionCode,review.id);
  return completed&&completed.serviceId===review.serviceId&&completed.bookingRequestId===review.bookingRequestId&&completed.status==='completed'&&completed.completedAt?completed:null;
}
export function confirmsVendorCompletion(value:SafeVendorReservation|null,review:SafeVendorReservation):boolean{
  return Boolean(value&&value.id===review.id&&value.businessId===review.businessId&&value.regionCode===review.regionCode&&value.serviceId===review.serviceId&&value.bookingRequestId===review.bookingRequestId&&value.status==='completed'&&value.completedAt);
}

export const VENDOR_RESERVATION_STATUSES=['confirmed','completed','cancelled','no_show'] as const;
export type VendorReservationStatus=typeof VENDOR_RESERVATION_STATUSES[number];
export type VendorReservationFilter={status?:VendorReservationStatus;arrivalFromUtc?:string;arrivalThroughUtc?:string;arrivalFromLocal?:string;arrivalThroughLocal?:string;arrivalTimeZone?:string};
function utcDay(value:unknown):number|null{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
  const parsed=new Date(value+'T00:00:00.000Z');
  return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===value?parsed.getTime():null;
}
export function validReservationUtcRange(from:string,through:string):boolean{
  const start=utcDay(from),end=utcDay(through);return start!==null&&end!==null&&start<=end;
}
export function localReservationRange(filter:VendorReservationFilter):{start:number;end:number|null}|null{
  if(filter.arrivalFromUtc||filter.arrivalThroughUtc||!filter.arrivalFromLocal||!filter.arrivalTimeZone)return null;
  if(filter.arrivalThroughLocal)return listingCivilDateRange(filter.arrivalFromLocal,filter.arrivalThroughLocal,filter.arrivalTimeZone);
  const day=listingCivilDay(filter.arrivalFromLocal,filter.arrivalTimeZone);
  return day?{start:day.start,end:null}:null;
}
export function verifiesLocalReservationFilter(proof:unknown,filter:VendorReservationFilter):boolean{
  const value=row(proof),range=localReservationRange(filter);
  return !!(value&&range&&value.fromLocal===filter.arrivalFromLocal&&value.throughLocal===(filter.arrivalThroughLocal??null)&&value.timezone===filter.arrivalTimeZone&&value.startAt===new Date(range.start).toISOString()&&value.endBefore===(range.end===null?null:new Date(range.end).toISOString()));
}
export function reservationMatchesFilter(value:SafeVendorReservation,filter:VendorReservationFilter):boolean{
  if(filter.status&&value.status!==filter.status)return false;
  if(filter.arrivalFromUtc||filter.arrivalThroughUtc){
    if(!filter.arrivalFromUtc||!filter.arrivalThroughUtc||!validReservationUtcRange(filter.arrivalFromUtc,filter.arrivalThroughUtc)||!value.startAt)return false;
    const start=utcDay(filter.arrivalFromUtc)!,end=utcDay(filter.arrivalThroughUtc)!+86400000,actual=Date.parse(value.startAt);
    if(!Number.isFinite(actual)||actual<start||actual>=end)return false;
  }
  if(filter.arrivalFromLocal||filter.arrivalThroughLocal||filter.arrivalTimeZone){
    const range=localReservationRange(filter),actual=value.startAt?Date.parse(value.startAt):NaN;
    if(!range||!Number.isFinite(actual)||actual<range.start||(range.end!==null&&actual>=range.end))return false;
  }
  return true;
}
