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

export function isCancelledBooking(status: unknown): boolean {
  return String(status ?? '').toLowerCase() === 'cancelled';
}
/** Cancellation changes planning intent, not the cash ledger or refund status. */
export function bookingCostsByStatus(prices: Price[], baseCurrency: string) {
  const cancelled = prices.filter(item => isCancelledBooking(item.status));
  const active = prices.filter(item => !isCancelledBooking(item.status));
  return {
    activeCount: active.length,
    cancelledCount: cancelled.length,
    active: bookingCostSummary(active, baseCurrency),
    cancelled: bookingCostSummary(cancelled, baseCurrency),
  };
}
