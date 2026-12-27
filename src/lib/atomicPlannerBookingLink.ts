import type {ITravelPlan} from '../types/travelPlan.types.ts';
import {plannerStableId,samePlannerRecord,type BookingLinkKind} from './plannerLinkReview.ts';

type Row=Record<string,unknown>;
const row=(v:unknown):Row|null=>v&&typeof v==='object'&&!Array.isArray(v)?v as Row:null;
const text=(v:unknown)=>typeof v==='string'?v.trim():'';
const validId=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v===v.trim();
const validTime=(v:string)=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
const statusSet=new Set(['pending','confirmed','cancelled','delayed','completed']);
const dateKey=(v:unknown)=>{
  if(typeof v!=='string')return null;
  const d=v.slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||v!==d&&!Number.isFinite(Date.parse(v)))return null;
  const ts=Date.parse(d+'T00:00:00Z');
  return Number.isFinite(ts)&&new Date(ts).toISOString().slice(0,10)===d?d:null;
};
const matching=(plan:ITravelPlan,kind:BookingLinkKind,id:string)=>{
  const list=kind==='stay'?plan.accommodationDetails:kind==='flight'?plan.flightDetails:plan.transportDetails;
  if(!Array.isArray(list))return null;
  const rows=list.filter(x=>plannerStableId(x)===id);return rows.length===1?row(rows[0]):null;
};
export type AtomicBookingLinkBody={
  bookingType:BookingLinkKind;bookingId:string;expectedVersion:number;expectedDate:string;targetDayId:string|null;
  reviewedStatus:string|null;reviewedTime:string|null;
};
type Projection={title:string;location:string|null;category:'stay'|'transit'};
export type AtomicBookingLinkReview={kind:'append';body:AtomicBookingLinkBody;projection:Projection}
  |{kind:'existing';date:string;activityId:string}|{kind:'unavailable';reason:string};
const unavailable=(reason:string):AtomicBookingLinkReview=>({kind:'unavailable',reason});
export function buildAtomicBookingLink(rendered:ITravelPlan,fresh:ITravelPlan,kind:BookingLinkKind,id:string,reviewedDate:string):AtomicBookingLinkReview{
  const previous=matching(rendered,kind,id),current=matching(fresh,kind,id);
  if(!previous||!current||!samePlannerRecord(previous,current))return unavailable('The saved booking changed or is unavailable. Refresh and review it first.');
  if(current.ownerUserId!=null||current.isPrivate!==undefined&&current.isPrivate!==false||current.scope!==undefined&&current.scope!=='shared'||
    current.isWakeruPartner||current.vendorRef||current.reservationId||current.providerBookingId||current.bookingReference||current.vendorBusinessId||current.vendorServiceId)
    return unavailable('Only a current shared manual booking can be linked.');
  const date=dateKey(kind==='stay'?current.checkIn:current.date);
  const status=current.status==null||current.status===''?null:text(current.status).toLowerCase();
  if(date!==reviewedDate||!date||status!==null&&!statusSet.has(status))return unavailable('Review the saved booking date and status.');
  const time=kind==='stay'?text(current.checkInTime):text(current.time);
  if(kind==='stay'&&current.checkInTime!=null&&typeof current.checkInTime!=='string'||(kind!=='stay'||time!=='')&&!validTime(time))return unavailable('Review the actual saved check-in or travel time.');
  const hotel=text(current.hotelName),from=text(current.from),to=text(current.to),type=text(current.type);
  if(kind==='stay'?!hotel:!from||!to||kind==='transport'&&!type)return unavailable('Review the saved booking details first.');
  const projection:Projection=kind==='stay'?{title:'Hotel check-in · '+hotel,location:text(current.address)||hotel,category:'stay'}:
    {title:(kind==='flight'?'Flight ':type+': ')+from+' → '+to,location:to,category:'transit'};
  const target=fresh.itinerary.filter(d=>dateKey(d.date)===date);
  if(target.length>1)return unavailable('More than one itinerary day matches. Review the itinerary first.');
  const linked=fresh.itinerary.flatMap(d=>(d.activities??[]).filter(a=>a.linkedBookingType===kind&&a.linkedBookingId===id).map(a=>({d,a})));
  if(linked.length>1)return unavailable('The itinerary contains duplicate booking links.');
  if(linked.length===1){
    const {d,a}=linked[0],activityId=plannerStableId(a);
    if(!activityId||dateKey(d.date)!==date||a.activity!==projection.title||a.category!==projection.category||
      (a.location??null)!==projection.location||(a.linkedBookingStatus??null)!==status||
      (a.time||null)!==(time||null)&&!(kind==='stay'&&!time&&validTime(a.time)))
      return unavailable('The existing booking link requires review.');
    return {kind:'existing',date,activityId};
  }
  if(status==='cancelled')return unavailable('Cancelled bookings remain in history and cannot be linked.');
  if(!Number.isSafeInteger(fresh.version)||(fresh.version??0)<1)return unavailable('The current travel plan has no verified version. Refresh first.');
  const seen=rendered.itinerary.filter(d=>dateKey(d.date)===date);
  if(seen.length>1||seen.length!==target.length||seen.length===1&&plannerStableId(seen[0])!==plannerStableId(target[0]))
    return unavailable('The target itinerary day changed. Refresh and review it first.');
  const day=target[0];
  const targetDayId=day?plannerStableId(day):null;
  if(day&&!targetDayId)return unavailable('The target itinerary day has no stable identity.');
  if(current.dayId&&(current.dayId!==targetDayId)||current.stopId&&(current.stopId!==day?.stopId))
    return unavailable('Choose the saved booking’s assigned day or stop first.');
  return {kind:'append',body:{bookingType:kind,bookingId:id,expectedVersion:fresh.version!,expectedDate:date,targetDayId,reviewedStatus:status,reviewedTime:time||null},projection};
}
type Ack={activityId:string;dayId:string;version:number;created:boolean;planningTime:string|null};
export function verifyAtomicBookingAck(raw:unknown,tripId:string,review:Extract<AtomicBookingLinkReview,{kind:'append'}>):Ack|null{
  const root=row(raw),a=row(root?.data);
  const b=review.body;
  if(!root||root.status!=='success'&&root.success!==true||root.success!==undefined&&root.success!==true||root.status!==undefined&&root.status!=='success'||
    !a||a.tripId!==tripId||a.bookingType!==b.bookingType||a.bookingId!==b.bookingId||a.date!==b.expectedDate||
    !validId(a.activityId)||!validId(a.dayId)||b.targetDayId&&a.dayId!==b.targetDayId||
    typeof a.version!=='number'||!Number.isSafeInteger(a.version)||a.version<b.expectedVersion||typeof a.created!=='boolean'||
    a.created&&a.version!==b.expectedVersion+1||a.linkedBookingStatus!==b.reviewedStatus||
    a.planningTime!==b.reviewedTime||a.planningTimeSource!==(b.reviewedTime?'reviewed_manual_time':'unknown'))return null;
  return {activityId:a.activityId,dayId:a.dayId,version:a.version,created:a.created,planningTime:b.reviewedTime};
}
export function verifyAtomicBookingReadback(plan:ITravelPlan,review:Extract<AtomicBookingLinkReview,{kind:'append'}>,ack:Ack):boolean{
  const b=review.body,p=review.projection;
  if(!Number.isSafeInteger(plan.version)||(plan.version??0)<ack.version)return false;
  const found=plan.itinerary.flatMap(d=>(d.activities??[]).filter(a=>a.linkedBookingType===b.bookingType&&a.linkedBookingId===b.bookingId).map(a=>({d,a})));
  if(found.length!==1)return false;
  const {d,a}=found[0];
  return plannerStableId(d)===ack.dayId&&dateKey(d.date)===b.expectedDate&&plannerStableId(a)===ack.activityId&&a.activity===p.title&&a.category===p.category&&
    (a.location??null)===p.location&&(a.time||null)===ack.planningTime&&(a.linkedBookingStatus??null)===b.reviewedStatus&&a.cost==null&&a.currency==null;
}
