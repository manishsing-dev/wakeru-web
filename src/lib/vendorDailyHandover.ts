import {isListingCivilZone,listingCivilDay} from './listingCivilTime.ts';
import type { VendorFinanceScope } from './vendorFinanceScope';

type Row=Record<string,unknown>;
const row=(value:unknown):Row|null=>value&&typeof value==='object'&&!Array.isArray(value)?value as Row:null;
const exact=(value:unknown):value is string=>typeof value==='string'&&Boolean(value.trim())&&value===value.trim();
const whole=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;
const unavailable=()=>new Error('Current handover data could not be verified. Retry the property.');
export const HANDOVER_FETCH_LIMIT=50;
export const HANDOVER_MAX_PAGES=20;

export interface HandoverProperty{id:string;businessName:string;regionCode:string;vendorId:string;timeZone:string|null;}
export interface HandoverStay {
  id:string;businessId:string;regionCode:string;bookingReference:string;serviceName:string;
  bookingType:'STAY';status:'confirmed'|'completed';startAt:string|null;endAt:string|null;arrives:boolean;departs:boolean;
}
export interface HandoverPage<T>{items:T[];pagination:{page:number;limit:number;total:number;totalPages:number};}

export function handoverUtcDay(value:unknown):{start:number;end:number}|null{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith('0000-'))return null;
  const date=new Date(value+'T00:00:00.000Z');
  if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==value)return null;
  return {start:date.getTime(),end:date.getTime()+86400000};
}
function iso(value:unknown):string|null{
  if(value===null)return null;
  if(typeof value!=='string'||!Number.isFinite(Date.parse(value))||new Date(value).toISOString()!==value)throw unavailable();
  return value;
}
function proof(response:unknown,scope:VendorFinanceScope,page:number,limit:number){
  const envelope=row(response),data=row(envelope?.data),p=row(data?.pagination);
  if(envelope?.success!==true||!data||data.vendorId!==scope.vendorId||data.regionCode!==scope.region||
      !Array.isArray(data.items)||!p||p.page!==page||p.limit!==limit||!whole(p.total)||!whole(p.totalPages)||
      p.totalPages!==Math.ceil(p.total/limit)||data.items.length!==Math.min(limit,Math.max(0,p.total-(page-1)*limit)))throw unavailable();
  return {data,items:data.items as unknown[],pagination:{page,limit,total:p.total,totalPages:p.totalPages}};
}
function unique<T extends {id:string}>(items:T[]):T[]{
  if(new Set(items.map(item=>item.id)).size!==items.length)throw unavailable();
  return items;
}

export function verifiedHandoverProperties(response:unknown,scope:VendorFinanceScope,page:number,limit:number):HandoverPage<HandoverProperty>{
  const current=proof(response,scope,page,limit);
  const items=unique(current.items.map(value=>{
    const item=row(value);
    if(!item||!exact(item.id)||!exact(item.businessName)||item.vendorId!==scope.vendorId||item.regionCode!==scope.region)throw unavailable();
    return {id:item.id,businessName:item.businessName,vendorId:scope.vendorId,regionCode:scope.region,timeZone:isListingCivilZone(item.timeZone)?item.timeZone:null};
  }));
  return {items,pagination:current.pagination};
}

export function verifiedHandoverStays(response:unknown,scope:VendorFinanceScope,businessId:string,dateUtc:string,page:number,limit:number,zone?:string):HandoverPage<HandoverStay>{
  const day=zone?listingCivilDay(dateUtc,zone):handoverUtcDay(dateUtc),current=proof(response,scope,page,limit);
  if(!day||current.data.businessId!==businessId||!iso(current.data.checkedAtUtc))throw unavailable();
  if(zone){
    if(current.data.dateLocal!==dateUtc||current.data.timezone!==zone||current.data.startAt!==new Date(day.start).toISOString()||current.data.endBefore!==new Date(day.end).toISOString())throw unavailable();
  }else if(current.data.dateUtc!==dateUtc||current.data.timezone!=='UTC')throw unavailable();
  const matches=(value:string|null)=>Boolean(value&&Date.parse(value)>=day.start&&Date.parse(value)<day.end);
  const items=unique(current.items.map(value=>{
    const item=row(value);
    if(!item||!exact(item.id)||item.businessId!==businessId||item.regionCode!==scope.region||!exact(item.bookingReference)||!exact(item.serviceName)||
      item.bookingType!=='STAY'||(item.status!=='confirmed'&&item.status!=='completed'))throw unavailable();
    const startAt=iso(item.startAt),endAt=iso(item.endAt);
    if(startAt&&endAt&&startAt>endAt)throw unavailable();
    const arrives=matches(startAt),departs=matches(endAt);
    if((!arrives&&!departs)||item.arrives!==arrives||item.departs!==departs)throw unavailable();
    // Exact projection: never retain any traveler/contact/payment/key fields.
    return {id:item.id,businessId,regionCode:scope.region,bookingReference:item.bookingReference,serviceName:item.serviceName,
      bookingType:'STAY' as const,status:item.status as HandoverStay['status'],startAt,endAt,arrives,departs};
  }));
  return {items,pagination:current.pagination};
}

/** Verify every server page before exposing counts or a property list. A
 * changed total, duplicate identity, failed page or over-cap venue is not an
 * empty venue or a partial success. Snapshot consistency across separate
 * requests is not assumed; the UI exposes explicit refresh/last checked. */
export async function collectHandoverPages<T extends {id:string}>(load:(page:number,limit:number)=>Promise<HandoverPage<T>>,maxPages=HANDOVER_MAX_PAGES){
  const first=await load(1,HANDOVER_FETCH_LIMIT);
  const {total,totalPages,limit}=first.pagination;
  if(totalPages>maxPages)throw new Error('This property or directory exceeds the current review limit; no partial handover is shown.');
  const items=[...first.items],ids=new Set(items.map(i=>i.id));
  for(let page=2;page<=totalPages;page++){
    const next=await load(page,limit);
    if(next.pagination.total!==total||next.pagination.totalPages!==totalPages||next.pagination.page!==page||next.pagination.limit!==limit)throw unavailable();
    for(const item of next.items){if(ids.has(item.id))throw unavailable();ids.add(item.id);items.push(item);}
  }
  if(items.length!==total||ids.size!==total)throw unavailable();
  return items;
}
export function sortHandoverStays(items:HandoverStay[]):HandoverStay[]{
  const time=(item:HandoverStay)=>Math.min(item.arrives&&item.startAt?Date.parse(item.startAt):Infinity,item.departs&&item.endAt?Date.parse(item.endAt):Infinity);
  return [...items].sort((a,b)=>time(a)-time(b)||a.id.localeCompare(b.id));
}
