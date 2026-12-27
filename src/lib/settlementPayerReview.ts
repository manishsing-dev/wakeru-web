import { exactMinorV1 } from './exactExpenseV1.ts';
import { isModernClaimId, reviewedClaimId } from './settlementClaimReview.ts';

type RecordValue = Record<string, unknown>;
function record(value: unknown): RecordValue | null {
  return value && typeof value==='object' && !Array.isArray(value) ? value as RecordValue : null;
}
const EXPONENTS: Readonly<Record<string,0|2|3>> = Object.freeze(Object.fromEntries([
  ...['JPY','KRW','VND','CLP','ISK'].map(code=>[code,0]),
  ...['BHD','KWD','OMR','JOD'].map(code=>[code,3]),
  ...['INR','USD','EUR','GBP','AUD','CAD','CHF','SGD','AED','SAR','THB','MYR','IDR','PHP'].map(code=>[code,2]),
])) as Readonly<Record<string,0|2|3>>;
export type PayerAction = 'settle'|'retry'|'payment-link';
export interface PayerReview {
  tripId:string; transactionId:string; claimId:string|null; version:number;
  actor:string; recipient:string; currency:string; exponent:0|2|3; balance:number; status:string;
}
export interface PayerReportBody {
  claimId:string|null; version:number; paymentMethod?:'cash'|'bank_transfer'|'upi'|'other';
  notes?:string; partialAmount?:number;
}
export function reviewPayerTransfer(
  transaction:unknown, actorIds:ReadonlySet<string>, tripId:string, snapshot:unknown, action:PayerAction,
):PayerReview|null {
  const tx=record(transaction), plan=record(snapshot);
  if(!tx || !plan || plan.tripId!==tripId || plan.isStale===true || !tripId) return null;
  const id=tx._id, claimId=reviewedClaimId(tx), version=tx.version;
  const status=typeof tx.status==='string'?tx.status.toLowerCase():'';
  const currency=tx.baseCurrency, balance=tx.amountBase;
  if(typeof id!=='string'||!id.trim()||claimId===undefined||typeof version!=='number'||!Number.isSafeInteger(version)||version<1||
    typeof tx.from!=='string'||!actorIds.has(tx.from)||typeof tx.to!=='string'||!tx.to||tx.to===tx.from||
    typeof currency!=='string'||!Object.prototype.hasOwnProperty.call(EXPONENTS,currency)||plan.baseCurrency!==currency||
    typeof balance!=='number'||balance<=0) return null;
  const exponent=EXPONENTS[currency];
  if(!exactMinorV1(balance,exponent))return null;
  if(action==='settle' && !['pending','rejected','disputed'].includes(status))return null;
  if(action==='retry' && !['pending','rejected','disputed'].includes(status) &&
    !(status==='initiated'&&typeof tx.claimedAmountBase==='number'&&tx.claimedAmountBase===balance))return null;
  if(action==='payment-link' && (!['pending','rejected'].includes(status)||currency!=='INR'))return null;
  return {tripId,transactionId:id,claimId,version,actor:tx.from,recipient:tx.to,currency,exponent,balance,status};
}
export function formatReviewedPayerAmount(review:PayerReview):string{
  return review.currency+' '+new Intl.NumberFormat('en-IN',{style:'currency',currency:review.currency,minimumFractionDigits:review.exponent,maximumFractionDigits:review.exponent}).format(review.balance);
}
export function samePayerReview(a:PayerReview|null,b:PayerReview|null):boolean {
  return Boolean(a&&b&&a.tripId===b.tripId&&a.transactionId===b.transactionId&&a.claimId===b.claimId&&a.version===b.version&&a.actor===b.actor&&a.recipient===b.recipient&&a.currency===b.currency&&a.exponent===b.exponent&&a.balance===b.balance&&a.status===b.status);
}
export function payerReportBody(review:PayerReview, amountInput:string, method?:PayerReportBody['paymentMethod'], notes?:string):PayerReportBody|null {
  const input=amountInput.trim();
  if(input && !/^\d+(?:\.\d+)?$/.test(input))return null;
  const partialAmount=input?Number(input):undefined;
  if(partialAmount!==undefined&&(!exactMinorV1(partialAmount,review.exponent)||partialAmount>review.balance))return null;
  if(input.includes('.')&&input.split('.')[1].length>review.exponent)return null;
  return {claimId:review.claimId,version:review.version,...(method?{paymentMethod:method}:{}),...(notes?.trim()?{notes:notes.trim()}:{}),...(partialAmount!==undefined?{partialAmount}:{})};
}
export function confirmsPayerReport(response:unknown, review:PayerReview, body:PayerReportBody, action:'settle'|'retry'):boolean {
  const result=record(response), tx=record(result?.transaction);
  if(!tx || (tx._id||tx.id)!==review.transactionId || (tx.id!==undefined&&tx.id!==review.transactionId) || tx.status!=='initiated' ||
    !isModernClaimId(tx.claimId)||tx.claimId===review.claimId||tx.version!==review.version+1||
    tx.from!==review.actor||tx.to!==review.recipient||tx.baseCurrency!==review.currency||
    tx.amountBase!==review.balance||tx.claimedAmountBase!==(body.partialAmount??review.balance)) return false;
  return action==='retry' || record(result?.settlement)?.tripId===review.tripId;
}
/** Link is a read-only quote, never payment or claim proof. Caller must refresh the reviewed row. */
export function matchesReviewedUpiLink(link:unknown,review:PayerReview):link is string {
  if(typeof link!=='string'||review.currency!=='INR')return false;
  try {
    const parsed=new URL(link);
    const amounts=parsed.searchParams.getAll('am'), currencies=parsed.searchParams.getAll('cu'), addresses=parsed.searchParams.getAll('pa');
    return parsed.protocol==='upi:'&&parsed.hostname==='pay'&&amounts.length===1&&currencies.length===1&&currencies[0]==='INR'&&addresses.length===1&&Boolean(addresses[0])&&
      /^\d+(?:\.\d{1,2})?$/.test(amounts[0])&&Number(amounts[0])===review.balance;
  }catch{return false;}
}

export function reviewedPayerLinkProof(value:unknown,review:PayerReview):string|null{
  const response=record(value), minor=exactMinorV1(review.balance,review.exponent);
  if(!response||review.currency!=='INR'||review.exponent!==2||!minor||response.transactionId!==review.transactionId||
    response.version!==review.version||!Object.prototype.hasOwnProperty.call(response,'claimId')||response.claimId!==review.claimId||
    response.baseCurrency!=='INR'||response.baseCurrencyExponent!==2||response.amountBase!==review.balance||response.amountBaseMinor!==String(minor)||
    !matchesReviewedUpiLink(response.upiDeepLink,review))return null;
  return response.upiDeepLink;
}

type Scope={userId:string;region:string};
type ReceiptResult={key:string}|{error:string};
async function hash(value:unknown):Promise<string>{
  const buffer=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(buffer),byte=>byte.toString(16).padStart(2,'0')).join('');
}
/** Only an opaque digest and UUID are stored in this tab. Preserve through uncertain reloads.
 * One reviewed version may not be submitted with a different report body. */
export async function payerReportReceipt(scope:Scope,review:PayerReview,body:PayerReportBody,action:'settle'|'retry',storage:Pick<Storage,'getItem'|'setItem'>):Promise<ReceiptResult>{
  try{
    const fingerprint=await hash([scope.userId,scope.region,review.tripId,review.transactionId,review.version,review.claimId]);
    const bodyHash=await hash([action,review.actor,review.recipient,review.currency,review.balance,body]);
    const slot='wakeru_payer_receipt_v1:'+fingerprint;
    const previous=storage.getItem(slot);
    const uuidPattern=/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
    if(previous){
      const item=JSON.parse(previous);
      if(item.bodyHash!==bodyHash||typeof item.key!=='string'||!uuidPattern.test(item.key))return {error:'A different report was already attempted for this reviewed transfer. Refresh and review the latest transfer before changing the amount or details.'};
      return {key:item.key};
    }
    const key=globalThis.crypto.randomUUID();
    if(!uuidPattern.test(key))throw Error('Invalid UUID');
    storage.setItem(slot,JSON.stringify({key,bodyHash}));
    return {key};
  }catch{return {error:'Secure report receipt unavailable. Refresh in a secure browser before submitting.'};}
}
