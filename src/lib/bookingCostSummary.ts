import { toMajorUnits, toMinorUnits } from './money.ts';

type Price = { cost?: number; currency?: string; status?: string };
/** Report recorded costs separately by their source currency; never assume FX. */
export function bookingCostSummary(prices: Price[], baseCurrency: string) {
  const totals = new Map<string, number>();
  for (const item of prices) {
    const cost = Number(item.cost);
    if (!Number.isFinite(cost) || cost <= 0) continue;
    const currency = (item.currency || baseCurrency).trim().toUpperCase();
    totals.set(currency, (totals.get(currency) ?? 0) + toMinorUnits(cost, currency));
  }
  return Array.from(totals, ([currency, minor]) => ({currency, amount: toMajorUnits(minor, currency)}));
}
