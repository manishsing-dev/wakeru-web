/** Match the backend Decimal(18,8) stop rate contract. */
export const STOP_RATE_HELP = 'Enter a positive conversion rate below 10,000,000,000, with up to 8 decimal places, in decimal notation.';
export const STOP_RATE_MIN = '0.00000001';
const validCode = (code: unknown): code is string => typeof code === 'string' && /^[A-Z]{3}$/.test(code);
export function isStopCurrency(code: unknown): code is string { return validCode(code); }
export function isPersistableStopRate(rate: unknown): rate is number {
  return typeof rate === 'number' && Number.isFinite(rate) && rate > 0 && rate < 1e10 && Number(rate.toFixed(8)) === rate;
}
export function initialStopRate(currency: string, baseCurrency: string, existingRate?: number | null): string {
  if (!validCode(currency) || !validCode(baseCurrency)) return '';
  if (currency === baseCurrency) return '1';
  return isPersistableStopRate(existingRate) ? existingRate.toFixed(8).replace(/0+$/, '').replace(/\.$/, '') : '';
}
export function parseStopRate(currency: string, baseCurrency: string, value: string): number | null {
  if (!validCode(currency) || !validCode(baseCurrency)) return null;
  if (currency === baseCurrency) return 1;
  const raw = value.trim();
  if (!/^(?:\d{1,10}(?:\.\d{1,8})?|\.\d{1,8})$/.test(raw)) return null;
  const rate = Number(raw);
  if (!isPersistableStopRate(rate)) return null;
  const [integer='',decimal=''] = raw.split('.');
  const canonical = `${integer.replace(/^0+(?=\d)/,'') || '0'}.${decimal.padEnd(8,'0')}`;
  // JavaScript's number transport cannot represent every Decimal(18,8) input.
  // Refuse any text that would already be rounded before sending to the API.
  return rate.toFixed(8)===canonical ? rate : null;
}
export function savedStopRate(currency: unknown, baseCurrency: unknown, rate: unknown): number | null {
  if (!validCode(currency) || !validCode(baseCurrency)) return null;
  if (currency === baseCurrency) return rate == null || rate === 1 ? 1 : null;
  return isPersistableStopRate(rate) ? rate : null;
}
