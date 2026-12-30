import { bookingQuoteExponent } from './bookingCheckoutReview.ts';
import type { Business, BusinessService } from '../types/local.types';
export type DiscoveredRate={minor:number;major:number;currency:string;serviceId:string};
export function verifiedDiscoveryRate(service:BusinessService,businessId:string):DiscoveredRate|null{
  const minor=service.basePriceMinor??service.priceMinor,exponent=bookingQuoteExponent(service.currency);
  if(service.businessId!==businessId||!service.id||service.status!=='published'||service.isAvailable!==true||
    typeof minor!=='number'||!Number.isSafeInteger(minor)||minor<=0||exponent===null||typeof service.currency!=='string')return null;
  return {minor,major:minor/(10**exponent),currency:service.currency,serviceId:service.id};
}
export function listingStartingRate(business:Business):DiscoveredRate|null{
  const rates=(business.services??[]).map(s=>verifiedDiscoveryRate(s,business.id)).filter((v):v is DiscoveredRate=>v!==null);
  // Never label a cross-currency minimum as a single comparable price.
  if(!rates.length||new Set(rates.map(r=>r.currency)).size!==1)return null;
  return rates.reduce((a,b)=>a.minor<=b.minor?a:b);
}
export function sortListingsByRate(businesses:Business[],ascending:boolean):Business[]{
  const rows=businesses.map((business,index)=>({business,index,rate:listingStartingRate(business)}));
  // Group denomination first. No exchange rate is inferred; missing prices last.
  rows.sort((a,b)=>{
    if(!a.rate||!b.rate)return a.rate?-1:b.rate?1:a.index-b.index;
    if(a.rate.currency!==b.rate.currency)return a.rate.currency.localeCompare(b.rate.currency);
    return (ascending?a.rate.minor-b.rate.minor:b.rate.minor-a.rate.minor)||a.index-b.index;
  });
  return rows.map(r=>r.business);
}

export type DiscoveryPriceRange =
  | { status: 'inactive' }
  | { status: 'invalid'; message: string }
  | { status: 'active'; currency: string; minMinor: number | null; maxMinor: number | null };

/** Decimal user input is converted without floating-point multiplication. */
function parseMajorRateBoundary(raw: string, exponent: number): number | null | undefined {
  const value = raw.trim();
  if (!value) return null;
  if (!/^\d+(?:\.\d+)?$/.test(value) || value.length > 32) return undefined;
  const [whole, fraction = ''] = value.split('.');
  if (fraction.length > exponent) return undefined;
  const minor = Number(whole + fraction.padEnd(exponent, '0'));
  return Number.isSafeInteger(minor) && minor >= 0 ? minor : undefined;
}

export function parseDiscoveryPriceRange(currency: string, min: string, max: string): DiscoveryPriceRange {
  if (!currency && !min.trim() && !max.trim()) return { status: 'inactive' };
  const exponent = bookingQuoteExponent(currency);
  if (exponent === null) return { status: 'invalid', message: 'Select a supported price currency.' };
  const minMinor = parseMajorRateBoundary(min, exponent);
  const maxMinor = parseMajorRateBoundary(max, exponent);
  if (minMinor === undefined || maxMinor === undefined) {
    return { status: 'invalid', message: 'Enter non-negative amounts using the selected currency precision.' };
  }
  if (minMinor !== null && maxMinor !== null && minMinor > maxMinor) {
    return { status: 'invalid', message: 'Minimum price cannot exceed maximum price.' };
  }
  return { status: 'active', currency, minMinor, maxMinor };
}

/** Exact loaded listing starting-unit rate only; unknown/mixed/quote-only are not zero. */
export function matchesDiscoveryPriceRange(business: Business, range: DiscoveryPriceRange): boolean {
  if (range.status !== 'active') return true;
  const price = listingStartingRate(business);
  return Boolean(price && price.currency === range.currency &&
    (range.minMinor === null || price.minor >= range.minMinor) &&
    (range.maxMinor === null || price.minor <= range.maxMinor));
}
