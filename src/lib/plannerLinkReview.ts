import type { IItineraryActivity, IItineraryDay, ITravelPlan } from '../types/travelPlan.types.ts';
import { bookingQuoteExponent } from './bookingCheckoutReview.ts';

type Row = Record<string, unknown>;
export type BookingLinkKind = 'stay' | 'flight' | 'transport';
const kinds = new Set(['stay','flight','transport']);
const statuses = new Set(['pending','confirmed','cancelled','delayed','completed']);
const categories = new Set(['sightseeing','food','stay','transit','activity','shopping','other']);
const asRow = (v:unknown):Row|null => v && typeof v==='object' && !Array.isArray(v) ? v as Row : null;
const clean = (v:unknown):v is string => typeof v==='string' && v.length>0 && v===v.trim();

export function plannerStableId(v:unknown):string|null {
  const r=asRow(v);
  if(!r || r._id!==undefined && !clean(r._id) || r.id!==undefined && !clean(r.id)) return null;
  if(r._id!==undefined && r.id!==undefined && r._id!==r.id) return null;
  return clean(r._id)?r._id:clean(r.id)?r.id:null;
}
function dateKey(v:unknown):string|null {
  if(typeof v!=='string')return null;
  const date=v.slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||v!==date&&(!/^\d{4}-\d{2}-\d{2}T/.test(v)||!Number.isFinite(Date.parse(v))))return null;
  const parsed=Date.parse(date+'T00:00:00Z');
  return Number.isFinite(parsed)&&new Date(parsed).toISOString().slice(0,10)===date?date:null;
}
function canonical(v:unknown):unknown{
  if(Array.isArray(v))return v.map(canonical);
  const r=asRow(v);
  return r?Object.fromEntries(Object.keys(r).sort().map(k=>[k,canonical(r[k])])):v;
}
export const samePlannerRecord=(a:unknown,b:unknown):boolean=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
type Link={kind:BookingLinkKind;id:string};
function activityLink(row:Row):Link|null {
  if(typeof row.linkedBookingType!=='string'||!kinds.has(row.linkedBookingType)||!clean(row.linkedBookingId))return null;
  return {kind:row.linkedBookingType as BookingLinkKind,id:row.linkedBookingId};
}
function declaredLink(row:Row):boolean {
  return row.linkedBookingType!==undefined || row.linkedBookingId!==undefined || row.linkedBookingStatus!==undefined || asRow(row.vendorRef)?.bookingLink!==undefined;
}
function matchingBooking(plan:ITravelPlan,kind:BookingLinkKind,id:string):Row|null{
  const rows=kind==='stay'?plan.accommodationDetails:kind==='flight'?plan.flightDetails:plan.transportDetails;
  if(!Array.isArray(rows))return null;
  const matches=rows.filter(r=>plannerStableId(r)===id);
  return matches.length===1?asRow(matches[0]):null;
}
/** Trust only the complete, current trip plan returned by the authorized GET.
 * Stable activity and day IDs are needed to prove no hidden duplicate link. */
export function verifiedPlannerLinkPlan(response:unknown,tripId:string):ITravelPlan|null{
  const outer=asRow(response),data=asRow(outer?.data),plan=asRow(data?.plan??data);
  // TravelPlanController responds with status:'success'; some existing
  // adapters use success:true. Reject an explicit contradictory envelope.
  if(!outer||outer.success!==undefined&&outer.success!==true||outer.status!==undefined&&outer.status!=='success'||outer.success!==true&&outer.status!=='success'||
    !plan||plan.tripId!==tripId||!plannerStableId(plan)||!Array.isArray(plan.itinerary))return null;
  const dayIds=new Set<string>(),activityIds=new Set<string>(),links=new Set<string>();
  for(const dayValue of plan.itinerary){
    const day=asRow(dayValue),id=plannerStableId(day);
    if(!day||!id||dayIds.has(id)||!Array.isArray(day.activities)||!dateKey(day.date))return null;
    dayIds.add(id);
    for(const value of day.activities){
      const activity=asRow(value),aid=plannerStableId(activity);
      if(!activity||!aid||activityIds.has(aid))return null;
      activityIds.add(aid);
      const link=activityLink(activity);
      if(declaredLink(activity)&&!link)return null;
      if(link){
        const key=link.kind+':'+link.id;
        if(links.has(key))return null;
        links.add(key);
      }
    }
  }
  return plan as unknown as ITravelPlan;
}
function protectedRoundTrip(value:unknown):boolean{
  const r=asRow(value);
  if(!r||!clean(r._id)||r._id!==plannerStableId(r)||!activityLink(r)||!clean(r.activity)||typeof r.time!=='string'||r.time!==r.time.trim()||typeof r.category!=='string'||!categories.has(r.category))return false;
  // Backend protected-row check compares exact persisted values, while the
  // request sanitizer trims/defaults/drops fields. Refuse any lossy conversion.
  if(r.linkedBookingStatus!==undefined&&(typeof r.linkedBookingStatus!=='string'||!statuses.has(r.linkedBookingStatus)))return false;
  for(const field of ['location','notes','bookingReference']) if(r[field]!==undefined&&!clean(r[field]))return false;
  if(r.currency!==undefined&&bookingQuoteExponent(r.currency)===null)return false;
  if(r.cost!==undefined){
    const exponent=bookingQuoteExponent(r.currency);
    if(typeof r.cost!=='number'||!Number.isFinite(r.cost)||r.cost<0||exponent===null||Number(r.cost.toFixed(exponent))!==r.cost||!Number.isSafeInteger(Math.round(r.cost*10**exponent)))return false;
  }
  if(r.vendorRef!==undefined&&!asRow(r.vendorRef))return false;
  // Future/unknown schema fields must not be assumed to survive a full PATCH.
  return Object.keys(r).every(k=>['_id','id','time','activity','category','location','cost','currency','notes','linkedBookingType','linkedBookingId','linkedBookingStatus','vendorRef','bookingReference'].includes(k));
}
function hasLegacy(day:IItineraryDay):boolean{
  return ['morning','afternoon','sunset','morningActivity','afternoonActivity','sunsetActivity','eveningActivity'].some(key=>Boolean((day as unknown as Row)[key]));
}
export type PlannerLinkReview = {kind:'existing';date:string;activityId:string}
  | {kind:'append';date:string;dayId:string|null;previous:IItineraryActivity[];dayNumber:number}
  | {kind:'unavailable';reason:string};

export function reviewPlannerBookingLink(rendered:ITravelPlan,fresh:ITravelPlan,kind:BookingLinkKind,id:string,date:string):PlannerLinkReview{
  const before=matchingBooking(rendered,kind,id),current=matchingBooking(fresh,kind,id);
  if(!before||!current||!samePlannerRecord(before,current))return {kind:'unavailable',reason:'The saved booking changed or is unavailable. Refresh and review it first.'};
  for(const day of fresh.itinerary){
    const linked=day.activities!.find(a=>a.linkedBookingType===kind&&a.linkedBookingId===id);
    if(linked)return {kind:'existing',date:dateKey(day.date)!,activityId:plannerStableId(linked)!};
  }
  if(current.status==='cancelled'||current.status==='canceled')return {kind:'unavailable',reason:'Cancelled bookings remain in history and cannot be linked as active items.'};
  const actualDate=dateKey(kind==='stay'?current.checkIn:current.date);
  if(!actualDate||actualDate!==date||typeof current.status!=='string'||!statuses.has(current.status))return {kind:'unavailable',reason:'The current booking date or status needs review.'};
  const targets=fresh.itinerary.filter(day=>dateKey(day.date)===date);
  if(targets.length>1)return {kind:'unavailable',reason:'More than one current itinerary day matches this date. Review the itinerary first.'};
  const day=targets[0];
  const seenTargets=rendered.itinerary.filter(row=>dateKey(row.date)===date);
  if(seenTargets.length>1||seenTargets.length===1&&(!day||plannerStableId(seenTargets[0])!==plannerStableId(day)))return {kind:'unavailable',reason:'The itinerary day changed. Refresh and review the current day first.'};
  if(day&&(hasLegacy(day)||!day.activities!.every(protectedRoundTrip)))return {kind:'unavailable',reason:'Linking to this day could replace existing activities. Your itinerary was not changed. A safe booking link is unavailable until the planner is updated.'};
  return {kind:'append',date,dayId:day?plannerStableId(day):null,previous:day?.activities??[],dayNumber:fresh.itinerary.length+1};
}

/** Exact read-back of the saved link, its intended day, and every prior row.
 * This verifies what is reported after the write, not atomic concurrency. */
export function verifiedPlannerLinkResult(plan:ITravelPlan,review:Extract<PlannerLinkReview,{kind:'append'}>,kind:BookingLinkKind,id:string,activity:IItineraryActivity):{activityId:string;dayId:string}|null{
  const days=plan.itinerary.filter(d=>dateKey(d.date)===review.date);
  if(days.length!==1)return null;
  const d=days[0],dayId=plannerStableId(d);
  if(!dayId||review.dayId&&dayId!==review.dayId)return null;
  const matches=d.activities!.filter(a=>a.linkedBookingType===kind&&a.linkedBookingId===id);
  if(matches.length!==1)return null;
  const actual=matches[0],aid=plannerStableId(actual);
  if(!aid||actual.activity!==activity.activity||actual.time!==activity.time||actual.category!==activity.category||actual.location!==activity.location||actual.linkedBookingStatus!==activity.linkedBookingStatus||actual.cost!==activity.cost||actual.currency!==activity.currency||actual.notes!==activity.notes)return null;
  if(!review.previous.every(a=>d.activities!.some(b=>plannerStableId(a)===plannerStableId(b)&&samePlannerRecord(a,b))))return null;
  return {activityId:aid,dayId};
}
