import type {VendorFinanceScope} from './vendorFinanceScope';
export const ANALYTICS_RANGES={'7d':7,'30d':30,'90d':90,'1y':365} as const;
export type AnalyticsRange=keyof typeof ANALYTICS_RANGES;
export const METRICS={
  impressions:'Impressions',views:'Recorded views',clicks:'Clicks',callClicks:'Call clicks',
  whatsappClicks:'WhatsApp clicks',directionsClicks:'Directions clicks',offerViews:'Offer views',
  leadRecords:'Lead records',confirmedBookings:'Confirmed bookings',
} as const;
type Metric=keyof typeof METRICS;
type MoneyGroup={currency:string;minorUnitExponent:0|2|3;amountMinor:string};
export interface VerifiedVendorAnalytics {
  period:{timeframe:AnalyticsRange;startAt:string;endAt:string};
  counts:Record<Metric,number>;
  moneyStatus:'recorded_groups'|'unverified_currency';
  spendGroups:MoneyGroup[];
}
const row=(v:unknown):Record<string,unknown>|null=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;
const iso=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
export function verifiedVendorAnalytics(raw:unknown,scope:VendorFinanceScope,businessId:string,range:AnalyticsRange):VerifiedVendorAnalytics|null{
  const r=row(raw),p=row(r?.period),c=row(r?.counts);
  if(!r||!p||!c||r.reportVersion!=='vendor-analytics-v1'||r.businessId!==businessId||r.vendorId!==scope.vendorId||r.regionCode!==scope.region||
    r.source!=='recorded_database_rows'||r.queryComplete!==true||r.revenueStatus!=='not_verified'||p.timeframe!==range||
    p.timezone!=='UTC'||p.boundary!=='start_inclusive_end_exclusive'||!iso(p.startAt)||!iso(p.endAt)||
    Date.parse(p.endAt)-Date.parse(p.startAt)!==ANALYTICS_RANGES[range]*86400000) return null;
  const counts={} as Record<Metric,number>;
  for(const key of Object.keys(METRICS) as Metric[]){
    const v=c[key];if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0)return null;
    counts[key]=v;
  }
  if((r.moneyStatus!=='recorded_groups'&&r.moneyStatus!=='unverified_currency')||!Array.isArray(r.spendGroups))return null;
  if(r.moneyStatus==='unverified_currency'&&r.spendGroups.length!==0)return null;
  const spendGroups:MoneyGroup[]=[], seen=new Set<string>();
  for(const item of r.spendGroups){
    const g=row(item);
    if(!g||typeof g.currency!=='string'||! /^[A-Z]{3}$/.test(g.currency)||seen.has(g.currency)||
      (g.minorUnitExponent!==0&&g.minorUnitExponent!==2&&g.minorUnitExponent!==3)||
      typeof g.amountMinor!=='string'||! /^-?\d{1,30}$/.test(g.amountMinor))return null;
    seen.add(g.currency);spendGroups.push({currency:g.currency,minorUnitExponent:g.minorUnitExponent,amountMinor:g.amountMinor});
  }
  return {period:{timeframe:range,startAt:p.startAt,endAt:p.endAt},counts,moneyStatus:r.moneyStatus,spendGroups};
}
export function exactAnalyticsMoney(group:MoneyGroup):string{
  const negative=group.amountMinor.startsWith('-');
  const digits=group.amountMinor.replace(/^-/,'').padStart(group.minorUnitExponent+1,'0');
  const amount=group.minorUnitExponent===0?digits:digits.slice(0,-group.minorUnitExponent)+'.'+digits.slice(-group.minorUnitExponent);
  return (negative?'-':'')+amount;
}
export function analyticsCsvRows(data:VerifiedVendorAnalytics):string[][]{
  return [['Metric','Value','Currency'],['Selected timeframe',data.period.timeframe,''],
    ['Start UTC (inclusive)',data.period.startAt,''],['End UTC (exclusive)',data.period.endAt,''],
    ['Source','Recorded database rows',''],
    ...Object.entries(METRICS).map(([k,label])=>[label,String(data.counts[k as Metric]),'']),
    ['Ad spend evidence',data.moneyStatus,''],...data.spendGroups.map(g=>['Recorded ad spend',exactAnalyticsMoney(g),g.currency]),
    ['Revenue','Not verified','']];
}
