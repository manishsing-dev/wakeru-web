import { toMajorUnits, toMinorUnits } from './money.ts';

type Price = { cost?: number; currency?: string; status?: string };
export function bookingCurrencyCode(value: unknown): string | null {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return /^[A-Z]{3}$/.test(code) ? code : null;
}
function hasRecordedCost(item: Price) {
  return typeof item.cost === 'number' && Number.isFinite(item.cost) && item.cost > 0;
}
function hasUnverifiedCost(item: Price) {
  return item.cost != null && item.cost !== 0 && (!hasRecordedCost(item) || !bookingCurrencyCode(item.currency));
}
/** Report recorded costs only by confirmed source currency; missing denomination
 * is not the trip base, including when a legacy booking never stored it. */
export function bookingCostSummary(prices: Price[]) {
  const totals = new Map<string, number>();
  for (const item of prices) {
    const currency = bookingCurrencyCode(item.currency);
    if (!hasRecordedCost(item) || !currency) continue;
    const cost = item.cost as number;
    totals.set(currency, (totals.get(currency) ?? 0) + toMinorUnits(cost, currency));
  }
  return Array.from(totals, ([currency, minor]) => ({currency, amount: toMajorUnits(minor, currency)}));
}

export function isCancelledBooking(status: unknown): boolean {
  return String(status ?? '').toLowerCase() === 'cancelled';
}
/** Cancellation changes planning intent, not the cash ledger or refund status. */
export function bookingCostsByStatus(prices: Price[]) {
  const cancelled = prices.filter(item => isCancelledBooking(item.status));
  const active = prices.filter(item => !isCancelledBooking(item.status));
  return {
    activeCount: active.length,
    cancelledCount: cancelled.length,
    active: bookingCostSummary(active),
    cancelled: bookingCostSummary(cancelled),
    activeUnknownCount: active.filter(hasUnverifiedCost).length,
    cancelledUnknownCount: cancelled.filter(hasUnverifiedCost).length,
  };
}
