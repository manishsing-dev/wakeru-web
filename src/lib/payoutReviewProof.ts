import { bookingQuoteExponent } from './bookingCheckoutReview.ts';

type Row=Record<string,unknown>;
const row=(value:unknown):Row|null=>value&&typeof value==='object'&&!Array.isArray(value)?value as Row:null;
const id=(value:unknown):value is string=>typeof value==='string'&&value.trim().length>0;
export type RecordedMinor={currency:string;minor:number;exponent:number};
export function recordedMinor(value:unknown,currency:unknown):RecordedMinor|null {
  const exponent=bookingQuoteExponent(currency);
  if(exponent===null||typeof currency!=='string'||!(typeof value==='string'&&/^-?\d+$/.test(value)||typeof value==='number'||typeof value==='bigint'))return null;
  const minor=Number(value);
  return Number.isSafeInteger(minor)?{currency,minor,exponent}:null;
}
export type ReservationPriceGroup={currency:string|null;amountMinor:number|null;currencyExponent:number|null;count:number};
export type ReservationPriceGroups=Record<'completed'|'upcoming'|'month',ReservationPriceGroup[]>;
export function reservationPriceGroups(value:unknown,vendorId:string,region:string):ReservationPriceGroups|null{
  const data=row(value),summary=row(data?.summary),groups=row(summary?.reservationValuesByCurrency);
  if(!data||data.vendorAccountId!==vendorId||data.regionCode!==region||summary?.reservationValueBasis!=='recorded_reservation_prices_not_verified_payment'||!groups)return null;
  const result={} as ReservationPriceGroups;
  for(const key of ['completed','upcoming','month'] as const){
    if(!Array.isArray(groups[key]))return null;
    const seen=new Set<string>();
    const items:ReservationPriceGroup[]=[];
    for(const value of groups[key]){
      const group=row(value);
      if(!group||typeof group.count!=='number'||!Number.isSafeInteger(group.count)||group.count<=0)return null;
      const money=recordedMinor(group.amountMinor,group.currency);
      if(money&&typeof group.amountMinor==='number'&&money.minor>=0&&group.currencyExponent===money.exponent){
        if(seen.has(money.currency))return null;
        seen.add(money.currency);
        items.push({currency:money.currency,amountMinor:money.minor,currencyExponent:money.exponent,count:group.count});
      }else{
        if(group.amountMinor!==null)return null;
        const exponent=bookingQuoteExponent(group.currency);
        if(group.currencyExponent!==exponent)return null;
        items.push({currency:exponent!==null&&typeof group.currency==='string'?group.currency:null,amountMinor:null,currencyExponent:exponent,count:group.count});
      }
    }
    result[key]=items;
  }
  return result;
}
export function verifiedKycReview(value:unknown,accountId:string,region:string,status:'VERIFIED'|'REJECTED'):boolean {
  const root=row(value),data=row(root?.data);
  return Boolean(root?.success===true&&data?.id===accountId&&data.regionCode===region&&data.kycStatus===status&&data.payoutsEnabled===false&&data.providerVerificationStatus==='review_required');
}
export function verifiedInvoiceReview(value:unknown,batchId:string,vendorId:string,region:string):{kind:'issued'|'historical';invoiceNumber:string}|null {
  const root=row(value),data=row(root?.data);
  if(root?.success!==true||!data||!id(data.id)||!id(data.invoiceNumber)||data.payoutBatchId!==batchId||data.vendorAccountId!==vendorId||data.regionCode!==region||data.paymentReceiptStatus!=='review_required')return null;
  if(data.status==='issued')return {kind:'issued',invoiceNumber:data.invoiceNumber};
  if(data.status==='paid'||data.status==='cancelled')return {kind:'historical',invoiceNumber:data.invoiceNumber};
  return null;
}

export function verifiedPayoutSettingsReview(value:unknown,vendorId:string,region:string,submitted:unknown):boolean{
  const root=row(value),data=row(root?.data),account=row(data?.payoutAccount),payload=row(submitted);
  if(root?.success!==true||!data||data.vendorAccountId!==vendorId||data.regionCode!==region||!account||account.vendorAccountId!==vendorId||account.regionCode!==region||account.providerVerificationStatus!=='review_required'||!payload)return false;
  for(const key of ['accountHolderName','bankName','upiId','ifscCode','payoutSchedule','swiftCode','bankCountry','payoutCurrency']){
    if(typeof payload[key]==='string'&&account[key]!==payload[key])return false;
  }
  if(typeof payload.iban==='string'){const clean=payload.iban.replace(/\s+/g,'').toUpperCase();const expected=clean.length<=4?clean:`****${clean.slice(-4)}`;if(account.iban!==expected)return false;}
  if(typeof payload.accountNumber==='string'&&payload.accountNumber.replace(/\s+/g,'').length>=4&&account.accountNumberLast4!==payload.accountNumber.replace(/\s+/g,'').slice(-4))return false;
  return true;
}


/** Only the owned settings snapshot establishes an actual payout account and its
 * recorded denomination. The legacy wallet endpoint fabricates INR zero if absent. */
export function payoutRecordedBalances(value:unknown,vendorId:string,region:string):{wallet:RecordedMinor|null;escrow:RecordedMinor|null}|null{
  const data=row(value),account=row(data?.payoutAccount),summary=row(data?.summary);
  if(!data||data.vendorAccountId!==vendorId||data.regionCode!==region||!account||account.vendorAccountId!==vendorId||account.regionCode!==region||
    !summary||summary.balanceEvidence!=='recorded_ledger_only'||summary.currency!==account.payoutCurrency||bookingQuoteExponent(summary.currency)===null)return null;
  return {wallet:recordedMinor(summary.walletBalanceMinor,summary.currency),escrow:recordedMinor(summary.pendingEscrowMinor,summary.currency)};
}


/** Dashboard never assumes that a missing account is an INR zero balance. */
export function dashboardRecordedWallet(value:unknown,vendorId:string|undefined,region:string|undefined):{wallet:RecordedMinor|null;escrow:RecordedMinor|null}|null{
  const data=row(value);
  if(!data||!vendorId||!region||data.vendorAccountId!==vendorId||data.regionCode!==region||data.accountStatus!=='recorded'||data.balanceEvidence!=='recorded_ledger_only'||data.currency!==data.payoutCurrency)return null;
  const exponent=bookingQuoteExponent(data.currency);
  if(exponent===null||data.currencyExponent!==exponent)return null;
  return {wallet:recordedMinor(data.walletBalanceMinor,data.currency),escrow:recordedMinor(data.pendingEscrowMinor,data.currency)};
}
