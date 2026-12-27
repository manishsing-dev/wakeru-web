import { getCurrencyConfig, toMinorUnits } from '@/lib/money';

/** Currency values come from the listing/service or the marketplace catalog, never a viewer locale. */
export function serviceCurrencyCode(value: unknown): string | null {
  const code=typeof value==='string'?value.trim().toUpperCase():'';
  return /^[A-Z]{3}$/.test(code)?code:null;
}
export function serviceSellingCurrencies(countries: unknown): string[] {
  if(!Array.isArray(countries))return [];
  return [...new Set(countries.flatMap(row=>{
    const code=row?.isActive!==false?serviceCurrencyCode(row?.currency):null;
    return code?[code]:[];
  }))].sort();
}
export function defaultServiceSellingCurrency(
  business: {currency?:string;country?:string;regionCode?:string} | null | undefined,
  countries: unknown,
): string {
  const supported=serviceSellingCurrencies(countries);
  const listingCurrency=serviceCurrencyCode(business?.currency);
  if(listingCurrency&&supported.includes(listingCurrency))return listingCurrency;
  const country=business?.country?.trim().toLowerCase();
  if(country&&Array.isArray(countries)){
    const matched=countries.find(row=>row?.isActive!==false&&[row?.iso2,row?.iso3,row?.name].some(value=>typeof value==='string'&&value.trim().toLowerCase()===country));
    const code=serviceCurrencyCode(matched?.currency);
    if(code&&supported.includes(code))return code;
  }
  if(business?.regionCode?.toUpperCase()==='IN'&&supported.includes('INR'))return 'INR';
  return supported.length===1?supported[0]:'';
}

export function parseServicePrice(value: string, currency: string): number | null {
  if(!serviceCurrencyCode(currency))return null;
  const amount = value.trim();
  const { decimals } = getCurrencyConfig(currency);
  if (!/^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)$/.test(amount) ||
      (amount.split('.')[1]?.length ?? 0) > decimals) return null;
  const minor = toMinorUnits(amount, currency);
  // The service API stores the amount in a PostgreSQL integer column.
  return minor <= 2_147_483_647 ? minor : null;
}

export function servicePriceError(currency: string): string {
  if(!serviceCurrencyCode(currency))return 'Select a supported selling currency before entering a price.';
  const { decimals } = getCurrencyConfig(currency);
  const precision = decimals === 0 ? 'a whole amount' : `up to ${decimals} decimal places`;
  return `Enter a non-negative ${currency} price with ${precision} within the allowed range.`;
}
