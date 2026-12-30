import { validPlannerCurrency, plannerCurrencyDecimals } from './plannerBookingValidation.ts';

type Price = { cost?: number; currency?: string; status?: string };
export function bookingCurrencyCode(value: unknown): string | null {
  return validPlannerCurrency(value);
}
function hasRecordedCost(item: Price) {
  return typeof item.cost === 'number' && Number.isFinite(item.cost) && item.cost > 0;
}
export function recordedMinor(item: Price): {currency:string;minor:number} | null {
  const currency = bookingCurrencyCode(item.currency);
  if (!hasRecordedCost(item) || !currency) return null;
  const factor = 10 ** plannerCurrencyDecimals(currency);
  const minor = Math.round((item.cost as number) * factor);
  return Number.isSafeInteger(minor) && minor / factor === item.cost ? { currency, minor } : null;
}
function hasUnverifiedCost(item: Price) {
  return item.cost != null && item.cost !== 0 && !recordedMinor(item);
}
/** Report recorded costs only by confirmed source currency; missing denomination
 * is not the trip base, including when a legacy booking never stored it. */
export function bookingCostSummary(prices: Price[]) {
  const totals = new Map<string, number>();
  for (const item of prices) {
    const rate = recordedMinor(item);
    if (!rate) continue;
    totals.set(rate.currency, (totals.get(rate.currency) ?? 0) + rate.minor);
  }
  return Array.from(totals, ([currency, minor]) => ({currency, amount: minor / 10 ** plannerCurrencyDecimals(currency)}));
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
