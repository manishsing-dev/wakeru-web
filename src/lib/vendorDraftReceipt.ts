type StorageLike = Pick<Storage,'getItem'|'setItem'|'removeItem'>;
type ReceiptScope = {userId:string; vendorId:string; region:string};
type Receipt = {key:string;bodyHash:string;supported:boolean};
export type DraftAttempt = Receipt & {slot:string;reused:boolean};
const uuid4=/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const sha256=/^[\da-f]{64}$/;
function stable(value:unknown):unknown {
  if(value===null||typeof value==='string'||typeof value==='boolean')return value;
  if(typeof value==='number'&&Number.isFinite(value))return value;
  if(Array.isArray(value))return Array.from(value,stable);
  if(value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype)
    return Object.fromEntries(Object.keys(value).sort().flatMap(k=>{
      const entry=(value as Record<string,unknown>)[k];
      return entry===undefined?[]:[[k,stable(entry)]];
    }));
  throw Error('Draft contains unsupported values.');
}
async function digest(value:unknown):Promise<string>{
  const result=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(stable(value))));
  return Array.from(new Uint8Array(result),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function draftReceiptContext(scope:ReceiptScope,data:unknown){
  if(!scope.userId||!scope.vendorId||!scope.region)throw Error('Current partner scope unavailable.');
  return {slot:'wakeru_vendor_draft_v1:'+await digest([scope.userId,scope.vendorId,scope.region]),bodyHash:await digest(data)};
}
function read(storage:StorageLike,slot:string):Receipt|null{
  const raw=storage.getItem(slot);
  if(raw===null)return null;
  const item=JSON.parse(raw) as Receipt;
  if(!item||!uuid4.test(item.key)||!sha256.test(item.bodyHash)||typeof item.supported!=='boolean')throw Error('Saved draft receipt cannot be verified.');
  return item;
}
/** Caller serializes writes across browser tabs using a scoped Web Lock.
 * Persist only opaque UUID/body/scope digests. Never persist contact data. */
export function beginDraftAttempt(
  context:{slot:string;bodyHash:string},supportsReceipt:boolean,storage:StorageLike,
):DraftAttempt{
  const {slot,bodyHash}=context;
  const pending=read(storage,slot);
  if(pending&&pending.bodyHash!==bodyHash)throw Error('A previous draft creation is unresolved. Review saved listings or retry exactly the same details before creating another.');
  const previous=pending??read(storage,slot+':'+bodyHash);
  if(previous){
    if(previous.bodyHash!==bodyHash||!previous.supported||!supportsReceipt)
      throw Error('The earlier draft has no verified server receipt. Check saved listings before attempting another creation.');
    if(!pending)storage.setItem(slot,JSON.stringify(previous));
    return {...previous,slot,reused:true};
  }
  const key=globalThis.crypto.randomUUID();
  if(!uuid4.test(key))throw Error('Secure draft request identity unavailable.');
  const receipt={key,bodyHash,supported:supportsReceipt};
  storage.setItem(slot,JSON.stringify(receipt));
  return {...receipt,slot,reused:false};
}
export function completeDraftAttempt(attempt:DraftAttempt,storage:StorageLike):void{
  const current=read(storage,attempt.slot);
  if(!current||current.key!==attempt.key||current.bodyHash!==attempt.bodyHash)throw Error('Draft operation changed before acknowledgement.');
  storage.setItem(attempt.slot+':'+attempt.bodyHash,JSON.stringify(current));
  storage.removeItem(attempt.slot);
}
export function releaseDefinitivelyRejectedDraft(attempt:DraftAttempt,error:unknown,storage:StorageLike):void{
  const e=error as {status?:number;statusCode?:number}|null;
  if(attempt.reused||![400,422].includes(e?.status??e?.statusCode??0))return;
  const current=read(storage,attempt.slot);
  if(current?.key===attempt.key&&current.bodyHash===attempt.bodyHash)storage.removeItem(attempt.slot);
}
