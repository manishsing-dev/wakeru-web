import { getCurrencyConfig, toMinorUnits } from '@/lib/money';

export function parseServicePrice(value: string, currency: string): number | null {
  const amount = value.trim();
  const { decimals } = getCurrencyConfig(currency);
  if (!/^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)$/.test(amount) ||
      (amount.split('.')[1]?.length ?? 0) > decimals) return null;
  const minor = toMinorUnits(amount, currency);
  // The service API stores the amount in a PostgreSQL integer column.
  return minor <= 2_147_483_647 ? minor : null;
}

export function servicePriceError(currency: string): string {
  const { decimals } = getCurrencyConfig(currency);
  const precision = decimals === 0 ? 'a whole amount' : `up to ${decimals} decimal places`;
  return `Enter a non-negative ${currency} price with ${precision} within the allowed range.`;
}
