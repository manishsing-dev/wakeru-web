import { isPersistableStopRate, isStopCurrency, savedStopRate } from '../trips/stopExchangeRate.ts';

export interface ExpectedStopRate {
  localCurrency: string;
  baseCurrency: string;
  exchangeRate: number;
}
export interface ReviewedDestinationRate {
  stopId: string;
  proof: ExpectedStopRate;
}

/** Review only the actual selected destination's persisted rate; no foreign parity fallback. */
export function reviewedDestinationRate(
  stopId: string,
  stop: { _id?: string; currency?: string; currentExchangeRate?: number } | undefined,
  tripBaseCurrency: unknown,
): ReviewedDestinationRate | null {
  if (!stopId || stop?._id !== stopId || !isStopCurrency(stop.currency) || !isStopCurrency(tripBaseCurrency)) return null;
  const exchangeRate = savedStopRate(stop.currency,tripBaseCurrency,stop.currentExchangeRate);
  return exchangeRate === null ? null : {stopId,proof:{localCurrency:stop.currency,baseCurrency:tripBaseCurrency,exchangeRate}};
}
export function isExpectedStopRate(value: unknown): value is ExpectedStopRate {
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const row=value as Partial<ExpectedStopRate>;
  return Object.keys(row).length===3&&isStopCurrency(row.localCurrency)&&isStopCurrency(row.baseCurrency)&&
    isPersistableStopRate(row.exchangeRate)&&(row.localCurrency!==row.baseCurrency||row.exchangeRate===1);
}
export function sameReviewedDestinationRate(a: ReviewedDestinationRate | null, b: ReviewedDestinationRate | null): boolean {
  return !!a&&!!b&&a.stopId===b.stopId&&a.proof.localCurrency===b.proof.localCurrency&&
    a.proof.baseCurrency===b.proof.baseCurrency&&a.proof.exchangeRate===b.proof.exchangeRate;
}
export function isExpenseRateReviewConflict(error: unknown): boolean {
  if(!error||typeof error!=='object')return false;
  const candidate=error as {status?:unknown;code?:unknown};
  return candidate.status===409&&(candidate.code==='EXPENSE_RATE_REVIEW_REQUIRED'||candidate.code==='INVALID_STOP_EXCHANGE_RATE');
}
export function reviewedRateLabel(rate: ReviewedDestinationRate): string {
  const {localCurrency,baseCurrency,exchangeRate}=rate.proof;
  const decimal=exchangeRate.toFixed(8).replace(/0+$/,'').replace(/\.$/,'');
  return `1 ${localCurrency} = ${decimal} ${baseCurrency}`;
}
