type Row=Record<string,unknown>;
function row(value:unknown):Row|null{return value&&typeof value==='object'&&!Array.isArray(value)?value as Row:null;}
function text(value:unknown):string|undefined{return typeof value==='string'&&value.trim()?value:undefined;}
export interface PublicReservationVoucher {
  id:string;bookingRequestId:string;bookingReference?:string;status:'CONFIRMED'|'ACCEPTED'|'COMPLETED'|'CANCELLED'|'UNKNOWN';
  businessId?:string;businessName?:string;serviceName?:string;startAt?:string;endAt?:string;bookingDate?:string;
  currency?:string;priceSnapshotMinor?:number;
}
/** Call only with a newly authorized owned server GET. Never use an offline legacy cache.
 * No current response proves issuance/provenance/expiry of access credentials, so this
 * projection intentionally excludes digitalKey, fulfillmentPayload and all raw attributes. */
export function liveReservationVoucher(value:unknown,requestedId:string,scope:{userId:string;region:string}):PublicReservationVoucher|null{
  const raw=row(value);
  if(!raw||!text(raw.id)||!text(raw.bookingRequestId)||
    (raw.id!==requestedId&&raw.bookingRequestId!==requestedId)||
    scope.userId==='anon'||!scope.userId||raw.regionCode!==scope.region||
    !(raw.travelerUserId===scope.userId||(raw.travelerUserId===null&&text(raw.travelerHash))))return null;
  const normalized=typeof raw.status==='string'?raw.status.toUpperCase():'';
  const status=normalized==='CANCELED'?'CANCELLED':normalized;
  const authoritativeStatus=['CONFIRMED','ACCEPTED','COMPLETED','CANCELLED'].includes(status)?status as PublicReservationVoucher['status']:'UNKNOWN';
  return {
    id:raw.id as string,bookingRequestId:raw.bookingRequestId as string,bookingReference:text(raw.bookingReference),
    status:authoritativeStatus,businessId:text(raw.businessId),businessName:text(raw.businessName),
    serviceName:text(raw.serviceName)||text(row(raw.service)?.serviceName),
    startAt:text(raw.startAt),endAt:text(raw.endAt),bookingDate:text(raw.bookingDate),
    currency:text(raw.currency),
    priceSnapshotMinor:typeof raw.priceSnapshotMinor==='number'&&Number.isSafeInteger(raw.priceSnapshotMinor)&&raw.priceSnapshotMinor>=0?raw.priceSnapshotMinor:undefined,
  };
}
