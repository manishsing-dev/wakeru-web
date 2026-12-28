/** Explicit IANA zone operations. Never guess from region, browser, or device.
 * A local calendar day is a half-open real-instant interval, not 24 hours.
 */
const zoneCache = new Map<string,boolean>();
export function isListingCivilZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || zone.length > 100 ||
      !/^(?:UTC|[A-Za-z][A-Za-z0-9_+.-]*(?:\/[A-Za-z0-9_+.-]+)+)$/.test(zone)) return false;
  const cached=zoneCache.get(zone);if(cached!==undefined)return cached;
  let valid=false;
  try {new Intl.DateTimeFormat('en-US',{timeZone:zone}).format(0);valid=true;}catch{/* invalid zone */}
  if(zoneCache.size>=128)zoneCache.clear();zoneCache.set(zone,valid);return valid;
}

export function validCivilDate(value:unknown):value is string{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith('0000-'))return false;
  const date=new Date(value+'T00:00:00.000Z');
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}

export function addCivilDays(value:string,days:number):string|null{
  if(!validCivilDate(value)||!Number.isSafeInteger(days))return null;
  const date=new Date(value+'T00:00:00.000Z');
  date.setUTCDate(date.getUTCDate()+days);
  const next=Number.isFinite(date.getTime())?date.toISOString().slice(0,10):'';
  return validCivilDate(next)?next:null;
}

const formatterCache=new Map<string,Intl.DateTimeFormat>();
function formatter(zone:string):Intl.DateTimeFormat{
  let fmt=formatterCache.get(zone);
  if(!fmt){
    fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,calendar:'iso8601',numberingSystem:'latn',
      year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
    if(formatterCache.size>=64)formatterCache.clear();
    formatterCache.set(zone,fmt);
  }
  return fmt;
}

// formatToParts avoids platform-specific separators and twelve-hour clocks.
function wallString(instant:number,zone:string):string{
  const parts:Record<string,string>={};
  for(const part of formatter(zone).formatToParts(new Date(instant)))parts[part.type]=part.value;
  const fraction=String(((instant%1000)+1000)%1000).padStart(3,'0');
  return `${parts.year.padStart(4,'0')}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}.${fraction}`;
}

export function civilDateAt(instant:number,zone:unknown):string|null{
  if(!Number.isFinite(instant)||!isListingCivilZone(zone))return null;
  try { const value=wallString(instant,zone).slice(0,10);return validCivilDate(value)?value:null; }
  catch {return null;}
}
export function civilDateTimeAt(instant:number,zone:unknown):string|null{
  if(!Number.isFinite(instant)||!isListingCivilZone(zone))return null;
  try {const value=wallString(instant,zone);return validCivilDate(value.slice(0,10))?value:null;}catch{return null;}
}

export function normalizeCivilDateTime(value:unknown):string|null{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/.test(value))return null;
  const [date,time]=value.split('T');if(!validCivilDate(date))return null;
  const [clock,fraction='']=time.split('.');
  const normalized=`${date}T${clock.length===5?clock+':00':clock}.${fraction.padEnd(3,'0')}`;
  const millis=Date.parse(normalized+'Z');
  return Number.isFinite(millis)&&new Date(millis).toISOString()===normalized+'Z'?normalized:null;
}

/** Enumerate offsets on both sides of a wall time, then round-trip each
 * candidate. A DST gap has no instant; a repeated wall time has two. */
export function civilWallTimeCandidates(value:unknown,zone:unknown):string[]{
  const normalized=normalizeCivilDateTime(value);
  if(!normalized||!isListingCivilZone(zone))return [];
  const center=Date.parse(normalized+'Z'),offsets=new Set<number>();
  // A 72-hour envelope contains both current DST offsets, including non-hour
  // transitions. Round-trip rejects offsets that were never valid at the wall time.
  for(let index=-36;index<=36;index+=3){
    const instant=center+index*3600000,wall=civilDateTimeAt(instant,zone);
    if(wall)offsets.add(Date.parse(wall+'Z')-instant);
  }
  const matches=[...offsets].map(offset=>center-offset)
    .filter(instant=>civilDateTimeAt(instant,zone)===normalized)
    .sort((a,b)=>a-b);
  return [...new Set(matches)].map(instant=>new Date(instant).toISOString());
}

/** Find the first/last instant actually belonging to a local date, including
 * midnight offset jumps. A skipped date or non-contiguous civil date is
 * unavailable, not silently mapped to an adjacent date.
 */
const dayCache=new Map<string,{start:number;end:number}|null>();
export function listingCivilDay(value:unknown,zone:unknown):{start:number;end:number}|null{
  if(!validCivilDate(value)||!isListingCivilZone(zone))return null;
  const key=zone+'|'+value;
  if(dayCache.has(key)){const saved=dayCache.get(key);return saved?{...saved}:null;}
  const result=computeListingCivilDay(value,zone);
  if(dayCache.size>=256)dayCache.clear();dayCache.set(key,result);
  return result?{...result}:null;
}
function computeListingCivilDay(value:unknown,zone:unknown):{start:number;end:number}|null{
  if(!validCivilDate(value)||!isListingCivilZone(zone))return null;
  if(zone==='UTC'){
    const start=Date.parse(value+'T00:00:00.000Z');return {start,end:start+86400000};
  }
  const center=Date.parse(value+'T00:00:00.000Z');
  const interval=15*60000,low=center-36*3600000,high=center+60*3600000;
  const matches=(instant:number)=>civilDateAt(instant,zone)===value;
  let first:number|null=null,last:number|null=null,closed=false;
  for(let instant=low;instant<=high;instant+=interval){
    if(matches(instant)){
      if(closed)return null; // repeated noncontiguous civil dates cannot form one range
      if(first===null)first=instant;
      last=instant;
    }else if(first!==null){closed=true;}
  }
  if(first===null||last===null||first===low||last===high)return null;
  // Refine each sampled boundary to the exact millisecond.
  let left=first-interval,right=first;
  while(right-left>1){const mid=Math.floor((left+right)/2);if(matches(mid))right=mid;else left=mid;}
  const start=right;
  left=last;right=last+interval;
  while(right-left>1){const mid=Math.floor((left+right)/2);if(matches(mid))left=mid;else right=mid;}
  const end=right;
  return start<end&&matches(start)&&matches(end-1)&&!matches(start-1)&&!matches(end)?{start,end}:null;
}

export function listingCivilDateRange(from:unknown,through:unknown,zone:unknown):{start:number;end:number}|null{
  if(!validCivilDate(from)||!validCivilDate(through)||from>through)return null;
  const first=listingCivilDay(from,zone),last=listingCivilDay(through,zone);
  return first&&last&&first.start<last.end?{start:first.start,end:last.end}:null;
}
