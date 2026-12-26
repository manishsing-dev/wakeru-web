/** A foreign-currency stop needs an explicitly entered local-to-base rate. */
export function initialStopRate(currency: string, baseCurrency: string, existingRate?: number): string {
  if (currency === baseCurrency) return '1';
  return existingRate !== undefined && Number.isFinite(existingRate) && existingRate > 0 ? String(existingRate) : '';
}
export function parseStopRate(currency: string, baseCurrency: string, value: string): number | null {
  if (currency === baseCurrency) return 1;
  const rate = value.trim() ? Number(value) : NaN;
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}
