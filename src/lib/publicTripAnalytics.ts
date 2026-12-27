import { getActiveQueryScope, type QueryScope } from './queryScope.ts';

type CurrencyExponent = 0 | 2 | 3;
const PUBLIC_SCOPE='active_public_expense_rows' as const;
interface PublicBucket {
  key: string;
  totalBase: number;
  count: number;
  localCurrency: string | null;
  totalLocal: number | null;
  localByCurrency: Record<string,number>;
}
export interface PublicTripAnalytics {
  scope: typeof PUBLIC_SCOPE;
  baseCurrency: string;
  baseCurrencyExponent: CurrencyExponent;
  totalExpenses: number;
  totalSpent: number;
  avgExpense: number;
  maxExpense: number;
  minExpense: number;
  categories: PublicBucket[];
  days: PublicBucket[];
}
function record(v:unknown):Record<string,unknown>|null {
  return v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;
}
function currency(v:unknown):v is string {return typeof v==='string'&&/^[A-Z]{3}$/.test(v);}
function nonnegative(v:unknown):v is number {return typeof v==='number'&&Number.isFinite(v)&&v>=0;}
function count(v:unknown):v is number {return typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;}
/** The server's explicit exponent determines exact base minor units, not Intl defaults. */
function exactMinor(v:unknown, exponent:CurrencyExponent):bigint|null {
  if(!nonnegative(v))return null;
  const match=/^(\d+)(?:\.(\d+))?$/.exec(String(v));
  if(!match)return null;
  const fraction=match[2]||'';
  if(fraction.length>exponent)return null;
  const minor=BigInt(match[1]+fraction.padEnd(exponent,'0'));
  return minor<=BigInt(Number.MAX_SAFE_INTEGER)?minor:null;
}
function sameAmount(a:unknown,b:unknown,exponent:CurrencyExponent):boolean {
  const x=exactMinor(a,exponent), y=exactMinor(b,exponent);
  return x!==null&&x===y;
}
function validKey(key:unknown,kind:'category'|'date'):key is string {
  if(typeof key!=='string'||!key.trim())return false;
  if(kind==='category')return true;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(key))return false;
  const date=new Date(key+'T00:00:00Z');
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===key;
}
function equalAverage(v:unknown,amount:number,n:number):boolean {
  if(!nonnegative(v))return false;
  const expected=n===0?0:amount/n;
  return Math.abs(v-expected)<=Number.EPSILON*Math.max(1,Math.abs(expected))*4;
}
function buckets(raw:unknown,kind:'date'|'category',exponent:CurrencyExponent):PublicBucket[]|null {
  if(!Array.isArray(raw))return null;
  const parsed:PublicBucket[]=[];
  const keys=new Set<string>();
  for(const item of raw){
    const row=record(item);
    if(!row||!validKey(row._id,kind)||row[kind]!==row._id||keys.has(row._id)||
      !nonnegative(row.totalBase)||exactMinor(row.totalBase,exponent)===null||
      !sameAmount(row.totalAmount,row.totalBase,exponent)||!sameAmount(row.total,row.totalBase,exponent)||
      !count(row.count)||row.count<1)return null;
    if(kind==='category'&&!equalAverage(row.avgAmount,row.totalBase,row.count))return null;
    const local=record(row.localByCurrency);
    if(!local)return null;
    const localEntries=Object.entries(local);
    if(!localEntries.length||localEntries.length>row.count||
      localEntries.some(([code,amount])=>!currency(code)||exactMinor(amount,3)===null))return null;
    if(localEntries.length===1){
      const [code,amount]=localEntries[0];
      if(row.localCurrency!==code||row.totalLocal!==amount)return null;
    }else if(row.localCurrency!==null||row.totalLocal!==null)return null;
    keys.add(row._id);
    parsed.push({key:row._id,totalBase:row.totalBase,count:row.count,localCurrency:row.localCurrency as string|null,
      totalLocal:row.totalLocal as number|null,localByCurrency:Object.fromEntries(localEntries) as Record<string,number>});
  }
  return parsed;
}
function reconciles(rows:Array<{totalBase:number;count:number}>,total:bigint,expectedCount:number,exponent:CurrencyExponent):boolean {
  let sum=BigInt(0), n=0;
  for(const row of rows){
    const minor=exactMinor(row.totalBase,exponent);
    if(minor===null)return false;
    sum+=minor;n+=row.count;
    if(!Number.isSafeInteger(n))return false;
  }
  return sum===total&&n===expectedCount;
}
function reconcileSourceGroups(categories:PublicBucket[],days:PublicBucket[]):boolean {
  const aggregate=(buckets:PublicBucket[])=>{
    const sums=new Map<string,bigint>();
    for(const row of buckets)for(const [code,amount] of Object.entries(row.localByCurrency)){
      // All supported source exponents are at most three; compare within
      // the same denomination, never add one currency to another.
      const exact=exactMinor(amount,3);
      if(exact===null)return null;
      sums.set(code,(sums.get(code)??BigInt(0))+exact);
    }
    return sums;
  };
  const a=aggregate(categories),b=aggregate(days);
  return a!==null&&b!==null&&a.size===b.size&&[...a].every(([code,amount])=>b.get(code)===amount);
}
export function parsePublicTripAnalytics(raw:unknown):PublicTripAnalytics|null {
  const root=record(raw), overall=record(root?.overall);
  if(!root||root.scope!==PUBLIC_SCOPE||!currency(root.baseCurrency)||
    (root.baseCurrencyExponent!==0&&root.baseCurrencyExponent!==2&&root.baseCurrencyExponent!==3)||!overall||
    !count(overall.totalExpenses)||!nonnegative(overall.totalSpent)||!nonnegative(overall.avgExpense)||
    !nonnegative(overall.maxExpense)||!nonnegative(overall.minExpense))return null;
  const exponent=root.baseCurrencyExponent;
  const total=exactMinor(overall.totalSpent,exponent), max=exactMinor(overall.maxExpense,exponent), min=exactMinor(overall.minExpense,exponent);
  if(total===null||max===null||min===null||min>max||max>total||
    !equalAverage(overall.avgExpense,overall.totalSpent,overall.totalExpenses))return null;
  if(overall.totalExpenses===0&&(total!==BigInt(0)||max!==BigInt(0)||min!==BigInt(0)))return null;
  if(overall.totalExpenses===1&&(total!==max||total!==min))return null;
  const n=BigInt(overall.totalExpenses);
  if(overall.totalExpenses>1&&(max+min>total||min*n>total||max*n<total))return null;
  const categories=buckets(root.byCategory,'category',exponent), days=buckets(root.dailyTrend,'date',exponent);
  if(!categories||!days||!reconciles(categories,total,overall.totalExpenses,exponent)||
    !reconciles(days,total,overall.totalExpenses,exponent)||!reconcileSourceGroups(categories,days)||!Array.isArray(root.byMember))return null;
  // Validate the completeness of the returned public contributor grouping,
  // without retaining names or exposing member identities in the report UI.
  const contributors:Array<{totalBase:number;count:number}>=[];
  const memberIds=new Set<string>();
  for(const entry of root.byMember){
    const row=record(entry);
    if(!row||typeof row._id!=='string'||!row._id||memberIds.has(row._id)||!count(row.count)||row.count<1||
      !nonnegative(row.totalPaid)||exactMinor(row.totalPaid,exponent)===null||!equalAverage(row.avgExpense,row.totalPaid,row.count))return null;
    memberIds.add(row._id);contributors.push({totalBase:row.totalPaid,count:row.count});
  }
  if(!reconciles(contributors,total,overall.totalExpenses,exponent))return null;
  if(days.length===0){
    if(root.topDay!==null)return null;
  }else{
    const top=record(root.topDay), day=days.find(row=>row.key===top?._id);
    if(!top||!day||!sameAmount(top.total,day.totalBase,exponent)||days.some(row=>row.totalBase>day.totalBase))return null;
  }
  if(root.vsBudget!==null){
    const budget=record(root.vsBudget);
    if(!budget||!nonnegative(budget.budget)||budget.budget<=0||!sameAmount(budget.spent,overall.totalSpent,exponent)||
      typeof budget.remaining!=='number'||!Number.isFinite(budget.remaining)||!nonnegative(budget.percentUsed))return null;
  }
  return {scope:PUBLIC_SCOPE,baseCurrency:root.baseCurrency,baseCurrencyExponent:exponent,totalExpenses:overall.totalExpenses,
    totalSpent:overall.totalSpent,avgExpense:overall.avgExpense,maxExpense:overall.maxExpense,minExpense:overall.minExpense,categories,days};
}

export function formatPublicAnalyticsAmount(value:number,report:Pick<PublicTripAnalytics,'baseCurrency'|'baseCurrencyExponent'>):string {
  if(!Number.isFinite(value))return 'Unavailable';
  const {baseCurrency,baseCurrencyExponent}=report;
  try {
    return new Intl.NumberFormat(baseCurrency==='INR'?'en-IN':'en-US',{style:'currency',currency:baseCurrency,
      minimumFractionDigits:baseCurrencyExponent,maximumFractionDigits:baseCurrencyExponent}).format(value);
  } catch {
    return baseCurrency+' '+value.toFixed(baseCurrencyExponent);
  }
}
export function sourceCurrencySummary(bucket:PublicBucket):string {
  return Object.entries(bucket.localByCurrency).sort(([a],[b])=>a.localeCompare(b)).map(([code,amount])=>code+' '+String(amount)).join(' · ');
}
function sameActiveScope(expected:QueryScope):boolean {
  const active=getActiveQueryScope();
  return expected.userId!=='anon'&&active.userId===expected.userId&&active.region===expected.region;
}
/** A delayed result from an old account/region must never enter a current report. */
export async function loadPublicTripAnalyticsForScope(expected:QueryScope,request:()=>Promise<unknown>):Promise<PublicTripAnalytics> {
  if(!sameActiveScope(expected))throw new Error('Sign in to load this trip report.');
  const envelope=record(await request());
  if(!sameActiveScope(expected))throw new Error('Account or region changed; refresh the trip report.');
  const parsed=envelope?.success===true?parsePublicTripAnalytics(envelope.data):null;
  if(!parsed)throw new Error('The public expense report is unverified. Refresh after the report data is available.');
  return parsed;
}
