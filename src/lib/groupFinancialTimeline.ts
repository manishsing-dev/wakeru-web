type Row = Record<string, unknown>;
type Money = { amountMinor: string; currency: string };
type Change = { field: string; before: Money | null; after: Money | null };
export type FinancialEvent = { id: string; at: string; type: string; actorKnown: boolean; localAmount?: Money | null; baseAmount?: Money | null; changes?: Change[]; amount?: Money | null };
export type FinancialTimelinePage = { events: FinancialEvent[]; nextCursor: string | null; hasMore: boolean };
const record = (x: unknown): x is Row => !!x && typeof x === 'object' && !Array.isArray(x);
const id = (x: unknown): x is string => typeof x === 'string' && /^[A-Za-z0-9_-]{1,36}$/.test(x);
const iso = (x: unknown): x is string => typeof x === 'string' && Number.isFinite(Date.parse(x)) && new Date(x).toISOString() === x;
const fields = new Set(['title','category','date','tags','location','notes','paidBy','splitMethod','splits','isArchived','amountLocal','amountBase']);
const payments = new Set(['claim_recorded','claim_retried','partial_payment_confirmed','payment_confirmed','claim_withdrawn']);
function money(x: unknown): Money | null | undefined {
  if(x === null) return null;
  if(!record(x) || typeof x.minorUnits !== 'string' || !/^(?:0|[1-9]\d{0,18})$/.test(x.minorUnits) || BigInt(x.minorUnits) > BigInt('9223372036854775807') || typeof x.currency !== 'string' || !/^[A-Z]{3}$/.test(x.currency)) return undefined;
  return {amountMinor:x.minorUnits,currency:x.currency};
}
function cursor(x:unknown,tripId:string): {at:string;kind:number;id:string} | null {
  if(typeof x !== 'string' || x.length>512 || !/^[A-Za-z0-9_-]+$/.test(x))return null;
  try {
    const p:unknown = JSON.parse(atob(x.replace(/-/g,'+').replace(/_/g,'/')));
    if(!record(p)||p.v!==1||p.tripId!==tripId||!iso(p.at)||!id(p.id)||(p.kind!==0&&p.kind!==1&&p.kind!==2))return null;
    return {at:p.at,kind:p.kind,id:p.id};
  } catch { return null; }
}
export function verifiedFinancialTimeline(raw:unknown,tripId:string,previousCursor:string|null,limit=30):FinancialTimelinePage|null {
  if(!record(raw)||raw.success!==true||!record(raw.data))return null;
  const data=raw.data;
  if(data.coverage!=='current_shared_non_archived_verified_source'||data.completeHistoricalCoverage!==false||!Array.isArray(data.events)||data.events.length>limit||typeof data.hasMore!=='boolean')return null;
  if(data.hasMore?(data.events.length!==limit||typeof data.nextCursor!=='string'):data.nextCursor!==null)return null;
  let boundary=previousCursor===null?null:cursor(previousCursor,tripId);
  if(previousCursor!==null&&!boundary)return null;
  const events:FinancialEvent[]=[];const seen=new Set<string>();
  for(const e of data.events){
    if(!record(e)||typeof e.id!=='string'||!iso(e.at)||typeof e.type!=='string'||(e.actorUid!==null&&(typeof e.actorUid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(e.actorUid))))return null;
    const [kindText,actualId,...extra]=e.id.split(':');const kind=Number(kindText);
    if(extra.length||!['0','1','2'].includes(kindText)||!id(actualId)||seen.has(e.id))return null;
    if(boundary&&(e.at>boundary.at||(e.at===boundary.at&&kind>boundary.kind)||(e.at===boundary.at&&kind===boundary.kind&&actualId===boundary.id)))return null;
    const out:FinancialEvent={id:e.id,at:e.at,type:e.type,actorKnown:e.actorUid!==null};
    if(kind===0&&e.type==='expense_created'&&e.expenseId===actualId){const a=money(e.localAmount),b=money(e.baseAmount);if(a===undefined||b===undefined)return null;out.localAmount=a;out.baseAmount=b;}
    else if(kind===1&&e.type==='expense_edited'&&id(e.expenseId)&&Array.isArray(e.changes)&&e.changes.length>0){
      const changes:Change[]=[];
      for(const c of e.changes){if(!record(c)||typeof c.field!=='string'||!fields.has(c.field))return null;const before=money(c.before),after=money(c.after);if(before===undefined||after===undefined||(!['amountLocal','amountBase'].includes(c.field)&&(before!==null||after!==null)))return null;changes.push({field:c.field,before,after});}out.changes=changes;
    } else if(kind===2&&payments.has(e.type)&&id(e.transactionId)){const a=money(e.amount);if(a===undefined)return null;out.amount=a;}
    else return null;
    seen.add(e.id);events.push(out);boundary={at:e.at,kind,id:actualId};
  }
  if(data.hasMore){const next=cursor(data.nextCursor,tripId);if(!next||!boundary||next.at!==boundary.at||next.kind!==boundary.kind||next.id!==boundary.id||data.nextCursor===previousCursor)return null;}
  return {events,hasMore:data.hasMore,nextCursor:data.hasMore?data.nextCursor as string:null};
}
