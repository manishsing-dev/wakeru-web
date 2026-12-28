export type ReminderReadScope={userId:string;region:string;revision:number;regionRevision?:number};
type Obj=Record<string,unknown>;
const object=(v:unknown):Obj|null=>v&&typeof v==='object'&&!Array.isArray(v)?v as Obj:null;
const id=(v:unknown)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=128?v:null;
const date=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
const knownStatus=new Set(['active','paused','completed','cancelled']);
function pick(row:Obj,fields:readonly string[]):Obj{
  const out:Obj={};
  for(const key of fields){const v=row[key];if(v===null||typeof v==='string'||typeof v==='number'||typeof v==='boolean')out[key]=v;}
  return out;
}
function project(row:Obj):Obj{
  const out=pick(row,['_id','id','userId','targetUserId','targetUserName','tripId','tripName','expenseId','expenseTitle','settlementId','type','title','message','frequency','customDays','status','nextTriggerAt','nextSendAt','timeZone','createdAt','updatedAt','completedAt','cancelledAt','triggerCount','maxTriggers','escalationLevel','escalationInterval']);
  const metadata=object(row.metadata);
  if(metadata)out.metadata=pick(metadata,['transactionId','settlementId','payerId','receiverId','amount','currency','reviewThresholdPercent','month']);
  return out;
}
export function reminderScopeMatches(a:ReminderReadScope,b:ReminderReadScope){
  return a.userId!=='anon'&&a.userId===b.userId&&a.region===b.region&&a.revision===b.revision&&(a.regionRevision??0)===(b.regionRevision??0);
}
export function readReminderPage<T>(raw:unknown,scope:ReminderReadScope,mode:'mine'|'incoming'|'trip',tripId?:string){
  const root=object(raw),payload=object(root?.data);
  if(root?.success!==true||!payload||!Array.isArray(payload.reminders))throw new Error('Current reminders unavailable.');
  const rows=payload.reminders as unknown[],seen=new Set<string>();
  for(const v of rows){
    const row=object(v),rid=id(row?._id??row?.id),owner=id(row?.userId),recipient=id(row?.targetUserId);
    if(!row||!rid||!owner||seen.has(rid)||(row.id!==undefined&&row.id!==rid)||(row._id!==undefined&&row._id!==rid)||
       !knownStatus.has(String(row.status))||!date(row.nextTriggerAt??row.nextSendAt)||!date(row.updatedAt)||
       (mode==='mine'&&owner!==scope.userId)||(mode==='incoming'&&recipient!==scope.userId)||
       (mode==='trip'&&(row.tripId!==tripId||(owner!==scope.userId&&recipient!==scope.userId))))throw new Error('Current reminders unavailable.');
    seen.add(rid);
  }
  if(mode==='mine'&&(!Number.isSafeInteger(payload.total)||Number(payload.total)<rows.length||
      !Number.isSafeInteger(payload.activeCount)||Number(payload.activeCount)<0))throw new Error('Reminder page incomplete.');
  if(mode!=='mine'&&payload.count!==undefined&&payload.count!==rows.length)throw new Error('Reminder list incomplete.');
  return {rows:rows.map(v=>project(object(v)!)) as unknown as T[],total:mode==='mine'?Number(payload.total):rows.length,
    activeCount:mode==='mine'?Number(payload.activeCount):undefined,bounded:mode!=='mine'&&rows.length===100};
}
export type ReminderReceiptExpectation={id?:string;status?:string;nextTriggerAt?:string;ownerOnly?:boolean;payment?:{targetUserId:string;tripId?:string;transactionId?:string;amount?:number;currency?:string}};
export function readReminderReceipt(raw:unknown,scope:ReminderReadScope,expected?:ReminderReceiptExpectation):Obj{
  const root=object(raw),row=object(object(root?.data)?.reminder);
  const rid=id(row?._id??row?.id);
  if(root?.success!==true||!row||!rid||(row.id!==undefined&&row.id!==rid)||
     !(row.userId===scope.userId||(!expected?.ownerOnly&&row.targetUserId===scope.userId))||
     (expected?.id&&rid!==expected.id)||(expected?.status&&row.status!==expected.status)||
     (expected?.nextTriggerAt&&(!date(expected.nextTriggerAt)||date(row.nextTriggerAt)!==date(expected.nextTriggerAt))))throw new Error('The server did not confirm the reviewed reminder. Refresh before retrying.');
  if(expected?.payment){
    const p=expected.payment,m=object(row.metadata);
    if(!m||row.type!=='payment'||row.tripId!==p.tripId||row.targetUserId!==p.targetUserId||m.payerId!==p.targetUserId||m.receiverId!==scope.userId||m.transactionId!==p.transactionId||m.amount!==p.amount||m.currency!==p.currency)
      throw new Error('The server did not confirm the reviewed transfer. Refresh before retrying.');
  }
  return project(row);
}
export function reviewedPaymentReminder(raw:unknown,scope:ReminderReadScope){
  const row=object(raw),metadata=object(row?.metadata);
  if(!row||row.userId!==scope.userId||row.status!=='active'||!['payment','settlement'].includes(String(row.type))||
      !metadata||!id(row.tripId)||!id(row.targetUserId)||!id(metadata.transactionId)||metadata.payerId!==row.targetUserId||
      metadata.receiverId!==scope.userId||typeof metadata.amount!=='number'||!Number.isFinite(metadata.amount)||metadata.amount<=0||
      typeof metadata.currency!=='string'||!/^[A-Z]{3}$/.test(metadata.currency))return null;
  return {targetUserId:String(row.targetUserId),tripId:String(row.tripId),transactionId:String(metadata.transactionId),amount:metadata.amount,currency:metadata.currency,scope};
}
export function deviceReminderZone():string {
  try{return Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';}catch{return 'UTC';}
}
/** Strict device wall-time parser. Reject impossible calendar/DST inputs;
 * if Intl is unavailable, the displayed zone and parser both use UTC. */
export function parseReminderWallTime(value:string,zone:string,now=Date.now()):string|null{
  const m=/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})$/.exec(value.trim());
  if(!m)return null;
  const [y,mo,d,h,mi]=m.slice(1).map(Number);
  if(y<1970||mo<1||mo>12||d<1||d>31||h>23||mi>59)return null;
  const utc=zone==='UTC';
  const instant=utc?new Date(Date.UTC(y,mo-1,d,h,mi)):new Date(y,mo-1,d,h,mi);
  const fields=utc?[instant.getUTCFullYear(),instant.getUTCMonth()+1,instant.getUTCDate(),instant.getUTCHours(),instant.getUTCMinutes()]:
    [instant.getFullYear(),instant.getMonth()+1,instant.getDate(),instant.getHours(),instant.getMinutes()];
  if(![y,mo,d,h,mi].every((n,i)=>n===fields[i])||instant.getTime()<=now)return null;
  return instant.toISOString();
}
export function localReminderInput(value:string,zone:string):string{
  const instant=new Date(value);if(!Number.isFinite(instant.getTime()))return '';
  const utc=zone==='UTC',fields=utc?[instant.getUTCFullYear(),instant.getUTCMonth()+1,instant.getUTCDate(),instant.getUTCHours(),instant.getUTCMinutes()]:
    [instant.getFullYear(),instant.getMonth()+1,instant.getDate(),instant.getHours(),instant.getMinutes()];
  const [y,m,d,h,min]=fields.map(n=>String(n).padStart(2,'0'));
  return `${y}-${m}-${d}T${h}:${min}`;
}
